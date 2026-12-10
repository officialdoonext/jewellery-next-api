import { ForbiddenException } from '@nestjs/common';
import type { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import type { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import type { InventoryRepository } from '../repositories/inventory.repository';
import { AdjustmentsAuditsService } from './adjustments-audits.service';
import type { StockService } from './stock.service';
import { TransfersService } from './transfers.service';

describe('TransfersService & AdjustmentsAuditsService', () => {
  const ctx: TenantRequestContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    tenantStatus: 'ACTIVE',
    membershipId: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
    roleId: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr',
    roleCode: 'BUSINESS_OWNER',
    hasAllBranchAccess: true,
    authorizedBranchIds: ['branch-1', 'branch-2'],
    permissions: ['inventory:view', 'inventory:create', 'inventory:edit', 'inventory:approve'],
  };

  it('dispatches and receives inter-branch transfer with matching source OUT and destination IN movements', async () => {
    const applyMovementInTxMock = jest
      .fn()
      .mockResolvedValue({ movement: { id: 'm1' }, deduplicated: false });
    const stockService = {
      assertBranchAuthorized: jest.fn(),
      applyMovementInTx: applyMovementInTxMock,
    } as unknown as StockService;

    let transferStatus = 'APPROVED';
    const txMock = {
      select: jest.fn().mockImplementation(() => ({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockImplementation(() => {
            const items = [
              {
                id: 'item-1',
                productId: 'prod-1',
                variantId: null,
                requestedQuantity: 4,
                dispatchedQuantity: 4,
                weightGrams: '40.0000',
              },
            ];
            return Object.assign(Promise.resolve(items), {
              for: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue([
                  {
                    id: 'trf-1',
                    transferNumber: 'TRF-1001',
                    fromBranchId: 'branch-1',
                    toBranchId: 'branch-2',
                    status: transferStatus,
                  },
                ]),
              }),
            });
          }),
        }),
      })),
      update: jest.fn().mockImplementation(() => ({
        set: jest.fn((vals: { status?: string }) => {
          if (vals.status) transferStatus = vals.status;
          return {
            where: jest.fn().mockReturnValue({
              returning: jest.fn().mockResolvedValue([{ id: 'trf-1', status: transferStatus }]),
            }),
          };
        }),
      })),
    } as unknown as DrizzleTransaction;

    const database = {
      withTenantContext: jest.fn((_c: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
        cb(txMock),
      ),
    } as unknown as DatabaseService;

    const auditLogs = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogsService;
    const service = new TransfersService(
      {} as InventoryRepository,
      stockService,
      database,
      auditLogs,
    );

    const dispatched = await service.dispatchTransfer(ctx, 'trf-1');
    expect(dispatched.status).toBe('IN_TRANSIT');
    expect(applyMovementInTxMock).toHaveBeenCalledWith(
      txMock,
      expect.objectContaining({
        branchId: 'branch-1',
        movementType: 'TRANSFER_OUT',
        quantity: 4,
        idempotencyKey: 'transfer:trf-1:dispatch:item-1',
      }),
      undefined,
    );

    const received = await service.receiveTransfer(ctx, 'trf-1');
    expect(received.status).toBe('RECEIVED');
    expect(applyMovementInTxMock).toHaveBeenCalledWith(
      txMock,
      expect.objectContaining({
        branchId: 'branch-2',
        movementType: 'TRANSFER_IN',
        quantity: 4,
        idempotencyKey: 'transfer:trf-1:receive:item-1',
      }),
      undefined,
    );
  });

  it('enforces maker-checker separation on stock adjustment approval', async () => {
    const stockService = {
      assertBranchAuthorized: jest.fn(),
      applyMovementInTx: jest.fn(),
    } as unknown as StockService;

    const txMock = {
      select: jest
        .fn()
        .mockReturnValueOnce({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              for: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue([
                  {
                    id: 'adj-1',
                    branchId: 'branch-1',
                    status: 'PENDING_APPROVAL',
                    requestedBy: ctx.userId,
                  },
                ]),
              }),
            }),
          }),
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue([{ enableMakerChecker: true }]),
            }),
          }),
        }),
    } as unknown as DrizzleTransaction;

    const database = {
      withTenantContext: jest.fn((_c: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
        cb(txMock),
      ),
    } as unknown as DatabaseService;

    const auditLogs = { record: jest.fn() } as unknown as AuditLogsService;
    const service = new AdjustmentsAuditsService(
      {} as InventoryRepository,
      stockService,
      database,
      auditLogs,
    );

    await expect(service.approveAdjustment(ctx, 'adj-1')).rejects.toThrow(ForbiddenException);
  });
});
