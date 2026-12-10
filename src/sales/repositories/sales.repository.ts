import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import { customers } from '../../database/schema/customers.schema';
import { goldRates, silverRates } from '../../database/schema/inventory.schema';
import { productBarcodes, products, purityMasters } from '../../database/schema/products.schema';
import {
  exchanges,
  invoiceItems,
  invoicePayments,
  invoices,
  orderItems,
  orders,
  paymentTransactions,
  quotationItems,
  quotations,
  refunds,
  salesReturnItems,
  salesReturns,
} from '../../database/schema/sales.schema';
import type { ListInvoicesQueryDto } from '../dto/sales.dto';

export interface RequestedBillingLine {
  productId?: string;
  variantId?: string;
  barcode?: string;
  quantity: number;
  grossWeight?: string;
  stoneWeight?: string;
  metalRatePerGram?: string;
  wastageType: 'PERCENTAGE' | 'FIXED_GRAMS' | 'FIXED_AMOUNT';
  wastageValue?: string;
  makingChargeType?: 'PER_GRAM' | 'PERCENTAGE' | 'FIXED';
  makingChargeInput?: string;
  stoneValue: string;
  fixedUnitPrice?: string;
  discountAmount: string;
  gstRate?: string;
}

export interface ResolvedBillingItem {
  productId: string;
  variantId: string | null;
  barcodeId: string | null;
  barcode: string | null;
  itemName: string;
  productCode: string;
  hsnCode: string;
  purityCode: string;
  pricingMethod: 'WEIGHT_BASED' | 'FIXED_MRP' | 'STONE_PLUS_METAL' | 'RATE_ON_WEIGHT';
  grossWeight: string;
  stoneWeight: string;
  metalRatePerGram: string;
  wastageType: 'PERCENTAGE' | 'FIXED_GRAMS' | 'FIXED_AMOUNT';
  wastageValue: string;
  makingChargeType: 'PER_GRAM' | 'PERCENTAGE' | 'FIXED';
  makingChargeInput: string;
  stoneValue: string;
  fixedUnitPrice?: string;
  discountAmount: string;
  gstRate: string;
  quantity: number;
}

@Injectable()
export class SalesRepository {
  constructor(private readonly database: DatabaseService) {}

  /**
   * Resolves barcodes and products in batch without loading full catalog tables or creating N+1 queries.
   */
  async resolveBillingLinesInTx(
    tx: DrizzleTransaction,
    tenantId: string,
    branchId: string,
    requestedLines: RequestedBillingLine[],
  ): Promise<ResolvedBillingItem[]> {
    const requestedBarcodes = Array.from(
      new Set(
        requestedLines.map((l) => l.barcode).filter((b): b is string => typeof b === 'string'),
      ),
    );

    const barcodeMap = new Map<
      string,
      { id: string; productId: string; variantId: string | null; barcode: string; status: string }
    >();
    if (requestedBarcodes.length > 0) {
      const barcodeRows = await tx
        .select({
          id: productBarcodes.id,
          productId: productBarcodes.productId,
          variantId: productBarcodes.variantId,
          barcode: productBarcodes.barcode,
          status: productBarcodes.status,
        })
        .from(productBarcodes)
        .where(
          and(
            eq(productBarcodes.tenantId, tenantId),
            inArray(productBarcodes.barcode, requestedBarcodes),
          ),
        );

      for (const row of barcodeRows) {
        barcodeMap.set(row.barcode, row);
      }
    }

    const productIds = Array.from(
      new Set(
        requestedLines
          .map((line) => {
            if (line.barcode) {
              const matched = barcodeMap.get(line.barcode);
              if (!matched) {
                throw new NotFoundException(`Barcode "${line.barcode}" not found`);
              }
              if (matched.status !== 'ACTIVE') {
                throw new BadRequestException(
                  `Barcode "${line.barcode}" is not active (status: ${matched.status})`,
                );
              }
              return matched.productId;
            }
            if (!line.productId) {
              throw new BadRequestException(
                'Each billing line must include either productId or barcode',
              );
            }
            return line.productId;
          })
          .filter(Boolean),
      ),
    );

    const productRows = await tx
      .select()
      .from(products)
      .where(and(eq(products.tenantId, tenantId), inArray(products.id, productIds)));

    const productMap = new Map(productRows.map((p) => [p.id, p]));
    const purityIds = Array.from(new Set(productRows.map((p) => p.purityId)));

    const [purityRows, approvedGoldRates, approvedSilverRates] = await Promise.all([
      purityIds.length > 0
        ? tx
            .select()
            .from(purityMasters)
            .where(and(eq(purityMasters.tenantId, tenantId), inArray(purityMasters.id, purityIds)))
        : Promise.resolve([]),
      purityIds.length > 0
        ? tx
            .select()
            .from(goldRates)
            .where(
              and(
                eq(goldRates.tenantId, tenantId),
                eq(goldRates.status, 'APPROVED'),
                inArray(goldRates.purityId, purityIds),
              ),
            )
            .orderBy(desc(goldRates.effectiveFrom))
        : Promise.resolve([]),
      purityIds.length > 0
        ? tx
            .select()
            .from(silverRates)
            .where(
              and(
                eq(silverRates.tenantId, tenantId),
                eq(silverRates.status, 'APPROVED'),
                inArray(silverRates.purityId, purityIds),
              ),
            )
            .orderBy(desc(silverRates.effectiveFrom))
        : Promise.resolve([]),
    ]);

    const purityMap = new Map(purityRows.map((p) => [p.id, p]));
    const effectiveRateByPurity = new Map<string, string>();

    for (const rate of [...approvedGoldRates, ...approvedSilverRates]) {
      if (rate.branchId === branchId && !effectiveRateByPurity.has(rate.purityId)) {
        effectiveRateByPurity.set(rate.purityId, rate.ratePerGram);
      }
    }
    for (const rate of [...approvedGoldRates, ...approvedSilverRates]) {
      if (rate.branchId === null && !effectiveRateByPurity.has(rate.purityId)) {
        effectiveRateByPurity.set(rate.purityId, rate.ratePerGram);
      }
    }

    return requestedLines.map((line) => {
      const barcodeEntry = line.barcode ? barcodeMap.get(line.barcode) : undefined;
      const targetProductId = barcodeEntry ? barcodeEntry.productId : line.productId!;
      const product = productMap.get(targetProductId);

      if (!product) {
        throw new NotFoundException(`Product "${targetProductId}" not found in current tenant`);
      }
      if (product.status !== 'ACTIVE') {
        throw new BadRequestException(`Product "${product.name}" is not active for sale`);
      }

      const purity = purityMap.get(product.purityId);
      const fallbackRate = effectiveRateByPurity.get(product.purityId) ?? '0.0000';

      return {
        productId: product.id,
        variantId: line.variantId ?? barcodeEntry?.variantId ?? null,
        barcodeId: barcodeEntry?.id ?? null,
        barcode: barcodeEntry?.barcode ?? line.barcode ?? product.primaryBarcode ?? null,
        itemName: product.name,
        productCode: product.productCode,
        hsnCode: product.hsnCode,
        purityCode: purity?.code ?? 'STD',
        pricingMethod: product.pricingMethod,
        grossWeight: line.grossWeight ?? product.grossWeight,
        stoneWeight: line.stoneWeight ?? product.stoneWeight,
        metalRatePerGram: line.metalRatePerGram ?? fallbackRate,
        wastageType: line.wastageType,
        wastageValue: line.wastageValue ?? product.wastagePercent,
        makingChargeType: line.makingChargeType ?? product.makingChargeType,
        makingChargeInput: line.makingChargeInput ?? product.makingCharges,
        stoneValue: line.stoneValue,
        fixedUnitPrice: line.fixedUnitPrice ?? product.sellingPrice,
        discountAmount: line.discountAmount,
        gstRate: line.gstRate ?? product.gstRate,
        quantity: line.quantity,
      };
    });
  }

  async findCustomerByIdInTx(tx: DrizzleTransaction, tenantId: string, customerId: string) {
    const [customer] = await tx
      .select()
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)))
      .limit(1);
    return customer ?? null;
  }

  async findInvoiceDetails(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    invoiceId: string,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [invoice] = await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, invoiceId)))
        .limit(1);

      if (!invoice) {
        return null;
      }

      const [items, payments] = await Promise.all([
        tx
          .select()
          .from(invoiceItems)
          .where(and(eq(invoiceItems.tenantId, tenantId), eq(invoiceItems.invoiceId, invoiceId))),
        tx
          .select()
          .from(invoicePayments)
          .where(
            and(eq(invoicePayments.tenantId, tenantId), eq(invoicePayments.invoiceId, invoiceId)),
          )
          .orderBy(desc(invoicePayments.createdAt)),
      ]);

      return { ...invoice, items, payments };
    });
  }

  async listInvoices(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    authorizedBranchIds: string[],
    query: ListInvoicesQueryDto,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const conditions = [eq(invoices.tenantId, tenantId)];

      if (query.branchId) {
        conditions.push(eq(invoices.branchId, query.branchId));
      } else if (!hasAllBranchAccess && authorizedBranchIds.length > 0) {
        conditions.push(inArray(invoices.branchId, authorizedBranchIds));
      }

      if (query.customerId) {
        conditions.push(eq(invoices.customerId, query.customerId));
      }
      if (query.status) {
        conditions.push(eq(invoices.status, query.status));
      }
      if (query.paymentStatus) {
        conditions.push(eq(invoices.paymentStatus, query.paymentStatus));
      }
      if (query.search) {
        const term = `%${query.search}%`;
        const cond = or(ilike(invoices.invoiceNumber, term), ilike(invoices.notes, term));
        if (cond) {
          conditions.push(cond);
        }
      }

      const whereClause = and(...conditions);
      const offset = (query.page - 1) * query.limit;

      const [items, totalRows] = await Promise.all([
        tx
          .select()
          .from(invoices)
          .where(whereClause)
          .orderBy(desc(invoices.createdAt))
          .limit(query.limit)
          .offset(offset),
        tx.select({ total: count() }).from(invoices).where(whereClause),
      ]);

      return { items, total: totalRows[0]?.total ?? 0 };
    });
  }

  async listOrders(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    authorizedBranchIds: string[],
    page: number,
    limit: number,
    branchId?: string,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const conditions = [eq(orders.tenantId, tenantId)];
      if (branchId) {
        conditions.push(eq(orders.branchId, branchId));
      } else if (!hasAllBranchAccess && authorizedBranchIds.length > 0) {
        conditions.push(inArray(orders.branchId, authorizedBranchIds));
      }

      const whereClause = and(...conditions);
      const offset = (page - 1) * limit;

      const [items, totalRows] = await Promise.all([
        tx
          .select()
          .from(orders)
          .where(whereClause)
          .orderBy(desc(orders.createdAt))
          .limit(limit)
          .offset(offset),
        tx.select({ total: count() }).from(orders).where(whereClause),
      ]);
      return { items, total: totalRows[0]?.total ?? 0 };
    });
  }

  async findOrderDetails(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    orderId: string,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [order] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId)))
        .limit(1);
      if (!order) {
        return null;
      }
      const items = await tx
        .select()
        .from(orderItems)
        .where(and(eq(orderItems.tenantId, tenantId), eq(orderItems.orderId, orderId)));
      return { ...order, items };
    });
  }

  async findQuotationDetails(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    quotationId: string,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [quotation] = await tx
        .select()
        .from(quotations)
        .where(and(eq(quotations.tenantId, tenantId), eq(quotations.id, quotationId)))
        .limit(1);
      if (!quotation) {
        return null;
      }
      const items = await tx
        .select()
        .from(quotationItems)
        .where(
          and(eq(quotationItems.tenantId, tenantId), eq(quotationItems.quotationId, quotationId)),
        );
      return { ...quotation, items };
    });
  }

  async listQuotations(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    page: number,
    limit: number,
    branchId?: string,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const conditions = [eq(quotations.tenantId, tenantId)];
      if (branchId) {
        conditions.push(eq(quotations.branchId, branchId));
      }
      const whereClause = and(...conditions);
      const offset = (page - 1) * limit;

      const [items, totalRows] = await Promise.all([
        tx
          .select()
          .from(quotations)
          .where(whereClause)
          .orderBy(desc(quotations.createdAt))
          .limit(limit)
          .offset(offset),
        tx.select({ total: count() }).from(quotations).where(whereClause),
      ]);
      return { items, total: totalRows[0]?.total ?? 0 };
    });
  }

  async findPaymentReceipt(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    paymentId: string,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [payment] = await tx
        .select()
        .from(invoicePayments)
        .where(and(eq(invoicePayments.tenantId, tenantId), eq(invoicePayments.id, paymentId)))
        .limit(1);
      if (!payment) {
        return null;
      }
      const txRows = await tx
        .select()
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.tenantId, tenantId),
            eq(paymentTransactions.invoicePaymentId, paymentId),
          ),
        )
        .orderBy(desc(paymentTransactions.createdAt));
      return { ...payment, transactions: txRows };
    });
  }

  async findReturnDetails(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    returnId: string,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [ret] = await tx
        .select()
        .from(salesReturns)
        .where(and(eq(salesReturns.tenantId, tenantId), eq(salesReturns.id, returnId)))
        .limit(1);
      if (!ret) {
        return null;
      }
      const items = await tx
        .select()
        .from(salesReturnItems)
        .where(
          and(
            eq(salesReturnItems.tenantId, tenantId),
            eq(salesReturnItems.salesReturnId, returnId),
          ),
        );
      return { ...ret, items };
    });
  }

  async listReturns(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    page: number,
    limit: number,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const whereClause = eq(salesReturns.tenantId, tenantId);
      const offset = (page - 1) * limit;
      const [items, totalRows] = await Promise.all([
        tx
          .select()
          .from(salesReturns)
          .where(whereClause)
          .orderBy(desc(salesReturns.createdAt))
          .limit(limit)
          .offset(offset),
        tx.select({ total: count() }).from(salesReturns).where(whereClause),
      ]);
      return { items, total: totalRows[0]?.total ?? 0 };
    });
  }

  async listExchanges(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    page: number,
    limit: number,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const whereClause = eq(exchanges.tenantId, tenantId);
      const offset = (page - 1) * limit;
      const [items, totalRows] = await Promise.all([
        tx
          .select()
          .from(exchanges)
          .where(whereClause)
          .orderBy(desc(exchanges.createdAt))
          .limit(limit)
          .offset(offset),
        tx.select({ total: count() }).from(exchanges).where(whereClause),
      ]);
      return { items, total: totalRows[0]?.total ?? 0 };
    });
  }

  async listRefunds(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    page: number,
    limit: number,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const whereClause = eq(refunds.tenantId, tenantId);
      const offset = (page - 1) * limit;
      const [items, totalRows] = await Promise.all([
        tx
          .select()
          .from(refunds)
          .where(whereClause)
          .orderBy(desc(refunds.createdAt))
          .limit(limit)
          .offset(offset),
        tx.select({ total: count() }).from(refunds).where(whereClause),
      ]);
      return { items, total: totalRows[0]?.total ?? 0 };
    });
  }
}
