import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';
import type { JwtVerifierService } from './jwt-verifier.service';
import type { SupabaseAuthPort } from './supabase-auth.port';

describe('AuthService', () => {
  const supabaseAuth: jest.Mocked<SupabaseAuthPort> = {
    signUp: jest.fn(),
    verifyEmailOtp: jest.fn(),
    signInWithPassword: jest.fn(),
    refreshSession: jest.fn(),
    signOut: jest.fn(),
    sendPasswordResetEmail: jest.fn(),
    updatePassword: jest.fn(),
    enrollTotpMfa: jest.fn(),
    verifyTotpMfa: jest.fn(),
  };

  const recordLoginEventMock = jest.fn();
  const revokeAllSessionsMock = jest.fn();

  const authRepository = {
    findUserByAuthProviderId: jest.fn(),
    createLocalUser: jest.fn(),
    markUserActive: jest.fn(),
    updateProfile: jest.fn(),
    markMfaEnabled: jest.fn(),
    recordLoginSuccess: jest.fn(),
    recordLoginEvent: recordLoginEventMock,
    isSessionActive: jest.fn(),
    listSessions: jest.fn(),
    revokeSessionById: jest.fn(),
    revokeSessionByAuthSessionId: jest.fn(),
    revokeAllSessions: revokeAllSessionsMock,
    listLoginHistory: jest.fn(),
    getUserMembershipsSummary: jest.fn(),
  } as unknown as jest.Mocked<AuthRepository>;

  const jwtVerifier = {
    verifyAccessToken: jest.fn(),
  } as unknown as jest.Mocked<JwtVerifierService>;

  const auditRecordMock = jest.fn().mockResolvedValue(undefined);
  const auditLogs = {
    record: auditRecordMock,
  } as unknown as jest.Mocked<AuditLogsService>;

  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(supabaseAuth, authRepository, jwtVerifier, auditLogs);
  });

  it('registers a user via Supabase Auth without granting Super Admin privileges', async () => {
    supabaseAuth.signUp.mockResolvedValue({
      user: {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        email: 'owner@jewels.test',
        emailConfirmedAt: null,
      },
      session: null,
    });
    authRepository.createLocalUser.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      authProviderId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      email: 'owner@jewels.test',
      fullName: 'Rajesh Verma',
      mobileNumber: '9876543210',
      avatarKey: null,
      status: 'ACTIVE',
      isPlatformAdmin: false,
      mfaEnabled: false,
      lastLoginAt: null,
      suspendedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.register(
      {
        email: 'owner@jewels.test',
        password: 'StrongPassword123',
        fullName: 'Rajesh Verma',
        mobileNumber: '9876543210',
      },
      { requestId: 'req_1' },
    );

    expect(result.user.id).toBe('11111111-1111-4111-8111-111111111111');
    expect(recordLoginEventMock).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'REGISTER' }),
    );
    expect(auditRecordMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_REGISTER' }),
    );
  });

  it('blocks suspended users during login and records failure', async () => {
    supabaseAuth.signInWithPassword.mockResolvedValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'suspended@jewels.test' },
      session: {
        accessToken: 'jwt-token',
        refreshToken: 'refresh-token',
        expiresIn: 3600,
        tokenType: 'bearer',
      },
    });
    authRepository.findUserByAuthProviderId.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      authProviderId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      email: 'suspended@jewels.test',
      fullName: 'Suspended User',
      mobileNumber: null,
      avatarKey: null,
      status: 'SUSPENDED',
      isPlatformAdmin: false,
      mfaEnabled: false,
      lastLoginAt: null,
      suspendedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.login({ email: 'suspended@jewels.test', password: 'Password123' }, {}),
    ).rejects.toThrow(ForbiddenException);

    expect(recordLoginEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'LOGIN_FAILED',
        failureReason: 'Account suspended',
      }),
    );
  });

  it('returns non-enumerating response on forgot-password even if provider fails', async () => {
    supabaseAuth.sendPasswordResetEmail.mockRejectedValue(new Error('User not found'));

    const res = await service.forgotPassword({ email: 'unknown@jewels.test' }, {});
    expect(res.accepted).toBe(true);
    expect(res.message).toContain('If an account exists');
  });

  it('revokes all sessions and logs audit entry on password reset', async () => {
    supabaseAuth.updatePassword.mockResolvedValue(undefined);
    supabaseAuth.signOut.mockResolvedValue(undefined);

    const res = await service.resetPassword(
      {
        userId: '11111111-1111-4111-8111-111111111111',
        authProviderId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        email: 'owner@jewels.test',
        fullName: 'Owner',
        mobileNumber: null,
        status: 'ACTIVE',
        isPlatformAdmin: false,
        mfaEnabled: false,
        aal: 'aal1',
        rawToken: 'tok',
      },
      { newPassword: 'NewStrongPassword123' },
      { requestId: 'req_reset' },
    );

    expect(res.passwordReset).toBe(true);
    expect(revokeAllSessionsMock).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111');
    expect(auditRecordMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_PASSWORD_RESET' }),
    );
  });

  it('propagates UnauthorizedException on invalid login credentials', async () => {
    supabaseAuth.signInWithPassword.mockRejectedValue(
      new UnauthorizedException('Invalid email or password'),
    );

    await expect(
      service.login({ email: 'owner@jewels.test', password: 'wrong' }, {}),
    ).rejects.toThrow(UnauthorizedException);
  });
});
