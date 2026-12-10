import { Injectable } from '@nestjs/common';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import type { DrizzleTransaction } from '../database/drizzle.types';
import { platformUsageSnapshots } from '../database/schema/admin.schema';
import { employeeInvitations } from '../database/schema/auth.schema';
import { branches } from '../database/schema/branches.schema';
import { tenantMemberships } from '../database/schema/rbac.schema';
import {
  subscriptionFeatures,
  subscriptionPlans,
  subscriptions,
} from '../database/schema/subscriptions.schema';

@Injectable()
export class SubscriptionsRepository {
  constructor(private readonly database: DatabaseService) {}

  async listPublicPlans() {
    const plans = await this.database.db
      .select()
      .from(subscriptionPlans)
      .where(and(eq(subscriptionPlans.isActive, true), eq(subscriptionPlans.isPublic, true)));

    if (plans.length === 0) {
      return [];
    }

    const planIds = plans.map((p) => p.id);
    const features = await this.database.db
      .select()
      .from(subscriptionFeatures)
      .where(inArray(subscriptionFeatures.planId, planIds));

    return plans.map((plan) => ({
      ...plan,
      features: features
        .filter((f) => f.planId === plan.id)
        .reduce<Record<string, boolean>>((acc, f) => {
          acc[f.featureKey] = f.isEnabled;
          return acc;
        }, {}),
    }));
  }

  async findActiveSubscriptionWithUsage(
    tenantId: string,
    userId: string,
    existingTx?: DrizzleTransaction,
  ) {
    const run = async (tx: DrizzleTransaction) => {
      const [sub] = await tx
        .select({
          subscription: subscriptions,
          plan: subscriptionPlans,
        })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
        .where(
          and(
            eq(subscriptions.tenantId, tenantId),
            inArray(subscriptions.status, ['TRIAL', 'ACTIVE', 'PAST_DUE']),
          ),
        )
        .limit(1);

      if (!sub) {
        return null;
      }

      const features = await tx
        .select()
        .from(subscriptionFeatures)
        .where(eq(subscriptionFeatures.planId, sub.plan.id));

      const [branchCountRow] = await tx
        .select({ total: count() })
        .from(branches)
        .where(and(eq(branches.tenantId, tenantId), eq(branches.isActive, true)));

      const [memberCountRow] = await tx
        .select({ total: count() })
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, tenantId),
            inArray(tenantMemberships.status, ['ACTIVE', 'INVITED']),
          ),
        );

      const [pendingInviteCountRow] = await tx
        .select({ total: count() })
        .from(employeeInvitations)
        .where(
          and(
            eq(employeeInvitations.tenantId, tenantId),
            eq(employeeInvitations.status, 'PENDING'),
          ),
        );

      const maxBranches = sub.subscription.maxBranchesOverride ?? sub.plan.maxBranches;
      const maxUsers = sub.subscription.maxUsersOverride ?? sub.plan.maxUsers;
      const maxProducts = sub.subscription.maxProductsOverride ?? sub.plan.maxProducts;
      const maxStorageMb = sub.subscription.maxStorageMbOverride ?? sub.plan.maxStorageMb;
      const apiRateLimitPerMin =
        sub.subscription.apiRateLimitOverride ?? sub.plan.apiRateLimitPerMin;

      const [latestUsage] = await tx
        .select({ storageUsedBytes: platformUsageSnapshots.storageUsedBytes })
        .from(platformUsageSnapshots)
        .where(eq(platformUsageSnapshots.tenantId, tenantId))
        .orderBy(sql`${platformUsageSnapshots.snapshotDate} DESC`)
        .limit(1);

      const activeBranches = Number(branchCountRow?.total ?? 0);
      const activeAndInvitedUsers =
        Number(memberCountRow?.total ?? 0) + Number(pendingInviteCountRow?.total ?? 0);

      return {
        subscription: sub.subscription,
        plan: sub.plan,
        limits: {
          maxBranches,
          maxUsers,
          maxProducts,
          maxStorageMb,
          apiRateLimitPerMin,
          monthlyApiQuota: sub.plan.monthlyApiQuota,
        },
        usage: {
          branches: activeBranches,
          users: activeAndInvitedUsers,
          storageUsedBytes: Number(latestUsage?.storageUsedBytes ?? 0),
        },
        allowedModules: sub.plan.allowedModules,
        features: features.reduce<Record<string, boolean>>((acc, f) => {
          acc[f.featureKey] = f.isEnabled;
          return acc;
        }, {}),
      };
    };

    if (existingTx) {
      return run(existingTx);
    }

    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess: true }, run);
  }

  async findPlanByCode(planCode: string, tx?: DrizzleTransaction) {
    const executor = tx ?? this.database.db;
    const [plan] = await executor
      .select()
      .from(subscriptionPlans)
      .where(and(eq(subscriptionPlans.code, planCode), eq(subscriptionPlans.isActive, true)))
      .limit(1);
    return plan ?? null;
  }

  async createOrReplaceSubscription(
    tx: DrizzleTransaction,
    input: {
      tenantId: string;
      planId: string;
      status: 'TRIAL' | 'ACTIVE';
      trialStartsAt: Date | null;
      trialEndsAt: Date | null;
      currentPeriodStartsAt: Date;
      currentPeriodEndsAt: Date;
      autoRenew: boolean;
    },
  ) {
    // Cancel any existing open subscription so partial unique index uq_subscriptions_one_active_per_tenant holds cleanly
    await tx
      .update(subscriptions)
      .set({ status: 'CANCELLED', cancelledAt: new Date() })
      .where(
        and(
          eq(subscriptions.tenantId, input.tenantId),
          inArray(subscriptions.status, ['TRIAL', 'ACTIVE', 'PAST_DUE']),
        ),
      );

    const [created] = await tx
      .insert(subscriptions)
      .values({
        tenantId: input.tenantId,
        planId: input.planId,
        status: input.status,
        trialStartsAt: input.trialStartsAt,
        trialEndsAt: input.trialEndsAt,
        currentPeriodStartsAt: input.currentPeriodStartsAt,
        currentPeriodEndsAt: input.currentPeriodEndsAt,
        autoRenew: input.autoRenew,
      })
      .returning();

    return created!;
  }
}
