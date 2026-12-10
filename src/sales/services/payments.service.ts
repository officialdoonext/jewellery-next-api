import {
  BadRequestException,
  ConflictException,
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
import type { DrizzleTransaction } from '../../database/drizzle.types';
import {
  invoicePayments,
  invoices,
  orders,
  paymentTransactions,
  refunds,
} from '../../database/schema/sales.schema';
import type { CreateRefundDto, RecordPaymentsDto, VerifyPaymentDto } from '../dto/sales.dto';
import { SalesRepository } from '../repositories/sales.repository';
import { InvoiceSequencesService } from './invoice-sequences.service';

const IMMEDIATE_METHODS = new Set(['CASH', 'ADVANCE_ADJUSTMENT', 'EXCHANGE_CREDIT']);

@Injectable()
export class PaymentsService {
  constructor(
    private readonly salesRepository: SalesRepository,
    private readonly sequencesService: InvoiceSequencesService,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  private assertBranchAuthorized(ctx: TenantRequestContext, branchId: string): void {
    if (!ctx.hasAllBranchAccess && !ctx.authorizedBranchIds.includes(branchId)) {
      throw new ForbiddenException('Access to this branch payment scope is not authorized');
    }
  }

  async recordPayments(
    ctx: TenantRequestContext,
    dto: RecordPaymentsDto,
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
      async (tx) => this.recordPaymentsInTx(tx, ctx, dto, idempotencyKey, requestId),
    );
  }

  async recordPaymentsInTx(
    tx: DrizzleTransaction,
    ctx: TenantRequestContext,
    dto: RecordPaymentsDto,
    idempotencyKey?: string,
    requestId?: string,
  ) {
    if (idempotencyKey) {
      const [existing] = await tx
        .select()
        .from(invoicePayments)
        .where(
          and(
            eq(invoicePayments.tenantId, ctx.tenantId),
            eq(invoicePayments.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);
      if (existing) {
        return { payments: [existing], deduplicated: true };
      }
    }

    let lockedInvoice: typeof invoices.$inferSelect | null = null;
    if (dto.invoiceId) {
      const [inv] = await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.tenantId, ctx.tenantId), eq(invoices.id, dto.invoiceId)))
        .for('update')
        .limit(1);

      if (!inv) {
        throw new NotFoundException('Invoice not found in current tenant');
      }
      if (inv.branchId !== dto.branchId) {
        throw new BadRequestException('Payment branch must match invoice branch');
      }
      if (inv.status !== 'CONFIRMED') {
        throw new BadRequestException('Payments can only be recorded against CONFIRMED invoices');
      }
      lockedInvoice = inv;
    }

    let runningVerifiedCredit = MoneyMath.from(0);
    for (const entry of dto.payments) {
      const amt = MoneyMath.from(entry.amount);
      if (amt.lte(0)) {
        throw new BadRequestException('Payment amount must be positive');
      }
      const isImmediate = IMMEDIATE_METHODS.has(entry.paymentMethod);
      const isVerifiedExternal =
        !isImmediate && entry.verifiedConfirmation && Boolean(entry.gatewayReference);
      if (isImmediate || isVerifiedExternal) {
        runningVerifiedCredit = MoneyMath.add(runningVerifiedCredit, amt);
      }
    }

    if (lockedInvoice && runningVerifiedCredit.gt(lockedInvoice.balanceDue)) {
      throw new BadRequestException(
        `Verified payments total (${MoneyMath.toCurrencyString(runningVerifiedCredit)}) exceeds invoice balance due (${lockedInvoice.balanceDue})`,
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    const createdPayments: Array<typeof invoicePayments.$inferSelect> = [];

    for (let idx = 0; idx < dto.payments.length; idx++) {
      const entry = dto.payments[idx]!;
      const isImmediate = IMMEDIATE_METHODS.has(entry.paymentMethod);
      const isVerified =
        isImmediate || (entry.verifiedConfirmation && Boolean(entry.gatewayReference));
      const status = isVerified ? 'VERIFIED' : 'PENDING_VERIFICATION';

      const receiptSeq = await this.sequencesService.allocateNextNumber(tx, {
        tenantId: ctx.tenantId,
        branchId: dto.branchId,
        documentType: 'PAYMENT_RECEIPT',
        documentDate: today,
      });

      const entryIdemKey = idempotencyKey ? `${idempotencyKey}:${idx}` : null;
      const [payment] = await tx
        .insert(invoicePayments)
        .values({
          tenantId: ctx.tenantId,
          branchId: dto.branchId,
          invoiceId: dto.invoiceId ?? null,
          orderId: dto.orderId ?? null,
          customerId: dto.customerId,
          receiptNumber: receiptSeq.documentNumber,
          paymentMethod: entry.paymentMethod,
          status,
          amount: MoneyMath.toCurrencyString(entry.amount, 4),
          isAdvance: dto.isAdvance,
          gatewayReference: entry.gatewayReference ?? null,
          verifiedAt: isVerified ? new Date() : null,
          verifiedByUserId: isVerified ? ctx.userId : null,
          idempotencyKey: entryIdemKey,
          notes: entry.notes ?? null,
          collectedByUserId: ctx.userId,
        })
        .returning();

      await tx.insert(paymentTransactions).values({
        tenantId: ctx.tenantId,
        branchId: dto.branchId,
        customerId: dto.customerId,
        invoiceId: dto.invoiceId ?? null,
        orderId: dto.orderId ?? null,
        invoicePaymentId: payment!.id,
        transactionType: dto.isAdvance ? 'ADVANCE' : 'PAYMENT',
        paymentMethod: entry.paymentMethod,
        status,
        amount: MoneyMath.toCurrencyString(entry.amount, 4),
        externalReference: entry.gatewayReference ?? null,
        idempotencyKey: entryIdemKey ? `txn:${entryIdemKey}` : null,
        recordedByUserId: ctx.userId,
      });

      createdPayments.push(payment!);
    }

    if (lockedInvoice && runningVerifiedCredit.gt(0)) {
      const nextPaid = MoneyMath.add(lockedInvoice.paidAmount, runningVerifiedCredit);
      const nextBalance = MoneyMath.sub(lockedInvoice.grandTotal, nextPaid);
      const nextPaymentStatus = nextBalance.lte(0) ? 'PAID' : 'PARTIALLY_PAID';

      await tx
        .update(invoices)
        .set({
          paidAmount: MoneyMath.toCurrencyString(nextPaid, 4),
          balanceDue: MoneyMath.toCurrencyString(nextBalance.lt(0) ? 0 : nextBalance, 4),
          paymentStatus: nextPaymentStatus,
        })
        .where(eq(invoices.id, lockedInvoice.id));
    }

    if (dto.orderId && runningVerifiedCredit.gt(0)) {
      const [order] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, dto.orderId)))
        .for('update')
        .limit(1);
      if (order) {
        const nextAdvance = MoneyMath.add(order.advancePaid, runningVerifiedCredit);
        const nextRemaining = MoneyMath.sub(order.estimatedTotal, nextAdvance);
        await tx
          .update(orders)
          .set({
            advancePaid: MoneyMath.toCurrencyString(nextAdvance, 4),
            remainingAmount: MoneyMath.toCurrencyString(nextRemaining.lt(0) ? 0 : nextRemaining, 4),
          })
          .where(eq(orders.id, order.id));
      }
    }

    await this.auditLogs.record(
      {
        tenantId: ctx.tenantId,
        branchId: dto.branchId,
        actorUserId: ctx.userId,
        action: 'PAYMENT_RECORDED',
        resourceType: 'invoice_payment',
        resourceId: createdPayments[0]!.id,
        requestId,
        metadata: {
          count: createdPayments.length,
          verifiedTotal: MoneyMath.toCurrencyString(runningVerifiedCredit, 2),
        },
      },
      tx,
    );

    return { payments: createdPayments, deduplicated: false };
  }

  async verifyExternalPayment(
    ctx: TenantRequestContext,
    paymentId: string,
    dto: VerifyPaymentDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [payment] = await tx
          .select()
          .from(invoicePayments)
          .where(and(eq(invoicePayments.tenantId, ctx.tenantId), eq(invoicePayments.id, paymentId)))
          .for('update')
          .limit(1);

        if (!payment) {
          throw new NotFoundException('Payment record not found');
        }
        this.assertBranchAuthorized(ctx, payment.branchId);
        if (payment.status !== 'PENDING_VERIFICATION') {
          throw new ConflictException(`Payment is already in ${payment.status} state`);
        }

        const nextStatus = dto.succeeded ? 'VERIFIED' : 'FAILED';

        const [updated] = await tx
          .update(invoicePayments)
          .set({
            status: nextStatus,
            gatewayReference: dto.gatewayReference,
            verifiedAt: dto.succeeded ? new Date() : null,
            verifiedByUserId: dto.succeeded ? ctx.userId : null,
            notes: dto.notes ?? payment.notes,
          })
          .where(eq(invoicePayments.id, payment.id))
          .returning();

        await tx.insert(paymentTransactions).values({
          tenantId: ctx.tenantId,
          branchId: payment.branchId,
          customerId: payment.customerId,
          invoiceId: payment.invoiceId,
          orderId: payment.orderId,
          invoicePaymentId: payment.id,
          transactionType: payment.isAdvance ? 'ADVANCE' : 'PAYMENT',
          paymentMethod: payment.paymentMethod,
          status: nextStatus,
          amount: payment.amount,
          externalReference: dto.gatewayReference,
          recordedByUserId: ctx.userId,
        });

        if (dto.succeeded && payment.invoiceId) {
          const [inv] = await tx
            .select()
            .from(invoices)
            .where(and(eq(invoices.tenantId, ctx.tenantId), eq(invoices.id, payment.invoiceId)))
            .for('update')
            .limit(1);

          if (inv) {
            const nextPaid = MoneyMath.add(inv.paidAmount, payment.amount);
            const nextBal = MoneyMath.sub(inv.grandTotal, nextPaid);
            await tx
              .update(invoices)
              .set({
                paidAmount: MoneyMath.toCurrencyString(nextPaid, 4),
                balanceDue: MoneyMath.toCurrencyString(nextBal.lt(0) ? 0 : nextBal, 4),
                paymentStatus: nextBal.lte(0) ? 'PAID' : 'PARTIALLY_PAID',
              })
              .where(eq(invoices.id, inv.id));
          }
        }

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: payment.branchId,
            actorUserId: ctx.userId,
            action: `PAYMENT_${nextStatus}`,
            resourceType: 'invoice_payment',
            resourceId: payment.id,
            requestId,
          },
          tx,
        );

        return updated!;
      },
    );
  }

  async getPaymentReceipt(ctx: TenantRequestContext, paymentId: string) {
    const receipt = await this.salesRepository.findPaymentReceipt(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      paymentId,
    );
    if (!receipt) {
      throw new NotFoundException('Payment receipt not found');
    }
    this.assertBranchAuthorized(ctx, receipt.branchId);
    return receipt;
  }

  async requestRefund(
    ctx: TenantRequestContext,
    dto: CreateRefundDto,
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
        if (idempotencyKey) {
          const [existing] = await tx
            .select()
            .from(refunds)
            .where(
              and(eq(refunds.tenantId, ctx.tenantId), eq(refunds.idempotencyKey, idempotencyKey)),
            )
            .limit(1);
          if (existing) {
            return { refund: existing, deduplicated: true };
          }
        }

        const seq = await this.sequencesService.allocateNextNumber(tx, {
          tenantId: ctx.tenantId,
          branchId: dto.branchId,
          documentType: 'REFUND',
          documentDate: new Date().toISOString().slice(0, 10),
        });

        const [created] = await tx
          .insert(refunds)
          .values({
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            customerId: dto.customerId,
            invoiceId: dto.invoiceId ?? null,
            salesReturnId: dto.salesReturnId ?? null,
            refundNumber: seq.documentNumber,
            refundMethod: dto.refundMethod,
            status: 'PENDING_APPROVAL',
            amount: MoneyMath.toCurrencyString(dto.amount, 4),
            reason: dto.reason,
            idempotencyKey: idempotencyKey ?? null,
            requestedByUserId: ctx.userId,
          })
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            actorUserId: ctx.userId,
            action: 'REFUND_REQUESTED',
            resourceType: 'refund',
            resourceId: created!.id,
            requestId,
          },
          tx,
        );

        return { refund: created!, deduplicated: false };
      },
    );
  }

  async approveRefund(ctx: TenantRequestContext, refundId: string, requestId?: string) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [refund] = await tx
          .select()
          .from(refunds)
          .where(and(eq(refunds.tenantId, ctx.tenantId), eq(refunds.id, refundId)))
          .for('update')
          .limit(1);

        if (!refund) {
          throw new NotFoundException('Refund record not found');
        }
        this.assertBranchAuthorized(ctx, refund.branchId);
        if (refund.status !== 'PENDING_APPROVAL') {
          throw new BadRequestException(`Refund is already ${refund.status}`);
        }

        const now = new Date();
        const [processed] = await tx
          .update(refunds)
          .set({
            status: 'PROCESSED',
            approvedByUserId: ctx.userId,
            approvedAt: now,
            processedAt: now,
          })
          .where(eq(refunds.id, refundId))
          .returning();

        await tx.insert(paymentTransactions).values({
          tenantId: ctx.tenantId,
          branchId: refund.branchId,
          customerId: refund.customerId,
          invoiceId: refund.invoiceId,
          transactionType: 'REFUND',
          paymentMethod: refund.refundMethod,
          status: 'VERIFIED',
          amount: refund.amount,
          externalReference: refund.refundNumber,
          recordedByUserId: ctx.userId,
        });

        if (refund.invoiceId) {
          const [inv] = await tx
            .select()
            .from(invoices)
            .where(and(eq(invoices.tenantId, ctx.tenantId), eq(invoices.id, refund.invoiceId)))
            .for('update')
            .limit(1);

          if (inv) {
            const fullyRefunded = MoneyMath.from(refund.amount).gte(inv.paidAmount);
            await tx
              .update(invoices)
              .set({
                paymentStatus: fullyRefunded ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
              })
              .where(eq(invoices.id, inv.id));
          }
        }

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: refund.branchId,
            actorUserId: ctx.userId,
            action: 'REFUND_APPROVED_AND_PROCESSED',
            resourceType: 'refund',
            resourceId: refundId,
            requestId,
          },
          tx,
        );

        return processed!;
      },
    );
  }

  async listRefunds(ctx: TenantRequestContext, page: number, limit: number) {
    const { items, total } = await this.salesRepository.listRefunds(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }
}
