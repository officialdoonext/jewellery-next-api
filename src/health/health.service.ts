import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { DatabaseService } from '../database/database.service';
import { RedisService } from '../redis/redis.service';

export interface ReadinessReport {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  checks: {
    postgres: { status: 'up' | 'down'; latencyMs: number; error?: string };
    redis: { status: 'up' | 'down'; latencyMs: number; error?: string };
  };
}

@Injectable()
export class HealthService {
  constructor(
    private readonly config: AppConfigService,
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  getLiveness() {
    return {
      status: 'ok',
      service: this.config.appName,
      version: this.config.appVersion,
      environment: this.config.nodeEnv,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  async getReadiness(): Promise<ReadinessReport> {
    const [postgres, redis] = await Promise.all([
      this.database.healthCheck(),
      this.redis.healthCheck(),
    ]);

    const allHealthy = postgres.status === 'up' && redis.status === 'up';

    return {
      status: allHealthy ? 'ok' : 'degraded',
      service: this.config.appName,
      version: this.config.appVersion,
      environment: this.config.nodeEnv,
      uptimeSeconds: Math.floor(process.uptime()),
      checks: {
        postgres,
        redis,
      },
    };
  }
}
