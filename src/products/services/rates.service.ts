import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { DatabaseService } from '../../database/database.service';
import { goldRates, silverRates } from '../../database/schema/inventory.schema';
import { RedisService } from '../../redis/redis.service';
import type { CreateMetalRateDto, ListRatesQueryDto } from '../dto/rates.dto';
import { RatesRepository } from '../repositories/rates.repository';

@Injectable()
export class RatesService {
  constructor(
    private readonly ratesRepository: RatesRepository,
    private readonly database: DatabaseService,
    private readonly redisService: RedisService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async createGoldRate(ctx: TenantRequestContext, dto: CreateMetalRateDto, requestId?: string) {
    return this.createRate('GOLD', ctx, dto, requestId);
  }

  async createSilverRate(ctx: TenantRequestContext, dto: CreateMetalRateDto, requestId?: string) {
    return this.createRate('SILVER', ctx, dto, requestId);
  }

  private async createRate(
    metal: 'GOLD' | 'SILVER',
    ctx: TenantRequestContext,
    dto: CreateMetalRateDto,
    requestId?: string,
  ) {
    const table = metal === 'GOLD' ? goldRates : silverRates;

    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [created] = await tx
          .insert(table)
          .values({
            tenantId: ctx.tenantId,
            branchId: dto.branchId ?? null,
            purityId: dto.purityId,
            rateDate: dto.rateDate,
            effectiveFrom: dto.effectiveFrom ?? new Date(),
            ratePerGram: dto.ratePerGram,
            status: 'PENDING_APPROVAL',
            createdBy: ctx.userId,
          })
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: dto.branchId ?? null,
            actorUserId: ctx.userId,
            action: `${metal}_RATE_SUBMITTED`,
            resourceType: `${metal.toLowerCase()}_rate`,
            resourceId: created!.id,
            requestId,
            metadata: { ratePerGram: dto.ratePerGram, rateDate: dto.rateDate },
          },
          tx,
        );

        return created!;
      },
    );
  }

  async approveGoldRate(ctx: TenantRequestContext, rateId: string, requestId?: string) {
    return this.approveRate('GOLD', ctx, rateId, requestId);
  }

  async approveSilverRate(ctx: TenantRequestContext, rateId: string, requestId?: string) {
    return this.approveRate('SILVER', ctx, rateId, requestId);
  }

  private async approveRate(
    metal: 'GOLD' | 'SILVER',
    ctx: TenantRequestContext,
    rateId: string,
    requestId?: string,
  ) {
    const table = metal === 'GOLD' ? goldRates : silverRates;

    const approved = await this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [rate] = await tx
          .select()
          .from(table)
          .where(and(eq(table.tenantId, ctx.tenantId), eq(table.id, rateId)))
          .limit(1);

        if (!rate) {
          throw new NotFoundException(`${metal} rate entry not found`);
        }

        if (rate.status !== 'PENDING_APPROVAL') {
          throw new BadRequestException(`Rate is already ${rate.status}`);
        }

        // Supersede previous active rates without overwriting historical rate values
        const branchMatch = rate.branchId
          ? eq(table.branchId, rate.branchId)
          : isNull(table.branchId);

        await tx
          .update(table)
          .set({ status: 'SUPERSEDED' })
          .where(
            and(
              eq(table.tenantId, ctx.tenantId),
              eq(table.purityId, rate.purityId),
              eq(table.status, 'APPROVED'),
              branchMatch,
            ),
          );

        const [updated] = await tx
          .update(table)
          .set({
            status: 'APPROVED',
            approvedBy: ctx.userId,
            approvedAt: new Date(),
          })
          .where(eq(table.id, rateId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: rate.branchId,
            actorUserId: ctx.userId,
            action: `${metal}_RATE_APPROVED`,
            resourceType: `${metal.toLowerCase()}_rate`,
            resourceId: rateId,
            requestId,
            metadata: { ratePerGram: rate.ratePerGram, rateDate: rate.rateDate },
          },
          tx,
        );

        return updated!;
      },
    );

    await this.redisService.delByPattern(`rates:${ctx.tenantId}:*`).catch(() => undefined);
    return approved;
  }

  async listGoldRates(ctx: TenantRequestContext, query: ListRatesQueryDto) {
    const { items, total } = await this.ratesRepository.listGoldRates(
      ctx.tenantId,
      ctx.userId,
      query,
    );
    return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
  }

  async listSilverRates(ctx: TenantRequestContext, query: ListRatesQueryDto) {
    const { items, total } = await this.ratesRepository.listSilverRates(
      ctx.tenantId,
      ctx.userId,
      query,
    );
    return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
  }

  async getEffectiveRates(ctx: TenantRequestContext, branchId?: string) {
    const cacheKey = `rates:${ctx.tenantId}:${branchId ?? 'default'}`;
    try {
      const cached = await this.redisService.getJson<Record<string, unknown>>(cacheKey);
      if (cached) {
        return cached;
      }
    } catch {
      // Fall back cleanly
    }

    const rates = await this.ratesRepository.findEffectiveRates(ctx.tenantId, ctx.userId, branchId);
    await this.redisService.setJson(cacheKey, rates, 120).catch(() => undefined);
    return rates;
  }
}
