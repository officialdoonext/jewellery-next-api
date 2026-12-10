import { ForbiddenException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import type { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import type { StockService } from '../../inventory/services/stock.service';
import type { StoragePort } from '../../storage/storage.port';
import type { SalesRepository } from '../repositories/sales.repository';
import type { InvoiceSequencesService } from './invoice-sequences.service';
import { InvoicesService } from './invoices.service';

describe('InvoicesService', () => {
  const ctx: TenantRequestContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    tenantStatus: 'ACTIVE',
    membershipId: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
    roleId: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr',
    roleCode: 'SALESPERSON',
    hasAllBranchAccess: false,
    authorizedBranchIds: ['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'],
    permissions: ['sales:view', 'sales:create', 'sales:print'],
  };

  const findCustomerMock = jest.fn();
  const resolveLinesMock = jest.fn();
  const salesRepo = {
    findCustomerByIdInTx: findCustomerMock,
    resolveBillingLinesInTx: resolveLinesMock,
  } as unknown as SalesRepository;

  const allocateSeqMock = jest.fn().mockResolvedValue({
    documentNumber: 'INV/2026-27/000001',
    financialYear: '2026-27',
    sequenceNumber: 1,
  });
  const sequencesService = {
    allocateNextNumber: allocateSeqMock,
    computeFinancialYear: jest.fn().mockReturnValue('2026-27'),
  } as unknown as InvoiceSequencesService;

  const applyMovementMock = jest.fn().mockResolvedValue({ movement: { id: 'mv-1' } });
  const stockService = { applyMovementInTx: applyMovementMock } as unknown as StockService;
  const auditLogs = {
    record: jest.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsService;
  const storagePort = {
    uploadObject: jest.fn(),
    createSignedReadUrl: jest.fn(),
  } as unknown as StoragePort;
  const pdfQueue = { add: jest.fn() } as unknown as Queue;
  const notifQueue = { add: jest.fn() } as unknown as Queue;

  beforeEach(() => {
    jest.clearAllMocks();
    findCustomerMock.mockResolvedValue({ id: 'cust-1', status: 'ACTIVE' });
    resolveLinesMock.mockResolvedValue([
      {
        productId: 'prod-1',
        variantId: null,
        barcodeId: null,
        barcode: 'GNX-01',
        itemName: 'Gold Ring',
        productCode: 'RNG01',
        hsnCode: '7113',
        purityCode: '22K',
        pricingMethod: 'FIXED_MRP',
        grossWeight: '5.0000',
        stoneWeight: '0.0000',
        metalRatePerGram: '7450.0000',
        wastageType: 'PERCENTAGE',
        wastageValue: '0.0000',
        makingChargeType: 'FIXED',
        makingChargeInput: '0.0000',
        stoneValue: '0.0000',
        fixedUnitPrice: '10000.0000',
        discountAmount: '0.0000',
        gstRate: '3.0000',
        quantity: 1,
      },
    ]);
  });

  it('denies invoice creation on an unauthorized branch', async () => {
    const database = {} as unknown as DatabaseService;
    const service = new InvoicesService(
      salesRepo,
      sequencesService,
      stockService,
      database,
      auditLogs,
      storagePort,
      pdfQueue,
      notifQueue,
    );

    await expect(
      service.createInvoice(ctx, {
        branchId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
        customerId: 'cust-1',
        invoiceDate: '2026-12-10',
        saveAsDraft: false,
        discountAmount: '0.0000',
        roundingRule: 'NEAREST_UNIT',
        items: [
          {
            productId: 'prod-1',
            quantity: 1,
            wastageType: 'PERCENTAGE',
            stoneValue: '0',
            discountAmount: '0',
          },
        ],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects excessive discounts unless caller holds sales:approve permission', async () => {
    const txMock = {
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([]) }),
        }),
      }),
    } as unknown as DrizzleTransaction;
    const database = {
      withTenantContext: jest.fn((_c: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
        cb(txMock),
      ),
    } as unknown as DatabaseService;

    const service = new InvoicesService(
      salesRepo,
      sequencesService,
      stockService,
      database,
      auditLogs,
      storagePort,
      pdfQueue,
      notifQueue,
    );

    // 1000 out of 10000 is 10% > 5% self-approval threshold
    await expect(
      service.createInvoice(ctx, {
        branchId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
        customerId: 'cust-1',
        invoiceDate: '2026-12-10',
        saveAsDraft: false,
        discountAmount: '1000.0000',
        roundingRule: 'NONE',
        items: [
          {
            productId: 'prod-1',
            quantity: 1,
            wastageType: 'PERCENTAGE',
            stoneValue: '0',
            discountAmount: '0',
          },
        ],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('deduplicates concurrent invoice submissions sharing the same idempotencyKey and deducts stock once', async () => {
    const invoiceStore = new Map<string, Record<string, unknown>>();
    const txMock = {
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockImplementation(() => {
              const existing = invoiceStore.get('idem-key-1');
              return Promise.resolve(existing ? [existing] : []);
            }),
          }),
        }),
      }),
      insert: jest.fn().mockImplementation(() => ({
        values: jest.fn().mockImplementation((vals: unknown) => {
          if (Array.isArray(vals)) {
            return {
              returning: jest
                .fn()
                .mockResolvedValue(
                  vals.map((v: Record<string, unknown>, i: number) => ({ id: `item-${i}`, ...v })),
                ),
            };
          }
          const row = { id: 'inv-1', ...(vals as Record<string, unknown>) };
          invoiceStore.set('idem-key-1', row);
          return { returning: jest.fn().mockResolvedValue([row]) };
        }),
      })),
    } as unknown as DrizzleTransaction;

    const database = {
      withTenantContext: jest.fn((_c: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
        cb(txMock),
      ),
    } as unknown as DatabaseService;

    const service = new InvoicesService(
      salesRepo,
      sequencesService,
      stockService,
      database,
      auditLogs,
      storagePort,
      pdfQueue,
      notifQueue,
    );

    const payload = {
      branchId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      customerId: 'cust-1',
      invoiceDate: '2026-12-10',
      saveAsDraft: false,
      discountAmount: '0.0000',
      roundingRule: 'NEAREST_UNIT' as const,
      items: [
        {
          productId: 'prod-1',
          quantity: 1,
          wastageType: 'PERCENTAGE' as const,
          stoneValue: '0',
          discountAmount: '0',
        },
      ],
    };

    const first = await service.createInvoice(ctx, payload, 'idem-key-1');
    const second = await service.createInvoice(ctx, payload, 'idem-key-1');

    expect(first.id).toBe('inv-1');
    expect(second.id).toBe('inv-1');
    expect(allocateSeqMock).toHaveBeenCalledTimes(1);
    expect(applyMovementMock).toHaveBeenCalledTimes(1);
    expect(applyMovementMock).toHaveBeenCalledWith(
      txMock,
      expect.objectContaining({ movementType: 'OUTWARD', quantity: 1 }),
      undefined,
    );
  });
});
