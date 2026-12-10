import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { AppConfigService } from '../config/app-config.service';

/**
 * Shared Redis client service for reference-data caching, rate limiting, and coordination.
 * Never used as the primary financial or inventory source of truth.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  public readonly client: Redis;

  constructor(private readonly config: AppConfigService) {
    const redisCfg = this.config.redis;

    this.client = new Redis({
      host: redisCfg.host,
      port: redisCfg.port,
      password: redisCfg.password || undefined,
      db: redisCfg.db,
      keyPrefix: redisCfg.keyPrefix,
      tls: redisCfg.tls ? {} : undefined,
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
    });

    this.client.on('error', (err) => {
      this.logger.warn({ err: err.message }, 'Redis client error');
    });
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as T;
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  /**
   * Pattern invalidation using non-blocking SCAN (never KEYS *).
   */
  async delByPattern(pattern: string): Promise<number> {
    const prefix = this.config.redis.keyPrefix;
    const matchPattern = `${prefix}${pattern}`;
    let cursor = '0';
    let deleted = 0;

    do {
      const [nextCursor, keys] = await this.client.scan(
        cursor,
        'MATCH',
        matchPattern,
        'COUNT',
        100,
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        const unprefixed = keys.map((k) => (k.startsWith(prefix) ? k.slice(prefix.length) : k));
        deleted += await this.client.del(...unprefixed);
      }
    } while (cursor !== '0');

    return deleted;
  }

  async healthCheck(): Promise<{ status: 'up' | 'down'; latencyMs: number; error?: string }> {
    const start = performance.now();
    try {
      const pong = await this.client.ping();
      return {
        status: pong === 'PONG' ? 'up' : 'down',
        latencyMs: Number((performance.now() - start).toFixed(2)),
      };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: Number((performance.now() - start).toFixed(2)),
        error: error instanceof Error ? error.message : 'Redis ping failed',
      };
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== 'end') {
      await this.client.quit().catch(() => {
        this.client.disconnect();
      });
    }
  }
}
