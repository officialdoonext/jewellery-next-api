import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DatabaseService } from '../database/database.service';
import type { DrizzleTransaction } from '../database/drizzle.types';
import { RedisService } from '../redis/redis.service';
import type { AssignSubscriptionDto } from './dto/subscriptions.dto';
import { SubscriptionsRepository } from './subscriptions.repository';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly database: DatabaseService,
    private readonly redisService: RedisService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async listPublicPlans() {
    return this.subscriptionsRepository.listPublicPlans();
  }

  async getCurrentSubscription(tenantId: string, userId: string) {
    const current = await this.subscriptionsRepository.findActiveSubscriptionWithUsage(
      tenantId,
      userId,
    );
    if (!current) {
      throw new NotFoundException('No active subscription found for tenant');
    }
    return current;
  }

  async assertSubscriptionOperational(tenantId: string, userId: string, tx?: DrizzleTransaction) {
    const current = await this.subscriptionsRepository.findActiveSubscriptionWithUsage(
      tenantId,
      userId,
      tx,
    );
    if (!current) {
      throw new ForbiddenException('Active subscription required for this operation');
    }
    if (current.subscription.status !== 'TRIAL' && current.subscription.status !== 'ACTIVE') {
      throw new ForbiddenException(
        `Subscription status "${current.subscription.status}" does not permit operational access`,
      );
    }
    if (current.subscription.currentPeriodEndsAt.getTime() <= Date.now()) {
      throw new ForbiddenException('Subscription has expired');
    }
    return current;
  }

  async assertSubscriptionActiveAndBranchQuota(
    tenantId: string,
    userId: string,
    tx?: DrizzleTransaction,
  ): Promise<void> {
    const current = await this.assertSubscriptionOperational(tenantId, userId, tx);
    if (current.usage.branches >= current.limits.maxBranches) {
      throw new ForbiddenException(
        `Branch limit reached (${current.usage.branches}/${current.limits.maxBranches}) for current subscription plan`,
      );
    }
  }

  async assertSubscriptionActiveAndUserQuota(
    tenantId: string,
    userId: string,
    tx?: DrizzleTransaction,
  ): Promise<void> {
    const current = await this.assertSubscriptionOperational(tenantId, userId, tx);
    if (current.usage.users >= current.limits.maxUsers) {
      throw new ForbiddenException(
        `User limit reached (${current.usage.users}/${current.limits.maxUsers}) for current subscription plan`,
      );
    }
  }

  async assertFeatureEnabled(
    tenantId: string,
    userId: string,
    featureKey: string,
    tx?: DrizzleTransaction,
  ): Promise<void> {
    const current = await this.assertSubscriptionOperational(tenantId, userId, tx);
    if (!current.features[featureKey]) {
      throw new ForbiddenException(
        `Feature "${featureKey}" is not enabled on the current subscription plan`,
      );
    }
  }

  async assertStorageQuotaAvailable(
    tenantId: string,
    userId: string,
    additionalBytes: number,
    tx?: DrizzleTransaction,
  ): Promise<void> {
    const current = await this.assertSubscriptionOperational(tenantId, userId, tx);
    const maxBytes = current.limits.maxStorageMb * 1024 * 1024;
    if (current.usage.storageUsedBytes + additionalBytes > maxBytes) {
      throw new ForbiddenException(
        `Storage limit exceeded (${current.limits.maxStorageMb} MB) for current subscription plan`,
      );
    }
  }

  async assertApiQuotaAvailable(tenantId: string, userId: string): Promise<void> {
    const current = await this.assertSubscriptionOperational(tenantId, userId);
    const monthKey = new Date().toISOString().slice(0, 7);
    const redisKey = `usage:api:${tenantId}:${monthKey}`;

    try {
      const count = await this.redisService.client.incr(redisKey);
      if (count === 1) {
        await this.redisService.client.expire(redisKey, 35 * 24 * 60 * 60);
      }
      if (count > current.limits.monthlyApiQuota) {
        throw new ForbiddenException('Monthly API usage quota exceeded for current subscription');
      }
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw error;
      }
      // Do not fail open on subscription status (already verified in PostgreSQL above);
      // degrade gracefully only when Redis counter is unavailable.
    }
  }

  async assignSubscriptionForTenant(
    tenantId: string,
    actorUserId: string,
    dto: AssignSubscriptionDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId, userId: actorUserId, hasAllBranchAccess: true },
      async (tx) => {
        const plan = await this.subscriptionsRepository.findPlanByCode(dto.planCode, tx);
        if (!plan) {
          throw new NotFoundException(`Subscription plan "${dto.planCode}" not found`);
        }

        const current = await this.subscriptionsRepository.findActiveSubscriptionWithUsage(
          tenantId,
          actorUserId,
          tx,
        );

        if (current) {
          if (current.usage.branches > plan.maxBranches) {
            throw new BadRequestException(
              `Cannot downgrade to "${plan.code}": active branches (${current.usage.branches}) exceed plan limit (${plan.maxBranches})`,
            );
          }
          if (current.usage.users > plan.maxUsers) {
            throw new BadRequestException(
              `Cannot downgrade to "${plan.code}": active/invited users (${current.usage.users}) exceed plan limit (${plan.maxUsers})`,
            );
          }
        }

        const now = new Date();
        const days =
          dto.durationDays ??
          (dto.mode === 'TRIAL'
            ? Math.max(plan.trialDays, 1)
            : plan.billingCycle === 'YEARLY'
              ? 365
              : 30);
        const endDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

        const created = await this.subscriptionsRepository.createOrReplaceSubscription(tx, {
          tenantId,
          planId: plan.id,
          status: dto.mode,
          trialStartsAt: dto.mode === 'TRIAL' ? now : null,
          trialEndsAt: dto.mode === 'TRIAL' ? endDate : null,
          currentPeriodStartsAt: now,
          currentPeriodEndsAt: endDate,
          autoRenew: dto.autoRenew,
        });

        await this.auditLogs.record(
          {
            tenantId,
            actorUserId,
            action: 'SUBSCRIPTION_ASSIGNED',
            resourceType: 'subscription',
            resourceId: created.id,
            requestId,
            metadata: { planCode: plan.code, status: dto.mode, endsAt: endDate.toISOString() },
          },
          tx,
        );

        return created;
      },
    );
  }
}
