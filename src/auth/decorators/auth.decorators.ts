import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type {
  AuthenticatedRequest,
  AuthenticatedUser,
  PlatformAdminContext,
  TenantRequestContext,
} from '../auth.types';

export const SKIP_TENANT_CONTEXT_KEY = 'skipTenantContext';
export const REQUIRED_PERMISSIONS_KEY = 'requiredPermissions';
export const REQUIRE_MFA_KEY = 'requireMfa';
export const SUPER_ADMIN_ONLY_KEY = 'superAdminOnly';

/**
 * Marks an authenticated route as not requiring an active tenant context
 * (e.g. /auth/me, /onboarding/business, /users/invitations/accept).
 */
export const SkipTenantContext = () => SetMetadata(SKIP_TENANT_CONTEXT_KEY, true);

/**
 * Requires all specified RBAC permission codes (e.g. 'branches:create').
 */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

/**
 * Requires an MFA-verified session (Supabase JWT claim aal === 'aal2').
 */
export const RequireMfa = () => SetMetadata(REQUIRE_MFA_KEY, true);

/**
 * Restricts endpoint strictly to verified platform Super Admins.
 */
export const SuperAdminOnly = () => SetMetadata(SUPER_ADMIN_ONLY_KEY, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      throw new Error('CurrentUser decorator used on unauthenticated route');
    }
    return request.user;
  },
);

export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): TenantRequestContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.tenantContext) {
      throw new Error('CurrentTenant decorator used without TenantContextGuard');
    }
    return request.tenantContext;
  },
);

export const CurrentPlatformAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): PlatformAdminContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.platformAdmin) {
      throw new Error('CurrentPlatformAdmin decorator used without SuperAdminGuard');
    }
    return request.platformAdmin;
  },
);
