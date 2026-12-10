import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, gte, isNull, lte } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import {
  platformAdmins,
  platformUsageSnapshots,
  supportAccessGrants,
  supportTicketMessages,
  supportTickets,
} from '../../database/schema/admin.schema';
import { auditLogs, loginHistory, userSessions } from '../../database/schema/auth.schema';
import { roles } from '../../database/schema/rbac.schema';
import { users } from '../../database/schema/users.schema';

@Injectable()
export class AdminOperationsRepository {
  constructor(private readonly database: DatabaseService) {}

  async getPlatformUsageSnapshots(adminUserId: string, days = 30) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      return tx
        .select()
        .from(platformUsageSnapshots)
        .where(isNull(platformUsageSnapshots.tenantId))
        .orderBy(desc(platformUsageSnapshots.snapshotDate))
        .limit(days);
    });
  }

  async listTenantUsageSnapshots(adminUserId: string, page: number, limit: number) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [totalRow] = await tx
        .select({ total: count() })
        .from(platformUsageSnapshots)
        .where(eq(platformUsageSnapshots.snapshotDate, new Date().toISOString().slice(0, 10)));

      const items = await tx
        .select()
        .from(platformUsageSnapshots)
        .orderBy(desc(platformUsageSnapshots.snapshotDate))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? items.length) };
    });
  }

  async listSupportTickets(
    adminUserId: string,
    page: number,
    limit: number,
    status?: 'OPEN' | 'IN_PROGRESS' | 'WAITING_ON_TENANT' | 'RESOLVED' | 'CLOSED',
    priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const conditions = [];
      if (status) conditions.push(eq(supportTickets.status, status));
      if (priority) conditions.push(eq(supportTickets.priority, priority));
      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [totalRow] = await tx
        .select({ total: count() })
        .from(supportTickets)
        .where(whereClause);

      const items = await tx
        .select()
        .from(supportTickets)
        .where(whereClause)
        .orderBy(desc(supportTickets.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async findSupportTicketWithMessages(adminUserId: string, ticketId: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [ticket] = await tx
        .select()
        .from(supportTickets)
        .where(eq(supportTickets.id, ticketId))
        .limit(1);
      if (!ticket) {
        return null;
      }

      const messages = await tx
        .select()
        .from(supportTicketMessages)
        .where(eq(supportTicketMessages.ticketId, ticketId))
        .orderBy(desc(supportTicketMessages.createdAt));

      return { ticket, messages };
    });
  }

  async listPlatformAdmins(adminUserId: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      return tx
        .select({
          adminId: platformAdmins.id,
          userId: users.id,
          email: users.email,
          fullName: users.fullName,
          status: platformAdmins.status,
          requireMfa: platformAdmins.requireMfa,
          customPermissions: platformAdmins.customPermissions,
          roleCode: roles.code,
          roleName: roles.name,
          lastLoginAt: users.lastLoginAt,
          createdAt: platformAdmins.createdAt,
        })
        .from(platformAdmins)
        .innerJoin(users, eq(users.id, platformAdmins.userId))
        .innerJoin(roles, eq(roles.id, platformAdmins.roleId))
        .orderBy(desc(platformAdmins.createdAt));
    });
  }

  async listAuditLogs(
    adminUserId: string,
    query: {
      page: number;
      limit: number;
      tenantId?: string;
      actorUserId?: string;
      action?: string;
      from?: Date;
      to?: Date;
    },
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const conditions = [];
      if (query.tenantId) conditions.push(eq(auditLogs.tenantId, query.tenantId));
      if (query.actorUserId) conditions.push(eq(auditLogs.actorUserId, query.actorUserId));
      if (query.action) conditions.push(eq(auditLogs.action, query.action));
      if (query.from) conditions.push(gte(auditLogs.createdAt, query.from));
      if (query.to) conditions.push(lte(auditLogs.createdAt, query.to));
      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [totalRow] = await tx.select({ total: count() }).from(auditLogs).where(whereClause);
      const items = await tx
        .select()
        .from(auditLogs)
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async listFailedLogins(adminUserId: string, page: number, limit: number) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const whereClause = eq(loginHistory.eventType, 'LOGIN_FAILED');
      const [totalRow] = await tx.select({ total: count() }).from(loginHistory).where(whereClause);

      const items = await tx
        .select({
          id: loginHistory.id,
          userId: loginHistory.userId,
          email: loginHistory.email,
          tenantId: loginHistory.tenantId,
          ipAddress: loginHistory.ipAddress,
          userAgent: loginHistory.userAgent,
          failureReason: loginHistory.failureReason,
          createdAt: loginHistory.createdAt,
        })
        .from(loginHistory)
        .where(whereClause)
        .orderBy(desc(loginHistory.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async listActiveSessions(adminUserId: string, page: number, limit: number) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const whereClause = eq(userSessions.isRevoked, false);
      const [totalRow] = await tx.select({ total: count() }).from(userSessions).where(whereClause);

      const items = await tx
        .select({
          id: userSessions.id,
          userId: userSessions.userId,
          email: users.email,
          isPlatformAdmin: users.isPlatformAdmin,
          aalLevel: userSessions.aalLevel,
          ipAddress: userSessions.ipAddress,
          expiresAt: userSessions.expiresAt,
          lastSeenAt: userSessions.lastSeenAt,
        })
        .from(userSessions)
        .innerJoin(users, eq(users.id, userSessions.userId))
        .where(whereClause)
        .orderBy(desc(userSessions.lastSeenAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async listActiveSupportGrants(adminUserId: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      return tx
        .select()
        .from(supportAccessGrants)
        .where(eq(supportAccessGrants.isActive, true))
        .orderBy(desc(supportAccessGrants.createdAt))
        .limit(100);
    });
  }
}
