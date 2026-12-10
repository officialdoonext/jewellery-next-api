import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import { platformUsageSnapshots } from '../../database/schema/admin.schema';
import { branches } from '../../database/schema/branches.schema';
import {
  subscriptionPayments,
  subscriptionPlans,
  subscriptions,
} from '../../database/schema/subscriptions.schema';
import { tenants } from '../../database/schema/tenants.schema';
import { users } from '../../database/schema/users.schema';

@Injectable()
export class AdminDashboardRepository {
  constructor(private readonly database: DatabaseService) {}

  async getDashboardMetrics(adminUserId: string, from?: Date, to?: Date) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const tenantDateFilter = [];
      const paymentDateFilter = [];
      const subDateFilter = [];

      if (from) {
        tenantDateFilter.push(gte(tenants.createdAt, from));
        paymentDateFilter.push(gte(subscriptionPayments.createdAt, from));
        subDateFilter.push(gte(subscriptions.createdAt, from));
      }
      if (to) {
        tenantDateFilter.push(lte(tenants.createdAt, to));
        paymentDateFilter.push(lte(subscriptionPayments.createdAt, to));
        subDateFilter.push(lte(subscriptions.createdAt, to));
      }

      const [tenantStats] = await tx
        .select({
          totalTenants: count(),
          activeTenants: sql<number>`COUNT(*) FILTER (WHERE ${tenants.status} = 'ACTIVE')`,
          suspendedTenants: sql<number>`COUNT(*) FILTER (WHERE ${tenants.status} = 'SUSPENDED')`,
          trialTenants: sql<number>`COUNT(*) FILTER (WHERE ${tenants.status} = 'TRIAL')`,
        })
        .from(tenants);

      const [newRegistrationsRow] = await tx
        .select({ total: count() })
        .from(tenants)
        .where(tenantDateFilter.length > 0 ? and(...tenantDateFilter) : undefined);

      const [userCountRow] = await tx.select({ total: count() }).from(users);
      const [branchCountRow] = await tx.select({ total: count() }).from(branches);

      const [subStats] = await tx
        .select({
          expiredSubscriptions: sql<number>`COUNT(*) FILTER (WHERE ${subscriptions.status} = 'EXPIRED' OR (${subscriptions.status} IN ('TRIAL', 'ACTIVE') AND ${subscriptions.currentPeriodEndsAt} <= now()))`,
          activeSubscriptions: sql<number>`COUNT(*) FILTER (WHERE ${subscriptions.status} = 'ACTIVE' AND ${subscriptions.currentPeriodEndsAt} > now())`,
        })
        .from(subscriptions);

      const [mrrRow] = await tx
        .select({
          mrr: sql<string>`COALESCE(SUM(${subscriptionPlans.monthlyPriceAmount}), 0)::text`,
        })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
        .where(
          and(
            eq(subscriptions.status, 'ACTIVE'),
            gte(subscriptions.currentPeriodEndsAt, new Date()),
          ),
        );

      const [paymentStats] = await tx
        .select({
          totalRevenue: sql<string>`COALESCE(SUM(${subscriptionPayments.amount} - ${subscriptionPayments.refundedAmount}) FILTER (WHERE ${subscriptionPayments.status} = 'SUCCEEDED'), 0)::text`,
          failedPaymentsCount: sql<number>`COUNT(*) FILTER (WHERE ${subscriptionPayments.status} = 'FAILED')`,
          succeededPaymentsCount: sql<number>`COUNT(*) FILTER (WHERE ${subscriptionPayments.status} = 'SUCCEEDED')`,
        })
        .from(subscriptionPayments)
        .where(paymentDateFilter.length > 0 ? and(...paymentDateFilter) : undefined);

      const [renewalsRow] = await tx
        .select({ total: count() })
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.status, 'ACTIVE'),
            ...(subDateFilter.length > 0 ? subDateFilter : []),
          ),
        );

      const [latestSnapshot] = await tx
        .select()
        .from(platformUsageSnapshots)
        .where(isNull(platformUsageSnapshots.tenantId))
        .orderBy(desc(platformUsageSnapshots.snapshotDate))
        .limit(1);

      return {
        tenants: {
          total: Number(tenantStats?.totalTenants ?? 0),
          active: Number(tenantStats?.activeTenants ?? 0),
          suspended: Number(tenantStats?.suspendedTenants ?? 0),
          trial: Number(tenantStats?.trialTenants ?? 0),
          newRegistrations: Number(newRegistrationsRow?.total ?? 0),
        },
        users: {
          totalRegistered: Number(userCountRow?.total ?? 0),
        },
        branches: {
          totalRegistered: Number(branchCountRow?.total ?? 0),
        },
        subscriptions: {
          active: Number(subStats?.activeSubscriptions ?? 0),
          expired: Number(subStats?.expiredSubscriptions ?? 0),
          renewals: Number(renewalsRow?.total ?? 0),
        },
        revenue: {
          totalRevenue: paymentStats?.totalRevenue ?? '0.0000',
          monthlyRecurringRevenue: mrrRow?.mrr ?? '0.0000',
          succeededPayments: Number(paymentStats?.succeededPaymentsCount ?? 0),
          failedPayments: Number(paymentStats?.failedPaymentsCount ?? 0),
        },
        platformUsage: latestSnapshot ?? null,
      };
    });
  }
}
