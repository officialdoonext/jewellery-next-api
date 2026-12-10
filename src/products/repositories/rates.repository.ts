import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, isNull, lte, or } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import { goldRates, silverRates } from '../../database/schema/inventory.schema';
import { purityMasters } from '../../database/schema/products.schema';
import type { ListRatesQueryDto } from '../dto/rates.dto';

@Injectable()
export class RatesRepository {
  constructor(private readonly database: DatabaseService) {}

  async listGoldRates(tenantId: string, userId: string, query: ListRatesQueryDto) {
    return this.listMetalRates('GOLD', tenantId, userId, query);
  }

  async listSilverRates(tenantId: string, userId: string, query: ListRatesQueryDto) {
    return this.listMetalRates('SILVER', tenantId, userId, query);
  }

  private async listMetalRates(
    metal: 'GOLD' | 'SILVER',
    tenantId: string,
    userId: string,
    query: ListRatesQueryDto,
  ) {
    const table = metal === 'GOLD' ? goldRates : silverRates;

    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      const conditions = [eq(table.tenantId, tenantId)];
      if (query.purityId) conditions.push(eq(table.purityId, query.purityId));
      if (query.branchId) conditions.push(eq(table.branchId, query.branchId));
      if (query.status) conditions.push(eq(table.status, query.status));
      const whereClause = and(...conditions);

      const [totalRow] = await tx.select({ total: count() }).from(table).where(whereClause);
      const items = await tx
        .select({
          rate: table,
          purityCode: purityMasters.code,
          purityName: purityMasters.name,
        })
        .from(table)
        .innerJoin(purityMasters, eq(purityMasters.id, table.purityId))
        .where(whereClause)
        .orderBy(desc(table.effectiveFrom))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  async findEffectiveRates(tenantId: string, userId: string, branchId?: string) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      const now = new Date();

      const fetchActive = async (table: typeof goldRates | typeof silverRates) => {
        const branchCondition = branchId
          ? or(eq(table.branchId, branchId), isNull(table.branchId))!
          : isNull(table.branchId);

        const rows = await tx
          .select({
            id: table.id,
            purityId: table.purityId,
            purityCode: purityMasters.code,
            purityName: purityMasters.name,
            branchId: table.branchId,
            rateDate: table.rateDate,
            effectiveFrom: table.effectiveFrom,
            ratePerGram: table.ratePerGram,
          })
          .from(table)
          .innerJoin(purityMasters, eq(purityMasters.id, table.purityId))
          .where(
            and(
              eq(table.tenantId, tenantId),
              eq(table.status, 'APPROVED'),
              lte(table.effectiveFrom, now),
              branchCondition,
            ),
          )
          .orderBy(desc(table.effectiveFrom));

        // Prefer branch-specific override over tenant-wide default per purityId
        const byPurity = new Map<string, (typeof rows)[number]>();
        for (const row of rows) {
          const existing = byPurity.get(row.purityId);
          if (!existing || (!existing.branchId && row.branchId === branchId)) {
            byPurity.set(row.purityId, row);
          }
        }
        return Array.from(byPurity.values());
      };

      const [gold, silver] = await Promise.all([fetchActive(goldRates), fetchActive(silverRates)]);
      return { gold, silver };
    });
  }
}
