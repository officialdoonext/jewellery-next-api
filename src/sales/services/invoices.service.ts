import { randomBytes } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import { and, eq, inArray } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { MoneyMath } from '../../common/utils/decimal.util';
import { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import { productBarcodes } from '../../database/schema/products.schema';
import { invoiceItems, invoices } from '../../database/schema/sales.schema';
import { StockService } from '../../inventory/services/stock.service';
import { QUEUE_NAMES } from '../../queue/queue.constants';
import { STORAGE_PORT, type StoragePort } from '../../storage/storage.port';
import type {
  CancelInvoiceDto,
  CreateInvoiceDto,
  ListInvoicesQueryDto,
  ShareInvoiceDto,
  UpdateDraftInvoiceDto,
} from '../dto/sales.dto';
import { SalesRepository } from '../repositories/sales.repository';
import { BillingCalculator } from '../utils/billing-calculator.util';
import { InvoiceSequencesService } from './invoice-sequences.service';

const MAX_DISCOUNT_PERCENT_WITHOUT_APPROVAL = MoneyMath.from(5);

function buildMinimalInvoicePdf(invoice: {
  invoiceNumber: string;
  invoiceDate: string;
  grandTotal: string;
  taxAmount: string;
}): Buffer {
  const text = `GAMANEXT JEWELLERY ERP - TAX INVOICE ${invoice.invoiceNumber} | Date: ${invoice.invoiceDate} | Tax: ${invoice.taxAmount} | Grand Total: ${invoice.grandTotal}`;
  const safeText = text.replace(/[()\\]/g, '');
  const content = `BT /F1 11 Tf 40 740 Td (${safeText}) Tj ET`;
  const pdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj\n5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\nxref\n0 6\n0000000000 65535 f \ntrailer << /Size 6 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

@Injectable()
export class InvoicesService {
  constructor(
    private readonly salesRepository: SalesRepository,
    private readonly sequencesService: InvoiceSequencesService,
    private readonly stockService: StockService,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @InjectQueue(QUEUE_NAMES.PDF_GENERATION) private readonly pdfQueue: Queue,
    @InjectQueue(QUEUE_NAMES.NOTIFICATIONS) private readonly notificationsQueue: Queue,
  ) {}

  assertBranchAuthorized(ctx: TenantRequestContext, branchId: string): void {
    if (!ctx.hasAllBranchAccess && !ctx.authorizedBranchIds.includes(branchId)) {
      throw new ForbiddenException('Access to this branch sales operations is not authorized');
    }
  }

  private assertDiscountAuthorized(
    ctx: TenantRequestContext,
    preDiscountTaxablePlusDiscount: string,
    totalDiscountAmount: string,
  ): string | null {
    const gross = MoneyMath.from(preDiscountTaxablePlusDiscount);
    const discount = MoneyMath.from(totalDiscountAmount);
    if (discount.lte(0) || gross.lte(0)) {
      return null;
    }

    const discountPct = MoneyMath.mul(MoneyMath.div(discount, gross), 100);
    if (discountPct.gt(MAX_DISCOUNT_PERCENT_WITHOUT_APPROVAL)) {
      if (!ctx.permissions.includes('sales:approve')) {
        throw new ForbiddenException(
          'Requested discount exceeds self-approval threshold and requires sales:approve permission',
        );
      }
      return ctx.userId;
    }
    return null;
  }

  async createInvoice(
    ctx: TenantRequestContext,
    dto: CreateInvoiceDto,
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
      async (tx) => this.createInvoiceInTx(tx, ctx, dto, idempotencyKey, requestId),
    );
  }

  async createInvoiceInTx(
    tx: DrizzleTransaction,
    ctx: TenantRequestContext,
    dto: CreateInvoiceDto,
    idempotencyKey?: string,
    requestId?: string,
  ) {
    if (idempotencyKey) {
      const [existing] = await tx
        .select()
        .from(invoices)
        .where(
          and(eq(invoices.tenantId, ctx.tenantId), eq(invoices.idempotencyKey, idempotencyKey)),
        )
        .limit(1);
      if (existing) {
        return existing;
      }
    }

    const customer = await this.salesRepository.findCustomerByIdInTx(
      tx,
      ctx.tenantId,
      dto.customerId,
    );
    if (!customer) {
      throw new NotFoundException('Customer not found in current tenant');
    }
    if (customer.status === 'BLOCKED') {
      throw new BadRequestException('Cannot create invoice for a blocked customer');
    }

    const resolvedLines = await this.salesRepository.resolveBillingLinesInTx(
      tx,
      ctx.tenantId,
      dto.branchId,
      dto.items,
    );

    const calculated = BillingCalculator.calculateInvoice(
      resolvedLines,
      dto.discountAmount,
      dto.roundingRule,
    );

    const preDiscountTotal = MoneyMath.add(calculated.taxableAmount, calculated.discountAmount);
    const discountApprovedBy = this.assertDiscountAuthorized(
      ctx,
      preDiscountTotal.toFixed(4),
      calculated.discountAmount,
    );

    let invoiceNumber: string;
    let financialYear: string;
    if (dto.saveAsDraft) {
      financialYear = this.sequencesService.computeFinancialYear(dto.invoiceDate);
      invoiceNumber = `DRAFT-${randomBytes(5).toString('hex').toUpperCase()}`;
    } else {
      const seq = await this.sequencesService.allocateNextNumber(tx, {
        tenantId: ctx.tenantId,
        branchId: dto.branchId,
        documentType: 'INVOICE',
        documentDate: dto.invoiceDate,
      });
      invoiceNumber = seq.documentNumber;
      financialYear = seq.financialYear;
    }

    const now = new Date();
    const [created] = await tx
      .insert(invoices)
      .values({
        tenantId: ctx.tenantId,
        branchId: dto.branchId,
        customerId: dto.customerId,
        orderId: dto.orderId ?? null,
        quotationId: dto.quotationId ?? null,
        invoiceNumber,
        financialYear,
        invoiceDate: dto.invoiceDate,
        status: dto.saveAsDraft ? 'DRAFT' : 'CONFIRMED',
        paymentStatus: 'UNPAID',
        totalGrossWeight: calculated.totalGrossWeight,
        totalStoneWeight: calculated.totalStoneWeight,
        totalNetWeight: calculated.totalNetWeight,
        totalMetalValue: calculated.totalMetalValue,
        totalMakingCharges: calculated.totalMakingCharges,
        totalWastageAmount: calculated.totalWastageAmount,
        totalStoneValue: calculated.totalStoneValue,
        discountAmount: calculated.discountAmount,
        discountApprovedBy,
        taxableAmount: calculated.taxableAmount,
        taxAmount: calculated.taxAmount,
        roundOffAmount: calculated.roundOffAmount,
        grandTotal: calculated.grandTotal,
        paidAmount: '0.0000',
        balanceDue: calculated.grandTotal,
        idempotencyKey: idempotencyKey ?? null,
        confirmedAt: dto.saveAsDraft ? null : now,
        confirmedByUserId: dto.saveAsDraft ? null : ctx.userId,
        pricingSnapshot: { roundingRule: dto.roundingRule },
        notes: dto.notes ?? null,
        createdByUserId: ctx.userId,
      })
      .returning();

    const itemRows = calculated.lines.map((calcLine, idx) => {
      const src = resolvedLines[idx]!;
      return {
        tenantId: ctx.tenantId,
        branchId: dto.branchId,
        invoiceId: created!.id,
        productId: src.productId,
        variantId: src.variantId,
        barcodeId: src.barcodeId,
        barcode: src.barcode,
        itemName: src.itemName,
        productCode: src.productCode,
        hsnCode: src.hsnCode,
        purityCode: src.purityCode,
        quantity: calcLine.quantity,
        pricingMethod: src.pricingMethod,
        grossWeight: calcLine.totalGrossWeight,
        stoneWeight: calcLine.totalStoneWeight,
        netWeight: calcLine.totalNetWeight,
        appliedGoldRatePerGram: calcLine.appliedGoldRatePerGram,
        metalValue: calcLine.metalValue,
        wastageType: src.wastageType,
        wastageValue: src.wastageValue,
        wastageWeight: calcLine.wastageWeight,
        wastageAmount: calcLine.wastageAmount,
        makingChargeType: src.makingChargeType,
        makingChargeInput: src.makingChargeInput,
        makingChargeAmount: calcLine.makingChargeAmount,
        stoneValue: calcLine.stoneValue,
        discountAmount: calcLine.discountAmount,
        taxableAmount: calcLine.taxableAmount,
        gstRate: calcLine.gstRate,
        gstAmount: calcLine.gstAmount,
        lineTotal: calcLine.lineTotal,
      };
    });

    const insertedItems = await tx.insert(invoiceItems).values(itemRows).returning();

    if (!dto.saveAsDraft) {
      await this.deductStockForItemsInTx(
        tx,
        ctx,
        created!.id,
        dto.branchId,
        insertedItems,
        requestId,
      );
    }

    await this.auditLogs.record(
      {
        tenantId: ctx.tenantId,
        branchId: dto.branchId,
        actorUserId: ctx.userId,
        action: dto.saveAsDraft ? 'INVOICE_DRAFT_CREATED' : 'INVOICE_CONFIRMED',
        resourceType: 'invoice',
        resourceId: created!.id,
        requestId,
        metadata: { invoiceNumber, grandTotal: calculated.grandTotal },
      },
      tx,
    );

    return { ...created!, items: insertedItems };
  }

  private async deductStockForItemsInTx(
    tx: DrizzleTransaction,
    ctx: TenantRequestContext,
    invoiceId: string,
    branchId: string,
    items: Array<{
      productId: string;
      variantId: string | null;
      barcodeId: string | null;
      quantity: number;
      grossWeight: string;
    }>,
    requestId?: string,
  ) {
    const soldBarcodeIds: string[] = [];

    for (const item of items) {
      await this.stockService.applyMovementInTx(
        tx,
        {
          tenantId: ctx.tenantId,
          branchId,
          productId: item.productId,
          variantId: item.variantId,
          movementType: 'OUTWARD',
          quantity: item.quantity,
          weightGrams: item.grossWeight,
          referenceType: 'INVOICE',
          referenceId: invoiceId,
          notes: 'Stock deducted on invoice confirmation',
          performedBy: ctx.userId,
        },
        requestId,
      );
      if (item.barcodeId) {
        soldBarcodeIds.push(item.barcodeId);
      }
    }

    if (soldBarcodeIds.length > 0) {
      await tx
        .update(productBarcodes)
        .set({ status: 'SOLD' })
        .where(
          and(
            eq(productBarcodes.tenantId, ctx.tenantId),
            inArray(productBarcodes.id, soldBarcodeIds),
          ),
        );
    }
  }

  async updateDraft(
    ctx: TenantRequestContext,
    invoiceId: string,
    dto: UpdateDraftInvoiceDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [existing] = await tx
          .select()
          .from(invoices)
          .where(and(eq(invoices.tenantId, ctx.tenantId), eq(invoices.id, invoiceId)))
          .for('update')
          .limit(1);

        if (!existing) {
          throw new NotFoundException('Invoice not found');
        }
        this.assertBranchAuthorized(ctx, existing.branchId);

        if (existing.status !== 'DRAFT') {
          throw new BadRequestException(
            'Only DRAFT invoices can be edited; confirmed financial invoices are immutable',
          );
        }

        const resolvedLines = await this.salesRepository.resolveBillingLinesInTx(
          tx,
          ctx.tenantId,
          existing.branchId,
          dto.items,
        );
        const calculated = BillingCalculator.calculateInvoice(
          resolvedLines,
          dto.discountAmount ?? existing.discountAmount,
          dto.roundingRule,
        );

        const preDiscountTotal = MoneyMath.add(calculated.taxableAmount, calculated.discountAmount);
        const discountApprovedBy = this.assertDiscountAuthorized(
          ctx,
          preDiscountTotal.toFixed(4),
          calculated.discountAmount,
        );

        await tx
          .delete(invoiceItems)
          .where(
            and(eq(invoiceItems.tenantId, ctx.tenantId), eq(invoiceItems.invoiceId, invoiceId)),
          );

        const itemRows = calculated.lines.map((calcLine, idx) => {
          const src = resolvedLines[idx]!;
          return {
            tenantId: ctx.tenantId,
            branchId: existing.branchId,
            invoiceId,
            productId: src.productId,
            variantId: src.variantId,
            barcodeId: src.barcodeId,
            barcode: src.barcode,
            itemName: src.itemName,
            productCode: src.productCode,
            hsnCode: src.hsnCode,
            purityCode: src.purityCode,
            quantity: calcLine.quantity,
            pricingMethod: src.pricingMethod,
            grossWeight: calcLine.totalGrossWeight,
            stoneWeight: calcLine.totalStoneWeight,
            netWeight: calcLine.totalNetWeight,
            appliedGoldRatePerGram: calcLine.appliedGoldRatePerGram,
            metalValue: calcLine.metalValue,
            wastageType: src.wastageType,
            wastageValue: src.wastageValue,
            wastageWeight: calcLine.wastageWeight,
            wastageAmount: calcLine.wastageAmount,
            makingChargeType: src.makingChargeType,
            makingChargeInput: src.makingChargeInput,
            makingChargeAmount: calcLine.makingChargeAmount,
            stoneValue: calcLine.stoneValue,
            discountAmount: calcLine.discountAmount,
            taxableAmount: calcLine.taxableAmount,
            gstRate: calcLine.gstRate,
            gstAmount: calcLine.gstAmount,
            lineTotal: calcLine.lineTotal,
          };
        });

        const insertedItems = await tx.insert(invoiceItems).values(itemRows).returning();

        const [updated] = await tx
          .update(invoices)
          .set({
            invoiceDate: dto.invoiceDate ?? existing.invoiceDate,
            totalGrossWeight: calculated.totalGrossWeight,
            totalStoneWeight: calculated.totalStoneWeight,
            totalNetWeight: calculated.totalNetWeight,
            totalMetalValue: calculated.totalMetalValue,
            totalMakingCharges: calculated.totalMakingCharges,
            totalWastageAmount: calculated.totalWastageAmount,
            totalStoneValue: calculated.totalStoneValue,
            discountAmount: calculated.discountAmount,
            discountApprovedBy,
            taxableAmount: calculated.taxableAmount,
            taxAmount: calculated.taxAmount,
            roundOffAmount: calculated.roundOffAmount,
            grandTotal: calculated.grandTotal,
            balanceDue: calculated.grandTotal,
            notes: dto.notes ?? existing.notes,
          })
          .where(eq(invoices.id, invoiceId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: existing.branchId,
            actorUserId: ctx.userId,
            action: 'INVOICE_DRAFT_UPDATED',
            resourceType: 'invoice',
            resourceId: invoiceId,
            requestId,
          },
          tx,
        );

        return { ...updated!, items: insertedItems };
      },
    );
  }

  async confirmDraft(ctx: TenantRequestContext, invoiceId: string, requestId?: string) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [invoice] = await tx
          .select()
          .from(invoices)
          .where(and(eq(invoices.tenantId, ctx.tenantId), eq(invoices.id, invoiceId)))
          .for('update')
          .limit(1);

        if (!invoice) {
          throw new NotFoundException('Invoice not found');
        }
        this.assertBranchAuthorized(ctx, invoice.branchId);
        if (invoice.status !== 'DRAFT') {
          throw new BadRequestException(`Invoice is already ${invoice.status}`);
        }

        const items = await tx
          .select()
          .from(invoiceItems)
          .where(
            and(eq(invoiceItems.tenantId, ctx.tenantId), eq(invoiceItems.invoiceId, invoiceId)),
          );

        const seq = await this.sequencesService.allocateNextNumber(tx, {
          tenantId: ctx.tenantId,
          branchId: invoice.branchId,
          documentType: 'INVOICE',
          documentDate: invoice.invoiceDate,
        });

        await this.deductStockForItemsInTx(tx, ctx, invoice.id, invoice.branchId, items, requestId);

        const [confirmed] = await tx
          .update(invoices)
          .set({
            invoiceNumber: seq.documentNumber,
            financialYear: seq.financialYear,
            status: 'CONFIRMED',
            confirmedAt: new Date(),
            confirmedByUserId: ctx.userId,
          })
          .where(eq(invoices.id, invoiceId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: invoice.branchId,
            actorUserId: ctx.userId,
            action: 'INVOICE_CONFIRMED',
            resourceType: 'invoice',
            resourceId: invoiceId,
            requestId,
            metadata: { invoiceNumber: seq.documentNumber },
          },
          tx,
        );

        return { ...confirmed!, items };
      },
    );
  }

  async cancelInvoice(
    ctx: TenantRequestContext,
    invoiceId: string,
    dto: CancelInvoiceDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [invoice] = await tx
          .select()
          .from(invoices)
          .where(and(eq(invoices.tenantId, ctx.tenantId), eq(invoices.id, invoiceId)))
          .for('update')
          .limit(1);

        if (!invoice) {
          throw new NotFoundException('Invoice not found');
        }
        this.assertBranchAuthorized(ctx, invoice.branchId);
        if (invoice.status === 'CANCELLED') {
          throw new BadRequestException('Invoice is already cancelled');
        }

        const wasConfirmed = invoice.status === 'CONFIRMED';

        if (wasConfirmed) {
          const items = await tx
            .select()
            .from(invoiceItems)
            .where(
              and(eq(invoiceItems.tenantId, ctx.tenantId), eq(invoiceItems.invoiceId, invoiceId)),
            );

          const restoreBarcodes: string[] = [];
          for (const item of items) {
            await this.stockService.applyMovementInTx(
              tx,
              {
                tenantId: ctx.tenantId,
                branchId: invoice.branchId,
                productId: item.productId,
                variantId: item.variantId,
                movementType: 'ADJUSTMENT_IN',
                quantity: item.quantity,
                weightGrams: item.grossWeight,
                referenceType: 'INVOICE_CANCELLATION',
                referenceId: invoice.id,
                notes: `Reversal for cancelled invoice ${invoice.invoiceNumber}: ${dto.reason}`,
                performedBy: ctx.userId,
              },
              requestId,
            );
            if (item.barcodeId) {
              restoreBarcodes.push(item.barcodeId);
            }
          }

          if (restoreBarcodes.length > 0) {
            await tx
              .update(productBarcodes)
              .set({ status: 'ACTIVE' })
              .where(
                and(
                  eq(productBarcodes.tenantId, ctx.tenantId),
                  inArray(productBarcodes.id, restoreBarcodes),
                ),
              );
          }
        }

        const [cancelled] = await tx
          .update(invoices)
          .set({
            status: 'CANCELLED',
            cancelledAt: new Date(),
            cancelledByUserId: ctx.userId,
            cancellationReason: dto.reason,
          })
          .where(eq(invoices.id, invoiceId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: invoice.branchId,
            actorUserId: ctx.userId,
            action: 'INVOICE_CANCELLED',
            resourceType: 'invoice',
            resourceId: invoiceId,
            requestId,
            metadata: { reason: dto.reason, wasConfirmed },
          },
          tx,
        );

        return cancelled!;
      },
    );
  }

  async getInvoiceDetails(ctx: TenantRequestContext, invoiceId: string) {
    const details = await this.salesRepository.findInvoiceDetails(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      invoiceId,
    );
    if (!details) {
      throw new NotFoundException('Invoice not found');
    }
    this.assertBranchAuthorized(ctx, details.branchId);
    return details;
  }

  async listInvoices(ctx: TenantRequestContext, query: ListInvoicesQueryDto) {
    if (query.branchId) {
      this.assertBranchAuthorized(ctx, query.branchId);
    }
    const { items, total } = await this.salesRepository.listInvoices(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      ctx.authorizedBranchIds,
      query,
    );
    return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
  }

  async generateInvoicePdf(ctx: TenantRequestContext, invoiceId: string, requestId?: string) {
    const invoice = await this.getInvoiceDetails(ctx, invoiceId);
    const pdfBuffer = buildMinimalInvoicePdf(invoice);

    const uploaded = await this.storagePort.uploadObject({
      tenantId: ctx.tenantId,
      folder: 'invoices',
      fileName: `${invoice.id}.pdf`,
      contentType: 'application/pdf',
      buffer: pdfBuffer,
    });
    const key = uploaded.key;

    await this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        await tx
          .update(invoices)
          .set({ pdfStorageKey: key })
          .where(and(eq(invoices.tenantId, ctx.tenantId), eq(invoices.id, invoice.id)));

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: invoice.branchId,
            actorUserId: ctx.userId,
            action: 'INVOICE_PDF_GENERATED',
            resourceType: 'invoice',
            resourceId: invoice.id,
            requestId,
          },
          tx,
        );
      },
    );

    await this.pdfQueue.add(
      'generate-invoice-pdf',
      {
        tenantId: ctx.tenantId,
        branchId: invoice.branchId,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        storageKey: key,
      },
      { jobId: `invoice-pdf-${invoice.id}-${Date.now()}` },
    );

    const downloadUrl = await this.storagePort.createSignedReadUrl(key, 900);
    return {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      storageKey: key,
      downloadUrl,
    };
  }

  async getPrintData(ctx: TenantRequestContext, invoiceId: string) {
    const invoice = await this.getInvoiceDetails(ctx, invoiceId);
    return {
      invoiceNumber: invoice.invoiceNumber,
      financialYear: invoice.financialYear,
      invoiceDate: invoice.invoiceDate,
      status: invoice.status,
      paymentStatus: invoice.paymentStatus,
      currencyCode: invoice.currencyCode,
      customerId: invoice.customerId,
      branchId: invoice.branchId,
      weights: {
        totalGrossWeight: invoice.totalGrossWeight,
        totalStoneWeight: invoice.totalStoneWeight,
        totalNetWeight: invoice.totalNetWeight,
      },
      summary: {
        totalMetalValue: invoice.totalMetalValue,
        totalWastageAmount: invoice.totalWastageAmount,
        totalMakingCharges: invoice.totalMakingCharges,
        totalStoneValue: invoice.totalStoneValue,
        discountAmount: invoice.discountAmount,
        taxableAmount: invoice.taxableAmount,
        taxAmount: invoice.taxAmount,
        roundOffAmount: invoice.roundOffAmount,
        grandTotal: invoice.grandTotal,
        paidAmount: invoice.paidAmount,
        balanceDue: invoice.balanceDue,
      },
      items: invoice.items,
      payments: invoice.payments,
    };
  }

  async shareInvoice(
    ctx: TenantRequestContext,
    invoiceId: string,
    dto: ShareInvoiceDto,
    requestId?: string,
  ) {
    const invoice = await this.getInvoiceDetails(ctx, invoiceId);

    const job = await this.notificationsQueue.add(
      'share-invoice',
      {
        tenantId: ctx.tenantId,
        branchId: invoice.branchId,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        grandTotal: invoice.grandTotal,
        channel: dto.channel,
        recipient: dto.recipient,
      },
      { jobId: `share-invoice-${invoice.id}-${dto.channel}-${Date.now()}` },
    );

    await this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: invoice.branchId,
            actorUserId: ctx.userId,
            action: 'INVOICE_SHARED',
            resourceType: 'invoice',
            resourceId: invoice.id,
            requestId,
            metadata: { channel: dto.channel },
          },
          tx,
        );
      },
    );

    return {
      queued: true,
      jobId: job.id ?? null,
      channel: dto.channel,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
    };
  }
}
