import { createHmac, createPublicKey, type JsonWebKey, timingSafeEqual, verify } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import type { VerifiedJwtClaims } from './auth.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;

interface JwkWithKid extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface JwtPayload {
  sub?: unknown;
  email?: unknown;
  exp?: unknown;
  nbf?: unknown;
  iss?: unknown;
  aud?: unknown;
  aal?: unknown;
  session_id?: unknown;
  role?: unknown;
}

/**
 * Server-side Supabase JWT verifier supporting both asymmetric JWKS (RS256 / ES256)
 * and symmetric HS256 (when SUPABASE_JWT_SECRET is configured) using Node.js crypto.
 */
@Injectable()
export class JwtVerifierService {
  private jwksCache: { fetchedAt: number; keys: JwkWithKid[] } | null = null;

  constructor(private readonly config: AppConfigService) {}

  async verifyAccessToken(token: string): Promise<VerifiedJwtClaims> {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException('Malformed bearer access token');
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts as [string, string, string];
    const header = this.decodeBase64UrlJson<JwtHeader>(encodedHeader, 'header');
    const payload = this.decodeBase64UrlJson<JwtPayload>(encodedPayload, 'payload');

    const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf8');
    const signature = Buffer.from(encodedSignature, 'base64url');

    await this.verifySignature(header, signingInput, signature);
    this.validateClaims(payload);

    const authProviderId = payload.sub as string;
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
    const aal = payload.aal === 'aal2' ? 'aal2' : 'aal1';
    const sessionId = typeof payload.session_id === 'string' ? payload.session_id : undefined;
    const role = typeof payload.role === 'string' ? payload.role : undefined;

    return {
      authProviderId,
      email,
      sessionId,
      aal,
      role,
      exp: payload.exp as number,
    };
  }

  private async verifySignature(
    header: JwtHeader,
    signingInput: Buffer,
    signature: Buffer,
  ): Promise<void> {
    const alg = header.alg;

    if (alg === 'HS256') {
      const secret = this.config.supabase.jwtSecret;
      if (!secret) {
        throw new UnauthorizedException('HS256 token verification secret is not configured');
      }
      const expected = createHmac('sha256', secret).update(signingInput).digest();
      if (expected.length !== signature.length || !timingSafeEqual(expected, signature)) {
        throw new UnauthorizedException('Invalid access token signature');
      }
      return;
    }

    if (alg === 'RS256' || alg === 'ES256') {
      const jwk = await this.findJwk(header.kid);
      const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
      const isValid =
        alg === 'ES256'
          ? verify('sha256', signingInput, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature)
          : verify('sha256', signingInput, publicKey, signature);

      if (!isValid) {
        throw new UnauthorizedException('Invalid access token signature');
      }
      return;
    }

    throw new UnauthorizedException('Unsupported JWT signing algorithm');
  }

  private validateClaims(payload: JwtPayload): void {
    const nowSeconds = Math.floor(Date.now() / 1000);

    if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
      throw new UnauthorizedException('Access token has expired');
    }

    if (typeof payload.nbf === 'number' && payload.nbf > nowSeconds + 30) {
      throw new UnauthorizedException('Access token is not yet valid');
    }

    const expectedIssuer = `${this.config.supabase.url.replace(/\/+$/, '')}/auth/v1`;
    if (typeof payload.iss !== 'string' || payload.iss !== expectedIssuer) {
      throw new UnauthorizedException('Invalid access token issuer');
    }

    const aud = payload.aud;
    const validAud =
      aud === 'authenticated' || (Array.isArray(aud) && aud.includes('authenticated'));
    if (!validAud) {
      throw new UnauthorizedException('Invalid access token audience');
    }

    if (typeof payload.sub !== 'string' || !UUID_REGEX.test(payload.sub)) {
      throw new UnauthorizedException('Invalid access token subject');
    }
  }

  private async findJwk(kid?: string): Promise<JwkWithKid> {
    let keys = await this.getJwks(false);
    let match = this.pickJwk(keys, kid);

    if (!match) {
      keys = await this.getJwks(true);
      match = this.pickJwk(keys, kid);
    }

    if (!match) {
      throw new UnauthorizedException('Matching signing key not found in Supabase JWKS');
    }

    return match;
  }

  private pickJwk(keys: JwkWithKid[], kid?: string): JwkWithKid | undefined {
    if (kid) {
      return keys.find((k) => k.kid === kid);
    }
    return keys[0];
  }

  private async getJwks(forceRefresh: boolean): Promise<JwkWithKid[]> {
    const now = Date.now();
    if (!forceRefresh && this.jwksCache && now - this.jwksCache.fetchedAt < JWKS_CACHE_TTL_MS) {
      return this.jwksCache.keys;
    }

    const jwksUrl = `${this.config.supabase.url.replace(/\/+$/, '')}/auth/v1/.well-known/jwks.json`;
    const response = await fetch(jwksUrl, {
      headers: { apikey: this.config.supabase.anonKey },
    });

    if (!response.ok) {
      throw new UnauthorizedException('Unable to retrieve Supabase JWKS for token verification');
    }

    const body = (await response.json()) as { keys?: JwkWithKid[] };
    const keys = Array.isArray(body.keys) ? body.keys : [];
    this.jwksCache = { fetchedAt: now, keys };
    return keys;
  }

  private decodeBase64UrlJson<T>(segment: string, label: string): T {
    try {
      const json = Buffer.from(segment, 'base64url').toString('utf8');
      return JSON.parse(json) as T;
    } catch {
      throw new UnauthorizedException(`Invalid JWT ${label} encoding`);
    }
  }
}
