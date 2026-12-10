import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { DatabaseService } from '../../database/database.service';
import { subscriptionPlans, subscriptions } from '../../database/schema/subscriptions.schema';
import { SubscriptionsRepository } from '../../subscriptions/subscriptions.repository';
import type {
  AdminAssignSubscriptionDto,
  CancelSubscriptionDto,
  ChangeSubscriptionPlanDto,
  RenewSubscriptionDto,
  UpdateTrialDto,
} from '../dto/admin.dto';
import { AdminPlansBillingRepository } from '../repositories/admin-plans-billing.repository';

@Injectable()
export class AdminSubscriptionsService {
  constructor(
    private readonly plansBillingRepository: AdminPlansBillingRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async listSubscriptions(
    adminUserId: string,
    page: number,
    limit: number,
    status?: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED',
  ) {
    const { items, total } = await this.plansBillingRepository.listSubscriptions(
      adminUserId,
      page,
      limit,
      status,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async assignSubscription(
    adminUserId: string,
    dto: AdminAssignSubscriptionDto,
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const plan = await this.subscriptionsRepository.findPlanByCode(dto.planCode, tx);
      if (!plan) {
        throw new NotFoundException(`Subscription plan "${dto.planCode}" not found`);
      }

      const now = new Date();
      const days =
        dto.durationDays ??
        (dto.status === 'TRIAL'
          ? Math.max(plan.trialDays, 1)
          : plan.billingCycle === 'YEARLY'
            ? 365
            : 30);
      const periodEnd = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

      const created = await this.subscriptionsRepository.createOrReplaceSubscription(tx, {
        tenantId: dto.tenantId,
        planId: plan.id,
        status: dto.status,
        trialStartsAt: dto.status === 'TRIAL' ? now : null,
        trialEndsAt: dto.status === 'TRIAL' ? periodEnd : null,
        currentPeriodStartsAt: now,
        currentPeriodEndsAt: periodEnd,
        autoRenew: dto.autoRenew,
      });

      const [updated] = await tx
        .update(subscriptions)
        .set({
          maxBranchesOverride: dto.maxBranchesOverride ?? null,
          maxUsersOverride: dto.maxUsersOverride ?? null,
          maxStorageMbOverride: dto.maxStorageMbOverride ?? null,
          apiRateLimitOverride: dto.apiRateLimitOverride ?? null,
        })
        .where(eq(subscriptions.id, created.id))
        .returning();

      await this.auditLogs.record(
        {
          tenantId: dto.tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_SUBSCRIPTION_ASSIGNED',
          resourceType: 'subscription',
          resourceId: created.id,
          requestId,
          metadata: { planCode: plan.code, status: dto.status },
        },
        tx,
      );

      return updated!;
    });
  }

  async changePlan(
    adminUserId: string,
    subscriptionId: string,
    dto: ChangeSubscriptionPlanDto,
    direction: 'UPGRADE' | 'DOWNGRADE',
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [sub] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.id, subscriptionId))
        .limit(1);
      if (!sub) {
        throw new NotFoundException('Subscription not found');
      }

      const [newPlan] = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.code, dto.planCode))
        .limit(1);
      if (!newPlan || !newPlan.isActive) {
        throw new NotFoundException(`Active subscription plan "${dto.planCode}" not found`);
      }

      if (direction === 'DOWNGRADE') {
        const usage = await this.subscriptionsRepository.findActiveSubscriptionWithUsage(
          sub.tenantId,
          adminUserId,
          tx,
        );
        if (usage) {
          if (usage.usage.branches > newPlan.maxBranches) {
            throw new BadRequestException(
              `Cannot downgrade: tenant branches (${usage.usage.branches}) exceed target plan limit (${newPlan.maxBranches})`,
            );
          }
          if (usage.usage.users > newPlan.maxUsers) {
            throw new BadRequestException(
              `Cannot downgrade: tenant users (${usage.usage.users}) exceed target plan limit (${newPlan.maxUsers})`,
            );
          }
        }
      }

      const [updated] = await tx
        .update(subscriptions)
        .set({ planId: newPlan.id })
        .where(eq(subscriptions.id, subscriptionId))
        .returning();

      await this.auditLogs.record(
        {
          tenantId: sub.tenantId,
          actorUserId: adminUserId,
          action: `ADMIN_SUBSCRIPTION_${direction}`,
          resourceType: 'subscription',
          resourceId: subscriptionId,
          requestId,
          metadata: { newPlanCode: newPlan.code },
        },
        tx,
      );

      return updated!;
    });
  }

  async renewSubscription(
    adminUserId: string,
    subscriptionId: string,
    dto: RenewSubscriptionDto,
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [sub] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.id, subscriptionId))
        .limit(1);
      if (!sub) {
        throw new NotFoundException('Subscription not found');
      }

      const base =
        sub.currentPeriodEndsAt.getTime() > Date.now() ? sub.currentPeriodEndsAt : new Date();
      const nextEnd = new Date(base.getTime() + dto.durationDays * 24 * 60 * 60 * 1000);

      const [updated] = await tx
        .update(subscriptions)
        .set({
          status: 'ACTIVE',
          currentPeriodEndsAt: nextEnd,
          cancelledAt: null,
        })
        .where(eq(subscriptions.id, subscriptionId))
        .returning();

      await this.auditLogs.record(
        {
          tenantId: sub.tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_SUBSCRIPTION_RENEWED',
          resourceType: 'subscription',
          resourceId: subscriptionId,
          requestId,
          metadata: { nextPeriodEnd: nextEnd.toISOString(), durationDays: dto.durationDays },
        },
        tx,
      );

      return updated!;
    });
  }

  async updateTrial(
    adminUserId: string,
    subscriptionId: string,
    dto: UpdateTrialDto,
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [sub] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.id, subscriptionId))
        .limit(1);
      if (!sub) {
        throw new NotFoundException('Subscription not found');
      }

      if (dto.trialEndsAt.getTime() <= sub.currentPeriodStartsAt.getTime()) {
        throw new BadRequestException('trialEndsAt must be after subscription start date');
      }

      const [updated] = await tx
        .update(subscriptions)
        .set({
          status: 'TRIAL',
          trialEndsAt: dto.trialEndsAt,
          currentPeriodEndsAt: dto.trialEndsAt,
        })
        .where(eq(subscriptions.id, subscriptionId))
        .returning();

      await this.auditLogs.record(
        {
          tenantId: sub.tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_SUBSCRIPTION_TRIAL_UPDATED',
          resourceType: 'subscription',
          resourceId: subscriptionId,
          requestId,
          metadata: { trialEndsAt: dto.trialEndsAt.toISOString() },
        },
        tx,
      );

      return updated!;
    });
  }

  async cancelSubscription(
    adminUserId: string,
    subscriptionId: string,
    dto: CancelSubscriptionDto,
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [sub] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.id, subscriptionId))
        .limit(1);
      if (!sub) {
        throw new NotFoundException('Subscription not found');
      }

      const [updated] = await tx
        .update(subscriptions)
        .set({
          status: 'CANCELLED',
          cancelledAt: new Date(),
          autoRenew: false,
          suspensionReason: dto.reason,
        })
        .where(eq(subscriptions.id, subscriptionId))
        .returning();

      await this.auditLogs.record(
        {
          tenantId: sub.tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_SUBSCRIPTION_CANCELLED',
          resourceType: 'subscription',
          resourceId: subscriptionId,
          requestId,
          metadata: { reason: dto.reason },
        },
        tx,
      );

      return updated!;
    });
  }
}
