import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import { AppConfigService } from '../config/app-config.service';
import type {
  SupabaseAuthPort,
  SupabaseAuthResult,
  SupabaseSessionPayload,
} from './supabase-auth.port';

@Injectable()
export class SupabaseAuthService implements SupabaseAuthPort {
  private readonly anonClient: ReturnType<typeof createClient>;
  private readonly adminClient: ReturnType<typeof createClient>;

  constructor(private readonly config: AppConfigService) {
    const authOptions = {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    };

    this.anonClient = createClient(
      this.config.supabase.url,
      this.config.supabase.anonKey,
      authOptions,
    );
    this.adminClient = createClient(
      this.config.supabase.url,
      this.config.supabase.serviceRoleKey,
      authOptions,
    );
  }

  private createUserScopedClient(accessToken: string) {
    return createClient(this.config.supabase.url, this.config.supabase.anonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  async signUp(input: {
    email: string;
    password: string;
    fullName: string;
  }): Promise<SupabaseAuthResult> {
    const { data, error } = await this.anonClient.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { full_name: input.fullName },
      },
    });

    if (error || !data.user) {
      throw new BadRequestException(error?.message ?? 'Unable to register user account');
    }

    return {
      user: {
        id: data.user.id,
        email: data.user.email ?? input.email,
        emailConfirmedAt: data.user.email_confirmed_at,
      },
      session: this.mapSession(data.session),
    };
  }

  async verifyEmailOtp(input: {
    email?: string;
    token?: string;
    tokenHash?: string;
  }): Promise<SupabaseAuthResult> {
    const params = input.tokenHash
      ? { token_hash: input.tokenHash, type: 'email' as const }
      : { email: input.email ?? '', token: input.token ?? '', type: 'email' as const };

    const { data, error } = await this.anonClient.auth.verifyOtp(params);
    if (error || !data.user) {
      throw new UnauthorizedException(error?.message ?? 'Email verification failed');
    }

    return {
      user: {
        id: data.user.id,
        email: data.user.email ?? input.email ?? '',
        emailConfirmedAt: data.user.email_confirmed_at,
      },
      session: this.mapSession(data.session),
    };
  }

  async signInWithPassword(input: {
    email: string;
    password: string;
  }): Promise<SupabaseAuthResult> {
    const { data, error } = await this.anonClient.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error || !data.user || !data.session) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return {
      user: {
        id: data.user.id,
        email: data.user.email ?? input.email,
        emailConfirmedAt: data.user.email_confirmed_at,
      },
      session: this.mapSession(data.session),
    };
  }

  async refreshSession(refreshToken: string): Promise<SupabaseAuthResult> {
    const { data, error } = await this.anonClient.auth.refreshSession({
      refresh_token: refreshToken,
    });

    if (error || !data.user || !data.session) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    return {
      user: {
        id: data.user.id,
        email: data.user.email ?? '',
        emailConfirmedAt: data.user.email_confirmed_at,
      },
      session: this.mapSession(data.session),
    };
  }

  async signOut(
    accessToken: string,
    scope: 'local' | 'global' | 'others' = 'local',
  ): Promise<void> {
    const { error } = await this.adminClient.auth.admin.signOut(accessToken, scope);
    if (error) {
      throw new InternalServerErrorException('Failed to revoke Supabase session');
    }
  }

  async sendPasswordResetEmail(email: string, redirectTo?: string): Promise<void> {
    await this.anonClient.auth.resetPasswordForEmail(
      email,
      redirectTo ? { redirectTo } : undefined,
    );
  }

  async updatePassword(authProviderId: string, newPassword: string): Promise<void> {
    const { error } = await this.adminClient.auth.admin.updateUserById(authProviderId, {
      password: newPassword,
    });

    if (error) {
      throw new BadRequestException(error.message);
    }
  }

  async enrollTotpMfa(
    accessToken: string,
    friendlyName = 'Gamanext Authenticator',
  ): Promise<{ factorId: string; qrCode: string; secret: string; uri: string }> {
    const client = this.createUserScopedClient(accessToken);
    const { data, error } = await client.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName,
    });

    if (error || !data) {
      throw new BadRequestException(error?.message ?? 'Unable to enroll MFA factor');
    }

    return {
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
      uri: data.totp.uri,
    };
  }

  async verifyTotpMfa(
    accessToken: string,
    factorId: string,
    code: string,
  ): Promise<SupabaseSessionPayload> {
    const client = this.createUserScopedClient(accessToken);
    const { data, error } = await client.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });

    if (error || !data) {
      throw new UnauthorizedException(error?.message ?? 'MFA verification failed');
    }

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in,
      tokenType: data.token_type,
    };
  }

  private mapSession(
    session: {
      access_token: string;
      refresh_token: string;
      expires_in: number;
      expires_at?: number;
      token_type: string;
    } | null,
  ): SupabaseSessionPayload | null {
    if (!session) {
      return null;
    }
    return {
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      expiresIn: session.expires_in,
      expiresAt: session.expires_at,
      tokenType: session.token_type,
    };
  }
}
