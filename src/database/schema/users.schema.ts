import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  pgPolicy,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { baseAuditColumns } from './base.columns';
import { userStatusEnum } from './enums';
import { rlsCurrentTenantId, rlsCurrentUserId, rlsIsSuperAdmin } from './rls.helpers';

export const users = pgTable(
  'users',
  {
    ...baseAuditColumns(),
    authProviderId: uuid('auth_provider_id').notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    mobileNumber: varchar('mobile_number', { length: 32 }),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    avatarKey: varchar('avatar_key', { length: 512 }),
    status: userStatusEnum('status').default('ACTIVE').notNull(),
    isPlatformAdmin: boolean('is_platform_admin').default(false).notNull(),
    mfaEnabled: boolean('mfa_enabled').default(false).notNull(),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('uq_users_auth_provider_id').on(t.authProviderId),
    uniqueIndex('uq_users_email').on(t.email),
    index('idx_users_status').on(t.status),
    index('idx_users_platform_admin').on(t.isPlatformAdmin),
    pgPolicy('users_select_policy', {
      as: 'permissive',
      for: 'select',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR ${t.id} = ${rlsCurrentUserId}
        OR ${t.authProviderId} = NULLIF(current_setting('app.current_auth_provider_id', true), '')::uuid
        OR EXISTS (
          SELECT 1 FROM tenant_memberships m
          WHERE m.user_id = ${t.id}
            AND m.tenant_id = ${rlsCurrentTenantId}
        )
      )`,
    }),
    pgPolicy('users_insert_policy', {
      as: 'permissive',
      for: 'insert',
      to: 'public',
      withCheck: sql`(${rlsIsSuperAdmin} OR ${rlsCurrentUserId} IS NOT NULL)`,
    }),
    pgPolicy('users_update_policy', {
      as: 'permissive',
      for: 'update',
      to: 'public',
      using: sql`(${rlsIsSuperAdmin} OR ${t.id} = ${rlsCurrentUserId})`,
      withCheck: sql`(${rlsIsSuperAdmin} OR ${t.id} = ${rlsCurrentUserId})`,
    }),
    pgPolicy('users_delete_policy', {
      as: 'permissive',
      for: 'delete',
      to: 'public',
      using: rlsIsSuperAdmin,
    }),
  ],
).enableRLS();
