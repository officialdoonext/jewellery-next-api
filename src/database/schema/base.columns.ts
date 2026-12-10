import { timestamp, uuid } from 'drizzle-orm/pg-core';

/**
 * Standard primary key + audit timestamps shared by all entities.
 */
export function baseAuditColumns() {
  return {
    id: uuid('id').defaultRandom().primaryKey(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  };
}

/**
 * Mandatory columns on every tenant-owned table for strict multi-tenant isolation.
 */
export function tenantOwnedColumns() {
  return {
    ...baseAuditColumns(),
    tenantId: uuid('tenant_id').notNull(),
  };
}

/**
 * Additional branch scope column for branch-level operational records.
 */
export function branchScopedColumns() {
  return {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
  };
}
