import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthRepository } from '../auth.repository';
import type { AuthenticatedRequest } from '../auth.types';
import { SUPER_ADMIN_ONLY_KEY } from '../decorators/auth.decorators';

@Injectable()
export class SuperAdminGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authRepository: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') {
      return true;
    }

    const superAdminOnly = this.reflector.getAllAndOverride<boolean>(SUPER_ADMIN_ONLY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!superAdminOnly) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user?.isPlatformAdmin) {
      throw new ForbiddenException('Platform Super Admin privileges are required');
    }

    const assignment = await this.authRepository.findActivePlatformAdmin(request.user.userId);
    if (!assignment) {
      throw new ForbiddenException('Active platform administrator assignment not found');
    }

    if (assignment.requireMfa && request.user.aal !== 'aal2') {
      throw new ForbiddenException(
        'Multi-factor authentication (aal2) is required for Super Admin access',
      );
    }

    request.platformAdmin = assignment;
    return true;
  }
}
