import { Injectable } from '@nestjs/common';
import { RedisService } from '../../redis/redis.service';
import { AdminDashboardRepository } from '../repositories/admin-dashboard.repository';

@Injectable()
export class AdminDashboardService {
  constructor(
    private readonly dashboardRepository: AdminDashboardRepository,
    private readonly redisService: RedisService,
  ) {}

  async getDashboard(adminUserId: string, from?: Date, to?: Date) {
    const cacheKey = `admin:dashboard:${from?.toISOString() ?? 'all'}:${to?.toISOString() ?? 'now'}`;
    try {
      const cached = await this.redisService.getJson<Record<string, unknown>>(cacheKey);
      if (cached) {
        return cached;
      }
    } catch {
      // Fall back to DB query if Redis cache is unavailable
    }

    const summary = await this.dashboardRepository.getDashboardMetrics(adminUserId, from, to);

    try {
      await this.redisService.setJson(cacheKey, summary, 60);
    } catch {
      // Cache write failure is non-fatal
    }

    return summary;
  }
}
