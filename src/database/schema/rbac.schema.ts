import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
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
import { branches } from './branches.schema';
import { membershipStatusEnum, permissionActionEnum, roleScopeEnum } from './enums';
import {
  rlsCurrentTenantId,
  rlsCurrentUserId,
  rlsIsSuperAdmin,
  tenantIsolationPolicies,
} from './rls.helpers';
import { tenants } from './tenants.schema';
import { users } from './users.schema';

export const roles = pgTable(
  'roles',
  {
    ...baseAuditColumns(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    scope: roleScopeEnum('scope').default('TENANT').notNull(),
    code: varchar('code', { length: 64 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    isSystem: boolean('is_system').default(false).notNull(),
    isTenantWideDefault: boolean('is_tenant_wide_default').default(false).notNull(),
  },
  (t) => [
    uniqueIndex('uq_roles_system_code')
      .on(t.code)
      .where(sql`${t.tenantId} IS NULL`),
    uniqueIndex('uq_roles_tenant_code')
      .on(t.tenantId, t.code)
      .where(sql`${t.tenantId} IS NOT NULL`),
    index('idx_roles_tenant_scope').on(t.tenantId, t.scope),
    check(
      'chk_roles_system_vs_tenant',
      sql`(${t.isSystem} = true AND ${t.tenantId} IS NULL) OR (${t.isSystem} = false AND ${t.tenantId} IS NOT NULL AND ${t.scope} = 'TENANT')`,
    ),
    pgPolicy('roles_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR (${t.tenantId} IS NULL AND ${t.scope} = 'TENANT')
        OR ${t.tenantId} = ${rlsCurrentTenantId}
      )`,
    }),
    pgPolicy('roles_write_policy', {
      as: 'permissive',
      for: 'insert',
      to: 'public',
      withCheck: sql`(
        ${rlsIsSuperAdmin}
        OR (${t.tenantId} = ${rlsCurrentTenantId} AND ${t.isSystem} = false AND ${t.scope} = 'TENANT')
      )`,
    }),
    pgPolicy('roles_update_policy', {
      as: 'permissive',
      for: 'update',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR (${t.tenantId} = ${rlsCurrentTenantId} AND ${t.isSystem} = false)
      )`,
      withCheck: sql`(
        ${rlsIsSuperAdmin}
        OR (${t.tenantId} = ${rlsCurrentTenantId} AND ${t.isSystem} = false)
      )`,
    }),
    pgPolicy('roles_delete_policy', {
      as: 'permissive',
      for: 'delete',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR (${t.tenantId} = ${rlsCurrentTenantId} AND ${t.isSystem} = false)
      )`,
    }),
  ],
).enableRLS();

export const permissions = pgTable(
  'permissions',
  {
    ...baseAuditColumns(),
    module: varchar('module', { length: 64 }).notNull(),
    action: permissionActionEnum('action').notNull(),
    code: varchar('code', { length: 128 }).notNull(),
    description: text('description'),
  },
  (t) => [
    uniqueIndex('uq_permissions_code').on(t.code),
    uniqueIndex('uq_permissions_module_action').on(t.module, t.action),
    pgPolicy('permissions_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${rlsCurrentUserId} IS NOT NULL OR ${rlsCurrentTenantId} IS NOT NULL)`,
    }),
    pgPolicy('permissions_write_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: rlsIsSuperAdmin,
      withCheck: rlsIsSuperAdmin,
    }),
  ],
).enableRLS();

export const rolePermissions = pgTable(
  'role_permissions',
  {
    ...baseAuditColumns(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  },
  (t) => [
    uniqueIndex('uq_role_permissions_role_perm').on(t.roleId, t.permissionId),
    index('idx_role_permissions_tenant_role').on(t.tenantId, t.roleId),
    pgPolicy('role_permissions_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} IS NULL OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
    pgPolicy('role_permissions_insert_policy', {
      as: 'permissive',
      for: 'insert',
      to: 'public',
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
    pgPolicy('role_permissions_delete_policy', {
      as: 'permissive',
      for: 'delete',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
  ],
).enableRLS();

export const tenantMemberships = pgTable(
  'tenant_memberships',
  {
    ...tenantOwnedColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    status: membershipStatusEnum('status').default('ACTIVE').notNull(),
    hasAllBranchAccess: boolean('has_all_branch_access').default(false).notNull(),
    invitedBy: uuid('invited_by').references(() => users.id, { onDelete: 'set null' }),
    invitedAt: timestamp('invited_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true }),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'fk_tenant_memberships_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_tenant_memberships_tenant_user').on(t.tenantId, t.userId),
    unique('uq_tenant_memberships_tenant_id_id').on(t.tenantId, t.id),
    unique('uq_tenant_memberships_tenant_user_id').on(t.tenantId, t.userId),
    index('idx_tenant_memberships_user_status').on(t.userId, t.status),
    index('idx_tenant_memberships_tenant_role').on(t.tenantId, t.roleId),
    pgPolicy('tenant_memberships_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR ${t.tenantId} = ${rlsCurrentTenantId}
        OR (${rlsCurrentTenantId} IS NULL AND ${t.userId} = ${rlsCurrentUserId})
      )`,
    }),
    pgPolicy('tenant_memberships_insert_policy', {
      as: 'permissive',
      for: 'insert',
      to: 'public',
      withCheck: sql`(
        ${rlsIsSuperAdmin}
        OR ${t.tenantId} = ${rlsCurrentTenantId}
        OR (${rlsCurrentTenantId} IS NULL AND ${t.userId} = ${rlsCurrentUserId})
      )`,
    }),
    pgPolicy('tenant_memberships_update_policy', {
      as: 'permissive',
      for: 'update',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
    pgPolicy('tenant_memberships_delete_policy', {
      as: 'permissive',
      for: 'delete',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.tenantId} = ${rlsCurrentTenantId})`,
    }),
  ],
).enableRLS();

export const userBranchAccess = pgTable(
  'user_branch_access',
  {
    ...tenantOwnedColumns(),
    membershipId: uuid('membership_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id').notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
    grantedBy: uuid('granted_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    foreignKey({
      name: 'fk_uba_tenant_membership',
      columns: [t.tenantId, t.membershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_uba_tenant_user_membership',
      columns: [t.tenantId, t.userId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.userId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_uba_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_uba_tenant_membership_branch').on(t.tenantId, t.membershipId, t.branchId),
    uniqueIndex('uq_uba_default_branch_per_membership')
      .on(t.tenantId, t.membershipId)
      .where(sql`${t.isDefault} = true`),
    index('idx_uba_tenant_user_branch').on(t.tenantId, t.userId, t.branchId),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();
