import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { AuthRepository } from '../auth.repository';
import type { AuthenticatedRequest } from '../auth.types';
import { SuperAdminGuard } from './super-admin.guard';

function mockHttpContext(req: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    getType: () => 'http',
    getHandler: () => () => undefined,
    getClass: () => class DummyController {},
    switchToHttp: () => ({
      getRequest: () => req as AuthenticatedRequest,
    }),
  } as unknown as ExecutionContext;
}

describe('SuperAdminGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn(),
  } as unknown as jest.Mocked<Reflector>;

  const findActivePlatformAdminMock = jest.fn();
  const authRepository = {
    findActivePlatformAdmin: findActivePlatformAdminMock,
  } as unknown as AuthRepository;

  let guard: SuperAdminGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new SuperAdminGuard(reflector, authRepository);
  });

  it('rejects an ordinary tenant Business Owner from Super Admin routes', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(true);

    const ctx = mockHttpContext({
      user: {
        userId: 'user-owner-1',
        authProviderId: 'auth-owner-1',
        email: 'owner@jewels.test',
        fullName: 'Tenant Owner',
        mobileNumber: null,
        status: 'ACTIVE',
        isPlatformAdmin: false,
        mfaEnabled: true,
        aal: 'aal2',
        rawToken: 'tok',
      },
    });

    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    expect(findActivePlatformAdminMock).not.toHaveBeenCalled();
  });

  it('rejects a platform admin without aal2 MFA when requireMfa is true', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(true);
    findActivePlatformAdminMock.mockResolvedValue({
      adminId: 'admin-1',
      userId: 'user-admin-1',
      roleId: 'role-super-admin',
      roleCode: 'SUPER_ADMIN',
      requireMfa: true,
      permissions: ['platform_dashboard:view'],
    });

    const ctx = mockHttpContext({
      user: {
        userId: 'user-admin-1',
        authProviderId: 'auth-admin-1',
        email: 'admin@gamanext.io',
        fullName: 'Platform Admin',
        mobileNumber: null,
        status: 'ACTIVE',
        isPlatformAdmin: true,
        mfaEnabled: true,
        aal: 'aal1',
        rawToken: 'tok',
      },
    });

    await expect(guard.canActivate(ctx)).rejects.toThrow(/Multi-factor authentication/);
  });

  it('authorizes verified Super Admin with aal2 and attaches platformAdmin context', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(true);
    findActivePlatformAdminMock.mockResolvedValue({
      adminId: 'admin-1',
      userId: 'user-admin-1',
      roleId: 'role-super-admin',
      roleCode: 'SUPER_ADMIN',
      requireMfa: true,
      permissions: ['platform_dashboard:view', 'platform_tenants:edit'],
    });

    const req: Partial<AuthenticatedRequest> = {
      user: {
        userId: 'user-admin-1',
        authProviderId: 'auth-admin-1',
        email: 'admin@gamanext.io',
        fullName: 'Platform Admin',
        mobileNumber: null,
        status: 'ACTIVE',
        isPlatformAdmin: true,
        mfaEnabled: true,
        aal: 'aal2',
        rawToken: 'tok',
      },
    };

    const allowed = await guard.canActivate(mockHttpContext(req));
    expect(allowed).toBe(true);
    expect(req.platformAdmin?.roleCode).toBe('SUPER_ADMIN');
    expect(req.platformAdmin?.permissions).toContain('platform_tenants:edit');
  });
});
