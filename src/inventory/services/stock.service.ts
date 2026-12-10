import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { MoneyMath } from '../../common/utils/decimal.util';
import { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import {
  branchInventory,
  inventoryMovements,
  warehouses,
} from '../../database/schema/inventory.schema';
import type { CreateWarehouseDto, ListStockQueryDto, StockMutationDto } from '../dto/inventory.dto';
import { InventoryRepository } from '../repositories/inventory.repository';

export type StockOperationKind =
  | 'OPENING'
  | 'INWARD'
  | 'OUTWARD'
  | 'RESERVATION'
  | 'RELEASE_RESERVATION'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'AUDIT_ADJUSTMENT';

@Injectable()
export class StockService {
  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  assertBranchAuthorized(ctx: TenantRequestContext, branchId: string): void {
    if (!ctx.hasAllBranchAccess && !ctx.authorizedBranchIds.includes(branchId)) {
      throw new ForbiddenException('Access to this branch inventory is not authorized');
    }
  }

  async createWarehouse(ctx: TenantRequestContext, dto: CreateWarehouseDto, requestId?: string) {
    this.assertBranchAuthorized(ctx, dto.branchId);

    try {
      return await this.database.withTenantContext(
        {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          branchId: dto.branchId,
          hasAllBranchAccess: ctx.hasAllBranchAccess,
        },
        async (tx) => {
          const [created] = await tx
            .insert(warehouses)
            .values({
              tenantId: ctx.tenantId,
              branchId: dto.branchId,
              code: dto.code,
              name: dto.name,
              warehouseType: dto.warehouseType,
              isDefault: dto.isDefault,
              securityConfig: dto.securityConfig,
            })
            .returning();

          await this.auditLogs.record(
            {
              tenantId: ctx.tenantId,
              branchId: dto.branchId,
              actorUserId: ctx.userId,
              action: 'WAREHOUSE_CREATED',
              resourceType: 'warehouse',
              resourceId: created!.id,
              requestId,
            },
            tx,
          );

          return created!;
        },
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes('uq_warehouses_tenant_branch_code')) {
        throw new ConflictException(`Warehouse code "${dto.code}" already exists in this branch`);
      }
      throw error;
    }
  }

  async listWarehouses(ctx: TenantRequestContext, branchId?: string) {
    if (branchId) {
      this.assertBranchAuthorized(ctx, branchId);
    }
    return this.inventoryRepository.listWarehouses(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      branchId,
    );
  }

  async listBranchStock(ctx: TenantRequestContext, query: ListStockQueryDto) {
    if (query.branchId) {
      this.assertBranchAuthorized(ctx, query.branchId);
    }
    const { items, total } = await this.inventoryRepository.listBranchStock(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      ctx.authorizedBranchIds,
      query,
    );
    return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
  }

  async listMovements(
    ctx: TenantRequestContext,
    page: number,
    limit: number,
    branchId?: string,
    productId?: string,
  ) {
    if (branchId) {
      this.assertBranchAuthorized(ctx, branchId);
    }
    const { items, total } = await this.inventoryRepository.listMovements(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      ctx.authorizedBranchIds,
      page,
      limit,
      branchId,
      productId,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async applyStockOperation(
    ctx: TenantRequestContext,
    kind: StockOperationKind,
    dto: StockMutationDto,
    idempotencyKey?: string,
    requestId?: string,
  ) {
    this.assertBranchAuthorized(ctx, dto.branchId);

    return this.database.withTenantContext(
      {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        branchId: dto.branchId,
        hasAllBranchAccess: ctx.hasAllBranchAccess,
      },
      async (tx) => {
        const movement = await this.applyMovementInTx(
          tx,
          {
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            warehouseId: dto.warehouseId,
            productId: dto.productId,
            variantId: dto.variantId,
            movementType: kind,
            quantity: dto.quantity,
            weightGrams: dto.weightGrams,
            minStockLevel: dto.minStockLevel,
            referenceType: dto.referenceType,
            referenceId: dto.referenceId,
            notes: dto.notes,
            performedBy: ctx.userId,
            idempotencyKey,
          },
          requestId,
        );
        return movement;
      },
    );
  }

  /**
   * Executes a row-locked (SELECT ... FOR UPDATE) atomic inventory balance update
   * and appends an immutable inventory_movements ledger entry.
   */
  async applyMovementInTx(
    tx: DrizzleTransaction,
    input: {
      tenantId: string;
      branchId: string;
      warehouseId?: string | null;
      productId: string;
      variantId?: string | null;
      movementType: StockOperationKind;
      quantity: number;
      weightGrams: string;
      minStockLevel?: number;
      referenceType?: string;
      referenceId?: string;
      notes?: string;
      performedBy: string;
      idempotencyKey?: string;
    },
    requestId?: string,
  ) {
    if (input.idempotencyKey) {
      const existing = await this.inventoryRepository.findMovementByIdempotencyKey(
        tx,
        input.tenantId,
        input.idempotencyKey,
      );
      if (existing) {
        return { movement: existing, deduplicated: true };
      }
    }

    const row = await this.inventoryRepository.lockOrCreateInventoryRow(tx, {
      tenantId: input.tenantId,
      branchId: input.branchId,
      warehouseId: input.warehouseId,
      productId: input.productId,
      variantId: input.variantId,
      minStockLevel: input.minStockLevel,
    });

    let nextOnHand = row.quantityOnHand;
    let nextReserved = row.quantityReserved;
    let nextWeightOnHand = MoneyMath.from(row.weightOnHand);
    let nextWeightReserved = MoneyMath.from(row.weightReserved);
    let quantityDelta = 0;
    let weightDelta = MoneyMath.from(0);

    const qty = input.quantity;
    const wt = MoneyMath.from(input.weightGrams);

    switch (input.movementType) {
      case 'OPENING':
      case 'INWARD':
      case 'ADJUSTMENT_IN':
      case 'TRANSFER_IN':
      case 'AUDIT_ADJUSTMENT': {
        nextOnHand += qty;
        nextWeightOnHand = MoneyMath.add(nextWeightOnHand, wt);
        quantityDelta = qty;
        weightDelta = wt;
        break;
      }
      case 'OUTWARD':
      case 'ADJUSTMENT_OUT':
      case 'TRANSFER_OUT': {
        const availableQty = row.quantityOnHand - row.quantityReserved;
        const availableWt = MoneyMath.sub(row.weightOnHand, row.weightReserved);
        if (availableQty < qty || availableWt.lt(wt)) {
          throw new BadRequestException(
            `Insufficient available stock (available qty: ${availableQty}, requested: ${qty})`,
          );
        }
        nextOnHand -= qty;
        nextWeightOnHand = MoneyMath.sub(nextWeightOnHand, wt);
        quantityDelta = -qty;
        weightDelta = wt.negated();
        break;
      }
      case 'RESERVATION': {
        const availableQty = row.quantityOnHand - row.quantityReserved;
        const availableWt = MoneyMath.sub(row.weightOnHand, row.weightReserved);
        if (availableQty < qty || availableWt.lt(wt)) {
          throw new BadRequestException('Insufficient unreserved stock to reserve');
        }
        nextReserved += qty;
        nextWeightReserved = MoneyMath.add(nextWeightReserved, wt);
        quantityDelta = 0;
        weightDelta = MoneyMath.from(0);
        break;
      }
      case 'RELEASE_RESERVATION': {
        if (row.quantityReserved < qty || MoneyMath.from(row.weightReserved).lt(wt)) {
          throw new BadRequestException('Cannot release more stock than currently reserved');
        }
        nextReserved -= qty;
        nextWeightReserved = MoneyMath.sub(nextWeightReserved, wt);
        quantityDelta = 0;
        weightDelta = MoneyMath.from(0);
        break;
      }
    }

    const nextWeightOnHandStr = MoneyMath.toWeightString(nextWeightOnHand, 4);
    const nextWeightReservedStr = MoneyMath.toWeightString(nextWeightReserved, 4);

    await tx
      .update(branchInventory)
      .set({
        quantityOnHand: nextOnHand,
        quantityReserved: nextReserved,
        weightOnHand: nextWeightOnHandStr,
        weightReserved: nextWeightReservedStr,
        ...(input.minStockLevel !== undefined ? { minStockLevel: input.minStockLevel } : {}),
        lastMovementAt: new Date(),
      })
      .where(eq(branchInventory.id, row.id));

    const [movement] = await tx
      .insert(inventoryMovements)
      .values({
        tenantId: input.tenantId,
        branchId: input.branchId,
        warehouseId: input.warehouseId ?? row.warehouseId ?? null,
        productId: input.productId,
        variantId: input.variantId ?? null,
        movementType: input.movementType,
        quantityDelta,
        weightDelta: MoneyMath.toWeightString(weightDelta, 4),
        balanceQuantityAfter: nextOnHand,
        balanceWeightAfter: nextWeightOnHandStr,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        notes: input.notes ?? null,
        performedBy: input.performedBy,
      })
      .returning();

    await this.auditLogs.record(
      {
        tenantId: input.tenantId,
        branchId: input.branchId,
        actorUserId: input.performedBy,
        action: `STOCK_${input.movementType}`,
        resourceType: 'branch_inventory',
        resourceId: row.id,
        requestId,
        metadata: {
          productId: input.productId,
          quantityDelta,
          balanceQuantityAfter: nextOnHand,
        },
      },
      tx,
    );

    return { movement: movement!, deduplicated: false };
  }
}
