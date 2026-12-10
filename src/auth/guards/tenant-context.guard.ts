import {
  BadRequestException,
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BRANCH_ID_HEADER, TENANT_ID_HEADER } from '../../common/constants/headers.constants';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { TenantContextRepository } from '../../database/tenant-context.repository';
import { AuthRepository } from '../auth.repository';
import type { AuthenticatedRequest } from '../auth.types';
import { SKIP_TENANT_CONTEXT_KEY, SUPER_ADMIN_ONLY_KEY } from '../decorators/auth.decorators';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class TenantContextGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenantContextRepository: TenantContextRepository,
    private readonly authRepository: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const skipTenant = this.reflector.getAllAndOverride<boolean>(SKIP_TENANT_CONTEXT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const superAdminOnly = this.reflector.getAllAndOverride<boolean>(SUPER_ADMIN_ONLY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic || skipTenant || superAdminOnly) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user) {
      throw new UnauthorizedException('Authentication required before resolving tenant context');
    }

    const rawTenantId = request.headers[TENANT_ID_HEADER];
    const requestedTenantId =
      typeof rawTenantId === 'string' && rawTenantId.trim() ? rawTenantId.trim() : undefined;
    if (requestedTenantId && !UUID_REGEX.test(requestedTenantId)) {
      throw new BadRequestException('Invalid X-Tenant-Id header format');
    }

    const rawBranchId = request.headers[BRANCH_ID_HEADER];
    const requestedBranchId =
      typeof rawBranchId === 'string' && rawBranchId.trim() ? rawBranchId.trim() : undefined;
    if (requestedBranchId && !UUID_REGEX.test(requestedBranchId)) {
      throw new BadRequestException('Invalid X-Branch-Id header format');
    }

    const verifiedAccess = await this.tenantContextRepository.resolveVerifiedTenantAccess(
      user.userId,
      requestedTenantId,
      requestedBranchId,
    );

    const permissions = await this.authRepository.getRolePermissionCodes(
      verifiedAccess.tenantId,
      user.userId,
      verifiedAccess.roleId,
    );

    request.tenantContext = {
      ...verifiedAccess,
      permissions,
    };

    return true;
  }
}
