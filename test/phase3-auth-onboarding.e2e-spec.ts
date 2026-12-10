import { createHmac, randomUUID } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import { ForbiddenException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuditLogsService } from '../src/audit-logs/audit-logs.service';
import { AuthRepository } from '../src/auth/auth.repository';
import { SUPABASE_AUTH_PORT, type SupabaseAuthPort } from '../src/auth/supabase-auth.port';
import { BranchesRepository } from '../src/branches/branches.repository';
import { DatabaseService } from '../src/database/database.service';
import { branches, tenantMemberships } from '../src/database/schema';
import { TenantContextRepository } from '../src/database/tenant-context.repository';
import { configureApp } from '../src/main';
import { QUEUE_NAMES } from '../src/queue/queue.constants';
import { RedisService } from '../src/redis/redis.service';
import { SubscriptionsRepository } from '../src/subscriptions/subscriptions.repository';
import { TenantsRepository } from '../src/tenants/tenants.repository';
import { UsersRepository } from '../src/users/users.repository';

function signTestJwt(payload: Record<string, unknown>): string {
  const secret =
    process.env.SUPABASE_JWT_SECRET || 'test-jwt-secret-with-at-least-32-characters-long';
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

describe('Phase 3 Auth, Onboarding, Branches & Invitations (e2e)', () => {
  let app: INestApplication;

  const ownerAuthId = '11111111-1111-4111-8111-111111111111';
  const ownerUserId = '22222222-2222-4222-8222-222222222222';
  const staffAuthId = '33333333-3333-4333-8333-333333333333';
  const staffUserId = '44444444-4444-4444-8444-444444444444';

  const tenantAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const tenantBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const branchA1Id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  const branchA2Id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
  const ownerRoleId = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
  const salesRoleId = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
  const starterPlanId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';

  const revokedSessions = new Set<string>(['revoked-session-1']);
  let invitationStore: Record<
    string,
    {
      id: string;
      tenantId: string;
      email: string;
      roleId: string;
      hasAllBranchAccess: boolean;
      branchIds: string[];
      status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
      expiresAt: Date;
      invitedBy: string;
      createdAt: Date;
    }
  > = {};

  const supabaseIssuer = 'https://test-project.supabase.co/auth/v1';

  const ownerToken = signTestJwt({
    sub: ownerAuthId,
    email: 'owner@auragold.test',
    iss: supabaseIssuer,
    aud: 'authenticated',
    session_id: 'active-owner-session',
    aal: 'aal1',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  const expiredToken = signTestJwt({
    sub: ownerAuthId,
    email: 'owner@auragold.test',
    iss: supabaseIssuer,
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1000) - 60,
  });

  const revokedSessionToken = signTestJwt({
    sub: ownerAuthId,
    email: 'owner@auragold.test',
    iss: supabaseIssuer,
    aud: 'authenticated',
    session_id: 'revoked-session-1',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  const staffToken = signTestJwt({
    sub: staffAuthId,
    email: 'staff@auragold.test',
    iss: supabaseIssuer,
    aud: 'authenticated',
    session_id: 'active-staff-session',
    aal: 'aal1',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  let branchCount = 1;

  const mockSupabaseAuth: jest.Mocked<SupabaseAuthPort> = {
    signUp: jest.fn().mockResolvedValue({
      user: { id: ownerAuthId, email: 'owner@auragold.test', emailConfirmedAt: null },
      session: null,
    }),
    verifyEmailOtp: jest.fn(),
    signInWithPassword: jest.fn().mockResolvedValue({
      user: {
        id: ownerAuthId,
        email: 'owner@auragold.test',
        emailConfirmedAt: '2026-01-01T00:00:00Z',
      },
      session: {
        accessToken: ownerToken,
        refreshToken: 'refresh-tok-1',
        expiresIn: 3600,
        tokenType: 'bearer',
      },
    }),
    refreshSession: jest.fn(),
    signOut: jest.fn().mockResolvedValue(undefined),
    sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
    updatePassword: jest.fn().mockResolvedValue(undefined),
    enrollTotpMfa: jest.fn(),
    verifyTotpMfa: jest.fn(),
  };

  const mockAuthRepository = {
    findUserByAuthProviderId: jest.fn((authId: string) => {
      if (authId === ownerAuthId) {
        return Promise.resolve({
          id: ownerUserId,
          authProviderId: ownerAuthId,
          email: 'owner@auragold.test',
          fullName: 'Owner Aura',
          mobileNumber: '9876543210',
          status: 'ACTIVE',
          isPlatformAdmin: false,
          mfaEnabled: false,
        });
      }
      if (authId === staffAuthId) {
        return Promise.resolve({
          id: staffUserId,
          authProviderId: staffAuthId,
          email: 'staff@auragold.test',
          fullName: 'Staff Aura',
          mobileNumber: null,
          status: 'ACTIVE',
          isPlatformAdmin: false,
          mfaEnabled: false,
        });
      }
      return Promise.resolve(null);
    }),
    createLocalUser: jest.fn().mockResolvedValue({
      id: ownerUserId,
      authProviderId: ownerAuthId,
      email: 'owner@auragold.test',
      fullName: 'Owner Aura',
      mobileNumber: '9876543210',
      status: 'ACTIVE',
      isPlatformAdmin: false,
      mfaEnabled: false,
    }),
    recordLoginSuccess: jest.fn().mockResolvedValue(undefined),
    recordLoginEvent: jest.fn().mockResolvedValue(undefined),
    isSessionActive: jest.fn((_u: string, sessId: string) =>
      Promise.resolve(!revokedSessions.has(sessId)),
    ),
    getUserMembershipsSummary: jest.fn().mockResolvedValue([
      {
        membershipId: 'mem-owner',
        tenantId: tenantAId,
        tenantCode: 'aura-gold',
        tenantName: 'Aura Gold',
        tenantStatus: 'TRIAL',
        roleId: ownerRoleId,
        roleCode: 'BUSINESS_OWNER',
        roleName: 'Business Owner',
        hasAllBranchAccess: true,
        isTenantWideDefault: true,
        status: 'ACTIVE',
      },
    ]),
    getRolePermissionCodes: jest.fn((_t: string, _u: string, roleId: string) => {
      if (roleId === ownerRoleId) {
        return Promise.resolve([
          'tenants:view',
          'tenants:edit',
          'branches:view',
          'branches:create',
          'branches:edit',
          'users:view',
          'users:create',
          'users:edit',
          'subscriptions:view',
          'subscriptions:edit',
        ]);
      }
      return Promise.resolve(['branches:view']);
    }),
  };

  const mockTenantContextRepository = {
    resolveVerifiedTenantAccess: jest.fn(
      (userId: string, requestedTenantId?: string, requestedBranchId?: string) => {
        if (requestedTenantId && requestedTenantId === tenantBId) {
          throw new ForbiddenException('No active tenant membership found for requested tenant');
        }
        if (userId === staffUserId) {
          if (requestedBranchId && requestedBranchId !== branchA1Id) {
            throw new ForbiddenException('Access to the requested branch is not authorized');
          }
          return Promise.resolve({
            userId: staffUserId,
            tenantId: tenantAId,
            tenantStatus: 'ACTIVE',
            membershipId: 'mem-staff',
            roleId: salesRoleId,
            roleCode: 'SALESPERSON',
            hasAllBranchAccess: false,
            authorizedBranchIds: [branchA1Id],
            activeBranchId: branchA1Id,
          });
        }
        return Promise.resolve({
          userId: ownerUserId,
          tenantId: tenantAId,
          tenantStatus: 'ACTIVE',
          membershipId: 'mem-owner',
          roleId: ownerRoleId,
          roleCode: 'BUSINESS_OWNER',
          hasAllBranchAccess: true,
          authorizedBranchIds: [branchA1Id],
          activeBranchId: branchA1Id,
        });
      },
    ),
  };

  const mockTx = {
    select: jest.fn().mockImplementation(() => ({
      from: jest.fn().mockImplementation((table: unknown) => ({
        innerJoin: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue([]),
          }),
        }),
        where: jest.fn().mockReturnValue({
          limit: jest
            .fn()
            .mockResolvedValue(
              table === tenantMemberships
                ? []
                : table === branches
                  ? [{ id: branchA1Id, tenantId: tenantAId, code: 'HQ', name: 'Main Branch' }]
                  : [],
            ),
        }),
      })),
    })),
    insert: jest.fn().mockImplementation(() => ({
      values: jest.fn((vals: Record<string, unknown>) => {
        if (typeof vals.tokenHash === 'string') {
          const id = randomUUID();
          invitationStore[vals.tokenHash] = {
            id,
            tenantId: vals.tenantId as string,
            email: vals.email as string,
            roleId: vals.roleId as string,
            hasAllBranchAccess: vals.hasAllBranchAccess as boolean,
            branchIds: (vals.branchIds as string[]) ?? [],
            status: 'PENDING',
            expiresAt: vals.expiresAt as Date,
            invitedBy: vals.invitedBy as string,
            createdAt: new Date(),
          };
          return {
            returning: jest.fn().mockResolvedValue([
              {
                id,
                tenantId: vals.tenantId,
                email: vals.email,
                roleId: vals.roleId,
                status: 'PENDING',
                expiresAt: vals.expiresAt,
              },
            ]),
          };
        }
        return {
          returning: jest.fn().mockResolvedValue([{ id: randomUUID(), ...vals }]),
        };
      }),
    })),
    update: jest.fn().mockImplementation(() => ({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue(undefined),
      }),
    })),
  };

  const mockDatabaseService = {
    db: { select: jest.fn() },
    withTenantContext: jest.fn((_ctx: unknown, cb: (tx: unknown) => Promise<unknown>) =>
      cb(mockTx),
    ),
    withAuthBootstrapContext: jest.fn((_u: string, cb: (tx: unknown) => Promise<unknown>) =>
      cb(mockTx),
    ),
    healthCheck: jest.fn().mockResolvedValue({ status: 'up', latencyMs: 1.0 }),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
  };

  const mockRedisService = {
    client: {
      eval: jest.fn().mockResolvedValue([1, 60000, 0, 0]),
    },
    healthCheck: jest.fn().mockResolvedValue({ status: 'up', latencyMs: 0.5 }),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
  };

  const mockSubscriptionsRepo = {
    listPublicPlans: jest
      .fn()
      .mockResolvedValue([
        { id: starterPlanId, code: 'STARTER_MONTHLY', maxBranches: 1, maxUsers: 5 },
      ]),
    findPlanByCode: jest.fn((code: string) =>
      code === 'STARTER_MONTHLY'
        ? Promise.resolve({
            id: starterPlanId,
            code: 'STARTER_MONTHLY',
            trialDays: 14,
            billingCycle: 'MONTHLY',
            maxBranches: 1,
            maxUsers: 5,
            maxProducts: 25000,
            maxStorageMb: 5120,
          })
        : Promise.resolve(null),
    ),
    createOrReplaceSubscription: jest.fn().mockResolvedValue({
      id: 'sub-1',
      tenantId: tenantAId,
      planId: starterPlanId,
      status: 'TRIAL',
    }),
    findActiveSubscriptionWithUsage: jest.fn(() =>
      Promise.resolve({
        subscription: {
          id: 'sub-1',
          status: 'TRIAL',
          currentPeriodEndsAt: new Date(Date.now() + 86_400_000),
          maxBranchesOverride: null,
          maxUsersOverride: null,
        },
        plan: { id: starterPlanId, code: 'STARTER_MONTHLY', maxBranches: 1, maxUsers: 5 },
        limits: { maxBranches: 1, maxUsers: 5, maxProducts: 25000, maxStorageMb: 5120 },
        usage: { branches: branchCount, users: 1 },
        features: { schemes: true, gold_loans: false },
      }),
    ),
  };

  const mockTenantsRepo = {
    findSystemRoleByCode: jest.fn().mockResolvedValue({ id: ownerRoleId, code: 'BUSINESS_OWNER' }),
    createTenantBundle: jest.fn().mockResolvedValue({
      tenant: { id: tenantAId, code: 'aura-gold', tradeName: 'Aura Gold', status: 'TRIAL' },
      profile: { id: 'prof-1', tenantId: tenantAId },
      settings: { id: 'set-1', tenantId: tenantAId },
      membership: { id: 'mem-owner', tenantId: tenantAId, hasAllBranchAccess: true },
      branch: { id: branchA1Id, tenantId: tenantAId, code: 'HQ', isHeadOffice: true },
    }),
    findCurrentTenantDetails: jest.fn().mockResolvedValue({
      tenant: { id: tenantAId, code: 'aura-gold', tradeName: 'Aura Gold', status: 'TRIAL' },
      profile: { id: 'prof-1', gstin: '27AABCU9603R1ZM' },
      settings: { id: 'set-1', fiscalYearStartMonth: 4 },
    }),
  };

  const mockBranchesRepo = {
    verifyTenantMemberExists: jest.fn().mockResolvedValue(true),
    findById: jest.fn((_t: string, _u: string, _all: boolean, branchId: string) =>
      branchId === branchA1Id
        ? Promise.resolve({ id: branchA1Id, tenantId: tenantAId, code: 'HQ', name: 'Main Branch' })
        : Promise.resolve(null),
    ),
    listBranches: jest.fn().mockResolvedValue({
      items: [{ id: branchA1Id, tenantId: tenantAId, code: 'HQ', name: 'Main Branch' }],
      total: 1,
    }),
  };

  const mockUsersRepo = {
    findRoleForTenantAssignment: jest.fn((_tx: unknown, _t: string, roleId: string) =>
      roleId === salesRoleId
        ? Promise.resolve({ id: salesRoleId, code: 'SALESPERSON', scope: 'TENANT' })
        : Promise.resolve(null),
    ),
    verifyBranchesBelongToTenant: jest.fn((_tx: unknown, _t: string, ids: string[]) =>
      Promise.resolve(ids.every((id) => id === branchA1Id)),
    ),
    findInvitationByTokenHash: jest.fn((_u: string, tokenHash: string) =>
      Promise.resolve(invitationStore[tokenHash] ?? null),
    ),
    listInvitations: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    listTenantUsers: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    revokeUserSessionsInTx: jest.fn().mockResolvedValue(undefined),
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SUPABASE_JWT_SECRET = 'test-jwt-secret-with-at-least-32-characters-long';

    const builder = Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DatabaseService)
      .useValue(mockDatabaseService)
      .overrideProvider(RedisService)
      .useValue(mockRedisService)
      .overrideProvider(SUPABASE_AUTH_PORT)
      .useValue(mockSupabaseAuth)
      .overrideProvider(AuthRepository)
      .useValue(mockAuthRepository)
      .overrideProvider(TenantContextRepository)
      .useValue(mockTenantContextRepository)
      .overrideProvider(SubscriptionsRepository)
      .useValue(mockSubscriptionsRepo)
      .overrideProvider(TenantsRepository)
      .useValue(mockTenantsRepo)
      .overrideProvider(BranchesRepository)
      .useValue(mockBranchesRepo)
      .overrideProvider(UsersRepository)
      .useValue(mockUsersRepo)
      .overrideProvider(AuditLogsService)
      .useValue({ record: jest.fn().mockResolvedValue(undefined) });

    for (const queueName of Object.values(QUEUE_NAMES)) {
      builder.overrideProvider(getQueueToken(queueName)).useValue({
        add: jest.fn(),
        close: jest.fn().mockResolvedValue(undefined),
        on: jest.fn(),
      });
    }

    const moduleRef = await builder.compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated, expired, and revoked sessions with 401', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    await request(server).get('/api/v1/auth/me').expect(401);
    await request(server)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);
    await request(server)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${revokedSessionToken}`)
      .expect(401);
  });

  it('registers, logs in, returns non-enumerating forgot-password, and fetches /auth/me', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'owner@auragold.test',
        password: 'StrongPassword123',
        fullName: 'Owner Aura',
        mobileNumber: '9876543210',
      })
      .expect(201);

    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'owner@auragold.test', password: 'StrongPassword123' })
      .expect(200);

    expect(
      (loginRes.body as { data: { session: { accessToken: string } } }).data.session.accessToken,
    ).toBe(ownerToken);

    const forgotRes = await request(server)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@auragold.test' })
      .expect(200);
    expect((forgotRes.body as { message: string }).message).toContain('If an account exists');

    const meRes = await request(server)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect((meRes.body as { data: { user: { email: string } } }).data.user.email).toBe(
      'owner@auragold.test',
    );
  });

  it('onboards a jewellery business, validates GSTIN/PAN, and retrieves current tenant', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    await request(server)
      .post('/api/v1/onboarding/business')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        businessName: 'Aura Gold Pvt Ltd',
        ownerName: 'Owner Aura',
        mobileNumber: '9876543210',
        email: 'owner@auragold.test',
        gstin: 'INVALID-GST',
        addressLine1: '12 Bullion Market',
        city: 'Jaipur',
        state: 'Rajasthan',
        postalCode: '302001',
      })
      .expect(400);

    const onboardRes = await request(server)
      .post('/api/v1/onboarding/business')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        businessName: 'Aura Gold Pvt Ltd',
        tradeName: 'Aura Gold',
        businessType: 'RETAIL',
        ownerName: 'Owner Aura',
        mobileNumber: '9876543210',
        email: 'owner@auragold.test',
        gstin: '27AABCU9603R1ZM',
        pan: 'AABCU9603R',
        addressLine1: '12 Bullion Market',
        city: 'Jaipur',
        state: 'Rajasthan',
        postalCode: '302001',
        country: 'IN',
        fiscalYearStartMonth: 4,
        timezone: 'Asia/Kolkata',
        currencyCode: 'INR',
        planCode: 'STARTER_MONTHLY',
      })
      .expect(201);

    const onboardData = (
      onboardRes.body as { data: { onboardingProgress: { firstBranchCreated: boolean } } }
    ).data;
    expect(onboardData.onboardingProgress.firstBranchCreated).toBe(true);

    await request(server)
      .get('/api/v1/tenants/current')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
  });

  it('blocks spoofed cross-tenant headers, unauthorized branch access, and exceeded branch quota', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    // Cross-tenant header spoofing
    await request(server)
      .get('/api/v1/tenants/current')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Tenant-Id', tenantBId)
      .expect(403);

    // Branch-restricted staff accessing unauthorized branch
    await request(server)
      .get(`/api/v1/branches/${branchA2Id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    // Subscription maxBranches (1/1) reached
    branchCount = 1;
    await request(server)
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Second Branch',
        code: 'BR02',
        addressLine1: 'MG Road',
        city: 'Jaipur',
        state: 'Rajasthan',
        postalCode: '302002',
      })
      .expect(403);
  });

  it('invites an employee and accepts the invitation with verified matching email', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    invitationStore = {};

    const inviteRes = await request(server)
      .post('/api/v1/users/invitations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: 'staff@auragold.test',
        fullName: 'Staff Aura',
        roleId: salesRoleId,
        hasAllBranchAccess: false,
        branchIds: [branchA1Id],
      })
      .expect(201);

    const invitationToken = (inviteRes.body as { data: { invitationToken: string } }).data
      .invitationToken;
    expect(typeof invitationToken).toBe('string');

    const acceptRes = await request(server)
      .post('/api/v1/users/invitations/accept')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ token: invitationToken })
      .expect(200);

    expect((acceptRes.body as { data: { roleCode: string } }).data.roleCode).toBe('SALESPERSON');
  });
});
