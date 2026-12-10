import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { DrizzleTransaction } from '../database/drizzle.types';
import { DatabaseService } from '../database/database.service';
import type { AssignSubscriptionDto } from './dto/subscriptions.dto';
import { SubscriptionsRepository } from './subscriptions.repository';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly database: DatabaseService,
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

  async assertSubscriptionActiveAndBranchQuota(
    tenantId: string,
    userId: string,
    tx?: DrizzleTransaction,
  ): Promise<void> {
    const current = await this.subscriptionsRepository.findActiveSubscriptionWithUsage(
      tenantId,
      userId,
      tx,
    );
    if (!current) {
      throw new ForbiddenException('Active subscription required to create branches');
    }
    if (current.subscription.currentPeriodEndsAt.getTime() <= Date.now()) {
      throw new ForbiddenException('Subscription has expired');
    }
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
    const current = await this.subscriptionsRepository.findActiveSubscriptionWithUsage(
      tenantId,
      userId,
      tx,
    );
    if (!current) {
      throw new ForbiddenException('Active subscription required to invite or add users');
    }
    if (current.subscription.currentPeriodEndsAt.getTime() <= Date.now()) {
      throw new ForbiddenException('Subscription has expired');
    }
    if (current.usage.users >= current.limits.maxUsers) {
      throw new ForbiddenException(
        `User limit reached (${current.usage.users}/${current.limits.maxUsers}) for current subscription plan`,
      );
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
