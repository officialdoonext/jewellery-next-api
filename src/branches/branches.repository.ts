import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import type { DrizzleTransaction } from '../database/drizzle.types';
import { branches } from '../database/schema/branches.schema';
import { tenantMemberships } from '../database/schema/rbac.schema';

@Injectable()
export class BranchesRepository {
  constructor(private readonly database: DatabaseService) {}

  async verifyTenantMemberExists(
    tx: DrizzleTransaction,
    tenantId: string,
    userId: string,
  ): Promise<boolean> {
    const [member] = await tx
      .select({ id: tenantMemberships.id })
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.tenantId, tenantId),
          eq(tenantMemberships.userId, userId),
          eq(tenantMemberships.status, 'ACTIVE'),
        ),
      )
      .limit(1);
    return Boolean(member);
  }

  async findById(tenantId: string, userId: string, hasAllBranchAccess: boolean, branchId: string) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [branch] = await tx
        .select()
        .from(branches)
        .where(and(eq(branches.tenantId, tenantId), eq(branches.id, branchId)))
        .limit(1);
      return branch ?? null;
    });
  }

  async listBranches(input: {
    tenantId: string;
    userId: string;
    hasAllBranchAccess: boolean;
    authorizedBranchIds: string[];
    page: number;
    limit: number;
    search?: string;
  }) {
    return this.database.withTenantContext(
      {
        tenantId: input.tenantId,
        userId: input.userId,
        hasAllBranchAccess: input.hasAllBranchAccess,
      },
      async (tx) => {
        if (!input.hasAllBranchAccess && input.authorizedBranchIds.length === 0) {
          return { items: [], total: 0 };
        }

        const conditions = [eq(branches.tenantId, input.tenantId)];
        if (!input.hasAllBranchAccess) {
          conditions.push(inArray(branches.id, input.authorizedBranchIds));
        }
        if (input.search) {
          const pattern = `%${input.search}%`;
          conditions.push(or(ilike(branches.name, pattern), ilike(branches.code, pattern))!);
        }

        const whereClause = and(...conditions);

        const [totalRow] = await tx.select({ total: count() }).from(branches).where(whereClause);
        const items = await tx
          .select()
          .from(branches)
          .where(whereClause)
          .orderBy(desc(branches.createdAt))
          .limit(input.limit)
          .offset((input.page - 1) * input.limit);

        return { items, total: Number(totalRow?.total ?? 0) };
      },
    );
  }
}
