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
import { billingCycleEnum, subscriptionPaymentStatusEnum, subscriptionStatusEnum } from './enums';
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
    currencyCode: varchar('currency_code', { length: 3 }).default('INR').notNull(),
    trialDays: integer('trial_days').default(14).notNull(),
    maxBranches: integer('max_branches').notNull(),
    maxUsers: integer('max_users').notNull(),
    maxProducts: integer('max_products').notNull(),
    maxStorageMb: integer('max_storage_mb').default(5120).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    isPublic: boolean('is_public').default(true).notNull(),
  },
  (t) => [
    uniqueIndex('uq_subscription_plans_code').on(t.code),
    index('idx_subscription_plans_active_public').on(t.isActive, t.isPublic),
    check('chk_plans_price_non_negative', sql`${t.priceAmount} >= 0`),
    check('chk_plans_trial_days_non_negative', sql`${t.trialDays} >= 0`),
    check(
      'chk_plans_limits_positive',
      sql`${t.maxBranches} >= 1 AND ${t.maxUsers} >= 1 AND ${t.maxProducts} >= 1 AND ${t.maxStorageMb} >= 100`,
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
    autoRenew: boolean('auto_renew').default(true).notNull(),
    maxBranchesOverride: integer('max_branches_override'),
    maxUsersOverride: integer('max_users_override'),
    maxProductsOverride: integer('max_products_override'),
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

export const subscriptionPayments = pgTable(
  'subscription_payments',
  {
    ...tenantOwnedColumns(),
    subscriptionId: uuid('subscription_id').notNull(),
    amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
    currencyCode: varchar('currency_code', { length: 3 }).default('INR').notNull(),
    status: subscriptionPaymentStatusEnum('status').default('PENDING').notNull(),
    paymentProvider: varchar('payment_provider', { length: 32 }).notNull(),
    providerReference: varchar('provider_reference', { length: 128 }),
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
    uniqueIndex('uq_subscription_payments_provider_ref')
      .on(t.paymentProvider, t.providerReference)
      .where(sql`${t.providerReference} IS NOT NULL`),
    index('idx_subscription_payments_tenant_created').on(t.tenantId, t.createdAt),
    check('chk_subscription_payments_amount_non_neg', sql`${t.amount} >= 0`),
    check('chk_subscription_payments_currency_len', sql`char_length(${t.currencyCode}) = 3`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();
