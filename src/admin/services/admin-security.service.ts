import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { DatabaseService } from '../../database/database.service';
import { platformAdmins } from '../../database/schema/admin.schema';
import { userSessions } from '../../database/schema/auth.schema';
import { roles } from '../../database/schema/rbac.schema';
import { users } from '../../database/schema/users.schema';
import type {
  AdminAuditLogsQueryDto,
  CreatePlatformAdminDto,
  UpdatePlatformAdminPermissionsDto,
  UpdatePlatformAdminStatusDto,
} from '../dto/admin.dto';
import { AdminOperationsRepository } from '../repositories/admin-operations.repository';

@Injectable()
export class AdminSecurityService {
  constructor(
    private readonly operationsRepository: AdminOperationsRepository,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async listPlatformUsers(adminUserId: string) {
    return this.operationsRepository.listPlatformAdmins(adminUserId);
  }

  async createPlatformAdmin(adminUserId: string, dto: CreatePlatformAdminDto, requestId?: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [superAdminRole] = await tx
        .select()
        .from(roles)
        .where(and(eq(roles.code, 'SUPER_ADMIN'), eq(roles.scope, 'PLATFORM')))
        .limit(1);

      if (!superAdminRole) {
        throw new BadRequestException('SUPER_ADMIN platform role is not seeded');
      }

      const [targetUser] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, dto.userId))
        .limit(1);

      if (!targetUser) {
        throw new NotFoundException('Target user not found');
      }

      await tx.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, dto.userId));

      const [assignment] = await tx
        .insert(platformAdmins)
        .values({
          userId: dto.userId,
          roleId: superAdminRole.id,
          status: 'ACTIVE',
          requireMfa: dto.requireMfa,
          customPermissions: dto.customPermissions,
          grantedBy: adminUserId,
        })
        .onConflictDoUpdate({
          target: platformAdmins.userId,
          set: {
            status: 'ACTIVE',
            requireMfa: dto.requireMfa,
            customPermissions: dto.customPermissions,
            suspendedAt: null,
          },
        })
        .returning();

      await this.auditLogs.record(
        {
          actorUserId: adminUserId,
          action: 'ADMIN_PLATFORM_USER_GRANTED',
          resourceType: 'platform_admin',
          resourceId: assignment!.id,
          requestId,
          metadata: { targetUserId: dto.userId, requireMfa: dto.requireMfa },
        },
        tx,
      );

      return assignment!;
    });
  }

  async updatePlatformAdminPermissions(
    adminUserId: string,
    targetUserId: string,
    dto: UpdatePlatformAdminPermissionsDto,
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [updated] = await tx
        .update(platformAdmins)
        .set({
          customPermissions: dto.customPermissions,
          ...(dto.requireMfa !== undefined ? { requireMfa: dto.requireMfa } : {}),
        })
        .where(eq(platformAdmins.userId, targetUserId))
        .returning();

      if (!updated) {
        throw new NotFoundException('Platform administrator not found');
      }

      await this.auditLogs.record(
        {
          actorUserId: adminUserId,
          action: 'ADMIN_PERMISSION_CHANGED',
          resourceType: 'platform_admin',
          resourceId: updated.id,
          requestId,
          metadata: { targetUserId, customPermissions: dto.customPermissions },
        },
        tx,
      );

      return updated;
    });
  }

  async updatePlatformAdminStatus(
    adminUserId: string,
    targetUserId: string,
    dto: UpdatePlatformAdminStatusDto,
    requestId?: string,
  ) {
    if (targetUserId === adminUserId && dto.status === 'SUSPENDED') {
      throw new BadRequestException('Cannot suspend your own platform administrator account');
    }

    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [updated] = await tx
        .update(platformAdmins)
        .set({
          status: dto.status,
          suspendedAt: dto.status === 'SUSPENDED' ? new Date() : null,
        })
        .where(eq(platformAdmins.userId, targetUserId))
        .returning();

      if (!updated) {
        throw new NotFoundException('Platform administrator not found');
      }

      if (dto.status === 'SUSPENDED') {
        await tx
          .update(userSessions)
          .set({ isRevoked: true, revokedAt: new Date() })
          .where(and(eq(userSessions.userId, targetUserId), eq(userSessions.isRevoked, false)));
      }

      await this.auditLogs.record(
        {
          actorUserId: adminUserId,
          action: 'ADMIN_PLATFORM_USER_STATUS_CHANGED',
          resourceType: 'platform_admin',
          resourceId: updated.id,
          requestId,
          metadata: { targetUserId, status: dto.status },
        },
        tx,
      );

      return updated;
    });
  }

  async listAuditLogs(adminUserId: string, query: AdminAuditLogsQueryDto) {
    const { items, total } = await this.operationsRepository.listAuditLogs(adminUserId, query);
    return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
  }

  async listFailedLogins(adminUserId: string, page: number, limit: number) {
    const { items, total } = await this.operationsRepository.listFailedLogins(
      adminUserId,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async listActiveSessions(adminUserId: string, page: number, limit: number) {
    const { items, total } = await this.operationsRepository.listActiveSessions(
      adminUserId,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async revokeSessionByAdmin(adminUserId: string, sessionId: string, requestId?: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [revoked] = await tx
        .update(userSessions)
        .set({ isRevoked: true, revokedAt: new Date() })
        .where(eq(userSessions.id, sessionId))
        .returning();

      if (!revoked) {
        throw new NotFoundException('Session not found');
      }

      await this.auditLogs.record(
        {
          actorUserId: adminUserId,
          action: 'ADMIN_SESSION_REVOKED',
          resourceType: 'session',
          resourceId: sessionId,
          requestId,
          metadata: { targetUserId: revoked.userId },
        },
        tx,
      );

      return revoked;
    });
  }
}
