import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { MoneyMath } from '../../common/utils/decimal.util';
import { DatabaseService } from '../../database/database.service';
import {
  billingWebhookEvents,
  subscriptionInvoices,
  subscriptionPayments,
  subscriptions,
} from '../../database/schema/subscriptions.schema';
import type {
  BillingWebhookDto,
  CreateBillingInvoiceDto,
  RefundPaymentDto,
} from '../dto/admin.dto';
import {
  BILLING_PROVIDER_PORT,
  type BillingProviderPort,
} from '../providers/billing-provider.port';
import { AdminPlansBillingRepository } from '../repositories/admin-plans-billing.repository';

const WEBHOOK_SYSTEM_CONTEXT_ID = '00000000-0000-4000-8000-000000000001';

@Injectable()
export class AdminBillingService {
  constructor(
    private readonly plansBillingRepository: AdminPlansBillingRepository,
    @Inject(BILLING_PROVIDER_PORT) private readonly billingProvider: BillingProviderPort,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async listInvoices(adminUserId: string, page: number, limit: number, tenantId?: string) {
    const { items, total } = await this.plansBillingRepository.listInvoices(
      adminUserId,
      page,
      limit,
      tenantId,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createInvoice(adminUserId: string, dto: CreateBillingInvoiceDto, requestId?: string) {
    const totalAmount = MoneyMath.toCurrencyString(
      MoneyMath.add(dto.subtotalAmount, dto.taxAmount),
      4,
    );
    const invoiceNumber = `GMX-INV-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;

    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [invoice] = await tx
        .insert(subscriptionInvoices)
        .values({
          tenantId: dto.tenantId,
          subscriptionId: dto.subscriptionId,
          invoiceNumber,
          status: 'OPEN',
          subtotalAmount: MoneyMath.toCurrencyString(dto.subtotalAmount, 4),
          taxAmount: MoneyMath.toCurrencyString(dto.taxAmount, 4),
          totalAmount,
          currencyCode: dto.currencyCode,
          billingPeriodStart: dto.billingPeriodStart,
          billingPeriodEnd: dto.billingPeriodEnd,
          dueDate: dto.dueDate,
        })
        .returning();

      await this.auditLogs.record(
        {
          tenantId: dto.tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_BILLING_INVOICE_CREATED',
          resourceType: 'subscription_invoice',
          resourceId: invoice!.id,
          requestId,
          metadata: { invoiceNumber, totalAmount },
        },
        tx,
      );

      return invoice!;
    });
  }

  async listPayments(
    adminUserId: string,
    page: number,
    limit: number,
    status?: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED',
    tenantId?: string,
  ) {
    const { items, total } = await this.plansBillingRepository.listPayments(
      adminUserId,
      page,
      limit,
      status,
      tenantId,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async refundPayment(
    adminUserId: string,
    paymentId: string,
    dto: RefundPaymentDto,
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [payment] = await tx
        .select()
        .from(subscriptionPayments)
        .where(eq(subscriptionPayments.id, paymentId))
        .limit(1);

      if (!payment) {
        throw new NotFoundException('Subscription payment not found');
      }

      if (payment.status !== 'SUCCEEDED' && payment.status !== 'REFUNDED') {
        throw new BadRequestException('Only succeeded payments can be refunded');
      }

      const refundDec = MoneyMath.from(dto.refundAmount);
      if (refundDec.lte(0)) {
        throw new BadRequestException('Refund amount must be positive');
      }

      const nextRefunded = MoneyMath.add(payment.refundedAmount, refundDec);
      if (nextRefunded.gt(payment.amount)) {
        throw new BadRequestException(
          'Total refunded amount cannot exceed original payment amount',
        );
      }

      const [updated] = await tx
        .update(subscriptionPayments)
        .set({
          refundedAmount: MoneyMath.toCurrencyString(nextRefunded, 4),
          refundReason: dto.reason,
          refundedAt: new Date(),
          status: nextRefunded.eq(payment.amount) ? 'REFUNDED' : payment.status,
        })
        .where(eq(subscriptionPayments.id, paymentId))
        .returning();

      await this.auditLogs.record(
        {
          tenantId: payment.tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_PAYMENT_REFUNDED',
          resourceType: 'subscription_payment',
          resourceId: paymentId,
          requestId,
          metadata: {
            refundAmount: MoneyMath.toCurrencyString(refundDec, 4),
            reason: dto.reason,
          },
        },
        tx,
      );

      return updated!;
    });
  }

  async processWebhook(
    provider: string,
    rawPayload: string,
    signatureHeader: string | undefined,
    dto: BillingWebhookDto,
    requestId?: string,
  ) {
    const signatureValid = this.billingProvider.verifyWebhookSignature(rawPayload, signatureHeader);
    if (!signatureValid) {
      throw new UnauthorizedException('Invalid billing webhook signature');
    }

    const payloadHash = createHash('sha256').update(rawPayload).digest('hex');

    return this.database.withSuperAdminContext(WEBHOOK_SYSTEM_CONTEXT_ID, async (tx) => {
      const existing = await this.plansBillingRepository.findWebhookEvent(
        tx,
        provider,
        dto.eventId,
      );

      if (existing && existing.status === 'PROCESSED') {
        return {
          deduplicated: true,
          eventId: dto.eventId,
          status: existing.status,
        };
      }

      const [webhookRow] = await tx
        .insert(billingWebhookEvents)
        .values({
          provider,
          eventId: dto.eventId,
          eventType: dto.eventType,
          signatureVerified: true,
          payloadHash,
          status: 'RECEIVED',
          payload: dto as unknown as Record<string, unknown>,
        })
        .onConflictDoNothing({
          target: [billingWebhookEvents.provider, billingWebhookEvents.eventId],
        })
        .returning();

      if (!webhookRow) {
        return {
          deduplicated: true,
          eventId: dto.eventId,
          status: 'PROCESSED',
        };
      }

      const now = new Date();
      if (dto.eventType === 'payment.succeeded') {
        await tx.insert(subscriptionPayments).values({
          tenantId: dto.tenantId,
          subscriptionId: dto.subscriptionId,
          invoiceId: dto.invoiceId ?? null,
          amount: MoneyMath.toCurrencyString(dto.amount, 4),
          currencyCode: dto.currencyCode,
          status: 'SUCCEEDED',
          paymentProvider: provider,
          providerReference: dto.providerReference,
          paidAt: now,
          periodStart: dto.periodStart,
          periodEnd: dto.periodEnd,
        });

        if (dto.invoiceId) {
          await tx
            .update(subscriptionInvoices)
            .set({ status: 'PAID', paidAt: now })
            .where(eq(subscriptionInvoices.id, dto.invoiceId));
        }

        await tx
          .update(subscriptions)
          .set({
            status: 'ACTIVE',
            currentPeriodStartsAt: dto.periodStart,
            currentPeriodEndsAt: dto.periodEnd,
          })
          .where(eq(subscriptions.id, dto.subscriptionId));
      } else if (dto.eventType === 'payment.failed') {
        await tx.insert(subscriptionPayments).values({
          tenantId: dto.tenantId,
          subscriptionId: dto.subscriptionId,
          invoiceId: dto.invoiceId ?? null,
          amount: MoneyMath.toCurrencyString(dto.amount, 4),
          currencyCode: dto.currencyCode,
          status: 'FAILED',
          paymentProvider: provider,
          providerReference: dto.providerReference,
          failureCode: dto.failureCode ?? null,
          failureReason: dto.failureReason ?? 'Payment failed at provider',
          periodStart: dto.periodStart,
          periodEnd: dto.periodEnd,
        });
      }

      await tx
        .update(billingWebhookEvents)
        .set({ status: 'PROCESSED', processedAt: now })
        .where(eq(billingWebhookEvents.id, webhookRow.id));

      await this.auditLogs.record(
        {
          tenantId: dto.tenantId,
          actorUserId: null,
          action: 'BILLING_WEBHOOK_PROCESSED',
          resourceType: 'billing_webhook_event',
          resourceId: webhookRow.id,
          requestId,
          metadata: {
            provider,
            eventId: dto.eventId,
            eventType: dto.eventType,
            providerReference: dto.providerReference,
          },
        },
        tx,
      );

      return {
        deduplicated: false,
        eventId: dto.eventId,
        status: 'PROCESSED',
      };
    });
  }
}
