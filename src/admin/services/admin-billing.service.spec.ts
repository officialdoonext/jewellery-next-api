import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import type { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import type { BillingProviderPort } from '../providers/billing-provider.port';
import type { AdminPlansBillingRepository } from '../repositories/admin-plans-billing.repository';
import { AdminBillingService } from './admin-billing.service';

describe('AdminBillingService', () => {
  const findWebhookEventMock = jest.fn();
  const plansBillingRepository = {
    findWebhookEvent: findWebhookEventMock,
    listInvoices: jest.fn(),
    listPayments: jest.fn(),
  } as unknown as jest.Mocked<AdminPlansBillingRepository>;

  const verifyWebhookSignatureMock = jest.fn();
  const billingProvider: BillingProviderPort = {
    verifyWebhookSignature: verifyWebhookSignatureMock,
  };

  const auditRecordMock = jest.fn().mockResolvedValue(undefined);
  const auditLogs = {
    record: auditRecordMock,
  } as unknown as AuditLogsService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects webhooks with invalid signatures before touching database', async () => {
    verifyWebhookSignatureMock.mockReturnValue(false);
    const database = { withSuperAdminContext: jest.fn() } as unknown as DatabaseService;

    const service = new AdminBillingService(
      plansBillingRepository,
      billingProvider,
      database,
      auditLogs,
    );

    await expect(
      service.processWebhook('hmac', '{}', 'bad-sig', {
        eventId: 'evt_1',
        eventType: 'payment.succeeded',
        tenantId: '11111111-1111-4111-8111-111111111111',
        subscriptionId: '22222222-2222-4222-8222-222222222222',
        providerReference: 'pay_1',
        amount: '5999.0000',
        currencyCode: 'INR',
        periodStart: new Date(),
        periodEnd: new Date(Date.now() + 86_400_000),
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('deduplicates duplicate processed webhook events idempotently', async () => {
    verifyWebhookSignatureMock.mockReturnValue(true);
    findWebhookEventMock.mockResolvedValue({ id: 'wh_1', status: 'PROCESSED' });

    const insertMock = jest.fn();
    const database = {
      withSuperAdminContext: jest.fn(
        (_u: string, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
          cb({ insert: insertMock } as unknown as DrizzleTransaction),
      ),
    } as unknown as DatabaseService;

    const service = new AdminBillingService(
      plansBillingRepository,
      billingProvider,
      database,
      auditLogs,
    );

    const result = await service.processWebhook('hmac', '{}', 'valid-sig', {
      eventId: 'evt_dup',
      eventType: 'payment.succeeded',
      tenantId: '11111111-1111-4111-8111-111111111111',
      subscriptionId: '22222222-2222-4222-8222-222222222222',
      providerReference: 'pay_1',
      amount: '5999.0000',
      currencyCode: 'INR',
      periodStart: new Date(),
      periodEnd: new Date(Date.now() + 86_400_000),
    });

    expect(result.deduplicated).toBe(true);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('rejects refunds exceeding original payment amount using decimal-safe arithmetic', async () => {
    const txMock = {
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue([
              {
                id: 'pay-1',
                tenantId: 'tenant-1',
                amount: '1000.0000',
                refundedAmount: '400.0000',
                status: 'SUCCEEDED',
              },
            ]),
          }),
        }),
      }),
    } as unknown as DrizzleTransaction;

    const database = {
      withSuperAdminContext: jest.fn(
        (_u: string, cb: (tx: DrizzleTransaction) => Promise<unknown>) => cb(txMock),
      ),
    } as unknown as DatabaseService;

    const service = new AdminBillingService(
      plansBillingRepository,
      billingProvider,
      database,
      auditLogs,
    );

    await expect(
      service.refundPayment('admin-1', 'pay-1', {
        refundAmount: '600.0001',
        reason: 'Duplicate charge',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
