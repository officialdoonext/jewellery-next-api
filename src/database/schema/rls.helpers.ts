import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { pgPolicy } from 'drizzle-orm/pg-core';

export const rlsIsSuperAdmin = sql`NULLIF(current_setting('app.is_super_admin', true), '') = 'true'`;
export const rlsCurrentTenantId = sql`NULLIF(current_setting('app.current_tenant_id', true), '')::uuid`;
export const rlsCurrentUserId = sql`NULLIF(current_setting('app.current_user_id', true), '')::uuid`;
export const rlsHasAllBranchAccess = sql`NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'`;

export function rlsTenantScopeExpr(tenantIdCol: AnyPgColumn) {
  return sql`(${rlsIsSuperAdmin} OR ${tenantIdCol} = ${rlsCurrentTenantId})`;
}

/**
 * Generates standard permissive tenant isolation RLS policy for tenant-owned tables.
 */
export function tenantIsolationPolicies(tenantIdCol: AnyPgColumn) {
  const scopeExpr = rlsTenantScopeExpr(tenantIdCol);
  return [
    pgPolicy('tenant_isolation_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: scopeExpr,
      withCheck: scopeExpr,
    }),
  ];
}

/**
 * Generates branch-aware tenant isolation RLS policy for branch-scoped tables.
 * Branch-restricted users can only access rows belonging to branches granted in user_branch_access.
 */
export function branchScopedIsolationPolicies(tenantIdCol: AnyPgColumn, branchIdCol: AnyPgColumn) {
  const scopeExpr = sql`(
    ${rlsIsSuperAdmin}
    OR (
      ${tenantIdCol} = ${rlsCurrentTenantId}
      AND (
        ${rlsHasAllBranchAccess}
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = ${tenantIdCol}
            AND uba.branch_id = ${branchIdCol}
            AND uba.user_id = ${rlsCurrentUserId}
        )
      )
    )
  )`;

  return [
    pgPolicy('branch_scoped_isolation_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: scopeExpr,
      withCheck: scopeExpr,
    }),
  ];
}
