import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthenticatedUser, TenantRequestContext } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import type { DrizzleTransaction } from '../database/drizzle.types';
import type { SubscriptionsService } from '../subscriptions/subscriptions.service';
import type { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

describe('UsersService', () => {
  const ownerCtx: TenantRequestContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    tenantStatus: 'ACTIVE',
    membershipId: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
    roleId: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr',
    roleCode: 'BUSINESS_OWNER',
    hasAllBranchAccess: true,
    authorizedBranchIds: ['branch-a1'],
    permissions: ['users:create', 'users:view', 'users:edit'],
  };

  const inviteeUser: AuthenticatedUser = {
    userId: '22222222-2222-4222-8222-222222222222',
    authProviderId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    email: 'staff@auragold.test',
    fullName: 'Priya Sharma',
    mobileNumber: null,
    status: 'ACTIVE',
    isPlatformAdmin: false,
    mfaEnabled: false,
    aal: 'aal1',
    rawToken: 'tok',
  };

  const usersRepository = {
    findRoleForTenantAssignment: jest.fn(),
    verifyBranchesBelongToTenant: jest.fn(),
    findInvitationByTokenHash: jest.fn(),
    listInvitations: jest.fn(),
    listTenantUsers: jest.fn(),
    revokeUserSessionsInTx: jest.fn(),
  } as unknown as jest.Mocked<UsersRepository>;

  const subscriptionsService = {
    assertSubscriptionActiveAndUserQuota: jest.fn(),
  } as unknown as jest.Mocked<SubscriptionsService>;

  const auditRecordMock = jest.fn().mockResolvedValue(undefined);
  const auditLogs = {
    record: auditRecordMock,
  } as unknown as jest.Mocked<AuditLogsService>;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects inviting an employee with a SUPER_ADMIN / PLATFORM role or foreign branch', async () => {
    subscriptionsService.assertSubscriptionActiveAndUserQuota.mockResolvedValue(undefined);
    usersRepository.findRoleForTenantAssignment.mockResolvedValue(null);

    const database = {
      withTenantContext: jest.fn(
        (_ctx: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
          cb({} as DrizzleTransaction),
      ),
    } as unknown as DatabaseService;

    const service = new UsersService(usersRepository, subscriptionsService, database, auditLogs);

    await expect(
      service.inviteEmployee(ownerCtx, {
        email: 'staff@auragold.test',
        roleId: '99999999-9999-4999-8999-999999999999',
        hasAllBranchAccess: false,
        branchIds: ['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'],
        expiresInHours: 72,
      }),
    ).rejects.toThrow(BadRequestException);

    // Next verify foreign branch rejection
    usersRepository.findRoleForTenantAssignment.mockResolvedValue({
      id: 'role-sales',
      code: 'SALESPERSON',
      scope: 'TENANT',
    } as never);
    usersRepository.verifyBranchesBelongToTenant.mockResolvedValue(false);

    await expect(
      service.inviteEmployee(ownerCtx, {
        email: 'staff@auragold.test',
        roleId: 'role-sales',
        hasAllBranchAccess: false,
        branchIds: ['cccccccc-cccc-4ccc-8ccc-cccccccccccc'],
        expiresInHours: 72,
      }),
    ).rejects.toThrow(/do not belong to the current tenant/);
  });

  it('rejects expired employee invitations on acceptance', async () => {
    usersRepository.findInvitationByTokenHash.mockResolvedValue({
      id: 'inv-1',
      tenantId: ownerCtx.tenantId,
      email: 'staff@auragold.test',
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 60_000),
      roleId: 'role-sales',
      hasAllBranchAccess: false,
      branchIds: ['branch-a1'],
      invitedBy: ownerCtx.userId,
      createdAt: new Date(),
    } as never);

    const database = {} as unknown as DatabaseService;
    const service = new UsersService(usersRepository, subscriptionsService, database, auditLogs);

    await expect(
      service.acceptInvitation(inviteeUser, { token: 'valid-length-invitation-token-value' }),
    ).rejects.toThrow(/expired/);
  });

  it('blocks accepting an invitation issued to a different email address', async () => {
    usersRepository.findInvitationByTokenHash.mockResolvedValue({
      id: 'inv-1',
      tenantId: ownerCtx.tenantId,
      email: 'someone-else@auragold.test',
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 60_000),
      roleId: 'role-sales',
      hasAllBranchAccess: false,
      branchIds: ['branch-a1'],
      invitedBy: ownerCtx.userId,
      createdAt: new Date(),
    } as never);

    const database = {} as unknown as DatabaseService;
    const service = new UsersService(usersRepository, subscriptionsService, database, auditLogs);

    await expect(
      service.acceptInvitation(inviteeUser, { token: 'valid-length-invitation-token-value' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('creates membership and branch access on valid invitation acceptance', async () => {
    usersRepository.findInvitationByTokenHash.mockResolvedValue({
      id: 'inv-1',
      tenantId: ownerCtx.tenantId,
      email: 'staff@auragold.test',
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3_600_000),
      roleId: 'role-sales',
      hasAllBranchAccess: false,
      branchIds: ['branch-a1'],
      invitedBy: ownerCtx.userId,
      createdAt: new Date(),
    } as never);

    subscriptionsService.assertSubscriptionActiveAndUserQuota.mockResolvedValue(undefined);
    usersRepository.findRoleForTenantAssignment.mockResolvedValue({
      id: 'role-sales',
      code: 'SALESPERSON',
      scope: 'TENANT',
    } as never);
    usersRepository.verifyBranchesBelongToTenant.mockResolvedValue(true);

    const insertValuesCalls: unknown[] = [];
    const txMock = {
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue([]),
          }),
        }),
      }),
      insert: jest.fn().mockReturnValue({
        values: jest.fn((vals: unknown) => {
          insertValuesCalls.push(vals);
          return {
            returning: jest.fn().mockResolvedValue([{ id: 'new-mem-1' }]),
          };
        }),
      }),
      update: jest.fn().mockReturnValue({
        set: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue(undefined),
        }),
      }),
    } as unknown as DrizzleTransaction;

    const database = {
      withTenantContext: jest.fn(
        (_ctx: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) => cb(txMock),
      ),
    } as unknown as DatabaseService;

    const service = new UsersService(usersRepository, subscriptionsService, database, auditLogs);
    const res = await service.acceptInvitation(inviteeUser, {
      token: 'valid-length-invitation-token-value',
    });

    expect(res.roleCode).toBe('SALESPERSON');
    expect(res.branchIds).toEqual(['branch-a1']);
    expect(insertValuesCalls).toHaveLength(2);
    expect(auditRecordMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'EMPLOYEE_INVITATION_ACCEPTED' }),
      txMock,
    );
  });
});
