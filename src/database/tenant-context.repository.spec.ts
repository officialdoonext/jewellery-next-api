import { ForbiddenException } from '@nestjs/common';
import type { DatabaseService } from './database.service';
import type { DrizzleTransaction } from './drizzle.types';
import { TenantContextRepository } from './tenant-context.repository';

function createQueryChain(result: unknown[]) {
  const chain = {
    from: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    limit: jest.fn().mockResolvedValue(result),
  };
  return chain;
}

function createUnboundedQueryChain(result: unknown[]) {
  const chain = {
    from: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockResolvedValue(result),
  };
  return chain;
}

describe('TenantContextRepository', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const tenantAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const branchA1Id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  const branchB1Id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';

  it('derives verified tenant and branch access for a branch-restricted employee', async () => {
    const bootstrapTx = {
      select: jest
        .fn()
        .mockReturnValueOnce(createQueryChain([{ id: userId, status: 'ACTIVE' }]))
        .mockReturnValueOnce(
          createQueryChain([
            {
              membershipId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
              tenantId: tenantAId,
              roleId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
              hasAllBranchAccess: false,
              roleCode: 'SALESPERSON',
              isTenantWideDefault: false,
              tenantStatus: 'ACTIVE',
            },
          ]),
        ),
    } as unknown as DrizzleTransaction;

    const tenantTx = {
      select: jest.fn().mockReturnValueOnce(createUnboundedQueryChain([{ branchId: branchA1Id }])),
    } as unknown as DrizzleTransaction;

    const database = {
      withAuthBootstrapContext: jest.fn(
        (_u: string, cb: (tx: DrizzleTransaction) => Promise<unknown>) => cb(bootstrapTx),
      ),
      withTenantContext: jest.fn(
        (_ctx: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) => cb(tenantTx),
      ),
    } as unknown as DatabaseService;

    const repo = new TenantContextRepository(database);
    const access = await repo.resolveVerifiedTenantAccess(userId, tenantAId, branchA1Id);

    expect(access).toEqual({
      userId,
      tenantId: tenantAId,
      tenantStatus: 'ACTIVE',
      membershipId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      roleId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      roleCode: 'SALESPERSON',
      hasAllBranchAccess: false,
      authorizedBranchIds: [branchA1Id],
      activeBranchId: branchA1Id,
    });
  });

  it('blocks access when a branch-restricted employee requests an unauthorized branch', async () => {
    const bootstrapTx = {
      select: jest
        .fn()
        .mockReturnValueOnce(createQueryChain([{ id: userId, status: 'ACTIVE' }]))
        .mockReturnValueOnce(
          createQueryChain([
            {
              membershipId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
              tenantId: tenantAId,
              roleId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
              hasAllBranchAccess: false,
              roleCode: 'SALESPERSON',
              isTenantWideDefault: false,
              tenantStatus: 'ACTIVE',
            },
          ]),
        ),
    } as unknown as DrizzleTransaction;

    const tenantTx = {
      select: jest.fn().mockReturnValueOnce(createUnboundedQueryChain([{ branchId: branchA1Id }])),
    } as unknown as DrizzleTransaction;

    const database = {
      withAuthBootstrapContext: jest.fn(
        (_u: string, cb: (tx: DrizzleTransaction) => Promise<unknown>) => cb(bootstrapTx),
      ),
      withTenantContext: jest.fn(
        (_ctx: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) => cb(tenantTx),
      ),
    } as unknown as DatabaseService;

    const repo = new TenantContextRepository(database);

    await expect(repo.resolveVerifiedTenantAccess(userId, tenantAId, branchB1Id)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('blocks suspended users even if a valid tenant membership exists', async () => {
    const bootstrapTx = {
      select: jest
        .fn()
        .mockReturnValueOnce(createQueryChain([{ id: userId, status: 'SUSPENDED' }])),
    } as unknown as DrizzleTransaction;

    const database = {
      withAuthBootstrapContext: jest.fn(
        (_u: string, cb: (tx: DrizzleTransaction) => Promise<unknown>) => cb(bootstrapTx),
      ),
      withTenantContext: jest.fn(),
    } as unknown as DatabaseService;

    const repo = new TenantContextRepository(database);

    await expect(repo.resolveVerifiedTenantAccess(userId, tenantAId)).rejects.toThrow(/not active/);
  });

  it('blocks suspended tenants from authenticating into tenant context', async () => {
    const bootstrapTx = {
      select: jest
        .fn()
        .mockReturnValueOnce(createQueryChain([{ id: userId, status: 'ACTIVE' }]))
        .mockReturnValueOnce(
          createQueryChain([
            {
              membershipId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
              tenantId: tenantAId,
              roleId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
              hasAllBranchAccess: true,
              roleCode: 'BUSINESS_OWNER',
              isTenantWideDefault: true,
              tenantStatus: 'SUSPENDED',
            },
          ]),
        ),
    } as unknown as DrizzleTransaction;

    const database = {
      withAuthBootstrapContext: jest.fn(
        (_u: string, cb: (tx: DrizzleTransaction) => Promise<unknown>) => cb(bootstrapTx),
      ),
      withTenantContext: jest.fn(),
    } as unknown as DatabaseService;

    const repo = new TenantContextRepository(database);

    await expect(repo.resolveVerifiedTenantAccess(userId, tenantAId)).rejects.toThrow(
      /suspended or cancelled/,
    );
  });
});
