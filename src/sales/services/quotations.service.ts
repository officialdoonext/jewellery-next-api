import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { MoneyMath } from '../../common/utils/decimal.util';
import { DatabaseService } from '../../database/database.service';
import { orderItems, orders, quotationItems, quotations } from '../../database/schema/sales.schema';
import type { ConvertQuotationDto, CreateQuotationDto, UpdateQuotationDto } from '../dto/sales.dto';
import { SalesRepository } from '../repositories/sales.repository';
import { BillingCalculator } from '../utils/billing-calculator.util';
import { InvoiceSequencesService } from './invoice-sequences.service';
import { InvoicesService } from './invoices.service';

@Injectable()
export class QuotationsService {
  constructor(
    private readonly salesRepository: SalesRepository,
    private readonly sequencesService: InvoiceSequencesService,
    private readonly invoicesService: InvoicesService,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  private assertBranchAuthorized(ctx: TenantRequestContext, branchId: string): void {
    if (!ctx.hasAllBranchAccess && !ctx.authorizedBranchIds.includes(branchId)) {
      throw new ForbiddenException('Access to this branch quotations is not authorized');
    }
  }

  async createQuotation(ctx: TenantRequestContext, dto: CreateQuotationDto, requestId?: string) {
    this.assertBranchAuthorized(ctx, dto.branchId);

    return this.database.withTenantContext(
      {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        branchId: dto.branchId,
        hasAllBranchAccess: ctx.hasAllBranchAccess,
      },
      async (tx) => {
        const customer = await this.salesRepository.findCustomerByIdInTx(
          tx,
          ctx.tenantId,
          dto.customerId,
        );
        if (!customer) {
          throw new NotFoundException('Customer not found in current tenant');
        }

        const resolvedLines = await this.salesRepository.resolveBillingLinesInTx(
          tx,
          ctx.tenantId,
          dto.branchId,
          dto.items,
        );
        const calculated = BillingCalculator.calculateInvoice(resolvedLines, dto.discountAmount);

        const seq = await this.sequencesService.allocateNextNumber(tx, {
          tenantId: ctx.tenantId,
          branchId: dto.branchId,
          documentType: 'QUOTATION',
          documentDate: dto.quotationDate,
        });

        const subtotal = MoneyMath.add(calculated.taxableAmount, calculated.discountAmount);

        const [created] = await tx
          .insert(quotations)
          .values({
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            customerId: dto.customerId,
            quotationNumber: seq.documentNumber,
            quotationDate: dto.quotationDate,
            expiryDate: dto.expiryDate,
            status: 'DRAFT',
            subtotalAmount: MoneyMath.toCurrencyString(subtotal, 4),
            discountAmount: calculated.discountAmount,
            taxableAmount: calculated.taxableAmount,
            taxAmount: calculated.taxAmount,
            roundOffAmount: calculated.roundOffAmount,
            grandTotal: calculated.grandTotal,
            notes: dto.notes ?? null,
            createdByUserId: ctx.userId,
          })
          .returning();

        const insertedItems = await tx
          .insert(quotationItems)
          .values(
            calculated.lines.map((line, idx) => {
              const src = resolvedLines[idx]!;
              return {
                tenantId: ctx.tenantId,
                branchId: dto.branchId,
                quotationId: created!.id,
                productId: src.productId,
                variantId: src.variantId,
                barcode: src.barcode,
                itemName: src.itemName,
                purityCode: src.purityCode,
                quantity: line.quantity,
                pricingMethod: src.pricingMethod,
                grossWeight: line.totalGrossWeight,
                stoneWeight: line.totalStoneWeight,
                netWeight: line.totalNetWeight,
                metalRatePerGram: line.appliedGoldRatePerGram,
                metalValue: line.metalValue,
                wastageType: src.wastageType,
                wastageValue: src.wastageValue,
                wastageAmount: line.wastageAmount,
                makingChargeType: src.makingChargeType,
                makingChargeInput: src.makingChargeInput,
                makingChargeAmount: line.makingChargeAmount,
                stoneValue: line.stoneValue,
                discountAmount: line.discountAmount,
                taxableAmount: line.taxableAmount,
                gstRate: line.gstRate,
                gstAmount: line.gstAmount,
                lineTotal: line.lineTotal,
              };
            }),
          )
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            actorUserId: ctx.userId,
            action: 'QUOTATION_CREATED',
            resourceType: 'quotation',
            resourceId: created!.id,
            requestId,
          },
          tx,
        );

        return { ...created!, items: insertedItems };
      },
    );
  }

  async listQuotations(ctx: TenantRequestContext, page: number, limit: number, branchId?: string) {
    if (branchId) {
      this.assertBranchAuthorized(ctx, branchId);
    }
    const { items, total } = await this.salesRepository.listQuotations(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      page,
      limit,
      branchId,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getQuotationDetails(ctx: TenantRequestContext, quotationId: string) {
    const quotation = await this.salesRepository.findQuotationDetails(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      quotationId,
    );
    if (!quotation) {
      throw new NotFoundException('Quotation not found');
    }
    this.assertBranchAuthorized(ctx, quotation.branchId);
    return quotation;
  }

  async updateQuotation(
    ctx: TenantRequestContext,
    quotationId: string,
    dto: UpdateQuotationDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [existing] = await tx
          .select()
          .from(quotations)
          .where(and(eq(quotations.tenantId, ctx.tenantId), eq(quotations.id, quotationId)))
          .for('update')
          .limit(1);

        if (!existing) {
          throw new NotFoundException('Quotation not found');
        }
        this.assertBranchAuthorized(ctx, existing.branchId);
        if (existing.status === 'CONVERTED') {
          throw new BadRequestException('Converted quotation cannot be modified');
        }

        let updatedTotals = {
          subtotalAmount: existing.subtotalAmount,
          discountAmount: existing.discountAmount,
          taxableAmount: existing.taxableAmount,
          taxAmount: existing.taxAmount,
          roundOffAmount: existing.roundOffAmount,
          grandTotal: existing.grandTotal,
        };

        if (dto.items && dto.items.length > 0) {
          const resolvedLines = await this.salesRepository.resolveBillingLinesInTx(
            tx,
            ctx.tenantId,
            existing.branchId,
            dto.items,
          );
          const calculated = BillingCalculator.calculateInvoice(
            resolvedLines,
            dto.discountAmount ?? existing.discountAmount,
          );
          const subtotal = MoneyMath.add(calculated.taxableAmount, calculated.discountAmount);
          updatedTotals = {
            subtotalAmount: MoneyMath.toCurrencyString(subtotal, 4),
            discountAmount: calculated.discountAmount,
            taxableAmount: calculated.taxableAmount,
            taxAmount: calculated.taxAmount,
            roundOffAmount: calculated.roundOffAmount,
            grandTotal: calculated.grandTotal,
          };

          await tx
            .delete(quotationItems)
            .where(
              and(
                eq(quotationItems.tenantId, ctx.tenantId),
                eq(quotationItems.quotationId, quotationId),
              ),
            );

          await tx.insert(quotationItems).values(
            calculated.lines.map((line, idx) => {
              const src = resolvedLines[idx]!;
              return {
                tenantId: ctx.tenantId,
                branchId: existing.branchId,
                quotationId,
                productId: src.productId,
                variantId: src.variantId,
                barcode: src.barcode,
                itemName: src.itemName,
                purityCode: src.purityCode,
                quantity: line.quantity,
                pricingMethod: src.pricingMethod,
                grossWeight: line.totalGrossWeight,
                stoneWeight: line.totalStoneWeight,
                netWeight: line.totalNetWeight,
                metalRatePerGram: line.appliedGoldRatePerGram,
                metalValue: line.metalValue,
                wastageType: src.wastageType,
                wastageValue: src.wastageValue,
                wastageAmount: line.wastageAmount,
                makingChargeType: src.makingChargeType,
                makingChargeInput: src.makingChargeInput,
                makingChargeAmount: line.makingChargeAmount,
                stoneValue: line.stoneValue,
                discountAmount: line.discountAmount,
                taxableAmount: line.taxableAmount,
                gstRate: line.gstRate,
                gstAmount: line.gstAmount,
                lineTotal: line.lineTotal,
              };
            }),
          );
        }

        const [updated] = await tx
          .update(quotations)
          .set({
            ...(dto.quotationDate ? { quotationDate: dto.quotationDate } : {}),
            ...(dto.expiryDate ? { expiryDate: dto.expiryDate } : {}),
            ...(dto.status ? { status: dto.status } : {}),
            ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
            ...updatedTotals,
          })
          .where(eq(quotations.id, quotationId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: existing.branchId,
            actorUserId: ctx.userId,
            action: 'QUOTATION_UPDATED',
            resourceType: 'quotation',
            resourceId: quotationId,
            requestId,
          },
          tx,
        );

        return updated!;
      },
    );
  }

  async convertQuotation(
    ctx: TenantRequestContext,
    quotationId: string,
    dto: ConvertQuotationDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [quotation] = await tx
          .select()
          .from(quotations)
          .where(and(eq(quotations.tenantId, ctx.tenantId), eq(quotations.id, quotationId)))
          .for('update')
          .limit(1);

        if (!quotation) {
          throw new NotFoundException('Quotation not found');
        }
        this.assertBranchAuthorized(ctx, quotation.branchId);
        if (quotation.status === 'CONVERTED' || quotation.status === 'CANCELLED') {
          throw new BadRequestException(`Quotation is already ${quotation.status}`);
        }
        if (new Date(`${quotation.expiryDate}T23:59:59Z`) < new Date()) {
          throw new BadRequestException('Expired quotation cannot be converted');
        }

        const items = await tx
          .select()
          .from(quotationItems)
          .where(
            and(
              eq(quotationItems.tenantId, ctx.tenantId),
              eq(quotationItems.quotationId, quotationId),
            ),
          );

        const today = new Date().toISOString().slice(0, 10);

        if (dto.target === 'ORDER') {
          const orderSeq = await this.sequencesService.allocateNextNumber(tx, {
            tenantId: ctx.tenantId,
            branchId: quotation.branchId,
            documentType: 'ORDER',
            documentDate: today,
          });

          const [createdOrder] = await tx
            .insert(orders)
            .values({
              tenantId: ctx.tenantId,
              branchId: quotation.branchId,
              customerId: quotation.customerId,
              quotationId: quotation.id,
              orderNumber: orderSeq.documentNumber,
              orderDate: today,
              expectedDeliveryDate: dto.expectedDeliveryDate ?? null,
              status: 'CONFIRMED',
              estimatedTotal: quotation.grandTotal,
              advancePaid: '0.0000',
              remainingAmount: quotation.grandTotal,
              assignedEmployeeId: ctx.userId,
              statusHistory: [
                {
                  status: 'CONFIRMED',
                  changedAt: new Date().toISOString(),
                  changedBy: ctx.userId,
                  notes: `Converted from quotation ${quotation.quotationNumber}`,
                },
              ],
              createdByUserId: ctx.userId,
            })
            .returning();

          await tx.insert(orderItems).values(
            items.map((item) => ({
              tenantId: ctx.tenantId,
              branchId: quotation.branchId,
              orderId: createdOrder!.id,
              productId: item.productId,
              itemDescription: item.itemName,
              purityCode: item.purityCode,
              estimatedGrossWeight: item.grossWeight,
              estimatedNetWeight: item.netWeight,
              quantity: item.quantity,
              customSpecifications: { quotationItemId: item.id },
              estimatedPrice: item.lineTotal,
            })),
          );

          await tx
            .update(quotations)
            .set({ status: 'CONVERTED', convertedOrderId: createdOrder!.id })
            .where(eq(quotations.id, quotation.id));

          return { convertedTo: 'ORDER', order: createdOrder! };
        }

        const createdInvoice = await this.invoicesService.createInvoiceInTx(
          tx,
          ctx,
          {
            branchId: quotation.branchId,
            customerId: quotation.customerId,
            invoiceDate: today,
            saveAsDraft: dto.saveInvoiceAsDraft,
            discountAmount: quotation.discountAmount,
            roundingRule: 'NEAREST_UNIT',
            quotationId: quotation.id,
            notes: `Converted from quotation ${quotation.quotationNumber}`,
            items: items.map((item) => ({
              productId: item.productId,
              variantId: item.variantId ?? undefined,
              barcode: item.barcode ?? undefined,
              quantity: item.quantity,
              grossWeight: MoneyMath.div(item.grossWeight, item.quantity).toFixed(4),
              stoneWeight: MoneyMath.div(item.stoneWeight, item.quantity).toFixed(4),
              metalRatePerGram: item.metalRatePerGram,
              wastageType: item.wastageType,
              wastageValue: item.wastageValue,
              makingChargeType: item.makingChargeType,
              makingChargeInput: item.makingChargeInput,
              stoneValue: MoneyMath.div(item.stoneValue, item.quantity).toFixed(4),
              discountAmount: item.discountAmount,
              gstRate: item.gstRate,
            })),
          },
          undefined,
          requestId,
        );

        await tx
          .update(quotations)
          .set({ status: 'CONVERTED', convertedInvoiceId: createdInvoice.id })
          .where(eq(quotations.id, quotation.id));

        return { convertedTo: 'INVOICE', invoice: createdInvoice };
      },
    );
  }
}
