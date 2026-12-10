import { type CanActivate, type ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { SubscriptionsService } from './subscriptions.service';

export const REQUIRED_FEATURE_KEY = 'requiredSubscriptionFeature';

/**
 * Enforces that the tenant's active subscription is valid and grants the specified feature key.
 */
export const RequireFeature = (featureKey: string) => SetMetadata(REQUIRED_FEATURE_KEY, featureKey);

@Injectable()
export class SubscriptionEnforcementGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly subscriptionsService: SubscriptionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') {
      return true;
    }

    const featureKey = this.reflector.getAllAndOverride<string>(REQUIRED_FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!featureKey) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.tenantContext) {
      return true;
    }

    await this.subscriptionsService.assertFeatureEnabled(
      request.tenantContext.tenantId,
      request.tenantContext.userId,
      featureKey,
    );

    return true;
  }
}
