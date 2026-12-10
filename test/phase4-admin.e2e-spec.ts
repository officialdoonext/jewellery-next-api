import { createHmac, randomUUID } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AdminDashboardRepository } from '../src/admin/repositories/admin-dashboard.repository';
import { AdminOperationsRepository } from '../src/admin/repositories/admin-operations.repository';
import { AdminPlansBillingRepository } from '../src/admin/repositories/admin-plans-billing.repository';
import { AdminTenantsRepository } from '../src/admin/repositories/admin-tenants.repository';
import { AuditLogsService } from '../src/audit-logs/audit-logs.service';
import { AuthRepository } from '../src/auth/auth.repository';
import { DatabaseService } from '../src/database/database.service';
import { TenantContextRepository } from '../src/database/tenant-context.repository';
import { configureApp } from '../src/main';
import { QUEUE_NAMES } from '../src/queue/queue.constants';
import { RedisService } from '../src/redis/redis.service';
import { SubscriptionsRepository } from '../src/subscriptions/subscriptions.repository';
import { TenantsRepository } from '../src/tenants/tenants.repository';

function signTestJwt(payload: Record<string, unknown>): string {
  const secret =
    process.env.SUPABASE_JWT_SECRET || 'test-jwt-secret-with-at-least-32-characters-long';
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

describe('Phase 4 Gamanext Super Admin API (e2e)', () => {
  let app: INestApplication;

  const adminAuthId = '11111111-1111-4111-8111-111111111111';
  const adminUserId = '22222222-2222-4222-8222-222222222222';
  const ownerAuthId = '33333333-3333-4333-8333-333333333333';
  const ownerUserId = '44444444-4444-4444-8444-444444444444';

  const tenantAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const planId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const subId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const ticketId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  const issuer = 'https://test-project.supabase.co/auth/v1';

  const superAdminAal2Token = signTestJwt({
    sub: adminAuthId,
    email: 'superadmin@gamanext.io',
    iss: issuer,
    aud: 'authenticated',
    aal: 'aal2',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  const superAdminAal1Token = signTestJwt({
    sub: adminAuthId,
    email: 'superadmin@gamanext.io',
    iss: issuer,
    aud: 'authenticated',
    aal: 'aal1',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  const tenantOwnerToken = signTestJwt({
    sub: ownerAuthId,
    email: 'owner@auragold.test',
    iss: issuer,
    aud: 'authenticated',
    aal: 'aal2',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  const processedWebhookEvents = new Set<string>();

  const mockAuthRepository = {
    findUserByAuthProviderId: jest.fn((authId: string) => {
      if (authId === adminAuthId) {
        return Promise.resolve({
          id: adminUserId,
          authProviderId: adminAuthId,
          email: 'superadmin@gamanext.io',
          fullName: 'Gamanext Super Admin',
          mobileNumber: null,
          status: 'ACTIVE',
          isPlatformAdmin: true,
          mfaEnabled: true,
        });
      }
      if (authId === ownerAuthId) {
        return Promise.resolve({
          id: ownerUserId,
          authProviderId: ownerAuthId,
          email: 'owner@auragold.test',
          fullName: 'Tenant Owner',
          mobileNumber: null,
          status: 'ACTIVE',
          isPlatformAdmin: false,
          mfaEnabled: true,
        });
      }
      return Promise.resolve(null);
    }),
    findActivePlatformAdmin: jest.fn((userId: string) => {
      if (userId === adminUserId) {
        return Promise.resolve({
          adminId: 'padm-1',
          userId: adminUserId,
          roleId: 'role-super-admin',
          roleCode: 'SUPER_ADMIN',
          requireMfa: true,
          permissions: [
            'platform_dashboard:view',
            'platform_tenants:view',
            'platform_tenants:create',
            'platform_tenants:edit',
            'platform_plans:view',
            'platform_plans:create',
            'platform_plans:edit',
            'platform_plans:delete',
            'platform_billing:view',
            'platform_billing:create',
            'platform_billing:edit',
            'platform_usage:view',
            'platform_usage:create',
            'platform_support:view',
            'platform_support:create',
            'platform_support:edit',
            'platform_users:view',
            'platform_users:create',
            'platform_users:edit',
            'audit_logs:view',
            'platform_security:view',
            'platform_security:edit',
          ],
        });
      }
      return Promise.resolve(null);
    }),
    isSessionActive: jest.fn().mockResolvedValue(true),
  };

  const mockTx = {
    select: jest.fn().mockReturnValue({
      from: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue({
          limit: jest.fn().mockResolvedValue([]),
        }),
      }),
    }),
    insert: jest.fn().mockReturnValue({
      values: jest.fn((vals: Record<string, unknown>) => ({
        onConflictDoNothing: jest.fn().mockReturnValue({
          returning: jest.fn().mockImplementation(() => {
            if (typeof vals.eventId === 'string') {
              processedWebhookEvents.add(vals.eventId);
              return Promise.resolve([{ id: randomUUID(), ...vals }]);
            }
            return Promise.resolve([{ id: randomUUID(), ...vals }]);
          }),
        }),
        returning: jest.fn().mockResolvedValue([{ id: randomUUID(), ...vals }]),
      })),
    }),
    update: jest.fn().mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue({
          returning: jest.fn().mockResolvedValue([{ id: tenantAId, status: 'SUSPENDED' }]),
        }),
      }),
    }),
  };

  const mockDatabaseService = {
    db: { select: jest.fn() },
    withSuperAdminContext: jest.fn((_u: string, cb: (tx: unknown) => Promise<unknown>) =>
      cb(mockTx),
    ),
    withTenantContext: jest.fn((_ctx: unknown, cb: (tx: unknown) => Promise<unknown>) =>
      cb(mockTx),
    ),
    withAuthBootstrapContext: jest.fn((_u: string, cb: (tx: unknown) => Promise<unknown>) =>
      cb(mockTx),
    ),
    healthCheck: jest.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
  };

  const mockRedisService = {
    client: { eval: jest.fn().mockResolvedValue([1, 60000, 0, 0]) },
    getJson: jest.fn().mockResolvedValue(null),
    setJson: jest.fn().mockResolvedValue(undefined),
    healthCheck: jest.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SUPABASE_JWT_SECRET = 'test-jwt-secret-with-at-least-32-characters-long';
    process.env.PAYMENT_WEBHOOK_SECRET = 'test-webhook-signing-secret-at-least-32-chars';

    const builder = Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DatabaseService)
      .useValue(mockDatabaseService)
      .overrideProvider(RedisService)
      .useValue(mockRedisService)
      .overrideProvider(AuthRepository)
      .useValue(mockAuthRepository)
      .overrideProvider(TenantContextRepository)
      .useValue({ resolveVerifiedTenantAccess: jest.fn() })
      .overrideProvider(AuditLogsService)
      .useValue({ record: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(TenantsRepository)
      .useValue({
        findSystemRoleByCode: jest.fn().mockResolvedValue({ id: 'role-owner' }),
        createTenantBundle: jest.fn().mockResolvedValue({
          tenant: { id: tenantAId, code: 'aura', status: 'TRIAL' },
          branch: { id: 'br-1' },
        }),
      })
      .overrideProvider(SubscriptionsRepository)
      .useValue({
        findPlanByCode: jest.fn().mockResolvedValue({
          id: planId,
          code: 'GROWTH_MONTHLY',
          trialDays: 14,
          billingCycle: 'MONTHLY',
        }),
        createOrReplaceSubscription: jest.fn().mockResolvedValue({ id: subId, status: 'TRIAL' }),
      })
      .overrideProvider(AdminDashboardRepository)
      .useValue({
        getDashboardMetrics: jest.fn().mockResolvedValue({
          tenants: { total: 42, active: 35, suspended: 2, trial: 5, newRegistrations: 4 },
          revenue: { monthlyRecurringRevenue: '240000.0000', totalRevenue: '1200000.0000' },
        }),
      })
      .overrideProvider(AdminTenantsRepository)
      .useValue({
        listTenants: jest.fn().mockResolvedValue({
          items: [{ id: tenantAId, code: 'aura', tradeName: 'Aura Gold', status: 'ACTIVE' }],
          total: 1,
        }),
        getTenantDetails: jest.fn().mockResolvedValue({
          tenant: { id: tenantAId, code: 'aura', status: 'ACTIVE' },
          profile: { email: 'owner@auragold.test', city: 'Jaipur' },
          counts: { branches: 2, members: 8 },
        }),
        updateTenantStatus: jest.fn().mockResolvedValue({ id: tenantAId, status: 'SUSPENDED' }),
      })
      .overrideProvider(AdminPlansBillingRepository)
      .useValue({
        listPlans: jest.fn().mockResolvedValue([{ id: planId, code: 'GROWTH_MONTHLY' }]),
        listInvoices: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        listPayments: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        findWebhookEvent: jest.fn((_tx: unknown, _p: string, eventId: string) =>
          processedWebhookEvents.has(eventId)
            ? Promise.resolve({ id: 'wh_1', status: 'PROCESSED' })
            : Promise.resolve(null),
        ),
      })
      .overrideProvider(AdminOperationsRepository)
      .useValue({
        getPlatformUsageSnapshots: jest.fn().mockResolvedValue([]),
        listTenantUsageSnapshots: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        listSupportTickets: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        findSupportTicketWithMessages: jest.fn().mockResolvedValue({
          ticket: { id: ticketId, status: 'OPEN' },
          messages: [],
        }),
        listPlatformAdmins: jest.fn().mockResolvedValue([]),
        listAuditLogs: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        listFailedLogins: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        listActiveSessions: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      });

    for (const queueName of Object.values(QUEUE_NAMES)) {
      builder.overrideProvider(getQueueToken(queueName)).useValue({
        add: jest.fn(),
        close: jest.fn().mockResolvedValue(undefined),
        on: jest.fn(),
      });
    }

    const moduleRef = await builder.compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects ordinary Business Owner users on all Super Admin endpoints with 403', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    await request(server)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${tenantOwnerToken}`)
      .expect(403);

    await request(server)
      .get('/api/v1/admin/tenants')
      .set('Authorization', `Bearer ${tenantOwnerToken}`)
      .expect(403);

    await request(server)
      .get('/api/v1/admin/plans')
      .set('Authorization', `Bearer ${tenantOwnerToken}`)
      .expect(403);

    await request(server)
      .get('/api/v1/admin/billing/invoices')
      .set('Authorization', `Bearer ${tenantOwnerToken}`)
      .expect(403);

    await request(server)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${tenantOwnerToken}`)
      .expect(403);

    await request(server)
      .get('/api/v1/admin/security/failed-logins')
      .set('Authorization', `Bearer ${tenantOwnerToken}`)
      .expect(403);
  });

  it('rejects Super Admin without MFA (aal1) and grants access with MFA (aal2)', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    await request(server)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${superAdminAal1Token}`)
      .expect(403);

    const dashRes = await request(server)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${superAdminAal2Token}`)
      .expect(200);

    expect((dashRes.body as { data: { tenants: { total: number } } }).data.tenants.total).toBe(42);
  });

  it('supports Super Admin tenant suspension, plan creation, support access grants, and audit logs', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    await request(server)
      .patch(`/api/v1/admin/tenants/${tenantAId}/suspend`)
      .set('Authorization', `Bearer ${superAdminAal2Token}`)
      .send({ reason: 'Non-payment past grace period' })
      .expect(200);

    await request(server)
      .post('/api/v1/admin/plans')
      .set('Authorization', `Bearer ${superAdminAal2Token}`)
      .send({
        code: 'BULLION_PRO',
        name: 'Bullion Pro',
        priceAmount: '9999.0000',
        monthlyPriceAmount: '9999.0000',
        annualPriceAmount: '99990.0000',
        maxBranches: 10,
        maxUsers: 50,
        maxProducts: 500000,
      })
      .expect(201);

    await request(server)
      .post('/api/v1/admin/support/access-grants')
      .set('Authorization', `Bearer ${superAdminAal2Token}`)
      .send({
        tenantId: tenantAId,
        reason: 'Investigating GST invoice rounding ticket #1234',
        durationMinutes: 30,
      })
      .expect(201);

    await request(server)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${superAdminAal2Token}`)
      .expect(200);
  });

  it('verifies HMAC billing webhook signature and deduplicates duplicate events', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const payloadObj = {
      eventId: 'evt_pay_1001',
      eventType: 'payment.succeeded',
      tenantId: tenantAId,
      subscriptionId: subId,
      providerReference: 'pay_ref_1001',
      amount: '5999.0000',
      currencyCode: 'INR',
      periodStart: '2026-12-01T00:00:00.000Z',
      periodEnd: '2027-01-01T00:00:00.000Z',
    };
    const rawBody = JSON.stringify(payloadObj);
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac('sha256', process.env.PAYMENT_WEBHOOK_SECRET!)
      .update(`${ts}.${rawBody}`)
      .digest('hex');

    // Invalid signature rejected
    await request(server)
      .post('/api/v1/webhooks/billing/hmac')
      .set('x-webhook-signature', `t=${ts},v1=deadbeef`)
      .set('Content-Type', 'application/json')
      .send(rawBody)
      .expect(401);

    // First valid delivery processed
    const first = await request(server)
      .post('/api/v1/webhooks/billing/hmac')
      .set('x-webhook-signature', `t=${ts},v1=${sig}`)
      .set('Content-Type', 'application/json')
      .send(rawBody)
      .expect(200);
    expect((first.body as { data: { deduplicated: boolean } }).data.deduplicated).toBe(false);

    // Duplicate delivery idempotently deduplicated
    const second = await request(server)
      .post('/api/v1/webhooks/billing/hmac')
      .set('x-webhook-signature', `t=${ts},v1=${sig}`)
      .set('Content-Type', 'application/json')
      .send(rawBody)
      .expect(200);
    expect((second.body as { data: { deduplicated: boolean } }).data.deduplicated).toBe(true);
  });

  it('exposes Phase 4 Super Admin routes in Swagger OpenAPI JSON', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const res = await request(server).get('/api/docs-json').expect(200);
    const body = res.body as { paths: Record<string, unknown> };

    expect(body.paths['/api/v1/admin/dashboard']).toBeDefined();
    expect(body.paths['/api/v1/admin/tenants']).toBeDefined();
    expect(body.paths['/api/v1/admin/plans']).toBeDefined();
    expect(body.paths['/api/v1/webhooks/billing/{provider}']).toBeDefined();
  });
});
