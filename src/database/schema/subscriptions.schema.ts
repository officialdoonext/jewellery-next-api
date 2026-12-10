import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { baseAuditColumns, tenantOwnedColumns } from './base.columns';
import {
  billingCycleEnum,
  subscriptionInvoiceStatusEnum,
  subscriptionPaymentStatusEnum,
  subscriptionStatusEnum,
  webhookEventStatusEnum,
} from './enums';
import {
  rlsCurrentTenantId,
  rlsCurrentUserId,
  rlsIsSuperAdmin,
  tenantIsolationPolicies,
} from './rls.helpers';
import { tenants } from './tenants.schema';

export const subscriptionPlans = pgTable(
  'subscription_plans',
  {
    ...baseAuditColumns(),
    code: varchar('code', { length: 64 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    billingCycle: billingCycleEnum('billing_cycle').default('MONTHLY').notNull(),
    priceAmount: numeric('price_amount', { precision: 18, scale: 4 }).notNull(),
    monthlyPriceAmount: numeric('monthly_price_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    annualPriceAmount: numeric('annual_price_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    currencyCode: varchar('currency_code', { length: 3 }).default('INR').notNull(),
    trialDays: integer('trial_days').default(14).notNull(),
    maxBranches: integer('max_branches').notNull(),
    maxUsers: integer('max_users').notNull(),
    maxProducts: integer('max_products').notNull(),
    maxStorageMb: integer('max_storage_mb').default(5120).notNull(),
    apiRateLimitPerMin: integer('api_rate_limit_per_min').default(120).notNull(),
    monthlyApiQuota: integer('monthly_api_quota').default(500000).notNull(),
    allowedModules: jsonb('allowed_modules').$type<string[]>().default([]).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    isActive: boolean('is_active').default(true).notNull(),
    isPublic: boolean('is_public').default(true).notNull(),
  },
  (t) => [
    uniqueIndex('uq_subscription_plans_code').on(t.code),
    index('idx_subscription_plans_active_public').on(t.isActive, t.isPublic),
    check(
      'chk_plans_price_non_negative',
      sql`${t.priceAmount} >= 0 AND ${t.monthlyPriceAmount} >= 0 AND ${t.annualPriceAmount} >= 0`,
    ),
    check('chk_plans_trial_days_non_negative', sql`${t.trialDays} >= 0`),
    check(
      'chk_plans_limits_positive',
      sql`${t.maxBranches} >= 1 AND ${t.maxUsers} >= 1 AND ${t.maxProducts} >= 1 AND ${t.maxStorageMb} >= 100 AND ${t.apiRateLimitPerMin} >= 10 AND ${t.monthlyApiQuota} >= 1000`,
    ),
    check('chk_plans_currency_len', sql`char_length(${t.currencyCode}) = 3`),
    pgPolicy('subscription_plans_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.isActive} = true)`,
    }),
    pgPolicy('subscription_plans_write_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: rlsIsSuperAdmin,
      withCheck: rlsIsSuperAdmin,
    }),
  ],
).enableRLS();

export const subscriptionFeatures = pgTable(
  'subscription_features',
  {
    ...baseAuditColumns(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => subscriptionPlans.id, { onDelete: 'cascade' }),
    featureKey: varchar('feature_key', { length: 64 }).notNull(),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    limitValue: integer('limit_value'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (t) => [
    uniqueIndex('uq_subscription_features_plan_key').on(t.planId, t.featureKey),
    pgPolicy('subscription_features_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${rlsCurrentUserId} IS NOT NULL OR ${rlsCurrentTenantId} IS NOT NULL)`,
    }),
    pgPolicy('subscription_features_write_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: rlsIsSuperAdmin,
      withCheck: rlsIsSuperAdmin,
    }),
  ],
).enableRLS();

export const subscriptions = pgTable(
  'subscriptions',
  {
    ...tenantOwnedColumns(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => subscriptionPlans.id, { onDelete: 'restrict' }),
    status: subscriptionStatusEnum('status').default('TRIAL').notNull(),
    trialStartsAt: timestamp('trial_starts_at', { withTimezone: true }),
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
    currentPeriodStartsAt: timestamp('current_period_starts_at', { withTimezone: true }).notNull(),
    currentPeriodEndsAt: timestamp('current_period_ends_at', { withTimezone: true }).notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    suspensionReason: text('suspension_reason'),
    autoRenew: boolean('auto_renew').default(true).notNull(),
    maxBranchesOverride: integer('max_branches_override'),
    maxUsersOverride: integer('max_users_override'),
    maxProductsOverride: integer('max_products_override'),
    maxStorageMbOverride: integer('max_storage_mb_override'),
    apiRateLimitOverride: integer('api_rate_limit_override'),
  },
  (t) => [
    foreignKey({
      name: 'fk_subscriptions_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    unique('uq_subscriptions_tenant_id_id').on(t.tenantId, t.id),
    uniqueIndex('uq_subscriptions_one_active_per_tenant')
      .on(t.tenantId)
      .where(sql`${t.status} IN ('TRIAL', 'ACTIVE', 'PAST_DUE')`),
    index('idx_subscriptions_status_period_end').on(t.status, t.currentPeriodEndsAt),
    check(
      'chk_subscriptions_period_range',
      sql`${t.currentPeriodEndsAt} > ${t.currentPeriodStartsAt}`,
    ),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const subscriptionInvoices = pgTable(
  'subscription_invoices',
  {
    ...tenantOwnedColumns(),
    subscriptionId: uuid('subscription_id').notNull(),
    invoiceNumber: varchar('invoice_number', { length: 64 }).notNull(),
    status: subscriptionInvoiceStatusEnum('status').default('OPEN').notNull(),
    subtotalAmount: numeric('subtotal_amount', { precision: 18, scale: 4 }).notNull(),
    taxAmount: numeric('tax_amount', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    totalAmount: numeric('total_amount', { precision: 18, scale: 4 }).notNull(),
    currencyCode: varchar('currency_code', { length: 3 }).default('INR').notNull(),
    billingPeriodStart: timestamp('billing_period_start', { withTimezone: true }).notNull(),
    billingPeriodEnd: timestamp('billing_period_end', { withTimezone: true }).notNull(),
    dueDate: timestamp('due_date', { withTimezone: true }).notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_subscription_invoices_tenant_sub',
      columns: [t.tenantId, t.subscriptionId],
      foreignColumns: [subscriptions.tenantId, subscriptions.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_subscription_invoices_number').on(t.invoiceNumber),
    unique('uq_subscription_invoices_tenant_id_id').on(t.tenantId, t.id),
    index('idx_subscription_invoices_tenant_status').on(t.tenantId, t.status, t.createdAt),
    check(
      'chk_subscription_invoices_amounts_non_neg',
      sql`${t.subtotalAmount} >= 0 AND ${t.taxAmount} >= 0 AND ${t.totalAmount} >= 0`,
    ),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const subscriptionPayments = pgTable(
  'subscription_payments',
  {
    ...tenantOwnedColumns(),
    subscriptionId: uuid('subscription_id').notNull(),
    invoiceId: uuid('invoice_id'),
    amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
    refundedAmount: numeric('refunded_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    currencyCode: varchar('currency_code', { length: 3 }).default('INR').notNull(),
    status: subscriptionPaymentStatusEnum('status').default('PENDING').notNull(),
    paymentProvider: varchar('payment_provider', { length: 32 }).notNull(),
    providerReference: varchar('provider_reference', { length: 128 }),
    failureCode: varchar('failure_code', { length: 64 }),
    failureReason: text('failure_reason'),
    refundReason: text('refund_reason'),
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_subscription_payments_tenant_sub',
      columns: [t.tenantId, t.subscriptionId],
      foreignColumns: [subscriptions.tenantId, subscriptions.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_subscription_payments_tenant_inv',
      columns: [t.tenantId, t.invoiceId],
      foreignColumns: [subscriptionInvoices.tenantId, subscriptionInvoices.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_subscription_payments_provider_ref')
      .on(t.paymentProvider, t.providerReference)
      .where(sql`${t.providerReference} IS NOT NULL`),
    index('idx_subscription_payments_tenant_created').on(t.tenantId, t.createdAt),
    index('idx_subscription_payments_status_created').on(t.status, t.createdAt),
    check(
      'chk_subscription_payments_amount_non_neg',
      sql`${t.amount} >= 0 AND ${t.refundedAmount} >= 0 AND ${t.refundedAmount} <= ${t.amount}`,
    ),
    check('chk_subscription_payments_currency_len', sql`char_length(${t.currencyCode}) = 3`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const billingWebhookEvents = pgTable(
  'billing_webhook_events',
  {
    ...baseAuditColumns(),
    provider: varchar('provider', { length: 32 }).notNull(),
    eventId: varchar('event_id', { length: 128 }).notNull(),
    eventType: varchar('event_type', { length: 100 }).notNull(),
    signatureVerified: boolean('signature_verified').default(false).notNull(),
    payloadHash: varchar('payload_hash', { length: 128 }).notNull(),
    status: webhookEventStatusEnum('status').default('RECEIVED').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    errorMessage: text('error_message'),
    payload: jsonb('payload').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (t) => [
    uniqueIndex('uq_billing_webhook_provider_event').on(t.provider, t.eventId),
    index('idx_billing_webhook_status_created').on(t.status, t.createdAt),
    pgPolicy('billing_webhook_events_admin_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: rlsIsSuperAdmin,
      withCheck: rlsIsSuperAdmin,
    }),
  ],
).enableRLS();
