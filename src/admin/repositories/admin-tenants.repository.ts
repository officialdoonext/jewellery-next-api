import { Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, or } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import { platformUsageSnapshots } from '../../database/schema/admin.schema';
import { auditLogs } from '../../database/schema/auth.schema';
import { branches } from '../../database/schema/branches.schema';
import { roles, tenantMemberships } from '../../database/schema/rbac.schema';
import { subscriptionPlans, subscriptions } from '../../database/schema/subscriptions.schema';
import { tenantProfiles, tenants, tenantSettings } from '../../database/schema/tenants.schema';
import { users } from '../../database/schema/users.schema';

@Injectable()
export class AdminTenantsRepository {
  constructor(private readonly database: DatabaseService) {}

  async listTenants(
    adminUserId: string,
    query: {
      page: number;
      limit: number;
      search?: string;
      status?: 'PENDING_ONBOARDING' | 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';
      sortBy: 'createdAt' | 'tradeName' | 'status';
      sortOrder: 'asc' | 'desc';
    },
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const conditions = [];
      if (query.status) {
        conditions.push(eq(tenants.status, query.status));
      }
      if (query.search) {
        const pattern = `%${query.search}%`;
        conditions.push(
          or(
            ilike(tenants.legalName, pattern),
            ilike(tenants.tradeName, pattern),
            ilike(tenants.code, pattern),
          )!,
        );
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const sortCol =
        query.sortBy === 'tradeName'
          ? tenants.tradeName
          : query.sortBy === 'status'
            ? tenants.status
            : tenants.createdAt;
      const orderFn = query.sortOrder === 'asc' ? asc(sortCol) : desc(sortCol);

      const [totalRow] = await tx.select({ total: count() }).from(tenants).where(whereClause);
      const items = await tx
        .select({
          id: tenants.id,
          code: tenants.code,
          legalName: tenants.legalName,
          tradeName: tenants.tradeName,
          businessType: tenants.businessType,
          ownerName: tenants.ownerName,
          status: tenants.status,
          timezone: tenants.timezone,
          currencyCode: tenants.currencyCode,
          suspendedAt: tenants.suspendedAt,
          createdAt: tenants.createdAt,
        })
        .from(tenants)
        .where(whereClause)
        .orderBy(orderFn)
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async getTenantDetails(adminUserId: string, tenantId: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant) {
        return null;
      }

      // Redact sensitive tax/KYC identifiers in platform views unless strictly required
      const [profile] = await tx
        .select({
          id: tenantProfiles.id,
          email: tenantProfiles.email,
          phone: tenantProfiles.phone,
          city: tenantProfiles.city,
          state: tenantProfiles.state,
          country: tenantProfiles.country,
          website: tenantProfiles.website,
        })
        .from(tenantProfiles)
        .where(eq(tenantProfiles.tenantId, tenantId))
        .limit(1);

      const [settings] = await tx
        .select({
          fiscalYearStartMonth: tenantSettings.fiscalYearStartMonth,
          invoicePrefix: tenantSettings.invoicePrefix,
          enableMakerChecker: tenantSettings.enableMakerChecker,
        })
        .from(tenantSettings)
        .where(eq(tenantSettings.tenantId, tenantId))
        .limit(1);

      const [branchCountRow] = await tx
        .select({ total: count() })
        .from(branches)
        .where(eq(branches.tenantId, tenantId));

      const [memberCountRow] = await tx
        .select({ total: count() })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.tenantId, tenantId));

      return {
        tenant,
        profile: profile ?? null,
        settings: settings ?? null,
        counts: {
          branches: Number(branchCountRow?.total ?? 0),
          members: Number(memberCountRow?.total ?? 0),
        },
      };
    });
  }

  async listTenantBranches(adminUserId: string, tenantId: string, page: number, limit: number) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [totalRow] = await tx
        .select({ total: count() })
        .from(branches)
        .where(eq(branches.tenantId, tenantId));
      const items = await tx
        .select({
          id: branches.id,
          code: branches.code,
          name: branches.name,
          branchType: branches.branchType,
          city: branches.city,
          state: branches.state,
          isHeadOffice: branches.isHeadOffice,
          isActive: branches.isActive,
          createdAt: branches.createdAt,
        })
        .from(branches)
        .where(eq(branches.tenantId, tenantId))
        .orderBy(desc(branches.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async listTenantEmployees(adminUserId: string, tenantId: string, page: number, limit: number) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [totalRow] = await tx
        .select({ total: count() })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.tenantId, tenantId));

      const items = await tx
        .select({
          membershipId: tenantMemberships.id,
          userId: users.id,
          fullName: users.fullName,
          email: users.email,
          status: tenantMemberships.status,
          roleCode: roles.code,
          roleName: roles.name,
          hasAllBranchAccess: tenantMemberships.hasAllBranchAccess,
          joinedAt: tenantMemberships.joinedAt,
        })
        .from(tenantMemberships)
        .innerJoin(users, eq(users.id, tenantMemberships.userId))
        .innerJoin(roles, eq(roles.id, tenantMemberships.roleId))
        .where(eq(tenantMemberships.tenantId, tenantId))
        .orderBy(desc(tenantMemberships.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async getTenantSubscriptionAndUsage(adminUserId: string, tenantId: string) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [sub] = await tx
        .select({
          subscription: subscriptions,
          plan: subscriptionPlans,
        })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
        .where(eq(subscriptions.tenantId, tenantId))
        .orderBy(desc(subscriptions.createdAt))
        .limit(1);

      const snapshots = await tx
        .select()
        .from(platformUsageSnapshots)
        .where(eq(platformUsageSnapshots.tenantId, tenantId))
        .orderBy(desc(platformUsageSnapshots.snapshotDate))
        .limit(30);

      return { subscription: sub ?? null, usageHistory: snapshots };
    });
  }

  async getTenantActivity(adminUserId: string, tenantId: string, page: number, limit: number) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [totalRow] = await tx
        .select({ total: count() })
        .from(auditLogs)
        .where(eq(auditLogs.tenantId, tenantId));
      const items = await tx
        .select({
          id: auditLogs.id,
          actorUserId: auditLogs.actorUserId,
          action: auditLogs.action,
          resourceType: auditLogs.resourceType,
          resourceId: auditLogs.resourceId,
          metadata: auditLogs.metadata,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .where(eq(auditLogs.tenantId, tenantId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async updateTenantStatus(
    tx: DrizzleTransaction,
    tenantId: string,
    status: 'ACTIVE' | 'SUSPENDED',
    reason?: string,
  ) {
    const [updated] = await tx
      .update(tenants)
      .set({
        status,
        suspendedAt: status === 'SUSPENDED' ? new Date() : null,
        suspensionReason: status === 'SUSPENDED' ? (reason ?? null) : null,
      })
      .where(eq(tenants.id, tenantId))
      .returning();
    return updated ?? null;
  }
}
