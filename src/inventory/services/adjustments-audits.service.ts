import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { MoneyMath } from '../../common/utils/decimal.util';
import { DatabaseService } from '../../database/database.service';
import {
  branchInventory,
  stockAdjustments,
  stockAudits,
} from '../../database/schema/inventory.schema';
import { tenantSettings } from '../../database/schema/tenants.schema';
import type {
  CreateAdjustmentDto,
  CreateStockAuditDto,
  RejectAdjustmentDto,
} from '../dto/inventory.dto';
import { InventoryRepository } from '../repositories/inventory.repository';
import { StockService } from './stock.service';

@Injectable()
export class AdjustmentsAuditsService {
  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly stockService: StockService,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async createAdjustment(
    ctx: TenantRequestContext,
    dto: CreateAdjustmentDto,
    idempotencyKey?: string,
    requestId?: string,
  ) {
    this.stockService.assertBranchAuthorized(ctx, dto.branchId);
    const adjustmentNumber = `ADJ-${Date.now()}-${randomUUID().slice(0, 5).toUpperCase()}`;

    return this.database.withTenantContext(
      {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        branchId: dto.branchId,
        hasAllBranchAccess: ctx.hasAllBranchAccess,
      },
      async (tx) => {
        const [created] = await tx
          .insert(stockAdjustments)
          .values({
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            adjustmentNumber,
            productId: dto.productId,
            variantId: dto.variantId ?? null,
            adjustmentType: dto.adjustmentType,
            quantity: dto.quantity,
            weightGrams: dto.weightGrams,
            reason: dto.reason,
            status: 'PENDING_APPROVAL',
            idempotencyKey: idempotencyKey ?? null,
            requestedBy: ctx.userId,
          })
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            actorUserId: ctx.userId,
            action: 'STOCK_ADJUSTMENT_REQUESTED',
            resourceType: 'stock_adjustment',
            resourceId: created!.id,
            requestId,
            metadata: { adjustmentNumber, type: dto.adjustmentType, quantity: dto.quantity },
          },
          tx,
        );

        return created!;
      },
    );
  }

  async approveAdjustment(ctx: TenantRequestContext, adjustmentId: string, requestId?: string) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [adj] = await tx
          .select()
          .from(stockAdjustments)
          .where(
            and(eq(stockAdjustments.tenantId, ctx.tenantId), eq(stockAdjustments.id, adjustmentId)),
          )
          .for('update')
          .limit(1);

        if (!adj) throw new NotFoundException('Stock adjustment not found');
        this.stockService.assertBranchAuthorized(ctx, adj.branchId);

        if (adj.status !== 'PENDING_APPROVAL') {
          throw new BadRequestException(`Adjustment is already ${adj.status}`);
        }

        const [settings] = await tx
          .select({ enableMakerChecker: tenantSettings.enableMakerChecker })
          .from(tenantSettings)
          .where(eq(tenantSettings.tenantId, ctx.tenantId))
          .limit(1);

        if (settings?.enableMakerChecker && adj.requestedBy === ctx.userId) {
          throw new ForbiddenException(
            'Maker-checker enabled: requester cannot approve their own stock adjustment',
          );
        }

        await this.stockService.applyMovementInTx(
          tx,
          {
            tenantId: ctx.tenantId,
            branchId: adj.branchId,
            productId: adj.productId,
            variantId: adj.variantId,
            movementType: adj.adjustmentType === 'INCREASE' ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
            quantity: adj.quantity,
            weightGrams: adj.weightGrams,
            referenceType: 'stock_adjustment',
            referenceId: adj.id,
            notes: adj.reason,
            performedBy: ctx.userId,
            idempotencyKey: `adjustment:${adj.id}:approve`,
          },
          requestId,
        );

        const [updated] = await tx
          .update(stockAdjustments)
          .set({ status: 'APPROVED', approvedBy: ctx.userId, approvedAt: new Date() })
          .where(eq(stockAdjustments.id, adjustmentId))
          .returning();

        return updated!;
      },
    );
  }

  async rejectAdjustment(
    ctx: TenantRequestContext,
    adjustmentId: string,
    dto: RejectAdjustmentDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [updated] = await tx
          .update(stockAdjustments)
          .set({
            status: 'REJECTED',
            approvedBy: ctx.userId,
            approvedAt: new Date(),
            rejectionReason: dto.reason,
          })
          .where(
            and(
              eq(stockAdjustments.tenantId, ctx.tenantId),
              eq(stockAdjustments.id, adjustmentId),
              eq(stockAdjustments.status, 'PENDING_APPROVAL'),
            ),
          )
          .returning();

        if (!updated) {
          throw new NotFoundException('Pending stock adjustment not found');
        }

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: updated.branchId,
            actorUserId: ctx.userId,
            action: 'STOCK_ADJUSTMENT_REJECTED',
            resourceType: 'stock_adjustment',
            resourceId: adjustmentId,
            requestId,
          },
          tx,
        );

        return updated;
      },
    );
  }

  async listAdjustments(ctx: TenantRequestContext, page: number, limit: number) {
    const { items, total } = await this.inventoryRepository.listAdjustments(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createStockAudit(ctx: TenantRequestContext, dto: CreateStockAuditDto, requestId?: string) {
    this.stockService.assertBranchAuthorized(ctx, dto.branchId);
    const auditNumber = `AUD-${Date.now()}-${randomUUID().slice(0, 5).toUpperCase()}`;

    return this.database.withTenantContext(
      {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        branchId: dto.branchId,
        hasAllBranchAccess: ctx.hasAllBranchAccess,
      },
      async (tx) => {
        let expectedTotalQty = 0;
        let countedTotalQty = 0;
        let expectedTotalWeight = MoneyMath.from(0);
        let countedTotalWeight = MoneyMath.from(0);

        const summary: Array<Record<string, unknown>> = [];

        for (const item of dto.countedItems) {
          const variantCond = item.variantId
            ? eq(branchInventory.variantId, item.variantId)
            : isNull(branchInventory.variantId);

          const [inv] = await tx
            .select()
            .from(branchInventory)
            .where(
              and(
                eq(branchInventory.tenantId, ctx.tenantId),
                eq(branchInventory.branchId, dto.branchId),
                eq(branchInventory.productId, item.productId),
                variantCond,
              ),
            )
            .limit(1);

          const expQty = inv?.quantityOnHand ?? 0;
          const expWt = MoneyMath.from(inv?.weightOnHand ?? '0');
          const cntWt = MoneyMath.from(item.countedWeight);

          expectedTotalQty += expQty;
          countedTotalQty += item.countedQuantity;
          expectedTotalWeight = MoneyMath.add(expectedTotalWeight, expWt);
          countedTotalWeight = MoneyMath.add(countedTotalWeight, cntWt);

          summary.push({
            productId: item.productId,
            variantId: item.variantId ?? null,
            expectedQuantity: expQty,
            countedQuantity: item.countedQuantity,
            varianceQuantity: item.countedQuantity - expQty,
            expectedWeight: MoneyMath.toWeightString(expWt, 4),
            countedWeight: MoneyMath.toWeightString(cntWt, 4),
            varianceWeight: MoneyMath.toWeightString(MoneyMath.sub(cntWt, expWt), 4),
          });
        }

        const varianceQty = countedTotalQty - expectedTotalQty;
        const varianceWeight = MoneyMath.toWeightString(
          MoneyMath.sub(countedTotalWeight, expectedTotalWeight),
          4,
        );

        const [audit] = await tx
          .insert(stockAudits)
          .values({
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            warehouseId: dto.warehouseId ?? null,
            auditNumber,
            status: 'COMPLETED',
            expectedTotalQty,
            countedTotalQty,
            varianceQty,
            expectedTotalWeight: MoneyMath.toWeightString(expectedTotalWeight, 4),
            countedTotalWeight: MoneyMath.toWeightString(countedTotalWeight, 4),
            varianceWeight,
            itemsSummary: summary,
            conductedBy: ctx.userId,
            completedAt: new Date(),
          })
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            actorUserId: ctx.userId,
            action: 'STOCK_AUDIT_COMPLETED',
            resourceType: 'stock_audit',
            resourceId: audit!.id,
            requestId,
            metadata: { auditNumber, varianceQty, varianceWeight },
          },
          tx,
        );

        return audit!;
      },
    );
  }

  async approveStockAudit(ctx: TenantRequestContext, auditId: string, requestId?: string) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [updated] = await tx
          .update(stockAudits)
          .set({ status: 'APPROVED', approvedBy: ctx.userId, approvedAt: new Date() })
          .where(
            and(
              eq(stockAudits.tenantId, ctx.tenantId),
              eq(stockAudits.id, auditId),
              eq(stockAudits.status, 'COMPLETED'),
            ),
          )
          .returning();

        if (!updated) {
          throw new NotFoundException('Completed stock audit not found');
        }

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: updated.branchId,
            actorUserId: ctx.userId,
            action: 'STOCK_AUDIT_APPROVED',
            resourceType: 'stock_audit',
            resourceId: auditId,
            requestId,
          },
          tx,
        );

        return updated;
      },
    );
  }

  async listAudits(ctx: TenantRequestContext, page: number, limit: number) {
    const { items, total } = await this.inventoryRepository.listAudits(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }
}
