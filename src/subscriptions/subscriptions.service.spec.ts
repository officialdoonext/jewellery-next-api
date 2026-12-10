import { ForbiddenException } from '@nestjs/common';
import type { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { DatabaseService } from '../database/database.service';
import type { RedisService } from '../redis/redis.service';
import type { SubscriptionsRepository } from './subscriptions.repository';
import { SubscriptionsService } from './subscriptions.service';

describe('SubscriptionsService (Enforcement)', () => {
  const findActiveSubMock = jest.fn();
  const subscriptionsRepository = {
    findActiveSubscriptionWithUsage: findActiveSubMock,
    listPublicPlans: jest.fn(),
    findPlanByCode: jest.fn(),
    createOrReplaceSubscription: jest.fn(),
  } as unknown as jest.Mocked<SubscriptionsRepository>;

  const incrMock = jest.fn();
  const expireMock = jest.fn();
  const redisService = {
    client: {
      incr: incrMock,
      expire: expireMock,
    },
  } as unknown as RedisService;

  const database = {} as unknown as DatabaseService;
  const auditLogs = { record: jest.fn() } as unknown as AuditLogsService;

  let service: SubscriptionsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new SubscriptionsService(subscriptionsRepository, database, redisService, auditLogs);
  });

  it('blocks operational access when subscription is expired', async () => {
    findActiveSubMock.mockResolvedValue({
      subscription: {
        status: 'ACTIVE',
        currentPeriodEndsAt: new Date(Date.now() - 10_000),
      },
      limits: { maxBranches: 5, maxUsers: 20, maxStorageMb: 1024, monthlyApiQuota: 10000 },
      usage: { branches: 1, users: 1, storageUsedBytes: 0 },
      features: { gold_loans: true },
    });

    await expect(service.assertSubscriptionOperational('tenant-1', 'user-1')).rejects.toThrow(
      /expired/,
    );
  });

  it('blocks access when a feature is disabled on the plan', async () => {
    findActiveSubMock.mockResolvedValue({
      subscription: {
        status: 'ACTIVE',
        currentPeriodEndsAt: new Date(Date.now() + 86_400_000),
      },
      limits: { maxBranches: 1, maxUsers: 5, maxStorageMb: 5120, monthlyApiQuota: 10000 },
      usage: { branches: 1, users: 1, storageUsedBytes: 0 },
      features: { gold_loans: false, schemes: true },
    });

    await expect(service.assertFeatureEnabled('tenant-1', 'user-1', 'gold_loans')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('blocks storage upload exceeding plan maxStorageMb limit', async () => {
    findActiveSubMock.mockResolvedValue({
      subscription: {
        status: 'ACTIVE',
        currentPeriodEndsAt: new Date(Date.now() + 86_400_000),
      },
      limits: { maxBranches: 1, maxUsers: 5, maxStorageMb: 100, monthlyApiQuota: 10000 },
      usage: { branches: 1, users: 1, storageUsedBytes: 100 * 1024 * 1024 },
      features: {},
    });

    await expect(service.assertStorageQuotaAvailable('tenant-1', 'user-1', 1024)).rejects.toThrow(
      /Storage limit exceeded/,
    );
  });

  it('blocks requests exceeding monthlyApiQuota', async () => {
    findActiveSubMock.mockResolvedValue({
      subscription: {
        status: 'ACTIVE',
        currentPeriodEndsAt: new Date(Date.now() + 86_400_000),
      },
      limits: { maxBranches: 1, maxUsers: 5, maxStorageMb: 100, monthlyApiQuota: 1000 },
      usage: { branches: 1, users: 1, storageUsedBytes: 0 },
      features: {},
    });
    incrMock.mockResolvedValue(1001);

    await expect(service.assertApiQuotaAvailable('tenant-1', 'user-1')).rejects.toThrow(
      /Monthly API usage quota exceeded/,
    );
  });
});
