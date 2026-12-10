import type { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import type { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import type { StockService } from '../../inventory/services/stock.service';
import type { SalesRepository } from '../repositories/sales.repository';
import type { InvoiceSequencesService } from './invoice-sequences.service';
import type { InvoicesService } from './invoices.service';
import { PaymentsService } from './payments.service';
import { ReturnsExchangesService } from './returns-exchanges.service';

describe('PaymentsService & ReturnsExchangesService', () => {
  const ctx: TenantRequestContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    tenantStatus: 'ACTIVE',
    membershipId: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
    roleId: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr',
    roleCode: 'BRANCH_MANAGER',
    hasAllBranchAccess: true,
    authorizedBranchIds: [],
    permissions: ['sales:view', 'sales:create', 'sales:approve', 'inventory:approve'],
  };

  const salesRepo = {} as unknown as SalesRepository;
  const allocateSeqMock = jest.fn().mockResolvedValue({
    documentNumber: 'RCP/2026-27/000001',
    financialYear: '2026-27',
    sequenceNumber: 1,
  });
  const sequencesService = {
    allocateNextNumber: allocateSeqMock,
  } as unknown as InvoiceSequencesService;
  const auditLogs = {
    record: jest.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('supports split payments while keeping unverified UPI external payment in PENDING_VERIFICATION until confirmed', async () => {
    const updateSetMock = jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue([]) });
    const txMock = {
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            for: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue([
                {
                  id: 'inv-1',
                  branchId: 'branch-1',
                  status: 'CONFIRMED',
                  grandTotal: '10000.0000',
                  paidAmount: '0.0000',
                  balanceDue: '10000.0000',
                },
              ]),
            }),
          }),
        }),
      }),
      insert: jest.fn().mockImplementation(() => ({
        values: jest.fn().mockImplementation((vals: Record<string, unknown>) => ({
          returning: jest.fn().mockResolvedValue([{ id: 'pay-1', ...vals }]),
        })),
      })),
      update: jest.fn().mockReturnValue({ set: updateSetMock }),
    } as unknown as DrizzleTransaction;

    const database = {
      withTenantContext: jest.fn((_c: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
        cb(txMock),
      ),
    } as unknown as DatabaseService;

    const service = new PaymentsService(salesRepo, sequencesService, database, auditLogs);

    const res = await service.recordPayments(ctx, {
      branchId: 'branch-1',
      invoiceId: 'inv-1',
      customerId: 'cust-1',
      isAdvance: false,
      payments: [
        { paymentMethod: 'CASH', amount: '4000.0000', verifiedConfirmation: true },
        { paymentMethod: 'UPI', amount: '6000.0000', verifiedConfirmation: false },
      ],
    });

    expect(res.payments[0]?.status).toBe('VERIFIED');
    expect(res.payments[1]?.status).toBe('PENDING_VERIFICATION');
    // Only the verified CASH 4000 reduces balanceDue -> remaining 6000
    expect(updateSetMock).toHaveBeenCalledWith(
      expect.objectContaining({
        paidAmount: '4000.0000',
        balanceDue: '6000.0000',
        paymentStatus: 'PARTIALLY_PAID',
      }),
    );
  });

  it('prevents returned stock from entering branch inventory until inspect-and-restock passes', async () => {
    const applyMovementMock = jest.fn().mockResolvedValue({ movement: { id: 'mv-ret' } });
    const stockService = { applyMovementInTx: applyMovementMock } as unknown as StockService;
    const invoicesService = {} as unknown as InvoicesService;
    const paymentsService = {} as unknown as PaymentsService;

    const txMock = {
      select: jest
        .fn()
        .mockReturnValueOnce({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              for: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue([
                  {
                    id: 'ret-1',
                    branchId: 'branch-1',
                    returnNumber: 'RET/2026-27/000001',
                    status: 'PENDING_INSPECTION',
                    restocked: false,
                  },
                ]),
              }),
            }),
          }),
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              for: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue([
                  {
                    id: 'ret-1',
                    branchId: 'branch-1',
                    returnNumber: 'RET/2026-27/000001',
                    status: 'PENDING_INSPECTION',
                    restocked: false,
                  },
                ]),
              }),
            }),
          }),
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockResolvedValue([
              {
                id: 'ri-1',
                productId: 'prod-1',
                variantId: null,
                quantity: 1,
                returnedGrossWeight: '10.0000',
              },
            ]),
          }),
        }),
      update: jest.fn().mockReturnValue({
        set: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            returning: jest
              .fn()
              .mockResolvedValue([{ id: 'ret-1', status: 'INSPECTED_FAILED', restocked: false }]),
          }),
        }),
      }),
    } as unknown as DrizzleTransaction;

    const database = {
      withTenantContext: jest.fn((_c: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
        cb(txMock),
      ),
    } as unknown as DatabaseService;

    const service = new ReturnsExchangesService(
      salesRepo,
      sequencesService,
      invoicesService,
      paymentsService,
      stockService,
      database,
      auditLogs,
    );

    const failed = await service.inspectAndRestockReturn(ctx, 'ret-1', {
      passed: false,
      notes: 'Hallmark mismatch',
    });
    expect(failed.restocked).toBe(false);
    expect(applyMovementMock).not.toHaveBeenCalled();

    await service.inspectAndRestockReturn(ctx, 'ret-1', {
      passed: true,
      notes: 'Purity and weight verified on assay machine',
    });
    expect(applyMovementMock).toHaveBeenCalledWith(
      txMock,
      expect.objectContaining({
        movementType: 'INWARD',
        referenceType: 'SALES_RETURN_RESTOCK',
        quantity: 1,
      }),
      undefined,
    );
  });
});
