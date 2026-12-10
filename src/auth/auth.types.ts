import type { Request } from 'express';
import type { VerifiedTenantAccess } from '../database/drizzle.types';

export interface VerifiedJwtClaims {
  authProviderId: string;
  email: string;
  sessionId?: string;
  aal: 'aal1' | 'aal2';
  role?: string;
  exp: number;
}

export interface AuthenticatedUser {
  userId: string;
  authProviderId: string;
  email: string;
  fullName: string;
  mobileNumber: string | null;
  status: 'INVITED' | 'ACTIVE' | 'SUSPENDED';
  isPlatformAdmin: boolean;
  mfaEnabled: boolean;
  sessionId?: string;
  aal: 'aal1' | 'aal2';
  rawToken: string;
}

export interface TenantRequestContext extends VerifiedTenantAccess {
  permissions: string[];
}

export interface PlatformAdminContext {
  adminId: string;
  userId: string;
  roleId: string;
  roleCode: string;
  requireMfa: boolean;
  permissions: string[];
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  tenantContext?: TenantRequestContext;
  platformAdmin?: PlatformAdminContext;
}
