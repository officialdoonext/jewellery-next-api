import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import {
  billingWebhookEvents,
  subscriptionFeatures,
  subscriptionInvoices,
  subscriptionPayments,
  subscriptionPlans,
  subscriptions,
} from '../../database/schema/subscriptions.schema';
import { tenants } from '../../database/schema/tenants.schema';

@Injectable()
export class AdminPlansBillingRepository {
  constructor(private readonly database: DatabaseService) {}

  async listPlans(adminUserId: string, includeArchived = false) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const plans = await tx
        .select()
        .from(subscriptionPlans)
        .where(includeArchived ? undefined : isNull(subscriptionPlans.archivedAt))
        .orderBy(desc(subscriptionPlans.createdAt));

      if (plans.length === 0) {
        return [];
      }

      const planIds = plans.map((p) => p.id);
      const features = await tx
        .select()
        .from(subscriptionFeatures)
        .where(inArray(subscriptionFeatures.planId, planIds));

      return plans.map((p) => ({
        ...p,
        features: features
          .filter((f) => f.planId === p.id)
          .reduce<Record<string, boolean>>((acc, f) => {
            acc[f.featureKey] = f.isEnabled;
            return acc;
          }, {}),
      }));
    });
  }

  async findPlanById(adminUserId: string, planId: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [plan] = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, planId))
        .limit(1);
      if (!plan) {
        return null;
      }

      const features = await tx
        .select()
        .from(subscriptionFeatures)
        .where(eq(subscriptionFeatures.planId, planId));

      return {
        ...plan,
        features: features.reduce<Record<string, boolean>>((acc, f) => {
          acc[f.featureKey] = f.isEnabled;
          return acc;
        }, {}),
      };
    });
  }

  async listSubscriptions(
    adminUserId: string,
    page: number,
    limit: number,
    status?: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED',
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const whereClause = status ? eq(subscriptions.status, status) : undefined;
      const [totalRow] = await tx.select({ total: count() }).from(subscriptions).where(whereClause);

      const items = await tx
        .select({
          subscription: subscriptions,
          planCode: subscriptionPlans.code,
          planName: subscriptionPlans.name,
          tenantName: tenants.tradeName,
          tenantCode: tenants.code,
        })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
        .innerJoin(tenants, eq(tenants.id, subscriptions.tenantId))
        .where(whereClause)
        .orderBy(desc(subscriptions.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async listInvoices(adminUserId: string, page: number, limit: number, tenantId?: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const whereClause = tenantId ? eq(subscriptionInvoices.tenantId, tenantId) : undefined;
      const [totalRow] = await tx
        .select({ total: count() })
        .from(subscriptionInvoices)
        .where(whereClause);

      const items = await tx
        .select()
        .from(subscriptionInvoices)
        .where(whereClause)
        .orderBy(desc(subscriptionInvoices.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async listPayments(
    adminUserId: string,
    page: number,
    limit: number,
    status?: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED',
    tenantId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const conditions = [];
      if (status) conditions.push(eq(subscriptionPayments.status, status));
      if (tenantId) conditions.push(eq(subscriptionPayments.tenantId, tenantId));
      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [totalRow] = await tx
        .select({ total: count() })
        .from(subscriptionPayments)
        .where(whereClause);

      const items = await tx
        .select()
        .from(subscriptionPayments)
        .where(whereClause)
        .orderBy(desc(subscriptionPayments.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async findWebhookEvent(tx: DrizzleTransaction, provider: string, eventId: string) {
    const [existing] = await tx
      .select()
      .from(billingWebhookEvents)
      .where(
        and(eq(billingWebhookEvents.provider, provider), eq(billingWebhookEvents.eventId, eventId)),
      )
      .limit(1);
    return existing ?? null;
  }
}
