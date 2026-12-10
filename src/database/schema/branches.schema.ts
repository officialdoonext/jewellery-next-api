import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  pgPolicy,
  pgTable,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { tenantOwnedColumns } from './base.columns';
import { branchTypeEnum } from './enums';
import {
  rlsCurrentTenantId,
  rlsCurrentUserId,
  rlsHasAllBranchAccess,
  rlsIsSuperAdmin,
} from './rls.helpers';
import { tenants } from './tenants.schema';
import { users } from './users.schema';

export const branches = pgTable(
  'branches',
  {
    ...tenantOwnedColumns(),
    code: varchar('code', { length: 32 }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    branchType: branchTypeEnum('branch_type').default('RETAIL').notNull(),
    phone: varchar('phone', { length: 32 }),
    email: varchar('email', { length: 255 }),
    gstin: varchar('gstin', { length: 20 }),
    addressLine1: varchar('address_line1', { length: 255 }).notNull(),
    addressLine2: varchar('address_line2', { length: 255 }),
    city: varchar('city', { length: 100 }).notNull(),
    state: varchar('state', { length: 100 }).notNull(),
    postalCode: varchar('postal_code', { length: 20 }).notNull(),
    country: varchar('country', { length: 2 }).default('IN').notNull(),
    timezone: varchar('timezone', { length: 64 }).default('Asia/Kolkata').notNull(),
    managerUserId: uuid('manager_user_id').references(() => users.id, { onDelete: 'set null' }),
    openingDate: date('opening_date'),
    invoicePrefix: varchar('invoice_prefix', { length: 16 }).default('INV').notNull(),
    isHeadOffice: boolean('is_head_office').default(false).notNull(),
    isWarehouse: boolean('is_warehouse').default(false).notNull(),
    warehouseConfig: jsonb('warehouse_config')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    settings: jsonb('settings').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_branches_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_branches_tenant_code').on(t.tenantId, t.code),
    unique('uq_branches_tenant_id_id').on(t.tenantId, t.id),
    uniqueIndex('uq_branches_head_office_per_tenant')
      .on(t.tenantId)
      .where(sql`${t.isHeadOffice} = true`),
    index('idx_branches_tenant_active_created').on(t.tenantId, t.isActive, t.createdAt),
    check('chk_branches_country_len', sql`char_length(${t.country}) = 2`),
    pgPolicy('branches_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR (
          ${t.tenantId} = ${rlsCurrentTenantId}
          AND (
            ${rlsHasAllBranchAccess}
            OR EXISTS (
              SELECT 1 FROM user_branch_access uba
              WHERE uba.tenant_id = ${t.tenantId}
                AND uba.branch_id = ${t.id}
                AND uba.user_id = ${rlsCurrentUserId}
            )
          )
        )
      )`,
    }),
    pgPolicy('branches_insert_policy', {
      as: 'permissive',
      for: 'insert',
      to: 'public',
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
    pgPolicy('branches_update_policy', {
      as: 'permissive',
      for: 'update',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
    pgPolicy('branches_delete_policy', {
      as: 'permissive',
      for: 'delete',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
  ],
).enableRLS();
