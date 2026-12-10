import { ForbiddenException } from '@nestjs/common';
import type { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import type { DrizzleTransaction } from '../database/drizzle.types';
import type { SubscriptionsService } from '../subscriptions/subscriptions.service';
import type { BranchesRepository } from './branches.repository';
import { BranchesService } from './branches.service';

describe('BranchesService', () => {
  const ownerCtx: TenantRequestContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    tenantStatus: 'ACTIVE',
    membershipId: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
    roleId: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr',
    roleCode: 'BUSINESS_OWNER',
    hasAllBranchAccess: true,
    authorizedBranchIds: ['branch-1'],
    permissions: ['branches:create', 'branches:view', 'branches:edit'],
  };

  const restrictedCtx: TenantRequestContext = {
    ...ownerCtx,
    roleCode: 'BRANCH_MANAGER',
    hasAllBranchAccess: false,
    authorizedBranchIds: ['branch-1'],
  };

  const findByIdMock = jest.fn();
  const branchesRepository = {
    verifyTenantMemberExists: jest.fn(),
    findById: findByIdMock,
    listBranches: jest.fn(),
  } as unknown as jest.Mocked<BranchesRepository>;

  const subscriptionsService = {
    assertSubscriptionActiveAndBranchQuota: jest.fn(),
  } as unknown as jest.Mocked<SubscriptionsService>;

  const auditLogs = {
    record: jest.fn().mockResolvedValue(undefined),
  } as unknown as jest.Mocked<AuditLogsService>;

  it('blocks branch creation when subscription branch limit is reached', async () => {
    subscriptionsService.assertSubscriptionActiveAndBranchQuota.mockRejectedValue(
      new ForbiddenException('Branch limit reached (1/1) for current subscription plan'),
    );

    const database = {
      withTenantContext: jest.fn(
        (_ctx: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
          cb({} as DrizzleTransaction),
      ),
    } as unknown as DatabaseService;

    const service = new BranchesService(
      branchesRepository,
      subscriptionsService,
      database,
      auditLogs,
    );

    await expect(
      service.createBranch(ownerCtx, {
        name: 'Second Branch',
        code: 'BR02',
        branchType: 'RETAIL',
        addressLine1: 'Commercial Street',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'IN',
        timezone: 'Asia/Kolkata',
        invoicePrefix: 'BR2',
        isWarehouse: false,
        warehouseConfig: {},
        isActive: true,
      }),
    ).rejects.toThrow(/Branch limit reached/);
  });

  it('denies branch-restricted users from reading another branch by ID', async () => {
    const database = {} as unknown as DatabaseService;
    const service = new BranchesService(
      branchesRepository,
      subscriptionsService,
      database,
      auditLogs,
    );

    await expect(service.getBranchById(restrictedCtx, 'branch-other')).rejects.toThrow(
      ForbiddenException,
    );
    expect(findByIdMock).not.toHaveBeenCalled();
  });
});
