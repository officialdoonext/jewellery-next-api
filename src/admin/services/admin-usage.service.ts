import { Injectable } from '@nestjs/common';
import { and, count, eq, gte, sql } from 'drizzle-orm';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { DatabaseService } from '../../database/database.service';
import { platformUsageSnapshots } from '../../database/schema/admin.schema';
import { branches } from '../../database/schema/branches.schema';
import { tenantMemberships } from '../../database/schema/rbac.schema';
import { subscriptionPlans, subscriptions } from '../../database/schema/subscriptions.schema';
import { RedisService } from '../../redis/redis.service';
import { AdminOperationsRepository } from '../repositories/admin-operations.repository';

@Injectable()
export class AdminUsageService {
  constructor(
    private readonly operationsRepository: AdminOperationsRepository,
    private readonly database: DatabaseService,
    private readonly redisService: RedisService,
  ) {}

  async getPlatformUsage(adminUserId: string) {
    const snapshots = await this.operationsRepository.getPlatformUsageSnapshots(adminUserId, 30);
    return {
      latest: snapshots[0] ?? null,
      history: snapshots,
    };
  }

  async listTenantUsage(adminUserId: string, page: number, limit: number) {
    const { items, total } = await this.operationsRepository.listTenantUsageSnapshots(
      adminUserId,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async computeGlobalUsageSnapshot(adminUserId: string) {
    const today = new Date().toISOString().slice(0, 10);

    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [branchRow] = await tx.select({ total: count() }).from(branches);
      const [userRow] = await tx.select({ total: count() }).from(tenantMemberships);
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

      const apiRequests = await this.redisService.client
        .get(`usage:platform:api:${today}`)
        .then((val) => Number(val ?? 0))
        .catch(() => 0);

      const [snapshot] = await tx
        .insert(platformUsageSnapshots)
        .values({
          snapshotDate: today,
          tenantId: null,
          branchCount: Number(branchRow?.total ?? 0),
          userCount: Number(userRow?.total ?? 0),
          apiRequestsCount: apiRequests,
          storageUsedBytes: 0,
          backgroundJobsCount: 0,
          mrrAmount: mrrRow?.mrr ?? '0.0000',
        })
        .onConflictDoUpdate({
          target: platformUsageSnapshots.snapshotDate,
          set: {
            branchCount: Number(branchRow?.total ?? 0),
            userCount: Number(userRow?.total ?? 0),
            apiRequestsCount: apiRequests,
            mrrAmount: mrrRow?.mrr ?? '0.0000',
          },
        })
        .returning();

      return snapshot!;
    });
  }
}
