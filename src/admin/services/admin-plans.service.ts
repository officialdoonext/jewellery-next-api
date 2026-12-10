import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { DatabaseService } from '../../database/database.service';
import {
  subscriptionFeatures,
  subscriptionPlans,
} from '../../database/schema/subscriptions.schema';
import type { CreatePlanDto, UpdatePlanDto } from '../dto/admin.dto';
import { AdminPlansBillingRepository } from '../repositories/admin-plans-billing.repository';

@Injectable()
export class AdminPlansService {
  constructor(
    private readonly plansBillingRepository: AdminPlansBillingRepository,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async listPlans(adminUserId: string, includeArchived = false) {
    return this.plansBillingRepository.listPlans(adminUserId, includeArchived);
  }

  async getPlanById(adminUserId: string, planId: string) {
    const plan = await this.plansBillingRepository.findPlanById(adminUserId, planId);
    if (!plan) {
      throw new NotFoundException('Subscription plan not found');
    }
    return plan;
  }

  async createPlan(adminUserId: string, dto: CreatePlanDto, requestId?: string) {
    try {
      return await this.database.withSuperAdminContext(adminUserId, async (tx) => {
        const [plan] = await tx
          .insert(subscriptionPlans)
          .values({
            code: dto.code,
            name: dto.name,
            description: dto.description ?? null,
            billingCycle: dto.billingCycle,
            priceAmount: dto.priceAmount,
            monthlyPriceAmount: dto.monthlyPriceAmount,
            annualPriceAmount: dto.annualPriceAmount,
            currencyCode: dto.currencyCode,
            trialDays: dto.trialDays,
            maxBranches: dto.maxBranches,
            maxUsers: dto.maxUsers,
            maxProducts: dto.maxProducts,
            maxStorageMb: dto.maxStorageMb,
            apiRateLimitPerMin: dto.apiRateLimitPerMin,
            monthlyApiQuota: dto.monthlyApiQuota,
            allowedModules: dto.allowedModules,
            isActive: true,
            isPublic: dto.isPublic,
          })
          .returning();

        const featureRows = Object.entries(dto.features).map(([featureKey, isEnabled]) => ({
          planId: plan!.id,
          featureKey,
          isEnabled,
          metadata: {},
        }));

        if (featureRows.length > 0) {
          await tx.insert(subscriptionFeatures).values(featureRows);
        }

        await this.auditLogs.record(
          {
            actorUserId: adminUserId,
            action: 'ADMIN_PLAN_CREATED',
            resourceType: 'subscription_plan',
            resourceId: plan!.id,
            requestId,
            metadata: { code: dto.code },
          },
          tx,
        );

        return { ...plan!, features: dto.features };
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('uq_subscription_plans_code') ||
          error.message.includes('duplicate key'))
      ) {
        throw new ConflictException(`Subscription plan code "${dto.code}" already exists`);
      }
      throw error;
    }
  }

  async updatePlan(adminUserId: string, planId: string, dto: UpdatePlanDto, requestId?: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const { features, ...planPatch } = dto;
      let updatedPlan;
      if (Object.keys(planPatch).length > 0) {
        const [row] = await tx
          .update(subscriptionPlans)
          .set(planPatch)
          .where(eq(subscriptionPlans.id, planId))
          .returning();
        updatedPlan = row;
      } else {
        const [row] = await tx
          .select()
          .from(subscriptionPlans)
          .where(eq(subscriptionPlans.id, planId))
          .limit(1);
        updatedPlan = row;
      }

      if (!updatedPlan) {
        throw new NotFoundException('Subscription plan not found');
      }

      if (features) {
        for (const [featureKey, isEnabled] of Object.entries(features)) {
          await tx
            .insert(subscriptionFeatures)
            .values({
              planId,
              featureKey,
              isEnabled,
              metadata: {},
            })
            .onConflictDoUpdate({
              target: [subscriptionFeatures.planId, subscriptionFeatures.featureKey],
              set: { isEnabled },
            });
        }
      }

      await this.auditLogs.record(
        {
          actorUserId: adminUserId,
          action: 'ADMIN_PLAN_UPDATED',
          resourceType: 'subscription_plan',
          resourceId: planId,
          requestId,
        },
        tx,
      );

      return updatedPlan;
    });
  }

  async archivePlan(adminUserId: string, planId: string, requestId?: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [archived] = await tx
        .update(subscriptionPlans)
        .set({ isActive: false, isPublic: false, archivedAt: new Date() })
        .where(eq(subscriptionPlans.id, planId))
        .returning();

      if (!archived) {
        throw new NotFoundException('Subscription plan not found');
      }

      await this.auditLogs.record(
        {
          actorUserId: adminUserId,
          action: 'ADMIN_PLAN_ARCHIVED',
          resourceType: 'subscription_plan',
          resourceId: planId,
          requestId,
        },
        tx,
      );

      return archived;
    });
  }
}
