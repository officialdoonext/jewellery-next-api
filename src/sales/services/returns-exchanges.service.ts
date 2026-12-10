import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { MoneyMath } from '../../common/utils/decimal.util';
import { DatabaseService } from '../../database/database.service';
import {
  exchanges,
  invoiceItems,
  invoices,
  salesReturnItems,
  salesReturns,
} from '../../database/schema/sales.schema';
import { StockService } from '../../inventory/services/stock.service';
import type {
  CreateExchangeDto,
  CreateSalesReturnDto,
  InspectSalesReturnDto,
} from '../dto/sales.dto';
import { SalesRepository } from '../repositories/sales.repository';
import { InvoiceSequencesService } from './invoice-sequences.service';
import { InvoicesService } from './invoices.service';
import { PaymentsService } from './payments.service';

@Injectable()
export class ReturnsExchangesService {
  constructor(
    private readonly salesRepository: SalesRepository,
    private readonly sequencesService: InvoiceSequencesService,
    private readonly invoicesService: InvoicesService,
    private readonly paymentsService: PaymentsService,
    private readonly stockService: StockService,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  private assertBranchAuthorized(ctx: TenantRequestContext, branchId: string): void {
    if (!ctx.hasAllBranchAccess && !ctx.authorizedBranchIds.includes(branchId)) {
      throw new ForbiddenException('Access to this branch return/exchange is not authorized');
    }
  }

  async createSalesReturn(
    ctx: TenantRequestContext,
    dto: CreateSalesReturnDto,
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
        const [origInvoice] = await tx
          .select()
          .from(invoices)
          .where(and(eq(invoices.tenantId, ctx.tenantId), eq(invoices.id, dto.originalInvoiceId)))
          .limit(1);

        if (!origInvoice) {
          throw new NotFoundException('Original invoice not found');
        }
        if (origInvoice.branchId !== dto.branchId) {
          throw new BadRequestException(
            'Sales return must belong to the same branch as original invoice',
          );
        }
        if (origInvoice.status !== 'CONFIRMED') {
          throw new BadRequestException('Returns can only be created against CONFIRMED invoices');
        }

        const itemIds = dto.items.map((i) => i.originalInvoiceItemId);
        const origItems = await tx
          .select()
          .from(invoiceItems)
          .where(
            and(
              eq(invoiceItems.tenantId, ctx.tenantId),
              eq(invoiceItems.invoiceId, origInvoice.id),
              inArray(invoiceItems.id, itemIds),
            ),
          )
          .for('update');

        const origItemMap = new Map(origItems.map((i) => [i.id, i]));

        let totalReturnedWeight = MoneyMath.from(0);
        let grossReturnValuation = MoneyMath.from(0);

        for (const reqItem of dto.items) {
          const origItem = origItemMap.get(reqItem.originalInvoiceItemId);
          if (!origItem) {
            throw new NotFoundException(
              `Invoice item "${reqItem.originalInvoiceItemId}" not found on invoice`,
            );
          }

          const remainingQty = origItem.quantity - origItem.returnedQuantity;
          if (reqItem.quantity > remainingQty) {
            throw new BadRequestException(
              `Cannot return ${reqItem.quantity} units of "${origItem.itemName}" (remaining: ${remainingQty})`,
            );
          }

          const remainingWt = MoneyMath.sub(origItem.grossWeight, origItem.returnedWeight);
          if (MoneyMath.from(reqItem.returnedGrossWeight).gt(remainingWt)) {
            throw new BadRequestException(
              `Returned weight exceeds sold weight remaining (${remainingWt.toFixed(4)}g)`,
            );
          }

          await tx
            .update(invoiceItems)
            .set({
              returnedQuantity: origItem.returnedQuantity + reqItem.quantity,
              returnedWeight: MoneyMath.toWeightString(
                MoneyMath.add(origItem.returnedWeight, reqItem.returnedGrossWeight),
                4,
              ),
            })
            .where(eq(invoiceItems.id, origItem.id));

          totalReturnedWeight = MoneyMath.add(totalReturnedWeight, reqItem.returnedGrossWeight);
          grossReturnValuation = MoneyMath.add(grossReturnValuation, reqItem.returnValuation);
        }

        const deduction = MoneyMath.from(dto.deductionAmount);
        if (deduction.gt(grossReturnValuation)) {
          throw new BadRequestException('Return deduction cannot exceed gross return valuation');
        }
        const netRefundable = MoneyMath.sub(grossReturnValuation, deduction);

        const seq = await this.sequencesService.allocateNextNumber(tx, {
          tenantId: ctx.tenantId,
          branchId: dto.branchId,
          documentType: 'RETURN',
          documentDate: dto.returnDate,
        });

        const [createdReturn] = await tx
          .insert(salesReturns)
          .values({
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            customerId: origInvoice.customerId,
            originalInvoiceId: origInvoice.id,
            returnNumber: seq.documentNumber,
            returnDate: dto.returnDate,
            status: 'PENDING_INSPECTION',
            totalReturnedWeight: MoneyMath.toWeightString(totalReturnedWeight, 4),
            grossReturnValuation: MoneyMath.toCurrencyString(grossReturnValuation, 4),
            deductionAmount: MoneyMath.toCurrencyString(deduction, 4),
            netRefundableAmount: MoneyMath.toCurrencyString(netRefundable, 4),
            reason: dto.reason,
            restocked: false,
            createdByUserId: ctx.userId,
          })
          .returning();

        const insertedItems = await tx
          .insert(salesReturnItems)
          .values(
            dto.items.map((reqItem) => {
              const orig = origItemMap.get(reqItem.originalInvoiceItemId)!;
              return {
                tenantId: ctx.tenantId,
                branchId: dto.branchId,
                salesReturnId: createdReturn!.id,
                originalInvoiceItemId: orig.id,
                productId: orig.productId,
                variantId: orig.variantId,
                quantity: reqItem.quantity,
                returnedGrossWeight: reqItem.returnedGrossWeight,
                returnedNetWeight: reqItem.returnedNetWeight,
                returnValuation: reqItem.returnValuation,
                restockVerified: false,
              };
            }),
          )
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            actorUserId: ctx.userId,
            action: 'SALES_RETURN_CREATED',
            resourceType: 'sales_return',
            resourceId: createdReturn!.id,
            requestId,
            metadata: { returnNumber: seq.documentNumber, status: 'PENDING_INSPECTION' },
          },
          tx,
        );

        return { ...createdReturn!, items: insertedItems };
      },
    );
  }

  /**
   * Security rule: Returned jewellery can ONLY be restocked into branch_inventory after explicit
   * physical inspection & verification by an authorized approver.
   */
  async inspectAndRestockReturn(
    ctx: TenantRequestContext,
    returnId: string,
    dto: InspectSalesReturnDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [ret] = await tx
          .select()
          .from(salesReturns)
          .where(and(eq(salesReturns.tenantId, ctx.tenantId), eq(salesReturns.id, returnId)))
          .for('update')
          .limit(1);

        if (!ret) {
          throw new NotFoundException('Sales return not found');
        }
        this.assertBranchAuthorized(ctx, ret.branchId);
        if (ret.restocked || ret.status === 'COMPLETED' || ret.status === 'INSPECTED_FAILED') {
          throw new BadRequestException(`Sales return is already finalized (${ret.status})`);
        }

        const now = new Date();
        if (!dto.passed) {
          const [failed] = await tx
            .update(salesReturns)
            .set({
              status: 'INSPECTED_FAILED',
              inspectedByUserId: ctx.userId,
              inspectedAt: now,
              inspectionNotes: dto.notes,
              restocked: false,
            })
            .where(eq(salesReturns.id, returnId))
            .returning();

          await this.auditLogs.record(
            {
              tenantId: ctx.tenantId,
              branchId: ret.branchId,
              actorUserId: ctx.userId,
              action: 'SALES_RETURN_INSPECTION_FAILED',
              resourceType: 'sales_return',
              resourceId: returnId,
              requestId,
            },
            tx,
          );
          return failed!;
        }

        const returnItems = await tx
          .select()
          .from(salesReturnItems)
          .where(
            and(
              eq(salesReturnItems.tenantId, ctx.tenantId),
              eq(salesReturnItems.salesReturnId, returnId),
            ),
          );

        for (const item of returnItems) {
          await this.stockService.applyMovementInTx(
            tx,
            {
              tenantId: ctx.tenantId,
              branchId: ret.branchId,
              warehouseId: dto.warehouseId,
              productId: item.productId,
              variantId: item.variantId,
              movementType: 'INWARD',
              quantity: item.quantity,
              weightGrams: item.returnedGrossWeight,
              referenceType: 'SALES_RETURN_RESTOCK',
              referenceId: ret.id,
              notes: `Verified restock from return ${ret.returnNumber}: ${dto.notes}`,
              performedBy: ctx.userId,
            },
            requestId,
          );

          await tx
            .update(salesReturnItems)
            .set({ restockVerified: true })
            .where(eq(salesReturnItems.id, item.id));
        }

        const [completed] = await tx
          .update(salesReturns)
          .set({
            status: 'COMPLETED',
            inspectedByUserId: ctx.userId,
            inspectedAt: now,
            inspectionNotes: dto.notes,
            approvedByUserId: ctx.userId,
            approvedAt: now,
            restocked: true,
            restockedAt: now,
          })
          .where(eq(salesReturns.id, returnId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: ret.branchId,
            actorUserId: ctx.userId,
            action: 'SALES_RETURN_INSPECTED_AND_RESTOCKED',
            resourceType: 'sales_return',
            resourceId: returnId,
            requestId,
          },
          tx,
        );

        return completed!;
      },
    );
  }

  async createExchange(
    ctx: TenantRequestContext,
    dto: CreateExchangeDto,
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
        const [ret] = await tx
          .select()
          .from(salesReturns)
          .where(
            and(eq(salesReturns.tenantId, ctx.tenantId), eq(salesReturns.id, dto.salesReturnId)),
          )
          .for('update')
          .limit(1);

        if (!ret) {
          throw new NotFoundException('Sales return record not found');
        }
        if (ret.branchId !== dto.branchId || ret.customerId !== dto.customerId) {
          throw new BadRequestException('Sales return branch/customer mismatch');
        }
        if (ret.status !== 'COMPLETED' && ret.status !== 'APPROVED') {
          throw new BadRequestException(
            'Sales return must pass inspection/approval before exchange settlement',
          );
        }

        const [existingExchange] = await tx
          .select()
          .from(exchanges)
          .where(
            and(
              eq(exchanges.tenantId, ctx.tenantId),
              eq(exchanges.salesReturnId, dto.salesReturnId),
            ),
          )
          .limit(1);
        if (existingExchange) {
          throw new ConflictException('This sales return has already been settled in an exchange');
        }

        const replacementInvoice = await this.invoicesService.createInvoiceInTx(
          tx,
          ctx,
          {
            ...dto.replacementInvoice,
            branchId: dto.branchId,
            customerId: dto.customerId,
            saveAsDraft: false,
          },
          idempotencyKey ? `exc-inv:${idempotencyKey}` : undefined,
          requestId,
        );

        const creditAvailable = MoneyMath.from(ret.netRefundableAmount);
        const newTotal = MoneyMath.from(replacementInvoice.grandTotal);
        const diff = MoneyMath.sub(newTotal, creditAvailable);

        const exchangeCreditToApply = diff.gte(0) ? creditAvailable : newTotal;
        const additionalPaymentDue = diff.gt(0) ? diff : MoneyMath.from(0);
        const refundDue = diff.lt(0) ? diff.abs() : MoneyMath.from(0);

        if (exchangeCreditToApply.gt(0)) {
          await this.paymentsService.recordPaymentsInTx(
            tx,
            ctx,
            {
              branchId: dto.branchId,
              invoiceId: replacementInvoice.id,
              customerId: dto.customerId,
              isAdvance: false,
              payments: [
                {
                  paymentMethod: 'EXCHANGE_CREDIT',
                  amount: MoneyMath.toCurrencyString(exchangeCreditToApply, 4),
                  verifiedConfirmation: true,
                  notes: `Exchange credit from return ${ret.returnNumber}`,
                },
              ],
            },
            idempotencyKey ? `exc-pay:${idempotencyKey}` : undefined,
            requestId,
          );
        }

        const seq = await this.sequencesService.allocateNextNumber(tx, {
          tenantId: ctx.tenantId,
          branchId: dto.branchId,
          documentType: 'EXCHANGE',
          documentDate: dto.replacementInvoice.invoiceDate,
        });

        const [createdExchange] = await tx
          .insert(exchanges)
          .values({
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            customerId: dto.customerId,
            salesReturnId: ret.id,
            replacementInvoiceId: replacementInvoice.id,
            exchangeNumber: seq.documentNumber,
            status: 'COMPLETED',
            returnedValuation: ret.netRefundableAmount,
            newInvoiceTotal: replacementInvoice.grandTotal,
            netDifferenceAmount: MoneyMath.toCurrencyString(diff, 4),
            additionalPaymentDue: MoneyMath.toCurrencyString(additionalPaymentDue, 4),
            refundDue: MoneyMath.toCurrencyString(refundDue, 4),
            notes: dto.notes ?? null,
            createdByUserId: ctx.userId,
          })
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            actorUserId: ctx.userId,
            action: 'EXCHANGE_COMPLETED',
            resourceType: 'exchange',
            resourceId: createdExchange!.id,
            requestId,
            metadata: {
              exchangeNumber: seq.documentNumber,
              additionalPaymentDue: MoneyMath.toCurrencyString(additionalPaymentDue, 2),
              refundDue: MoneyMath.toCurrencyString(refundDue, 2),
            },
          },
          tx,
        );

        return createdExchange!;
      },
    );
  }

  async listReturns(ctx: TenantRequestContext, page: number, limit: number) {
    const { items, total } = await this.salesRepository.listReturns(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getReturnDetails(ctx: TenantRequestContext, returnId: string) {
    const ret = await this.salesRepository.findReturnDetails(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      returnId,
    );
    if (!ret) {
      throw new NotFoundException('Sales return not found');
    }
    this.assertBranchAuthorized(ctx, ret.branchId);
    return ret;
  }

  async listExchanges(ctx: TenantRequestContext, page: number, limit: number) {
    const { items, total } = await this.salesRepository.listExchanges(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }
}
