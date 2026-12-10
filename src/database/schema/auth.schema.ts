import { sql } from 'drizzle-orm';
import {
  boolean,
  foreignKey,
  index,
  jsonb,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { baseAuditColumns, tenantOwnedColumns } from './base.columns';
import { invitationStatusEnum, loginEventTypeEnum } from './enums';
import { roles } from './rbac.schema';
import { rlsCurrentTenantId, rlsCurrentUserId, rlsIsSuperAdmin } from './rls.helpers';
import { tenants } from './tenants.schema';
import { users } from './users.schema';

export const userSessions = pgTable(
  'user_sessions',
  {
    ...baseAuditColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    authSessionId: varchar('auth_session_id', { length: 128 }).notNull(),
    aalLevel: varchar('aal_level', { length: 16 }).default('aal1').notNull(),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: text('user_agent'),
    isRevoked: boolean('is_revoked').default(false).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_user_sessions_user_auth_session').on(t.userId, t.authSessionId),
    index('idx_user_sessions_user_active').on(t.userId, t.isRevoked, t.expiresAt),
    pgPolicy('user_sessions_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.userId} = ${rlsCurrentUserId})`,
    }),
    pgPolicy('user_sessions_insert_policy', {
      as: 'permissive',
      for: 'insert',
      to: 'public',
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.userId} = ${rlsCurrentUserId} OR ${rlsCurrentUserId} IS NOT NULL)`,
    }),
    pgPolicy('user_sessions_update_policy', {
      as: 'permissive',
      for: 'update',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.userId} = ${rlsCurrentUserId} OR ${rlsCurrentTenantId} IS NOT NULL)`,
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.userId} = ${rlsCurrentUserId} OR ${rlsCurrentTenantId} IS NOT NULL)`,
    }),
    pgPolicy('user_sessions_delete_policy', {
      as: 'permissive',
      for: 'delete',
      to: 'public',
      using: rlsIsSuperAdmin,
    }),
  ],
).enableRLS();

export const loginHistory = pgTable(
  'login_history',
  {
    ...baseAuditColumns(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    email: varchar('email', { length: 255 }).notNull(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
    eventType: loginEventTypeEnum('event_type').notNull(),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: text('user_agent'),
    failureReason: text('failure_reason'),
  },
  (t) => [
    index('idx_login_history_user_created').on(t.userId, t.createdAt),
    index('idx_login_history_email_created').on(t.email, t.createdAt),
    pgPolicy('login_history_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.userId} = ${rlsCurrentUserId})`,
    }),
    pgPolicy('login_history_insert_policy', {
      as: 'permissive',
      for: 'insert',
      to: 'public',
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.userId} = ${rlsCurrentUserId} OR ${t.userId} IS NULL OR ${rlsCurrentUserId} IS NOT NULL)`,
    }),
  ],
).enableRLS();

export const auditLogs = pgTable(
  'audit_logs',
  {
    ...baseAuditColumns(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id'),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 120 }).notNull(),
    resourceType: varchar('resource_type', { length: 64 }).notNull(),
    resourceId: varchar('resource_id', { length: 128 }),
    requestId: varchar('request_id', { length: 64 }),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: text('user_agent'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (t) => [
    index('idx_audit_logs_tenant_created').on(t.tenantId, t.createdAt),
    index('idx_audit_logs_actor_created').on(t.actorUserId, t.createdAt),
    index('idx_audit_logs_resource').on(t.resourceType, t.resourceId),
    pgPolicy('audit_logs_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR ${t.tenantId} = ${rlsCurrentTenantId}
        OR (${t.tenantId} IS NULL AND ${t.actorUserId} = ${rlsCurrentUserId})
      )`,
    }),
    pgPolicy('audit_logs_insert_policy', {
      as: 'permissive',
      for: 'insert',
      to: 'public',
      withCheck: sql`(
        ${rlsIsSuperAdmin}
        OR ${t.tenantId} = ${rlsCurrentTenantId}
        OR (${t.tenantId} IS NULL AND (${t.actorUserId} = ${rlsCurrentUserId} OR ${rlsCurrentUserId} IS NOT NULL OR ${t.actorUserId} IS NULL))
      )`,
    }),
  ],
).enableRLS();

export const employeeInvitations = pgTable(
  'employee_invitations',
  {
    ...tenantOwnedColumns(),
    email: varchar('email', { length: 255 }).notNull(),
    fullName: varchar('full_name', { length: 150 }),
    mobileNumber: varchar('mobile_number', { length: 32 }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    hasAllBranchAccess: boolean('has_all_branch_access').default(false).notNull(),
    branchIds: jsonb('branch_ids').$type<string[]>().default([]).notNull(),
    tokenHash: varchar('token_hash', { length: 128 }).notNull(),
    status: invitationStatusEnum('status').default('PENDING').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    invitedBy: uuid('invited_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    acceptedByUserId: uuid('accepted_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedBy: uuid('revoked_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    foreignKey({
      name: 'fk_employee_invitations_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_employee_invitations_token_hash').on(t.tokenHash),
    uniqueIndex('uq_employee_invitations_pending_email')
      .on(t.tenantId, t.email)
      .where(sql`${t.status} = 'PENDING'`),
    index('idx_employee_invitations_tenant_status').on(t.tenantId, t.status, t.createdAt),
    pgPolicy('employee_invitations_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR ${t.tenantId} = ${rlsCurrentTenantId}
        OR (
          ${rlsCurrentTenantId} IS NULL
          AND ${rlsCurrentUserId} IS NOT NULL
          AND ${t.tokenHash} = NULLIF(current_setting('app.invitation_token_hash', true), '')
        )
      )`,
    }),
    pgPolicy('employee_invitations_insert_policy', {
      as: 'permissive',
      for: 'insert',
      to: 'public',
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
    pgPolicy('employee_invitations_update_policy', {
      as: 'permissive',
      for: 'update',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR ${t.tenantId} = ${rlsCurrentTenantId}
        OR (
          ${rlsCurrentTenantId} IS NULL
          AND ${rlsCurrentUserId} IS NOT NULL
          AND ${t.tokenHash} = NULLIF(current_setting('app.invitation_token_hash', true), '')
        )
      )`,
      withCheck: sql`(
        ${rlsIsSuperAdmin}
        OR ${t.tenantId} = ${rlsCurrentTenantId}
        OR (
          ${rlsCurrentTenantId} IS NULL
          AND ${rlsCurrentUserId} IS NOT NULL
          AND ${t.tokenHash} = NULLIF(current_setting('app.invitation_token_hash', true), '')
        )
      )`,
    }),
    pgPolicy('employee_invitations_delete_policy', {
      as: 'permissive',
      for: 'delete',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
  ],
).enableRLS();
