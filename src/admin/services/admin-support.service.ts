import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { DatabaseService } from '../../database/database.service';
import {
  supportAccessGrants,
  supportTicketMessages,
  supportTickets,
} from '../../database/schema/admin.schema';
import type {
  AddTicketMessageDto,
  CreateSupportAccessGrantDto,
  CreateSupportTicketDto,
  UpdateSupportTicketDto,
} from '../dto/admin.dto';
import { AdminOperationsRepository } from '../repositories/admin-operations.repository';

@Injectable()
export class AdminSupportService {
  constructor(
    private readonly operationsRepository: AdminOperationsRepository,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async listTickets(
    adminUserId: string,
    page: number,
    limit: number,
    status?: 'OPEN' | 'IN_PROGRESS' | 'WAITING_ON_TENANT' | 'RESOLVED' | 'CLOSED',
    priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
  ) {
    const { items, total } = await this.operationsRepository.listSupportTickets(
      adminUserId,
      page,
      limit,
      status,
      priority,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createTicket(adminUserId: string, dto: CreateSupportTicketDto, requestId?: string) {
    const ticketNumber = `TKT-${Date.now()}-${randomUUID().slice(0, 4).toUpperCase()}`;

    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [ticket] = await tx
        .insert(supportTickets)
        .values({
          ticketNumber,
          tenantId: dto.tenantId ?? null,
          createdByUserId: adminUserId,
          category: dto.category,
          priority: dto.priority,
          status: 'OPEN',
          subject: dto.subject,
          description: dto.description,
        })
        .returning();

      await this.auditLogs.record(
        {
          tenantId: dto.tenantId ?? null,
          actorUserId: adminUserId,
          action: 'ADMIN_SUPPORT_TICKET_CREATED',
          resourceType: 'support_ticket',
          resourceId: ticket!.id,
          requestId,
          metadata: { ticketNumber, category: dto.category, priority: dto.priority },
        },
        tx,
      );

      return ticket!;
    });
  }

  async getTicketDetails(adminUserId: string, ticketId: string) {
    const details = await this.operationsRepository.findSupportTicketWithMessages(
      adminUserId,
      ticketId,
    );
    if (!details) {
      throw new NotFoundException('Support ticket not found');
    }
    return details;
  }

  async updateTicket(
    adminUserId: string,
    ticketId: string,
    dto: UpdateSupportTicketDto,
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const patch: Record<string, unknown> = { ...dto };
      if (dto.status === 'RESOLVED') patch.resolvedAt = new Date();
      if (dto.status === 'CLOSED') patch.closedAt = new Date();

      const [updated] = await tx
        .update(supportTickets)
        .set(patch)
        .where(eq(supportTickets.id, ticketId))
        .returning();

      if (!updated) {
        throw new NotFoundException('Support ticket not found');
      }

      await this.auditLogs.record(
        {
          tenantId: updated.tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_SUPPORT_TICKET_UPDATED',
          resourceType: 'support_ticket',
          resourceId: ticketId,
          requestId,
          metadata: dto as unknown as Record<string, unknown>,
        },
        tx,
      );

      return updated;
    });
  }

  async addTicketMessage(
    adminUserId: string,
    ticketId: string,
    dto: AddTicketMessageDto,
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [ticket] = await tx
        .select({ id: supportTickets.id, tenantId: supportTickets.tenantId })
        .from(supportTickets)
        .where(eq(supportTickets.id, ticketId))
        .limit(1);

      if (!ticket) {
        throw new NotFoundException('Support ticket not found');
      }

      const [msg] = await tx
        .insert(supportTicketMessages)
        .values({
          ticketId,
          senderUserId: adminUserId,
          isInternalNote: dto.isInternalNote,
          message: dto.message,
          attachments: dto.attachments,
        })
        .returning();

      await this.auditLogs.record(
        {
          tenantId: ticket.tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_SUPPORT_MESSAGE_ADDED',
          resourceType: 'support_ticket',
          resourceId: ticketId,
          requestId,
          metadata: { isInternalNote: dto.isInternalNote },
        },
        tx,
      );

      return msg!;
    });
  }

  async grantExceptionalSupportAccess(
    adminUserId: string,
    dto: CreateSupportAccessGrantDto,
    requestId?: string,
  ) {
    const expiresAt = new Date(Date.now() + dto.durationMinutes * 60 * 1000);

    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [grant] = await tx
        .insert(supportAccessGrants)
        .values({
          tenantId: dto.tenantId,
          adminUserId,
          ticketId: dto.ticketId ?? null,
          reason: dto.reason,
          grantedByUserId: adminUserId,
          expiresAt,
          isActive: true,
        })
        .returning();

      await this.auditLogs.record(
        {
          tenantId: dto.tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_EXCEPTIONAL_SUPPORT_ACCESS_GRANTED',
          resourceType: 'support_access_grant',
          resourceId: grant!.id,
          requestId,
          metadata: {
            reason: dto.reason,
            expiresAt: expiresAt.toISOString(),
            ticketId: dto.ticketId ?? null,
          },
        },
        tx,
      );

      return grant!;
    });
  }

  async revokeSupportAccessGrant(adminUserId: string, grantId: string, requestId?: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [revoked] = await tx
        .update(supportAccessGrants)
        .set({ isActive: false, revokedAt: new Date() })
        .where(eq(supportAccessGrants.id, grantId))
        .returning();

      if (!revoked) {
        throw new NotFoundException('Support access grant not found');
      }

      await this.auditLogs.record(
        {
          tenantId: revoked.tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_SUPPORT_ACCESS_REVOKED',
          resourceType: 'support_access_grant',
          resourceId: grantId,
          requestId,
        },
        tx,
      );

      return revoked;
    });
  }
}
