import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { DatabaseService } from '../../database/database.service';
import {
  metalTypes,
  productBarcodes,
  productCategories,
  productImages,
  products,
  productVariants,
  purityMasters,
} from '../../database/schema/products.schema';
import { STORAGE_PORT, type StoragePort } from '../../storage/storage.port';
import { SubscriptionsService } from '../../subscriptions/subscriptions.service';
import type {
  CreateCategoryDto,
  CreateMetalTypeDto,
  CreateProductDto,
  CreatePurityMasterDto,
  CreateVariantDto,
  ListProductsQueryDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UploadProductImageDto,
} from '../dto/products.dto';
import { CatalogRepository } from '../repositories/catalog.repository';
import { validateAndDecodeProductImage } from '../utils/image-validation.util';
import { JewelleryPricingUtil } from '../utils/jewellery-pricing.util';

@Injectable()
export class CatalogService {
  constructor(
    private readonly catalogRepository: CatalogRepository,
    private readonly database: DatabaseService,
    private readonly subscriptionsService: SubscriptionsService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async listCategories(ctx: TenantRequestContext, includeArchived = false) {
    return this.catalogRepository.listCategories(ctx.tenantId, ctx.userId, includeArchived);
  }

  async createCategory(ctx: TenantRequestContext, dto: CreateCategoryDto, requestId?: string) {
    try {
      return await this.database.withTenantContext(
        { tenantId: ctx.tenantId, userId: ctx.userId },
        async (tx) => {
          if (dto.parentId) {
            const [parent] = await tx
              .select({ id: productCategories.id })
              .from(productCategories)
              .where(
                and(
                  eq(productCategories.tenantId, ctx.tenantId),
                  eq(productCategories.id, dto.parentId),
                ),
              )
              .limit(1);
            if (!parent) {
              throw new BadRequestException('Parent category not found in this tenant');
            }
          }

          const [created] = await tx
            .insert(productCategories)
            .values({
              tenantId: ctx.tenantId,
              parentId: dto.parentId ?? null,
              code: dto.code,
              name: dto.name,
              description: dto.description ?? null,
              hsnCode: dto.hsnCode ?? null,
              defaultGstRate: dto.defaultGstRate,
              status: 'ACTIVE',
            })
            .returning();

          await this.auditLogs.record(
            {
              tenantId: ctx.tenantId,
              actorUserId: ctx.userId,
              action: 'PRODUCT_CATEGORY_CREATED',
              resourceType: 'product_category',
              resourceId: created!.id,
              requestId,
            },
            tx,
          );

          return created!;
        },
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes('uq_product_categories_tenant_code')) {
        throw new ConflictException(`Category code "${dto.code}" already exists`);
      }
      throw error;
    }
  }

  async updateCategory(
    ctx: TenantRequestContext,
    categoryId: string,
    dto: UpdateCategoryDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        const [updated] = await tx
          .update(productCategories)
          .set({
            ...dto,
            ...(dto.status === 'ARCHIVED' ? { archivedAt: new Date() } : {}),
          })
          .where(
            and(eq(productCategories.tenantId, ctx.tenantId), eq(productCategories.id, categoryId)),
          )
          .returning();

        if (!updated) {
          throw new NotFoundException('Product category not found');
        }

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            action: 'PRODUCT_CATEGORY_UPDATED',
            resourceType: 'product_category',
            resourceId: categoryId,
            requestId,
          },
          tx,
        );

        return updated;
      },
    );
  }

  async archiveCategory(ctx: TenantRequestContext, categoryId: string, requestId?: string) {
    return this.updateCategory(ctx, categoryId, { status: 'ARCHIVED' }, requestId);
  }

  async listMetals(ctx: TenantRequestContext) {
    return this.catalogRepository.listMetals(ctx.tenantId, ctx.userId);
  }

  async createMetal(ctx: TenantRequestContext, dto: CreateMetalTypeDto) {
    try {
      return await this.database.withTenantContext(
        { tenantId: ctx.tenantId, userId: ctx.userId },
        async (tx) => {
          const [created] = await tx
            .insert(metalTypes)
            .values({
              tenantId: ctx.tenantId,
              code: dto.code,
              name: dto.name,
              symbol: dto.symbol ?? null,
            })
            .returning();
          return created!;
        },
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes('uq_metal_types_tenant_code')) {
        throw new ConflictException(`Metal code "${dto.code}" already exists`);
      }
      throw error;
    }
  }

  async listPurities(ctx: TenantRequestContext, metalTypeId?: string) {
    return this.catalogRepository.listPurities(ctx.tenantId, ctx.userId, metalTypeId);
  }

  async createPurity(ctx: TenantRequestContext, dto: CreatePurityMasterDto) {
    try {
      return await this.database.withTenantContext(
        { tenantId: ctx.tenantId, userId: ctx.userId },
        async (tx) => {
          const [created] = await tx
            .insert(purityMasters)
            .values({
              tenantId: ctx.tenantId,
              metalTypeId: dto.metalTypeId,
              code: dto.code,
              name: dto.name,
              karat: dto.karat ?? null,
              finenessPercent: dto.finenessPercent,
            })
            .returning();
          return created!;
        },
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes('uq_purity_masters_tenant_metal_code')) {
        throw new ConflictException(`Purity code "${dto.code}" already exists for this metal`);
      }
      throw error;
    }
  }

  async listProducts(ctx: TenantRequestContext, query: ListProductsQueryDto) {
    const { items, total } = await this.catalogRepository.listProducts(
      ctx.tenantId,
      ctx.userId,
      query,
    );
    return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
  }

  async getProductDetails(ctx: TenantRequestContext, productId: string) {
    const details = await this.catalogRepository.findProductDetails(
      ctx.tenantId,
      ctx.userId,
      productId,
    );
    if (!details) {
      throw new NotFoundException('Product not found');
    }
    return details;
  }

  async createProduct(ctx: TenantRequestContext, dto: CreateProductDto, requestId?: string) {
    const netWeight = JewelleryPricingUtil.computeNetWeight(dto.grossWeight, dto.stoneWeight);

    try {
      return await this.database.withTenantContext(
        { tenantId: ctx.tenantId, userId: ctx.userId },
        async (tx) => {
          const [product] = await tx
            .insert(products)
            .values({
              tenantId: ctx.tenantId,
              categoryId: dto.categoryId,
              metalTypeId: dto.metalTypeId,
              purityId: dto.purityId,
              name: dto.name,
              productCode: dto.productCode,
              sku: dto.sku,
              primaryBarcode: dto.barcode ?? null,
              pricingMethod: dto.pricingMethod,
              makingChargeType: dto.makingChargeType,
              makingCharges: dto.makingCharges,
              wastagePercent: dto.wastagePercent,
              grossWeight: dto.grossWeight,
              stoneWeight: dto.stoneWeight,
              netWeight,
              stoneDetails: dto.stoneDetails,
              hsnCode: dto.hsnCode,
              gstRate: dto.gstRate,
              supplierName: dto.supplierName ?? null,
              purchaseCost: dto.purchaseCost,
              sellingPrice: dto.sellingPrice,
              isSerialized: dto.isSerialized,
              reorderLevel: dto.reorderLevel,
              status: dto.status,
            })
            .returning();

          if (dto.barcode) {
            await tx.insert(productBarcodes).values({
              tenantId: ctx.tenantId,
              productId: product!.id,
              barcode: dto.barcode,
              barcodeFormat: 'CODE128',
              status: 'ACTIVE',
              assignedByUserId: ctx.userId,
              printPayload: {
                productCode: product!.productCode,
                sku: product!.sku,
                grossWeight: product!.grossWeight,
                netWeight: product!.netWeight,
              },
            });
          }

          await this.auditLogs.record(
            {
              tenantId: ctx.tenantId,
              actorUserId: ctx.userId,
              action: 'PRODUCT_CREATED',
              resourceType: 'product',
              resourceId: product!.id,
              requestId,
              metadata: { sku: product!.sku, productCode: product!.productCode },
            },
            tx,
          );

          return product!;
        },
      );
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('uq_products_tenant_code')) {
          throw new ConflictException(`Product code "${dto.productCode}" already exists`);
        }
        if (error.message.includes('uq_products_tenant_sku')) {
          throw new ConflictException(`SKU "${dto.sku}" already exists`);
        }
        if (error.message.includes('uq_product_barcodes_tenant_barcode')) {
          throw new ConflictException(`Barcode "${dto.barcode}" is already assigned`);
        }
      }
      throw error;
    }
  }

  async updateProduct(
    ctx: TenantRequestContext,
    productId: string,
    dto: UpdateProductDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        const [existing] = await tx
          .select()
          .from(products)
          .where(and(eq(products.tenantId, ctx.tenantId), eq(products.id, productId)))
          .limit(1);

        if (!existing) {
          throw new NotFoundException('Product not found');
        }

        const nextGross = dto.grossWeight ?? existing.grossWeight;
        const nextStone = dto.stoneWeight ?? existing.stoneWeight;
        const netWeight = JewelleryPricingUtil.computeNetWeight(nextGross, nextStone);

        const [updated] = await tx
          .update(products)
          .set({
            ...dto,
            netWeight,
            ...(dto.status === 'ARCHIVED' ? { archivedAt: new Date() } : {}),
          })
          .where(and(eq(products.tenantId, ctx.tenantId), eq(products.id, productId)))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            action: 'PRODUCT_UPDATED',
            resourceType: 'product',
            resourceId: productId,
            requestId,
          },
          tx,
        );

        return updated!;
      },
    );
  }

  async createVariant(ctx: TenantRequestContext, productId: string, dto: CreateVariantDto) {
    const netWeight = JewelleryPricingUtil.computeNetWeight(dto.grossWeight, dto.stoneWeight);

    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        const [created] = await tx
          .insert(productVariants)
          .values({
            tenantId: ctx.tenantId,
            productId,
            variantCode: dto.variantCode,
            sku: dto.sku,
            size: dto.size ?? null,
            length: dto.length ?? null,
            finish: dto.finish ?? null,
            grossWeight: dto.grossWeight,
            stoneWeight: dto.stoneWeight,
            netWeight,
            makingCharges: dto.makingCharges,
            sellingPrice: dto.sellingPrice,
          })
          .returning();
        return created!;
      },
    );
  }

  async uploadProductImage(
    ctx: TenantRequestContext,
    productId: string,
    dto: UploadProductImageDto,
    requestId?: string,
  ) {
    const buffer = validateAndDecodeProductImage(dto.base64Content, dto.contentType);
    await this.subscriptionsService.assertStorageQuotaAvailable(
      ctx.tenantId,
      ctx.userId,
      buffer.byteLength,
    );

    const stored = await this.storage.uploadObject({
      tenantId: ctx.tenantId,
      folder: `products/${productId}`,
      fileName: dto.fileName,
      contentType: dto.contentType,
      buffer,
    });

    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        const [image] = await tx
          .insert(productImages)
          .values({
            tenantId: ctx.tenantId,
            productId,
            storageKey: stored.key,
            contentType: stored.contentType,
            sizeBytes: stored.sizeBytes,
            isPrimary: dto.isPrimary,
            sortOrder: dto.sortOrder,
          })
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            action: 'PRODUCT_IMAGE_UPLOADED',
            resourceType: 'product_image',
            resourceId: image!.id,
            requestId,
          },
          tx,
        );

        return image!;
      },
    );
  }

  async deleteProductImage(
    ctx: TenantRequestContext,
    productId: string,
    imageId: string,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        const [deleted] = await tx
          .delete(productImages)
          .where(
            and(
              eq(productImages.tenantId, ctx.tenantId),
              eq(productImages.productId, productId),
              eq(productImages.id, imageId),
            ),
          )
          .returning();

        if (!deleted) {
          throw new NotFoundException('Product image not found');
        }

        await this.storage.deleteObject(deleted.storageKey).catch(() => undefined);
        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            action: 'PRODUCT_IMAGE_DELETED',
            resourceType: 'product_image',
            resourceId: imageId,
            requestId,
          },
          tx,
        );

        return { deleted: true };
      },
    );
  }
}
