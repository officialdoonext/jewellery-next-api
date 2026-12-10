import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import { DatabaseService } from '../../database/database.service';
import { productBarcodes, products } from '../../database/schema/products.schema';
import { RedisService } from '../../redis/redis.service';
import type { AssignBarcodeDto, GenerateBarcodeDto, ReplaceBarcodeDto } from '../dto/barcodes.dto';
import { BarcodesRepository } from '../repositories/barcodes.repository';

function computeEan13CheckDigit(twelveDigits: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = Number(twelveDigits[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  return String((10 - (sum % 10)) % 10);
}

function buildGeneratedCode(format: 'CODE128' | 'EAN13' | 'QR' | 'CUSTOM', prefix: string): string {
  if (format === 'EAN13') {
    const digits = String(BigInt('0x' + randomBytes(6).toString('hex')))
      .padStart(12, '0')
      .slice(0, 12);
    return `${digits}${computeEan13CheckDigit(digits)}`;
  }
  const token = randomBytes(5).toString('hex').toUpperCase();
  return `${prefix}-${token}`;
}

@Injectable()
export class BarcodesService {
  constructor(
    private readonly barcodesRepository: BarcodesRepository,
    private readonly database: DatabaseService,
    private readonly redisService: RedisService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async generateBarcode(ctx: TenantRequestContext, dto: GenerateBarcodeDto, requestId?: string) {
    const barcode = buildGeneratedCode(dto.format, dto.prefix);
    return this.assignBarcode(
      ctx,
      {
        productId: dto.productId,
        variantId: dto.variantId,
        branchId: dto.branchId,
        barcode,
        format: dto.format,
        printPayload: dto.printPayload,
      },
      requestId,
    );
  }

  async assignBarcode(ctx: TenantRequestContext, dto: AssignBarcodeDto, requestId?: string) {
    try {
      const created = await this.database.withTenantContext(
        { tenantId: ctx.tenantId, userId: ctx.userId },
        async (tx) => {
          const [product] = await tx
            .select()
            .from(products)
            .where(and(eq(products.tenantId, ctx.tenantId), eq(products.id, dto.productId)))
            .limit(1);

          if (!product) {
            throw new NotFoundException('Product not found in current tenant');
          }

          const [record] = await tx
            .insert(productBarcodes)
            .values({
              tenantId: ctx.tenantId,
              productId: dto.productId,
              variantId: dto.variantId ?? null,
              branchId: dto.branchId ?? null,
              barcode: dto.barcode,
              barcodeFormat: dto.format,
              status: 'ACTIVE',
              assignedByUserId: ctx.userId,
              printPayload: {
                productCode: product.productCode,
                sku: product.sku,
                grossWeight: product.grossWeight,
                netWeight: product.netWeight,
                ...dto.printPayload,
              },
            })
            .returning();

          if (!product.primaryBarcode) {
            await tx
              .update(products)
              .set({ primaryBarcode: dto.barcode })
              .where(and(eq(products.tenantId, ctx.tenantId), eq(products.id, product.id)));
          }

          await this.auditLogs.record(
            {
              tenantId: ctx.tenantId,
              branchId: dto.branchId ?? null,
              actorUserId: ctx.userId,
              action: 'BARCODE_ASSIGNED',
              resourceType: 'product_barcode',
              resourceId: record!.id,
              requestId,
              metadata: { barcode: dto.barcode, productId: dto.productId },
            },
            tx,
          );

          return record!;
        },
      );

      await this.redisService.del(`barcode:${ctx.tenantId}:${dto.barcode}`).catch(() => undefined);
      return created;
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('uq_product_barcodes_tenant_barcode') ||
          error.message.includes('duplicate key'))
      ) {
        throw new ConflictException(`Barcode "${dto.barcode}" already exists for this tenant`);
      }
      throw error;
    }
  }

  async lookupBarcode(ctx: TenantRequestContext, barcode: string) {
    const cacheKey = `barcode:${ctx.tenantId}:${barcode}`;
    try {
      const cached = await this.redisService.getJson<Record<string, unknown>>(cacheKey);
      if (cached) {
        return cached;
      }
    } catch {
      // Fall back cleanly to indexed PostgreSQL query
    }

    const record = await this.barcodesRepository.findExactByBarcode(
      ctx.tenantId,
      ctx.userId,
      barcode,
    );
    if (!record) {
      throw new NotFoundException(`Barcode "${barcode}" not found`);
    }

    if (record.barcodeStatus === 'ACTIVE') {
      await this.redisService.setJson(cacheKey, record, 300).catch(() => undefined);
    }

    return record;
  }

  async validateBarcode(ctx: TenantRequestContext, barcode: string) {
    const record = await this.barcodesRepository.findExactByBarcode(
      ctx.tenantId,
      ctx.userId,
      barcode,
    );
    return {
      barcode,
      exists: Boolean(record),
      isAvailableForAssignment: !record,
      status: record?.barcodeStatus ?? null,
      productId: record?.productId ?? null,
    };
  }

  async getPrintData(ctx: TenantRequestContext, barcode: string) {
    const record = await this.lookupBarcode(ctx, barcode);
    return {
      barcode: record.barcode,
      format: record.barcodeFormat,
      status: record.barcodeStatus,
      productName: record.productName,
      productCode: record.productCode,
      sku: record.sku,
      metal: record.metalName,
      purity: record.purityCode,
      grossWeight: record.grossWeight,
      stoneWeight: record.stoneWeight,
      netWeight: record.netWeight,
      hsnCode: record.hsnCode,
      printPayload: record.printPayload,
    };
  }

  async replaceBarcode(
    ctx: TenantRequestContext,
    barcodeId: string,
    dto: ReplaceBarcodeDto,
    requestId?: string,
  ) {
    const nextCode = dto.newBarcode ?? buildGeneratedCode(dto.format, 'GNX');

    const result = await this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        const [existing] = await tx
          .select()
          .from(productBarcodes)
          .where(and(eq(productBarcodes.tenantId, ctx.tenantId), eq(productBarcodes.id, barcodeId)))
          .limit(1);

        if (!existing) {
          throw new NotFoundException('Barcode record not found');
        }
        if (existing.status !== 'ACTIVE') {
          throw new BadRequestException('Only ACTIVE barcodes can be replaced');
        }

        const [replacement] = await tx
          .insert(productBarcodes)
          .values({
            tenantId: ctx.tenantId,
            productId: existing.productId,
            variantId: existing.variantId,
            branchId: existing.branchId,
            barcode: nextCode,
            barcodeFormat: dto.format,
            status: 'ACTIVE',
            assignedByUserId: ctx.userId,
            printPayload: existing.printPayload,
          })
          .returning();

        await tx
          .update(productBarcodes)
          .set({
            status: 'REPLACED',
            replacedByBarcodeId: replacement!.id,
            replacementReason: dto.reason,
            replacedAt: new Date(),
            replacedByUserId: ctx.userId,
          })
          .where(eq(productBarcodes.id, existing.id));

        await tx
          .update(products)
          .set({ primaryBarcode: nextCode })
          .where(
            and(
              eq(products.tenantId, ctx.tenantId),
              eq(products.id, existing.productId),
              eq(products.primaryBarcode, existing.barcode),
            ),
          );

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            action: 'BARCODE_REPLACED',
            resourceType: 'product_barcode',
            resourceId: existing.id,
            requestId,
            metadata: { oldBarcode: existing.barcode, newBarcode: nextCode, reason: dto.reason },
          },
          tx,
        );

        return { previousBarcode: existing.barcode, replacement: replacement! };
      },
    );

    await this.redisService
      .del(`barcode:${ctx.tenantId}:${result.previousBarcode}`)
      .catch(() => undefined);

    return result;
  }

  async getHistory(ctx: TenantRequestContext, productId: string) {
    return this.barcodesRepository.getBarcodeHistory(ctx.tenantId, ctx.userId, productId);
  }
}
