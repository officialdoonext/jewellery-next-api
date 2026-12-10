import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthRepository } from './auth.repository';
import type { AuthenticatedUser } from './auth.types';
import type {
  ForgotPasswordDto,
  LoginDto,
  MfaEnrollDto,
  MfaVerifyDto,
  RefreshTokenDto,
  RegisterDto,
  ResetPasswordDto,
  UpdateProfileDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { JwtVerifierService } from './jwt-verifier.service';
import { SUPABASE_AUTH_PORT, type SupabaseAuthPort } from './supabase-auth.port';

export interface RequestMetadata {
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(SUPABASE_AUTH_PORT) private readonly supabaseAuth: SupabaseAuthPort,
    private readonly authRepository: AuthRepository,
    private readonly jwtVerifier: JwtVerifierService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async register(dto: RegisterDto, meta: RequestMetadata) {
    const authResult = await this.supabaseAuth.signUp({
      email: dto.email,
      password: dto.password,
      fullName: dto.fullName,
    });

    const user = await this.authRepository.createLocalUser({
      authProviderId: authResult.user.id,
      email: authResult.user.email,
      fullName: dto.fullName,
      mobileNumber: dto.mobileNumber,
      status: authResult.user.emailConfirmedAt ? 'ACTIVE' : 'ACTIVE',
    });

    await this.authRepository.recordLoginEvent({
      userId: user.id,
      email: user.email,
      eventType: 'REGISTER',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await this.auditLogs.record({
      actorUserId: user.id,
      action: 'AUTH_REGISTER',
      resourceType: 'user',
      resourceId: user.id,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { emailVerified: Boolean(authResult.user.emailConfirmedAt) },
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        mobileNumber: user.mobileNumber,
        emailVerified: Boolean(authResult.user.emailConfirmedAt),
      },
      session: authResult.session,
    };
  }

  async verifyEmail(dto: VerifyEmailDto, meta: RequestMetadata) {
    const result = await this.supabaseAuth.verifyEmailOtp({
      email: dto.email,
      token: dto.token,
      tokenHash: dto.tokenHash,
    });

    const localUser = await this.authRepository.findUserByAuthProviderId(result.user.id);
    if (localUser) {
      await this.authRepository.markUserActive(localUser.id);
      await this.auditLogs.record({
        actorUserId: localUser.id,
        action: 'AUTH_EMAIL_VERIFIED',
        resourceType: 'user',
        resourceId: localUser.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }

    return {
      verified: true,
      session: result.session,
    };
  }

  async login(dto: LoginDto, meta: RequestMetadata) {
    let authResult;
    try {
      authResult = await this.supabaseAuth.signInWithPassword({
        email: dto.email,
        password: dto.password,
      });
    } catch (error) {
      await this.authRepository.recordLoginEvent({
        userId: null,
        email: dto.email,
        eventType: 'LOGIN_FAILED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        failureReason: 'Invalid credentials',
      });
      throw error;
    }

    if (!authResult.session) {
      throw new UnauthorizedException('Authentication did not return an active session');
    }

    let user = await this.authRepository.findUserByAuthProviderId(authResult.user.id);
    if (!user) {
      user = await this.authRepository.createLocalUser({
        authProviderId: authResult.user.id,
        email: authResult.user.email,
        fullName: authResult.user.email.split('@')[0] ?? 'User',
        status: 'ACTIVE',
      });
    }

    if (user.status === 'SUSPENDED') {
      await this.authRepository.recordLoginEvent({
        userId: user.id,
        email: user.email,
        eventType: 'LOGIN_FAILED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        failureReason: 'Account suspended',
      });
      throw new ForbiddenException('Account is suspended. Contact your administrator.');
    }

    const claims = await this.jwtVerifier.verifyAccessToken(authResult.session.accessToken);
    const authSessionId = claims.sessionId ?? `sess_${user.id}_${claims.exp}`;

    await this.authRepository.recordLoginSuccess({
      userId: user.id,
      email: user.email,
      authSessionId,
      aalLevel: claims.aal,
      expiresAt: new Date(claims.exp * 1000),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const memberships = await this.authRepository.getUserMembershipsSummary(user.id);

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        mobileNumber: user.mobileNumber,
        isPlatformAdmin: user.isPlatformAdmin,
        mfaEnabled: user.mfaEnabled,
      },
      session: authResult.session,
      memberships,
    };
  }

  async refresh(dto: RefreshTokenDto, meta: RequestMetadata) {
    const authResult = await this.supabaseAuth.refreshSession(dto.refreshToken);
    if (!authResult.session) {
      throw new UnauthorizedException('Failed to refresh session');
    }

    const user = await this.authRepository.findUserByAuthProviderId(authResult.user.id);
    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenException('User account is inactive or suspended');
    }

    const claims = await this.jwtVerifier.verifyAccessToken(authResult.session.accessToken);
    const authSessionId = claims.sessionId ?? `sess_${user.id}_${claims.exp}`;

    await this.authRepository.recordLoginSuccess({
      userId: user.id,
      email: user.email,
      authSessionId,
      aalLevel: claims.aal,
      expiresAt: new Date(claims.exp * 1000),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await this.authRepository.recordLoginEvent({
      userId: user.id,
      email: user.email,
      eventType: 'TOKEN_REFRESH',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { session: authResult.session };
  }

  async logout(currentUser: AuthenticatedUser, meta: RequestMetadata) {
    if (currentUser.sessionId) {
      await this.authRepository.revokeSessionByAuthSessionId(
        currentUser.userId,
        currentUser.sessionId,
      );
    }

    await this.supabaseAuth.signOut(currentUser.rawToken, 'local').catch(() => undefined);

    await this.authRepository.recordLoginEvent({
      userId: currentUser.userId,
      email: currentUser.email,
      eventType: 'LOGOUT',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await this.auditLogs.record({
      actorUserId: currentUser.userId,
      action: 'AUTH_LOGOUT',
      resourceType: 'session',
      resourceId: currentUser.sessionId ?? null,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { loggedOut: true };
  }

  async forgotPassword(dto: ForgotPasswordDto, meta: RequestMetadata) {
    // Always respond identically regardless of whether the email exists to prevent user enumeration
    await this.supabaseAuth
      .sendPasswordResetEmail(dto.email, dto.redirectTo)
      .catch(() => undefined);

    await this.authRepository.recordLoginEvent({
      userId: null,
      email: dto.email,
      eventType: 'PASSWORD_RESET_REQUESTED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      accepted: true,
      message:
        'If an account exists for this email, password recovery instructions have been sent.',
    };
  }

  async resetPassword(
    currentUser: AuthenticatedUser,
    dto: ResetPasswordDto,
    meta: RequestMetadata,
  ) {
    await this.supabaseAuth.updatePassword(currentUser.authProviderId, dto.newPassword);
    await this.authRepository.revokeAllSessions(currentUser.userId);
    await this.supabaseAuth.signOut(currentUser.rawToken, 'global').catch(() => undefined);

    await this.authRepository.recordLoginEvent({
      userId: currentUser.userId,
      email: currentUser.email,
      eventType: 'PASSWORD_RESET_COMPLETED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await this.auditLogs.record({
      actorUserId: currentUser.userId,
      action: 'AUTH_PASSWORD_RESET',
      resourceType: 'user',
      resourceId: currentUser.userId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { passwordReset: true };
  }

  async getMe(currentUser: AuthenticatedUser) {
    const memberships = await this.authRepository.getUserMembershipsSummary(currentUser.userId);
    return {
      user: {
        id: currentUser.userId,
        email: currentUser.email,
        fullName: currentUser.fullName,
        mobileNumber: currentUser.mobileNumber,
        status: currentUser.status,
        isPlatformAdmin: currentUser.isPlatformAdmin,
        mfaEnabled: currentUser.mfaEnabled,
        aal: currentUser.aal,
      },
      memberships,
    };
  }

  async updateMe(currentUser: AuthenticatedUser, dto: UpdateProfileDto, meta: RequestMetadata) {
    const updated = await this.authRepository.updateProfile(currentUser.userId, {
      ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
      ...(dto.mobileNumber !== undefined ? { mobileNumber: dto.mobileNumber } : {}),
      ...(dto.avatarKey !== undefined ? { avatarKey: dto.avatarKey } : {}),
    });

    await this.auditLogs.record({
      actorUserId: currentUser.userId,
      action: 'USER_PROFILE_UPDATED',
      resourceType: 'user',
      resourceId: currentUser.userId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  async enrollMfa(currentUser: AuthenticatedUser, dto: MfaEnrollDto, meta: RequestMetadata) {
    const enrollment = await this.supabaseAuth.enrollTotpMfa(
      currentUser.rawToken,
      dto.friendlyName,
    );

    await this.authRepository.recordLoginEvent({
      userId: currentUser.userId,
      email: currentUser.email,
      eventType: 'MFA_ENROLLED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return enrollment;
  }

  async verifyMfa(currentUser: AuthenticatedUser, dto: MfaVerifyDto, meta: RequestMetadata) {
    const session = await this.supabaseAuth.verifyTotpMfa(
      currentUser.rawToken,
      dto.factorId,
      dto.code,
    );

    await this.authRepository.markMfaEnabled(currentUser.userId);
    await this.authRepository.recordLoginEvent({
      userId: currentUser.userId,
      email: currentUser.email,
      eventType: 'MFA_VERIFIED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await this.auditLogs.record({
      actorUserId: currentUser.userId,
      action: 'AUTH_MFA_VERIFIED',
      resourceType: 'user',
      resourceId: currentUser.userId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { mfaVerified: true, session };
  }

  async listSessions(currentUser: AuthenticatedUser) {
    return this.authRepository.listSessions(currentUser.userId);
  }

  async revokeSession(currentUser: AuthenticatedUser, sessionId: string, meta: RequestMetadata) {
    const revoked = await this.authRepository.revokeSessionById(currentUser.userId, sessionId);
    if (!revoked) {
      throw new NotFoundException('Session not found');
    }

    await this.authRepository.recordLoginEvent({
      userId: currentUser.userId,
      email: currentUser.email,
      eventType: 'SESSION_REVOKED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await this.auditLogs.record({
      actorUserId: currentUser.userId,
      action: 'AUTH_SESSION_REVOKED',
      resourceType: 'session',
      resourceId: sessionId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { revoked: true };
  }

  async revokeAllSessions(currentUser: AuthenticatedUser, meta: RequestMetadata) {
    await this.authRepository.revokeAllSessions(currentUser.userId);
    await this.supabaseAuth.signOut(currentUser.rawToken, 'global').catch(() => undefined);

    await this.authRepository.recordLoginEvent({
      userId: currentUser.userId,
      email: currentUser.email,
      eventType: 'SESSION_REVOKED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await this.auditLogs.record({
      actorUserId: currentUser.userId,
      action: 'AUTH_ALL_SESSIONS_REVOKED',
      resourceType: 'user',
      resourceId: currentUser.userId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { revokedAll: true };
  }

  async getLoginHistory(currentUser: AuthenticatedUser, page: number, limit: number) {
    return this.authRepository.listLoginHistory(currentUser.userId, page, limit);
  }
}
