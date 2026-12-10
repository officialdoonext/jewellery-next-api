import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray, isNull, lte } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import {
  branchInventory,
  inventoryMovements,
  stockAdjustments,
  stockAudits,
  stockTransferItems,
  stockTransfers,
  warehouses,
} from '../../database/schema/inventory.schema';
import { products } from '../../database/schema/products.schema';
import type { ListStockQueryDto } from '../dto/inventory.dto';

@Injectable()
export class InventoryRepository {
  constructor(private readonly database: DatabaseService) {}

  async findMovementByIdempotencyKey(
    tx: DrizzleTransaction,
    tenantId: string,
    idempotencyKey: string,
  ) {
    const [existing] = await tx
      .select()
      .from(inventoryMovements)
      .where(
        and(
          eq(inventoryMovements.tenantId, tenantId),
          eq(inventoryMovements.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);
    return existing ?? null;
  }

  async lockOrCreateInventoryRow(
    tx: DrizzleTransaction,
    input: {
      tenantId: string;
      branchId: string;
      warehouseId?: string | null;
      productId: string;
      variantId?: string | null;
      minStockLevel?: number;
    },
  ) {
    const variantCond = input.variantId
      ? eq(branchInventory.variantId, input.variantId)
      : isNull(branchInventory.variantId);

    const [locked] = await tx
      .select()
      .from(branchInventory)
      .where(
        and(
          eq(branchInventory.tenantId, input.tenantId),
          eq(branchInventory.branchId, input.branchId),
          eq(branchInventory.productId, input.productId),
          variantCond,
        ),
      )
      .for('update')
      .limit(1);

    if (locked) {
      return locked;
    }

    const [created] = await tx
      .insert(branchInventory)
      .values({
        tenantId: input.tenantId,
        branchId: input.branchId,
        warehouseId: input.warehouseId ?? null,
        productId: input.productId,
        variantId: input.variantId ?? null,
        quantityOnHand: 0,
        quantityReserved: 0,
        weightOnHand: '0.0000',
        weightReserved: '0.0000',
        minStockLevel: input.minStockLevel ?? 0,
      })
      .returning();

    return created!;
  }

  async listBranchStock(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    authorizedBranchIds: string[],
    query: ListStockQueryDto,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      if (!hasAllBranchAccess && authorizedBranchIds.length === 0) {
        return { items: [], total: 0 };
      }

      const conditions = [eq(branchInventory.tenantId, tenantId)];
      if (query.branchId) {
        conditions.push(eq(branchInventory.branchId, query.branchId));
      } else if (!hasAllBranchAccess) {
        conditions.push(inArray(branchInventory.branchId, authorizedBranchIds));
      }
      if (query.productId) {
        conditions.push(eq(branchInventory.productId, query.productId));
      }
      if (query.lowStockOnly) {
        conditions.push(lte(branchInventory.quantityOnHand, branchInventory.minStockLevel));
      }

      const whereClause = and(...conditions);
      const [totalRow] = await tx
        .select({ total: count() })
        .from(branchInventory)
        .where(whereClause);

      const items = await tx
        .select({
          inventory: branchInventory,
          productName: products.name,
          productCode: products.productCode,
          sku: products.sku,
          primaryBarcode: products.primaryBarcode,
        })
        .from(branchInventory)
        .innerJoin(products, eq(products.id, branchInventory.productId))
        .where(whereClause)
        .orderBy(desc(branchInventory.updatedAt))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async listMovements(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    authorizedBranchIds: string[],
    page: number,
    limit: number,
    branchId?: string,
    productId?: string,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      if (!hasAllBranchAccess && authorizedBranchIds.length === 0) {
        return { items: [], total: 0 };
      }

      const conditions = [eq(inventoryMovements.tenantId, tenantId)];
      if (branchId) {
        conditions.push(eq(inventoryMovements.branchId, branchId));
      } else if (!hasAllBranchAccess) {
        conditions.push(inArray(inventoryMovements.branchId, authorizedBranchIds));
      }
      if (productId) {
        conditions.push(eq(inventoryMovements.productId, productId));
      }

      const whereClause = and(...conditions);
      const [totalRow] = await tx
        .select({ total: count() })
        .from(inventoryMovements)
        .where(whereClause);

      const items = await tx
        .select()
        .from(inventoryMovements)
        .where(whereClause)
        .orderBy(desc(inventoryMovements.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async listWarehouses(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    branchId?: string,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const conditions = [eq(warehouses.tenantId, tenantId)];
      if (branchId) conditions.push(eq(warehouses.branchId, branchId));
      return tx
        .select()
        .from(warehouses)
        .where(and(...conditions))
        .orderBy(warehouses.name);
    });
  }

  async listTransfers(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    page: number,
    limit: number,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [totalRow] = await tx
        .select({ total: count() })
        .from(stockTransfers)
        .where(eq(stockTransfers.tenantId, tenantId));

      const transfers = await tx
        .select()
        .from(stockTransfers)
        .where(eq(stockTransfers.tenantId, tenantId))
        .orderBy(desc(stockTransfers.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      if (transfers.length === 0) {
        return { items: [], total: 0 };
      }

      const transferIds = transfers.map((t) => t.id);
      const items = await tx
        .select()
        .from(stockTransferItems)
        .where(
          and(
            eq(stockTransferItems.tenantId, tenantId),
            inArray(stockTransferItems.transferId, transferIds),
          ),
        );

      return {
        items: transfers.map((tr) => ({
          ...tr,
          items: items.filter((i) => i.transferId === tr.id),
        })),
        total: Number(totalRow?.total ?? 0),
      };
    });
  }

  async listAdjustments(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    page: number,
    limit: number,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [totalRow] = await tx
        .select({ total: count() })
        .from(stockAdjustments)
        .where(eq(stockAdjustments.tenantId, tenantId));

      const items = await tx
        .select()
        .from(stockAdjustments)
        .where(eq(stockAdjustments.tenantId, tenantId))
        .orderBy(desc(stockAdjustments.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async listAudits(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    page: number,
    limit: number,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [totalRow] = await tx
        .select({ total: count() })
        .from(stockAudits)
        .where(eq(stockAudits.tenantId, tenantId));

      const items = await tx
        .select()
        .from(stockAudits)
        .where(eq(stockAudits.tenantId, tenantId))
        .orderBy(desc(stockAudits.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }
}
