import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { DatabaseService } from '../../database/database.service';
import { stockTransferItems, stockTransfers } from '../../database/schema/inventory.schema';
import type { CreateTransferDto, RejectTransferDto } from '../dto/inventory.dto';
import { InventoryRepository } from '../repositories/inventory.repository';
import { StockService } from './stock.service';

@Injectable()
export class TransfersService {
  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly stockService: StockService,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async createTransfer(
    ctx: TenantRequestContext,
    dto: CreateTransferDto,
    idempotencyKey?: string,
    requestId?: string,
  ) {
    this.stockService.assertBranchAuthorized(ctx, dto.fromBranchId);

    return this.database.withTenantContext(
      {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        branchId: dto.fromBranchId,
        hasAllBranchAccess: ctx.hasAllBranchAccess,
      },
      async (tx) => {
        if (idempotencyKey) {
          const [existing] = await tx
            .select()
            .from(stockTransfers)
            .where(
              and(
                eq(stockTransfers.tenantId, ctx.tenantId),
                eq(stockTransfers.idempotencyKey, idempotencyKey),
              ),
            )
            .limit(1);
          if (existing) {
            return { transfer: existing, deduplicated: true };
          }
        }

        const transferNumber = `TRF-${Date.now()}-${randomUUID().slice(0, 5).toUpperCase()}`;
        const [transfer] = await tx
          .insert(stockTransfers)
          .values({
            tenantId: ctx.tenantId,
            transferNumber,
            fromBranchId: dto.fromBranchId,
            toBranchId: dto.toBranchId,
            status: 'REQUESTED',
            idempotencyKey: idempotencyKey ?? null,
            notes: dto.notes ?? null,
            requestedBy: ctx.userId,
          })
          .returning();

        const items = await tx
          .insert(stockTransferItems)
          .values(
            dto.items.map((item) => ({
              tenantId: ctx.tenantId,
              transferId: transfer!.id,
              productId: item.productId,
              variantId: item.variantId ?? null,
              barcodeId: item.barcodeId ?? null,
              requestedQuantity: item.requestedQuantity,
              weightGrams: item.weightGrams,
            })),
          )
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: dto.fromBranchId,
            actorUserId: ctx.userId,
            action: 'STOCK_TRANSFER_REQUESTED',
            resourceType: 'stock_transfer',
            resourceId: transfer!.id,
            requestId,
            metadata: { transferNumber, toBranchId: dto.toBranchId },
          },
          tx,
        );

        return { transfer: transfer!, items, deduplicated: false };
      },
    );
  }

  async approveTransfer(ctx: TenantRequestContext, transferId: string, requestId?: string) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [transfer] = await tx
          .select()
          .from(stockTransfers)
          .where(and(eq(stockTransfers.tenantId, ctx.tenantId), eq(stockTransfers.id, transferId)))
          .for('update')
          .limit(1);

        if (!transfer) throw new NotFoundException('Stock transfer not found');
        if (transfer.status !== 'REQUESTED') {
          throw new BadRequestException(`Cannot approve transfer in "${transfer.status}" status`);
        }

        const [updated] = await tx
          .update(stockTransfers)
          .set({ status: 'APPROVED', approvedBy: ctx.userId, approvedAt: new Date() })
          .where(eq(stockTransfers.id, transferId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: transfer.fromBranchId,
            actorUserId: ctx.userId,
            action: 'STOCK_TRANSFER_APPROVED',
            resourceType: 'stock_transfer',
            resourceId: transferId,
            requestId,
          },
          tx,
        );

        return updated!;
      },
    );
  }

  async dispatchTransfer(ctx: TenantRequestContext, transferId: string, requestId?: string) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [transfer] = await tx
          .select()
          .from(stockTransfers)
          .where(and(eq(stockTransfers.tenantId, ctx.tenantId), eq(stockTransfers.id, transferId)))
          .for('update')
          .limit(1);

        if (!transfer) throw new NotFoundException('Stock transfer not found');
        this.stockService.assertBranchAuthorized(ctx, transfer.fromBranchId);

        if (transfer.status !== 'APPROVED') {
          throw new BadRequestException('Transfer must be APPROVED before dispatch');
        }

        const items = await tx
          .select()
          .from(stockTransferItems)
          .where(
            and(
              eq(stockTransferItems.tenantId, ctx.tenantId),
              eq(stockTransferItems.transferId, transferId),
            ),
          );

        for (const item of items) {
          await this.stockService.applyMovementInTx(
            tx,
            {
              tenantId: ctx.tenantId,
              branchId: transfer.fromBranchId,
              productId: item.productId,
              variantId: item.variantId,
              movementType: 'TRANSFER_OUT',
              quantity: item.requestedQuantity,
              weightGrams: item.weightGrams,
              referenceType: 'stock_transfer',
              referenceId: transferId,
              notes: `Dispatched transfer ${transfer.transferNumber}`,
              performedBy: ctx.userId,
              idempotencyKey: `transfer:${transferId}:dispatch:${item.id}`,
            },
            requestId,
          );

          await tx
            .update(stockTransferItems)
            .set({ dispatchedQuantity: item.requestedQuantity })
            .where(eq(stockTransferItems.id, item.id));
        }

        const [updated] = await tx
          .update(stockTransfers)
          .set({ status: 'IN_TRANSIT', dispatchedBy: ctx.userId, dispatchedAt: new Date() })
          .where(eq(stockTransfers.id, transferId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: transfer.fromBranchId,
            actorUserId: ctx.userId,
            action: 'STOCK_TRANSFER_DISPATCHED',
            resourceType: 'stock_transfer',
            resourceId: transferId,
            requestId,
          },
          tx,
        );

        return updated!;
      },
    );
  }

  async receiveTransfer(ctx: TenantRequestContext, transferId: string, requestId?: string) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [transfer] = await tx
          .select()
          .from(stockTransfers)
          .where(and(eq(stockTransfers.tenantId, ctx.tenantId), eq(stockTransfers.id, transferId)))
          .for('update')
          .limit(1);

        if (!transfer) throw new NotFoundException('Stock transfer not found');
        this.stockService.assertBranchAuthorized(ctx, transfer.toBranchId);

        if (transfer.status !== 'IN_TRANSIT' && transfer.status !== 'DISPATCHED') {
          throw new BadRequestException('Only DISPATCHED or IN_TRANSIT transfers can be received');
        }

        const items = await tx
          .select()
          .from(stockTransferItems)
          .where(
            and(
              eq(stockTransferItems.tenantId, ctx.tenantId),
              eq(stockTransferItems.transferId, transferId),
            ),
          );

        for (const item of items) {
          const qty = item.dispatchedQuantity || item.requestedQuantity;
          await this.stockService.applyMovementInTx(
            tx,
            {
              tenantId: ctx.tenantId,
              branchId: transfer.toBranchId,
              productId: item.productId,
              variantId: item.variantId,
              movementType: 'TRANSFER_IN',
              quantity: qty,
              weightGrams: item.weightGrams,
              referenceType: 'stock_transfer',
              referenceId: transferId,
              notes: `Received transfer ${transfer.transferNumber}`,
              performedBy: ctx.userId,
              idempotencyKey: `transfer:${transferId}:receive:${item.id}`,
            },
            requestId,
          );

          await tx
            .update(stockTransferItems)
            .set({ receivedQuantity: qty })
            .where(eq(stockTransferItems.id, item.id));
        }

        const [updated] = await tx
          .update(stockTransfers)
          .set({ status: 'RECEIVED', receivedBy: ctx.userId, receivedAt: new Date() })
          .where(eq(stockTransfers.id, transferId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: transfer.toBranchId,
            actorUserId: ctx.userId,
            action: 'STOCK_TRANSFER_RECEIVED',
            resourceType: 'stock_transfer',
            resourceId: transferId,
            requestId,
          },
          tx,
        );

        return updated!;
      },
    );
  }

  async rejectTransfer(
    ctx: TenantRequestContext,
    transferId: string,
    dto: RejectTransferDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [transfer] = await tx
          .select()
          .from(stockTransfers)
          .where(and(eq(stockTransfers.tenantId, ctx.tenantId), eq(stockTransfers.id, transferId)))
          .for('update')
          .limit(1);

        if (!transfer) throw new NotFoundException('Stock transfer not found');
        if (transfer.status !== 'REQUESTED' && transfer.status !== 'APPROVED') {
          throw new BadRequestException('Cannot reject transfer after dispatch');
        }

        const [updated] = await tx
          .update(stockTransfers)
          .set({
            status: 'REJECTED',
            rejectedBy: ctx.userId,
            rejectedAt: new Date(),
            rejectionReason: dto.reason,
          })
          .where(eq(stockTransfers.id, transferId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            action: 'STOCK_TRANSFER_REJECTED',
            resourceType: 'stock_transfer',
            resourceId: transferId,
            requestId,
            metadata: { reason: dto.reason },
          },
          tx,
        );

        return updated!;
      },
    );
  }

  async cancelTransfer(ctx: TenantRequestContext, transferId: string, requestId?: string) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [transfer] = await tx
          .select()
          .from(stockTransfers)
          .where(and(eq(stockTransfers.tenantId, ctx.tenantId), eq(stockTransfers.id, transferId)))
          .for('update')
          .limit(1);

        if (!transfer) throw new NotFoundException('Stock transfer not found');
        if (transfer.status !== 'REQUESTED' && transfer.status !== 'APPROVED') {
          throw new BadRequestException('Cannot cancel transfer after dispatch');
        }

        const [updated] = await tx
          .update(stockTransfers)
          .set({ status: 'CANCELLED', cancelledBy: ctx.userId, cancelledAt: new Date() })
          .where(eq(stockTransfers.id, transferId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            action: 'STOCK_TRANSFER_CANCELLED',
            resourceType: 'stock_transfer',
            resourceId: transferId,
            requestId,
          },
          tx,
        );

        return updated!;
      },
    );
  }

  async listTransfers(ctx: TenantRequestContext, page: number, limit: number) {
    const { items, total } = await this.inventoryRepository.listTransfers(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }
}
