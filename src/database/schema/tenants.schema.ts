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
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { baseAuditColumns, tenantOwnedColumns } from './base.columns';
import { tenantStatusEnum } from './enums';
import {
  rlsCurrentTenantId,
  rlsCurrentUserId,
  rlsIsSuperAdmin,
  tenantIsolationPolicies,
} from './rls.helpers';

export const tenants = pgTable(
  'tenants',
  {
    ...baseAuditColumns(),
    code: varchar('code', { length: 64 }).notNull(),
    legalName: varchar('legal_name', { length: 200 }).notNull(),
    tradeName: varchar('trade_name', { length: 200 }).notNull(),
    businessType: varchar('business_type', { length: 64 }).default('RETAIL').notNull(),
    ownerName: varchar('owner_name', { length: 150 }),
    status: tenantStatusEnum('status').default('PENDING_ONBOARDING').notNull(),
    timezone: varchar('timezone', { length: 64 }).default('Asia/Kolkata').notNull(),
    currencyCode: varchar('currency_code', { length: 3 }).default('INR').notNull(),
    onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    suspensionReason: text('suspension_reason'),
  },
  (t) => [
    uniqueIndex('uq_tenants_code').on(t.code),
    index('idx_tenants_status_created_at').on(t.status, t.createdAt),
    check('chk_tenants_currency_code_len', sql`char_length(${t.currencyCode}) = 3`),
    pgPolicy('tenants_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR ${t.id} = ${rlsCurrentTenantId}
        OR (
          ${rlsCurrentTenantId} IS NULL
          AND ${rlsCurrentUserId} IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM tenant_memberships m
            WHERE m.tenant_id = ${t.id}
              AND m.user_id = ${rlsCurrentUserId}
              AND m.status = 'ACTIVE'
          )
        )
      )`,
    }),
    pgPolicy('tenants_insert_policy', {
      as: 'permissive',
      for: 'insert',
      to: 'public',
      withCheck: sql`(${rlsIsSuperAdmin} OR ${rlsCurrentUserId} IS NOT NULL)`,
    }),
    pgPolicy('tenants_update_policy', {
      as: 'permissive',
      for: 'update',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.id} = ${rlsCurrentTenantId})`,
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.id} = ${rlsCurrentTenantId})`,
    }),
    pgPolicy('tenants_delete_policy', {
      as: 'permissive',
      for: 'delete',
      to: 'public',
      using: rlsIsSuperAdmin,
    }),
  ],
).enableRLS();

export const tenantProfiles = pgTable(
  'tenant_profiles',
  {
    ...tenantOwnedColumns(),
    gstin: varchar('gstin', { length: 20 }),
    pan: varchar('pan', { length: 20 }),
    hallmarkLicenseNo: varchar('hallmark_license_no', { length: 64 }),
    bisRegistrationNo: varchar('bis_registration_no', { length: 64 }),
    email: varchar('email', { length: 255 }).notNull(),
    phone: varchar('phone', { length: 32 }).notNull(),
    website: varchar('website', { length: 255 }),
    addressLine1: varchar('address_line1', { length: 255 }).notNull(),
    addressLine2: varchar('address_line2', { length: 255 }),
    city: varchar('city', { length: 100 }).notNull(),
    state: varchar('state', { length: 100 }).notNull(),
    postalCode: varchar('postal_code', { length: 20 }).notNull(),
    country: varchar('country', { length: 2 }).default('IN').notNull(),
    logoKey: varchar('logo_key', { length: 512 }),
  },
  (t) => [
    foreignKey({
      name: 'fk_tenant_profiles_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_tenant_profiles_tenant_id').on(t.tenantId),
    index('idx_tenant_profiles_gstin').on(t.gstin),
    check('chk_tenant_profiles_country_len', sql`char_length(${t.country}) = 2`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const tenantSettings = pgTable(
  'tenant_settings',
  {
    ...tenantOwnedColumns(),
    fiscalYearStartMonth: integer('fiscal_year_start_month').default(4).notNull(),
    invoicePrefix: varchar('invoice_prefix', { length: 16 }).default('INV').notNull(),
    loanPrefix: varchar('loan_prefix', { length: 16 }).default('GL').notNull(),
    schemePrefix: varchar('scheme_prefix', { length: 16 }).default('SCH').notNull(),
    defaultGstRate: numeric('default_gst_rate', { precision: 8, scale: 4 })
      .default('3.0000')
      .notNull(),
    enableMakerChecker: boolean('enable_maker_checker').default(true).notNull(),
    requireMfaForGoldRelease: boolean('require_mfa_for_gold_release').default(true).notNull(),
    allowNegativeStock: boolean('allow_negative_stock').default(false).notNull(),
    extraSettings: jsonb('extra_settings').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_tenant_settings_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_tenant_settings_tenant_id').on(t.tenantId),
    check('chk_tenant_settings_fiscal_month', sql`${t.fiscalYearStartMonth} BETWEEN 1 AND 12`),
    check('chk_tenant_settings_gst_non_negative', sql`${t.defaultGstRate} >= 0`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();
