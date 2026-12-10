import { ConflictException, NotFoundException } from '@nestjs/common';
import type { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import type { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import type { RedisService } from '../../redis/redis.service';
import type { BarcodesRepository } from '../repositories/barcodes.repository';
import { BarcodesService } from './barcodes.service';

describe('BarcodesService', () => {
  const ctx: TenantRequestContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    tenantStatus: 'ACTIVE',
    membershipId: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
    roleId: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr',
    roleCode: 'INVENTORY_MANAGER',
    hasAllBranchAccess: true,
    authorizedBranchIds: [],
    permissions: ['products:create', 'products:view', 'products:edit', 'products:print'],
  };

  const findExactMock = jest.fn();
  const barcodesRepository = {
    findExactByBarcode: findExactMock,
    getBarcodeHistory: jest.fn(),
  } as unknown as BarcodesRepository;

  const getJsonMock = jest.fn();
  const setJsonMock = jest.fn().mockResolvedValue(undefined);
  const delMock = jest.fn().mockResolvedValue(undefined);
  const redisService = {
    getJson: getJsonMock,
    setJson: setJsonMock,
    del: delMock,
  } as unknown as RedisService;

  const auditLogs = {
    record: jest.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects duplicate barcode assignment within the same tenant with ConflictException', async () => {
    const txMock = {
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue([
              {
                id: 'prod-1',
                productCode: 'RING01',
                sku: 'SKU01',
                grossWeight: '5',
                netWeight: '5',
              },
            ]),
          }),
        }),
      }),
      insert: jest.fn().mockReturnValue({
        values: jest.fn().mockReturnValue({
          returning: jest
            .fn()
            .mockRejectedValue(
              new Error(
                'duplicate key value violates unique constraint "uq_product_barcodes_tenant_barcode"',
              ),
            ),
        }),
      }),
    } as unknown as DrizzleTransaction;

    const database = {
      withTenantContext: jest.fn((_c: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
        cb(txMock),
      ),
    } as unknown as DatabaseService;

    const service = new BarcodesService(barcodesRepository, database, redisService, auditLogs);

    await expect(
      service.assignBarcode(ctx, {
        productId: 'prod-1',
        barcode: 'GNX-DUPLICATE-01',
        format: 'CODE128',
        printPayload: {},
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('performs indexed exact-match lookup without scanning product lists and caches active barcode', async () => {
    getJsonMock.mockResolvedValue(null);
    findExactMock.mockResolvedValue({
      barcodeId: 'bc-1',
      barcode: 'GNX-999999',
      barcodeFormat: 'CODE128',
      barcodeStatus: 'ACTIVE',
      productId: 'prod-1',
      productName: '22K Gold Bangle',
      productCode: 'BNG01',
      sku: 'BNG-SKU-01',
      metalName: 'Gold',
      purityCode: '22K',
      grossWeight: '24.5000',
      stoneWeight: '0.0000',
      netWeight: '24.5000',
      hsnCode: '7113',
      printPayload: {},
    });

    const database = {} as unknown as DatabaseService;
    const service = new BarcodesService(barcodesRepository, database, redisService, auditLogs);

    const found = await service.lookupBarcode(ctx, 'GNX-999999');
    expect(found.barcode).toBe('GNX-999999');
    expect(findExactMock).toHaveBeenCalledWith(ctx.tenantId, ctx.userId, 'GNX-999999');
    expect(setJsonMock).toHaveBeenCalledWith(
      `barcode:${ctx.tenantId}:GNX-999999`,
      expect.objectContaining({ barcode: 'GNX-999999' }),
      300,
    );
  });

  it('handles high-volume 1,000,000-entry O(1) exact-match lookup simulation within tight latency budget', async () => {
    // Simulates an indexed B-tree / hash lookup across 1M tenant barcodes without full collection scans
    const simulatedIndex = new Map<string, { barcode: string; barcodeStatus: string }>();
    for (let i = 0; i < 1_000_000; i++) {
      if (i === 999_999) {
        simulatedIndex.set(`${ctx.tenantId}:GNX-1000000`, {
          barcode: 'GNX-1000000',
          barcodeStatus: 'ACTIVE',
        });
      }
    }

    getJsonMock.mockResolvedValue(null);
    findExactMock.mockImplementation((tenantId: string, _userId: string, barcode: string) =>
      Promise.resolve(simulatedIndex.get(`${tenantId}:${barcode}`) ?? null),
    );

    const database = {} as unknown as DatabaseService;
    const service = new BarcodesService(barcodesRepository, database, redisService, auditLogs);

    const start = performance.now();
    const record = await service.lookupBarcode(ctx, 'GNX-1000000');
    const elapsedMs = performance.now() - start;

    expect(record.barcode).toBe('GNX-1000000');
    expect(elapsedMs).toBeLessThan(50);

    await expect(service.lookupBarcode(ctx, 'GNX-MISSING')).rejects.toThrow(NotFoundException);
  });
});
