import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import type { DrizzleTransaction } from '../database/drizzle.types';
import { employeeInvitations, userSessions } from '../database/schema/auth.schema';
import { branches } from '../database/schema/branches.schema';
import { roles, tenantMemberships, userBranchAccess } from '../database/schema/rbac.schema';
import { users } from '../database/schema/users.schema';

@Injectable()
export class UsersRepository {
  constructor(private readonly database: DatabaseService) {}

  async findRoleForTenantAssignment(tx: DrizzleTransaction, tenantId: string, roleId: string) {
    const [role] = await tx.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!role) {
      return null;
    }
    if (role.scope !== 'TENANT') {
      return null;
    }
    if (role.tenantId !== null && role.tenantId !== tenantId) {
      return null;
    }
    return role;
  }

  async verifyBranchesBelongToTenant(
    tx: DrizzleTransaction,
    tenantId: string,
    branchIds: string[],
  ): Promise<boolean> {
    if (branchIds.length === 0) {
      return true;
    }
    const uniqueIds = Array.from(new Set(branchIds));
    const found = await tx
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), inArray(branches.id, uniqueIds)));
    return found.length === uniqueIds.length;
  }

  async findInvitationByTokenHash(userId: string, tokenHash: string) {
    return this.database.withAuthBootstrapContext(
      userId,
      async (tx) => {
        const [invitation] = await tx
          .select()
          .from(employeeInvitations)
          .where(eq(employeeInvitations.tokenHash, tokenHash))
          .limit(1);
        return invitation ?? null;
      },
      tokenHash,
    );
  }

  async listInvitations(tenantId: string, userId: string, page: number, limit: number) {
    return this.database.withTenantContext(
      { tenantId, userId, hasAllBranchAccess: true },
      async (tx) => {
        const [totalRow] = await tx
          .select({ total: count() })
          .from(employeeInvitations)
          .where(eq(employeeInvitations.tenantId, tenantId));

        const items = await tx
          .select({
            id: employeeInvitations.id,
            email: employeeInvitations.email,
            fullName: employeeInvitations.fullName,
            roleId: employeeInvitations.roleId,
            hasAllBranchAccess: employeeInvitations.hasAllBranchAccess,
            branchIds: employeeInvitations.branchIds,
            status: employeeInvitations.status,
            expiresAt: employeeInvitations.expiresAt,
            acceptedAt: employeeInvitations.acceptedAt,
            revokedAt: employeeInvitations.revokedAt,
            createdAt: employeeInvitations.createdAt,
          })
          .from(employeeInvitations)
          .where(eq(employeeInvitations.tenantId, tenantId))
          .orderBy(desc(employeeInvitations.createdAt))
          .limit(limit)
          .offset((page - 1) * limit);

        return { items, total: Number(totalRow?.total ?? 0) };
      },
    );
  }

  async listTenantUsers(tenantId: string, userId: string, page: number, limit: number) {
    return this.database.withTenantContext(
      { tenantId, userId, hasAllBranchAccess: true },
      async (tx) => {
        const [totalRow] = await tx
          .select({ total: count() })
          .from(tenantMemberships)
          .where(eq(tenantMemberships.tenantId, tenantId));

        const members = await tx
          .select({
            membershipId: tenantMemberships.id,
            userId: users.id,
            email: users.email,
            fullName: users.fullName,
            mobileNumber: users.mobileNumber,
            userStatus: users.status,
            membershipStatus: tenantMemberships.status,
            roleId: roles.id,
            roleCode: roles.code,
            roleName: roles.name,
            hasAllBranchAccess: tenantMemberships.hasAllBranchAccess,
            joinedAt: tenantMemberships.joinedAt,
            createdAt: tenantMemberships.createdAt,
          })
          .from(tenantMemberships)
          .innerJoin(users, eq(users.id, tenantMemberships.userId))
          .innerJoin(roles, eq(roles.id, tenantMemberships.roleId))
          .where(eq(tenantMemberships.tenantId, tenantId))
          .orderBy(desc(tenantMemberships.createdAt))
          .limit(limit)
          .offset((page - 1) * limit);

        if (members.length === 0) {
          return { items: [], total: 0 };
        }

        const membershipIds = members.map((m) => m.membershipId);
        const branchRows = await tx
          .select({
            membershipId: userBranchAccess.membershipId,
            branchId: branches.id,
            branchCode: branches.code,
            branchName: branches.name,
            isDefault: userBranchAccess.isDefault,
          })
          .from(userBranchAccess)
          .innerJoin(
            branches,
            and(
              eq(branches.tenantId, userBranchAccess.tenantId),
              eq(branches.id, userBranchAccess.branchId),
            ),
          )
          .where(
            and(
              eq(userBranchAccess.tenantId, tenantId),
              inArray(userBranchAccess.membershipId, membershipIds),
            ),
          );

        const items = members.map((m) => ({
          ...m,
          branches: branchRows.filter((b) => b.membershipId === m.membershipId),
        }));

        return { items, total: Number(totalRow?.total ?? 0) };
      },
    );
  }

  async revokeUserSessionsInTx(tx: DrizzleTransaction, userId: string): Promise<void> {
    await tx
      .update(userSessions)
      .set({ isRevoked: true, revokedAt: new Date() })
      .where(and(eq(userSessions.userId, userId), eq(userSessions.isRevoked, false)));
  }
}
