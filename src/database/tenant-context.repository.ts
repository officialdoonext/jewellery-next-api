import { ForbiddenException, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import type { VerifiedTenantAccess } from './drizzle.types';
import { branches } from './schema/branches.schema';
import { roles, tenantMemberships, userBranchAccess } from './schema/rbac.schema';
import { tenants } from './schema/tenants.schema';
import { users } from './schema/users.schema';

/**
 * Server-side authorization resolver for multi-tenant and multi-branch access.
 * Never trusts client-supplied tenant_id, role_id, or branch_id without verifying
 * persisted membership and branch grants in PostgreSQL.
 */
@Injectable()
export class TenantContextRepository {
  constructor(private readonly database: DatabaseService) {}

  async resolveVerifiedTenantAccess(
    userId: string,
    requestedTenantId?: string,
    requestedBranchId?: string,
  ): Promise<VerifiedTenantAccess> {
    // Step 1: Resolve active user and membership within bootstrap context (scoped to userId)
    const membership = await this.database.withAuthBootstrapContext(userId, async (tx) => {
      const [user] = await tx
        .select({ id: users.id, status: users.status })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (!user || user.status !== 'ACTIVE') {
        throw new ForbiddenException('User account is not active');
      }

      const conditions = [
        eq(tenantMemberships.userId, userId),
        eq(tenantMemberships.status, 'ACTIVE'),
      ];
      if (requestedTenantId) {
        conditions.push(eq(tenantMemberships.tenantId, requestedTenantId));
      }

      const rows = await tx
        .select({
          membershipId: tenantMemberships.id,
          tenantId: tenantMemberships.tenantId,
          roleId: tenantMemberships.roleId,
          hasAllBranchAccess: tenantMemberships.hasAllBranchAccess,
          roleCode: roles.code,
          isTenantWideDefault: roles.isTenantWideDefault,
          tenantStatus: tenants.status,
        })
        .from(tenantMemberships)
        .innerJoin(roles, eq(roles.id, tenantMemberships.roleId))
        .innerJoin(tenants, eq(tenants.id, tenantMemberships.tenantId))
        .where(and(...conditions))
        .limit(2);

      if (rows.length === 0) {
        throw new ForbiddenException('No active tenant membership found for requested tenant');
      }

      if (!requestedTenantId && rows.length > 1) {
        throw new ForbiddenException(
          'Multiple active tenant memberships exist; specify active tenant context',
        );
      }

      return rows[0]!;
    });

    if (membership.tenantStatus === 'SUSPENDED' || membership.tenantStatus === 'CANCELLED') {
      throw new ForbiddenException('Tenant organization is currently suspended or cancelled');
    }

    const hasAllBranchAccess = membership.hasAllBranchAccess || membership.isTenantWideDefault;

    // Step 2: Inside verified tenant RLS context, verify authorized branches
    return this.database.withTenantContext(
      {
        tenantId: membership.tenantId,
        userId,
        hasAllBranchAccess,
      },
      async (tx) => {
        let authorizedBranchIds: string[];

        if (hasAllBranchAccess) {
          const tenantBranches = await tx
            .select({ id: branches.id })
            .from(branches)
            .where(and(eq(branches.tenantId, membership.tenantId), eq(branches.isActive, true)));
          authorizedBranchIds = tenantBranches.map((b) => b.id);
        } else {
          const grants = await tx
            .select({ branchId: userBranchAccess.branchId })
            .from(userBranchAccess)
            .innerJoin(
              branches,
              and(
                eq(branches.tenantId, userBranchAccess.tenantId),
                eq(branches.id, userBranchAccess.branchId),
                eq(branches.isActive, true),
              ),
            )
            .where(
              and(
                eq(userBranchAccess.tenantId, membership.tenantId),
                eq(userBranchAccess.membershipId, membership.membershipId),
                eq(userBranchAccess.userId, userId),
              ),
            );
          authorizedBranchIds = grants.map((g) => g.branchId);
        }

        if (requestedBranchId && !authorizedBranchIds.includes(requestedBranchId)) {
          throw new ForbiddenException('Access to the requested branch is not authorized');
        }

        return {
          userId,
          tenantId: membership.tenantId,
          tenantStatus: membership.tenantStatus,
          membershipId: membership.membershipId,
          roleId: membership.roleId,
          roleCode: membership.roleCode,
          hasAllBranchAccess,
          authorizedBranchIds,
          activeBranchId: requestedBranchId ?? authorizedBranchIds[0],
        };
      },
    );
  }
}
