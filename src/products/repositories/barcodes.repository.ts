import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import {
  metalTypes,
  productBarcodes,
  products,
  productVariants,
  purityMasters,
} from '../../database/schema/products.schema';

@Injectable()
export class BarcodesRepository {
  constructor(private readonly database: DatabaseService) {}

  /**
   * Exact-match indexed lookup on (tenant_id, barcode) designed for millions of barcode rows.
   * Never loads product lists into memory.
   */
  async findExactByBarcode(tenantId: string, userId: string, barcode: string) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      const [record] = await tx
        .select({
          barcodeId: productBarcodes.id,
          barcode: productBarcodes.barcode,
          barcodeFormat: productBarcodes.barcodeFormat,
          barcodeStatus: productBarcodes.status,
          branchId: productBarcodes.branchId,
          printPayload: productBarcodes.printPayload,
          productId: products.id,
          productName: products.name,
          productCode: products.productCode,
          sku: products.sku,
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
          productStatus: products.status,
          metalCode: metalTypes.code,
          metalName: metalTypes.name,
          purityCode: purityMasters.code,
          purityName: purityMasters.name,
          finenessPercent: purityMasters.finenessPercent,
          variantId: productBarcodes.variantId,
          variantSku: productVariants.sku,
          variantSize: productVariants.size,
        })
        .from(productBarcodes)
        .innerJoin(
          products,
          and(
            eq(products.tenantId, productBarcodes.tenantId),
            eq(products.id, productBarcodes.productId),
          ),
        )
        .innerJoin(
          metalTypes,
          and(eq(metalTypes.tenantId, products.tenantId), eq(metalTypes.id, products.metalTypeId)),
        )
        .innerJoin(
          purityMasters,
          and(
            eq(purityMasters.tenantId, products.tenantId),
            eq(purityMasters.id, products.purityId),
          ),
        )
        .leftJoin(
          productVariants,
          and(
            eq(productVariants.tenantId, productBarcodes.tenantId),
            eq(productVariants.id, productBarcodes.variantId),
          ),
        )
        .where(and(eq(productBarcodes.tenantId, tenantId), eq(productBarcodes.barcode, barcode)))
        .limit(1);

      return record ?? null;
    });
  }

  async getBarcodeHistory(tenantId: string, userId: string, productId: string) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      return tx
        .select()
        .from(productBarcodes)
        .where(
          and(eq(productBarcodes.tenantId, tenantId), eq(productBarcodes.productId, productId)),
        )
        .orderBy(desc(productBarcodes.createdAt));
    });
  }
}
