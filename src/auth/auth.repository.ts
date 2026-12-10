import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { platformAdmins } from '../database/schema/admin.schema';
import { loginHistory, userSessions } from '../database/schema/auth.schema';
import {
  permissions,
  rolePermissions,
  roles,
  tenantMemberships,
  userBranchAccess,
} from '../database/schema/rbac.schema';
import { tenants } from '../database/schema/tenants.schema';
import { users } from '../database/schema/users.schema';

@Injectable()
export class AuthRepository {
  constructor(private readonly database: DatabaseService) {}

  async findUserByAuthProviderId(authProviderId: string) {
    return this.database.withIdentityLookupContext(authProviderId, async (tx) => {
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.authProviderId, authProviderId))
        .limit(1);
      return user ?? null;
    });
  }

  async createLocalUser(input: {
    authProviderId: string;
    email: string;
    fullName: string;
    mobileNumber?: string;
    status: 'INVITED' | 'ACTIVE' | 'SUSPENDED';
  }) {
    const newUserId = randomUUID();
    return this.database.withAuthBootstrapContext(newUserId, async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          id: newUserId,
          authProviderId: input.authProviderId,
          email: input.email.toLowerCase(),
          fullName: input.fullName,
          mobileNumber: input.mobileNumber ?? null,
          status: input.status,
          isPlatformAdmin: false,
          mfaEnabled: false,
        })
        .onConflictDoUpdate({
          target: users.authProviderId,
          set: {
            fullName: input.fullName,
            mobileNumber: input.mobileNumber ?? null,
          },
        })
        .returning();

      return created!;
    });
  }

  async markUserActive(userId: string) {
    return this.database.withAuthBootstrapContext(userId, async (tx) => {
      const [updated] = await tx
        .update(users)
        .set({ status: 'ACTIVE' })
        .where(eq(users.id, userId))
        .returning();
      return updated ?? null;
    });
  }

  async updateProfile(
    userId: string,
    patch: { fullName?: string; mobileNumber?: string | null; avatarKey?: string | null },
  ) {
    return this.database.withAuthBootstrapContext(userId, async (tx) => {
      const [updated] = await tx.update(users).set(patch).where(eq(users.id, userId)).returning();
      return updated ?? null;
    });
  }

  async markMfaEnabled(userId: string) {
    return this.database.withAuthBootstrapContext(userId, async (tx) => {
      await tx.update(users).set({ mfaEnabled: true }).where(eq(users.id, userId));
    });
  }

  async recordLoginSuccess(input: {
    userId: string;
    email: string;
    authSessionId: string;
    aalLevel: 'aal1' | 'aal2';
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<void> {
    await this.database.withAuthBootstrapContext(input.userId, async (tx) => {
      await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, input.userId));

      await tx
        .insert(userSessions)
        .values({
          userId: input.userId,
          authSessionId: input.authSessionId,
          aalLevel: input.aalLevel,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
          isRevoked: false,
          expiresAt: input.expiresAt,
          lastSeenAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [userSessions.userId, userSessions.authSessionId],
          set: {
            aalLevel: input.aalLevel,
            isRevoked: false,
            revokedAt: null,
            expiresAt: input.expiresAt,
            lastSeenAt: new Date(),
          },
        });

      await tx.insert(loginHistory).values({
        userId: input.userId,
        email: input.email.toLowerCase(),
        eventType: 'LOGIN_SUCCESS',
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      });
    });
  }

  async recordLoginEvent(input: {
    userId?: string | null;
    email: string;
    eventType:
      | 'REGISTER'
      | 'LOGIN_SUCCESS'
      | 'LOGIN_FAILED'
      | 'LOGOUT'
      | 'TOKEN_REFRESH'
      | 'MFA_ENROLLED'
      | 'MFA_VERIFIED'
      | 'PASSWORD_RESET_REQUESTED'
      | 'PASSWORD_RESET_COMPLETED'
      | 'SESSION_REVOKED';
    ipAddress?: string;
    userAgent?: string;
    failureReason?: string;
  }): Promise<void> {
    const runInsert = async () => {
      await this.database.db.insert(loginHistory).values({
        userId: input.userId ?? null,
        email: input.email.toLowerCase(),
        eventType: input.eventType,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        failureReason: input.failureReason ?? null,
      });
    };

    if (input.userId) {
      await this.database.withAuthBootstrapContext(input.userId, async (tx) => {
        await tx.insert(loginHistory).values({
          userId: input.userId,
          email: input.email.toLowerCase(),
          eventType: input.eventType,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
          failureReason: input.failureReason ?? null,
        });
      });
      return;
    }

    await runInsert();
  }

  async isSessionActive(userId: string, authSessionId: string): Promise<boolean> {
    return this.database.withAuthBootstrapContext(userId, async (tx) => {
      const [session] = await tx
        .select({
          isRevoked: userSessions.isRevoked,
          expiresAt: userSessions.expiresAt,
        })
        .from(userSessions)
        .where(and(eq(userSessions.userId, userId), eq(userSessions.authSessionId, authSessionId)))
        .limit(1);

      if (!session) {
        // Session not tracked in user_sessions (e.g. direct Supabase client login) is permitted unless revoked
        return true;
      }

      return !session.isRevoked && session.expiresAt.getTime() > Date.now();
    });
  }

  async listSessions(userId: string) {
    return this.database.withAuthBootstrapContext(userId, async (tx) => {
      return tx
        .select({
          id: userSessions.id,
          authSessionId: userSessions.authSessionId,
          aalLevel: userSessions.aalLevel,
          ipAddress: userSessions.ipAddress,
          userAgent: userSessions.userAgent,
          isRevoked: userSessions.isRevoked,
          revokedAt: userSessions.revokedAt,
          expiresAt: userSessions.expiresAt,
          lastSeenAt: userSessions.lastSeenAt,
          createdAt: userSessions.createdAt,
        })
        .from(userSessions)
        .where(eq(userSessions.userId, userId))
        .orderBy(desc(userSessions.lastSeenAt))
        .limit(50);
    });
  }

  async revokeSessionById(userId: string, sessionId: string): Promise<boolean> {
    return this.database.withAuthBootstrapContext(userId, async (tx) => {
      const updated = await tx
        .update(userSessions)
        .set({ isRevoked: true, revokedAt: new Date() })
        .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId)))
        .returning({ id: userSessions.id });
      return updated.length > 0;
    });
  }

  async revokeSessionByAuthSessionId(userId: string, authSessionId: string): Promise<void> {
    await this.database.withAuthBootstrapContext(userId, async (tx) => {
      await tx
        .update(userSessions)
        .set({ isRevoked: true, revokedAt: new Date() })
        .where(and(eq(userSessions.userId, userId), eq(userSessions.authSessionId, authSessionId)));
    });
  }

  async revokeAllSessions(userId: string): Promise<void> {
    await this.database.withAuthBootstrapContext(userId, async (tx) => {
      await tx
        .update(userSessions)
        .set({ isRevoked: true, revokedAt: new Date() })
        .where(and(eq(userSessions.userId, userId), eq(userSessions.isRevoked, false)));
    });
  }

  async listLoginHistory(userId: string, page: number, limit: number) {
    return this.database.withAuthBootstrapContext(userId, async (tx) => {
      return tx
        .select({
          id: loginHistory.id,
          email: loginHistory.email,
          eventType: loginHistory.eventType,
          ipAddress: loginHistory.ipAddress,
          userAgent: loginHistory.userAgent,
          failureReason: loginHistory.failureReason,
          createdAt: loginHistory.createdAt,
        })
        .from(loginHistory)
        .where(eq(loginHistory.userId, userId))
        .orderBy(desc(loginHistory.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);
    });
  }

  async getUserMembershipsSummary(userId: string) {
    return this.database.withAuthBootstrapContext(userId, async (tx) => {
      const memberships = await tx
        .select({
          membershipId: tenantMemberships.id,
          tenantId: tenantMemberships.tenantId,
          tenantCode: tenants.code,
          tenantName: tenants.tradeName,
          tenantStatus: tenants.status,
          roleId: roles.id,
          roleCode: roles.code,
          roleName: roles.name,
          hasAllBranchAccess: tenantMemberships.hasAllBranchAccess,
          isTenantWideDefault: roles.isTenantWideDefault,
          status: tenantMemberships.status,
        })
        .from(tenantMemberships)
        .innerJoin(tenants, eq(tenants.id, tenantMemberships.tenantId))
        .innerJoin(roles, eq(roles.id, tenantMemberships.roleId))
        .where(eq(tenantMemberships.userId, userId));

      return memberships;
    });
  }

  async getRolePermissionCodes(
    tenantId: string,
    userId: string,
    roleId: string,
  ): Promise<string[]> {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      const rows = await tx
        .select({ code: permissions.code })
        .from(rolePermissions)
        .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
        .where(eq(rolePermissions.roleId, roleId));
      return rows.map((r) => r.code);
    });
  }

  async getMembershipBranches(tenantId: string, userId: string, membershipId: string) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      return tx
        .select({ branchId: userBranchAccess.branchId, isDefault: userBranchAccess.isDefault })
        .from(userBranchAccess)
        .where(
          and(
            eq(userBranchAccess.tenantId, tenantId),
            eq(userBranchAccess.membershipId, membershipId),
          ),
        );
    });
  }

  async findActivePlatformAdmin(userId: string) {
    return this.database.withAuthBootstrapContext(userId, async (tx) => {
      const [assignment] = await tx
        .select({
          adminId: platformAdmins.id,
          userId: platformAdmins.userId,
          roleId: platformAdmins.roleId,
          status: platformAdmins.status,
          requireMfa: platformAdmins.requireMfa,
          customPermissions: platformAdmins.customPermissions,
          roleCode: roles.code,
          roleScope: roles.scope,
        })
        .from(platformAdmins)
        .innerJoin(roles, eq(roles.id, platformAdmins.roleId))
        .where(eq(platformAdmins.userId, userId))
        .limit(1);

      if (!assignment || assignment.status !== 'ACTIVE' || assignment.roleScope !== 'PLATFORM') {
        return null;
      }

      const rolePerms = await tx
        .select({ code: permissions.code })
        .from(rolePermissions)
        .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
        .where(eq(rolePermissions.roleId, assignment.roleId));

      const merged = Array.from(
        new Set([...rolePerms.map((p) => p.code), ...assignment.customPermissions]),
      );

      return {
        adminId: assignment.adminId,
        userId: assignment.userId,
        roleId: assignment.roleId,
        roleCode: assignment.roleCode,
        requireMfa: assignment.requireMfa,
        permissions: merged,
      };
    });
  }
}
