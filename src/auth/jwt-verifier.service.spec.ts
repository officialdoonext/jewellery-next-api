import { createHmac, generateKeyPairSync, sign } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import type { AppConfigService } from '../config/app-config.service';
import { JwtVerifierService } from './jwt-verifier.service';

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function createHs256Jwt(payload: Record<string, unknown>, secret: string): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

describe('JwtVerifierService', () => {
  const secret = 'test-jwt-secret-with-at-least-32-characters-long';
  const supabaseUrl = 'https://test-project.supabase.co';
  const mockConfig = {
    supabase: {
      url: supabaseUrl,
      anonKey: 'test-anon-key',
      jwtSecret: secret,
    },
  } as unknown as AppConfigService;

  let verifier: JwtVerifierService;

  beforeEach(() => {
    verifier = new JwtVerifierService(mockConfig);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('verifies a valid HS256 Supabase access token', async () => {
    const token = createHs256Jwt(
      {
        sub: '11111111-1111-4111-8111-111111111111',
        email: 'Owner@Gamanext.test',
        iss: `${supabaseUrl}/auth/v1`,
        aud: 'authenticated',
        aal: 'aal2',
        session_id: 'sess-123',
        exp: Math.floor(Date.now() / 1000) + 300,
      },
      secret,
    );

    const claims = await verifier.verifyAccessToken(token);
    expect(claims.authProviderId).toBe('11111111-1111-4111-8111-111111111111');
    expect(claims.email).toBe('owner@gamanext.test');
    expect(claims.aal).toBe('aal2');
    expect(claims.sessionId).toBe('sess-123');
  });

  it('rejects expired access tokens', async () => {
    const token = createHs256Jwt(
      {
        sub: '11111111-1111-4111-8111-111111111111',
        email: 'owner@gamanext.test',
        iss: `${supabaseUrl}/auth/v1`,
        aud: 'authenticated',
        exp: Math.floor(Date.now() / 1000) - 60,
      },
      secret,
    );

    await expect(verifier.verifyAccessToken(token)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects tokens signed with wrong secret', async () => {
    const token = createHs256Jwt(
      {
        sub: '11111111-1111-4111-8111-111111111111',
        email: 'owner@gamanext.test',
        iss: `${supabaseUrl}/auth/v1`,
        aud: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 300,
      },
      'wrong-secret-0000000000000000000000',
    );

    await expect(verifier.verifyAccessToken(token)).rejects.toThrow(UnauthorizedException);
  });

  it('verifies asymmetric RS256 tokens using Supabase JWKS', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
    jwk.kid = 'rsa-key-1';
    jwk.alg = 'RS256';

    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ keys: [jwk] }),
    } as Response);

    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', kid: 'rsa-key-1', typ: 'JWT' }));
    const payload = base64UrlEncode(
      JSON.stringify({
        sub: '22222222-2222-4222-8222-222222222222',
        email: 'staff@gamanext.test',
        iss: `${supabaseUrl}/auth/v1`,
        aud: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 300,
      }),
    );
    const sig = sign('sha256', Buffer.from(`${header}.${payload}`), privateKey).toString(
      'base64url',
    );

    const claims = await verifier.verifyAccessToken(`${header}.${payload}.${sig}`);
    expect(claims.authProviderId).toBe('22222222-2222-4222-8222-222222222222');
    expect(claims.aal).toBe('aal1');
  });
});
