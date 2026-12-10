import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, ilike, or } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import {
  metalTypes,
  productCategories,
  productImages,
  products,
  productVariants,
  purityMasters,
} from '../../database/schema/products.schema';
import type { ListProductsQueryDto } from '../dto/products.dto';

@Injectable()
export class CatalogRepository {
  constructor(private readonly database: DatabaseService) {}

  async listCategories(tenantId: string, userId: string, includeArchived = false) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      const conditions = [eq(productCategories.tenantId, tenantId)];
      if (!includeArchived) {
        conditions.push(eq(productCategories.status, 'ACTIVE'));
      }
      return tx
        .select()
        .from(productCategories)
        .where(and(...conditions))
        .orderBy(productCategories.name);
    });
  }

  async listMetals(tenantId: string, userId: string) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      return tx
        .select()
        .from(metalTypes)
        .where(and(eq(metalTypes.tenantId, tenantId), eq(metalTypes.isActive, true)))
        .orderBy(metalTypes.name);
    });
  }

  async listPurities(tenantId: string, userId: string, metalTypeId?: string) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      const conditions = [eq(purityMasters.tenantId, tenantId), eq(purityMasters.isActive, true)];
      if (metalTypeId) {
        conditions.push(eq(purityMasters.metalTypeId, metalTypeId));
      }
      return tx
        .select()
        .from(purityMasters)
        .where(and(...conditions))
        .orderBy(desc(purityMasters.finenessPercent));
    });
  }

  async listProducts(tenantId: string, userId: string, query: ListProductsQueryDto) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      const conditions = [eq(products.tenantId, tenantId)];
      if (query.categoryId) conditions.push(eq(products.categoryId, query.categoryId));
      if (query.metalTypeId) conditions.push(eq(products.metalTypeId, query.metalTypeId));
      if (query.purityId) conditions.push(eq(products.purityId, query.purityId));
      if (query.status) conditions.push(eq(products.status, query.status));
      if (query.search) {
        const pattern = `%${query.search}%`;
        conditions.push(
          or(
            ilike(products.name, pattern),
            ilike(products.productCode, pattern),
            ilike(products.sku, pattern),
            ilike(products.primaryBarcode, pattern),
          )!,
        );
      }

      const whereClause = and(...conditions);
      const [totalRow] = await tx.select({ total: count() }).from(products).where(whereClause);

      const items = await tx
        .select({
          id: products.id,
          name: products.name,
          productCode: products.productCode,
          sku: products.sku,
          primaryBarcode: products.primaryBarcode,
          categoryId: products.categoryId,
          categoryName: productCategories.name,
          metalTypeId: products.metalTypeId,
          metalCode: metalTypes.code,
          purityId: products.purityId,
          purityCode: purityMasters.code,
          pricingMethod: products.pricingMethod,
          makingChargeType: products.makingChargeType,
          makingCharges: products.makingCharges,
          wastagePercent: products.wastagePercent,
          grossWeight: products.grossWeight,
          stoneWeight: products.stoneWeight,
          netWeight: products.netWeight,
          hsnCode: products.hsnCode,
          gstRate: products.gstRate,
          sellingPrice: products.sellingPrice,
          status: products.status,
          createdAt: products.createdAt,
        })
        .from(products)
        .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
        .innerJoin(metalTypes, eq(metalTypes.id, products.metalTypeId))
        .innerJoin(purityMasters, eq(purityMasters.id, products.purityId))
        .where(whereClause)
        .orderBy(desc(products.createdAt))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async findProductDetails(tenantId: string, userId: string, productId: string) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      const [product] = await tx
        .select()
        .from(products)
        .where(and(eq(products.tenantId, tenantId), eq(products.id, productId)))
        .limit(1);

      if (!product) {
        return null;
      }

      const [variants, images] = await Promise.all([
        tx
          .select()
          .from(productVariants)
          .where(
            and(eq(productVariants.tenantId, tenantId), eq(productVariants.productId, productId)),
          ),
        tx
          .select()
          .from(productImages)
          .where(and(eq(productImages.tenantId, tenantId), eq(productImages.productId, productId)))
          .orderBy(productImages.sortOrder),
      ]);

      return { product, variants, images };
    });
  }
}
