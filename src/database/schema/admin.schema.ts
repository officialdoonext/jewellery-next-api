import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { baseAuditColumns } from './base.columns';
import {
  supportTicketCategoryEnum,
  supportTicketPriorityEnum,
  supportTicketStatusEnum,
  userStatusEnum,
} from './enums';
import { roles } from './rbac.schema';
import { rlsCurrentTenantId, rlsCurrentUserId, rlsIsSuperAdmin } from './rls.helpers';
import { tenants } from './tenants.schema';
import { users } from './users.schema';

export const platformAdmins = pgTable(
  'platform_admins',
  {
    ...baseAuditColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    status: userStatusEnum('status').default('ACTIVE').notNull(),
    requireMfa: boolean('require_mfa').default(true).notNull(),
    customPermissions: jsonb('custom_permissions').$type<string[]>().default([]).notNull(),
    grantedBy: uuid('granted_by').references(() => users.id, { onDelete: 'set null' }),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_platform_admins_user_id').on(t.userId),
    index('idx_platform_admins_status').on(t.status),
    pgPolicy('platform_admins_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.userId} = ${rlsCurrentUserId})`,
    }),
    pgPolicy('platform_admins_write_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: rlsIsSuperAdmin,
      withCheck: rlsIsSuperAdmin,
    }),
  ],
).enableRLS();

export const platformUsageSnapshots = pgTable(
  'platform_usage_snapshots',
  {
    ...baseAuditColumns(),
    snapshotDate: date('snapshot_date').notNull(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    branchCount: integer('branch_count').default(0).notNull(),
    userCount: integer('user_count').default(0).notNull(),
    apiRequestsCount: integer('api_requests_count').default(0).notNull(),
    storageUsedBytes: bigint('storage_used_bytes', { mode: 'number' }).default(0).notNull(),
    backgroundJobsCount: integer('background_jobs_count').default(0).notNull(),
    mrrAmount: numeric('mrr_amount', { precision: 18, scale: 4 }).default('0.0000').notNull(),
  },
  (t) => [
    uniqueIndex('uq_platform_usage_date_tenant')
      .on(t.snapshotDate, t.tenantId)
      .where(sql`${t.tenantId} IS NOT NULL`),
    uniqueIndex('uq_platform_usage_date_global')
      .on(t.snapshotDate)
      .where(sql`${t.tenantId} IS NULL`),
    index('idx_platform_usage_tenant_date').on(t.tenantId, t.snapshotDate),
    check(
      'chk_platform_usage_non_negative',
      sql`${t.branchCount} >= 0 AND ${t.userCount} >= 0 AND ${t.apiRequestsCount} >= 0 AND ${t.storageUsedBytes} >= 0 AND ${t.backgroundJobsCount} >= 0`,
    ),
    pgPolicy('platform_usage_admin_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
      withCheck: rlsIsSuperAdmin,
    }),
  ],
).enableRLS();

export const supportTickets = pgTable(
  'support_tickets',
  {
    ...baseAuditColumns(),
    ticketNumber: varchar('ticket_number', { length: 32 }).notNull(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    assignedAdminId: uuid('assigned_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    category: supportTicketCategoryEnum('category').default('TECHNICAL').notNull(),
    priority: supportTicketPriorityEnum('priority').default('MEDIUM').notNull(),
    status: supportTicketStatusEnum('status').default('OPEN').notNull(),
    subject: varchar('subject', { length: 200 }).notNull(),
    description: text('description').notNull(),
    resolutionSummary: text('resolution_summary'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_support_tickets_number').on(t.ticketNumber),
    index('idx_support_tickets_status_priority').on(t.status, t.priority, t.createdAt),
    index('idx_support_tickets_tenant_status').on(t.tenantId, t.status),
    pgPolicy('support_tickets_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
    pgPolicy('support_tickets_write_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
  ],
).enableRLS();

export const supportTicketMessages = pgTable(
  'support_ticket_messages',
  {
    ...baseAuditColumns(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    senderUserId: uuid('sender_user_id').references(() => users.id, { onDelete: 'set null' }),
    isInternalNote: boolean('is_internal_note').default(false).notNull(),
    message: text('message').notNull(),
    attachments: jsonb('attachments').$type<string[]>().default([]).notNull(),
  },
  (t) => [
    index('idx_support_ticket_messages_ticket').on(t.ticketId, t.createdAt),
    pgPolicy('support_ticket_messages_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR (
          ${t.isInternalNote} = false
          AND EXISTS (
            SELECT 1 FROM support_tickets st
            WHERE st.id = ${t.ticketId}
              AND st.tenant_id = ${rlsCurrentTenantId}
          )
        )
      )`,
      withCheck: sql`(
        ${rlsIsSuperAdmin}
        OR (
          ${t.isInternalNote} = false
          AND EXISTS (
            SELECT 1 FROM support_tickets st
            WHERE st.id = ${t.ticketId}
              AND st.tenant_id = ${rlsCurrentTenantId}
          )
        )
      )`,
    }),
  ],
).enableRLS();

export const supportAccessGrants = pgTable(
  'support_access_grants',
  {
    ...baseAuditColumns(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    adminUserId: uuid('admin_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ticketId: uuid('ticket_id').references(() => supportTickets.id, { onDelete: 'set null' }),
    reason: text('reason').notNull(),
    grantedByUserId: uuid('granted_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    isActive: boolean('is_active').default(true).notNull(),
  },
  (t) => [
    index('idx_support_access_grants_admin_tenant').on(t.adminUserId, t.tenantId, t.isActive),
    check('chk_support_access_reason_len', sql`char_length(${t.reason}) >= 10`),
    pgPolicy('support_access_grants_admin_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: rlsIsSuperAdmin,
      withCheck: rlsIsSuperAdmin,
    }),
  ],
).enableRLS();
