import { Injectable, Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import { RedisService } from './redis.service';

const INCREMENT_LUA_SCRIPT = `
local hitKey = KEYS[1]
local blockKey = KEYS[2]
local ttlMs = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local blockDurationMs = tonumber(ARGV[3])

local blockTtl = redis.call('PTTL', blockKey)
if blockTtl > 0 then
  local currentHits = tonumber(redis.call('GET', hitKey) or limit)
  return { currentHits, math.max(0, redis.call('PTTL', hitKey)), 1, blockTtl }
end

local hits = redis.call('INCR', hitKey)
if hits == 1 then
  redis.call('PEXPIRE', hitKey, ttlMs)
end

local timeToExpire = redis.call('PTTL', hitKey)
if timeToExpire < 0 then
  redis.call('PEXPIRE', hitKey, ttlMs)
  timeToExpire = ttlMs
end

if hits > limit and blockDurationMs > 0 then
  redis.call('SET', blockKey, '1', 'PX', blockDurationMs)
  return { hits, timeToExpire, 1, blockDurationMs }
end

return { hits, timeToExpire, 0, 0 }
`;

interface MemoryThrottleEntry {
  hits: number;
  expiresAt: number;
  blockedUntil: number;
}

/**
 * Distributed Redis-backed rate-limiter storage for @nestjs/throttler.
 * Falls back to a local in-memory window only if Redis is unreachable so temporary
 * cache outages do not take down health endpoints, while logging a warning.
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly fallbackStore = new Map<string, MemoryThrottleEntry>();

  constructor(private readonly redisService: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const hitKey = `throttle:${throttlerName}:${key}:hits`;
    const blockKey = `throttle:${throttlerName}:${key}:block`;

    try {
      const result = (await this.redisService.client.eval(
        INCREMENT_LUA_SCRIPT,
        2,
        hitKey,
        blockKey,
        String(ttl),
        String(limit),
        String(blockDuration),
      )) as [number, number, number, number];

      return {
        totalHits: Number(result[0]),
        timeToExpire: Math.ceil(Number(result[1]) / 1000),
        isBlocked: Number(result[2]) === 1,
        timeToBlockExpire: Math.ceil(Number(result[3]) / 1000),
      };
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : 'unknown' },
        'Redis throttler unavailable; using local fallback counter',
      );
      return this.incrementFallback(`${throttlerName}:${key}`, ttl, limit, blockDuration);
    }
  }

  private incrementFallback(
    compositeKey: string,
    ttlMs: number,
    limit: number,
    blockDurationMs: number,
  ): ThrottlerStorageRecord {
    const now = Date.now();
    const existing = this.fallbackStore.get(compositeKey);

    if (existing && existing.blockedUntil > now) {
      return {
        totalHits: existing.hits,
        timeToExpire: Math.max(0, Math.ceil((existing.expiresAt - now) / 1000)),
        isBlocked: true,
        timeToBlockExpire: Math.ceil((existing.blockedUntil - now) / 1000),
      };
    }

    if (!existing || existing.expiresAt <= now) {
      const next: MemoryThrottleEntry = {
        hits: 1,
        expiresAt: now + ttlMs,
        blockedUntil: 0,
      };
      this.fallbackStore.set(compositeKey, next);
      return {
        totalHits: 1,
        timeToExpire: Math.ceil(ttlMs / 1000),
        isBlocked: false,
        timeToBlockExpire: 0,
      };
    }

    existing.hits += 1;
    if (existing.hits > limit && blockDurationMs > 0) {
      existing.blockedUntil = now + blockDurationMs;
      return {
        totalHits: existing.hits,
        timeToExpire: Math.max(0, Math.ceil((existing.expiresAt - now) / 1000)),
        isBlocked: true,
        timeToBlockExpire: Math.ceil(blockDurationMs / 1000),
      };
    }

    return {
      totalHits: existing.hits,
      timeToExpire: Math.max(0, Math.ceil((existing.expiresAt - now) / 1000)),
      isBlocked: false,
      timeToBlockExpire: 0,
    };
  }
}
