import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../auth/auth.types';
import { buildPaginationMeta } from '../common/dto/pagination.dto';
import { DatabaseService } from '../database/database.service';
import { branches } from '../database/schema/branches.schema';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { BranchesRepository } from './branches.repository';
import type { CreateBranchDto, UpdateBranchDto } from './dto/branches.dto';

@Injectable()
export class BranchesService {
  constructor(
    private readonly branchesRepository: BranchesRepository,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async createBranch(ctx: TenantRequestContext, dto: CreateBranchDto, requestId?: string) {
    try {
      return await this.database.withTenantContext(
        {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          hasAllBranchAccess: ctx.hasAllBranchAccess,
        },
        async (tx) => {
          await this.subscriptionsService.assertSubscriptionActiveAndBranchQuota(
            ctx.tenantId,
            ctx.userId,
            tx,
          );

          if (dto.managerUserId) {
            const validManager = await this.branchesRepository.verifyTenantMemberExists(
              tx,
              ctx.tenantId,
              dto.managerUserId,
            );
            if (!validManager) {
              throw new BadRequestException(
                'Assigned branch manager must be an active member of this tenant',
              );
            }
          }

          const [created] = await tx
            .insert(branches)
            .values({
              tenantId: ctx.tenantId,
              code: dto.code,
              name: dto.name,
              branchType: dto.branchType,
              addressLine1: dto.addressLine1,
              addressLine2: dto.addressLine2 ?? null,
              city: dto.city,
              state: dto.state,
              postalCode: dto.postalCode,
              country: dto.country,
              timezone: dto.timezone,
              phone: dto.phone ?? null,
              email: dto.email ?? null,
              gstin: dto.gstin ?? null,
              managerUserId: dto.managerUserId ?? null,
              openingDate: dto.openingDate ?? null,
              invoicePrefix: dto.invoicePrefix,
              isHeadOffice: false,
              isWarehouse: dto.isWarehouse,
              warehouseConfig: dto.warehouseConfig,
              isActive: dto.isActive,
            })
            .returning();

          await this.auditLogs.record(
            {
              tenantId: ctx.tenantId,
              branchId: created!.id,
              actorUserId: ctx.userId,
              action: 'BRANCH_CREATED',
              resourceType: 'branch',
              resourceId: created!.id,
              requestId,
              metadata: { code: created!.code, name: created!.name },
            },
            tx,
          );

          return created!;
        },
      );
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('uq_branches_tenant_code') ||
          error.message.includes('duplicate key'))
      ) {
        throw new ConflictException(`Branch code "${dto.code}" already exists in this tenant`);
      }
      throw error;
    }
  }

  async listBranches(
    ctx: TenantRequestContext,
    query: { page: number; limit: number; search?: string },
  ) {
    const { items, total } = await this.branchesRepository.listBranches({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      hasAllBranchAccess: ctx.hasAllBranchAccess,
      authorizedBranchIds: ctx.authorizedBranchIds,
      page: query.page,
      limit: query.limit,
      search: query.search,
    });

    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getBranchById(ctx: TenantRequestContext, branchId: string) {
    if (!ctx.hasAllBranchAccess && !ctx.authorizedBranchIds.includes(branchId)) {
      throw new ForbiddenException('Access to the requested branch is not authorized');
    }

    const branch = await this.branchesRepository.findById(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      branchId,
    );

    if (!branch) {
      throw new NotFoundException('Branch not found');
    }

    return branch;
  }

  async updateBranch(
    ctx: TenantRequestContext,
    branchId: string,
    dto: UpdateBranchDto,
    requestId?: string,
  ) {
    if (!ctx.hasAllBranchAccess && !ctx.authorizedBranchIds.includes(branchId)) {
      throw new ForbiddenException('Access to the requested branch is not authorized');
    }

    return this.database.withTenantContext(
      {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        hasAllBranchAccess: ctx.hasAllBranchAccess,
      },
      async (tx) => {
        const [existing] = await tx
          .select()
          .from(branches)
          .where(and(eq(branches.tenantId, ctx.tenantId), eq(branches.id, branchId)))
          .limit(1);

        if (!existing) {
          throw new NotFoundException('Branch not found');
        }

        if (dto.managerUserId) {
          const validManager = await this.branchesRepository.verifyTenantMemberExists(
            tx,
            ctx.tenantId,
            dto.managerUserId,
          );
          if (!validManager) {
            throw new BadRequestException(
              'Assigned branch manager must be an active member of this tenant',
            );
          }
        }

        if (existing.isHeadOffice && dto.isActive === false) {
          throw new BadRequestException('Cannot deactivate the head office branch');
        }

        const [updated] = await tx
          .update(branches)
          .set(dto)
          .where(and(eq(branches.tenantId, ctx.tenantId), eq(branches.id, branchId)))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId,
            actorUserId: ctx.userId,
            action: 'BRANCH_UPDATED',
            resourceType: 'branch',
            resourceId: branchId,
            requestId,
          },
          tx,
        );

        return updated!;
      },
    );
  }
}
