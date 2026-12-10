import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import type { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import type { InventoryRepository } from '../repositories/inventory.repository';
import { StockService } from './stock.service';

describe('StockService', () => {
  const ctx: TenantRequestContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    tenantStatus: 'ACTIVE',
    membershipId: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
    roleId: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr',
    roleCode: 'BRANCH_MANAGER',
    hasAllBranchAccess: false,
    authorizedBranchIds: ['branch-1'],
    permissions: ['inventory:view', 'inventory:create', 'inventory:edit'],
  };

  it('forbids accessing or mutating inventory of an unauthorized branch', async () => {
    const repo = {} as InventoryRepository;
    const db = {} as DatabaseService;
    const auditLogs = { record: jest.fn() } as unknown as AuditLogsService;
    const service = new StockService(repo, db, auditLogs);

    await expect(
      service.applyStockOperation(ctx, 'INWARD', {
        branchId: 'branch-unauthorized',
        productId: 'prod-1',
        quantity: 2,
        weightGrams: '10.0000',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('deduplicates repeated stock operations using idempotencyKey', async () => {
    const existingMovement = {
      id: 'mov-1',
      movementType: 'INWARD',
      quantityDelta: 5,
      balanceQuantityAfter: 15,
    };

    const lockOrCreateMock = jest.fn();
    const repo = {
      findMovementByIdempotencyKey: jest.fn().mockResolvedValue(existingMovement),
      lockOrCreateInventoryRow: lockOrCreateMock,
    } as unknown as InventoryRepository;

    const db = {
      withTenantContext: jest.fn((_c: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
        cb({} as DrizzleTransaction),
      ),
    } as unknown as DatabaseService;

    const auditLogs = { record: jest.fn() } as unknown as AuditLogsService;
    const service = new StockService(repo, db, auditLogs);

    const res = await service.applyStockOperation(
      ctx,
      'INWARD',
      {
        branchId: 'branch-1',
        productId: 'prod-1',
        quantity: 5,
        weightGrams: '20.0000',
      },
      'idem-inward-101',
    );

    expect(res.deduplicated).toBe(true);
    expect(res.movement.id).toBe('mov-1');
    expect(lockOrCreateMock).not.toHaveBeenCalled();
  });

  it('prevents concurrent stock oversell under serialized row-locked updates', async () => {
    let currentQty = 5;
    let currentWeight = '50.0000';
    let mutex = Promise.resolve();

    const repo = {
      findMovementByIdempotencyKey: jest.fn().mockResolvedValue(null),
      lockOrCreateInventoryRow: jest.fn().mockImplementation(() =>
        Promise.resolve({
          id: 'inv-1',
          quantityOnHand: currentQty,
          quantityReserved: 0,
          weightOnHand: currentWeight,
          weightReserved: '0.0000',
          warehouseId: null,
        }),
      ),
    } as unknown as InventoryRepository;

    const txMock = {
      update: jest.fn().mockReturnValue({
        set: jest.fn((vals: { quantityOnHand: number; weightOnHand: string }) => {
          currentQty = vals.quantityOnHand;
          currentWeight = vals.weightOnHand;
          return { where: jest.fn().mockResolvedValue(undefined) };
        }),
      }),
      insert: jest.fn().mockReturnValue({
        values: jest.fn((vals: Record<string, unknown>) => ({
          returning: jest.fn().mockResolvedValue([{ id: 'mov-x', ...vals }]),
        })),
      }),
    } as unknown as DrizzleTransaction;

    const db = {
      withTenantContext: jest.fn(
        (_c: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) => {
          // Simulates PostgreSQL SELECT ... FOR UPDATE transaction serialization
          const next = mutex.then(() => cb(txMock));
          mutex = next.then(
            () => undefined,
            () => undefined,
          );
          return next;
        },
      ),
    } as unknown as DatabaseService;

    const auditLogs = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogsService;
    const service = new StockService(repo, db, auditLogs);

    const results = await Promise.allSettled([
      service.applyStockOperation(ctx, 'OUTWARD', {
        branchId: 'branch-1',
        productId: 'prod-1',
        quantity: 3,
        weightGrams: '30.0000',
      }),
      service.applyStockOperation(ctx, 'OUTWARD', {
        branchId: 'branch-1',
        productId: 'prod-1',
        quantity: 3,
        weightGrams: '30.0000',
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(BadRequestException);
    expect(currentQty).toBe(2);
    expect(currentWeight).toBe('20.0000');
  });
});
