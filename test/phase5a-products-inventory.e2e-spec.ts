import { createHmac, randomUUID } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import { ForbiddenException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuditLogsService } from '../src/audit-logs/audit-logs.service';
import { AuthRepository } from '../src/auth/auth.repository';
import { DatabaseService } from '../src/database/database.service';
import { TenantContextRepository } from '../src/database/tenant-context.repository';
import { InventoryRepository } from '../src/inventory/repositories/inventory.repository';
import { configureApp } from '../src/main';
import { BarcodesRepository } from '../src/products/repositories/barcodes.repository';
import { CatalogRepository } from '../src/products/repositories/catalog.repository';
import { RatesRepository } from '../src/products/repositories/rates.repository';
import { QUEUE_NAMES } from '../src/queue/queue.constants';
import { RedisService } from '../src/redis/redis.service';

function signTestJwt(payload: Record<string, unknown>): string {
  const secret =
    process.env.SUPABASE_JWT_SECRET || 'test-jwt-secret-with-at-least-32-characters-long';
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

describe('Phase 5A Products, Barcodes, Rates & Inventory (e2e)', () => {
  let app: INestApplication;

  const ownerAuthId = '11111111-1111-4111-8111-111111111111';
  const ownerUserId = '22222222-2222-4222-8222-222222222222';
  const salesAuthId = '33333333-3333-4333-8333-333333333333';
  const salesUserId = '44444444-4444-4444-8444-444444444444';
  const tenantBOwnerAuthId = '55555555-5555-4555-8555-555555555555';
  const tenantBOwnerUserId = '66666666-6666-4666-8666-666666666666';

  const tenantAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const tenantBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const branchA1Id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  const branchA2Id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
  const catId = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
  const metalId = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
  const purityId = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3';
  const productId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
  const rateId = 'ffffffff-ffff-4fff-8fff-fffffffffff1';

  const issuer = 'https://test-project.supabase.co/auth/v1';

  const ownerToken = signTestJwt({
    sub: ownerAuthId,
    email: 'owner@auragold.test',
    iss: issuer,
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  const salesToken = signTestJwt({
    sub: salesAuthId,
    email: 'sales@auragold.test',
    iss: issuer,
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  const tenantBToken = signTestJwt({
    sub: tenantBOwnerAuthId,
    email: 'owner@otherjewels.test',
    iss: issuer,
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  const barcodeStore = new Map<string, Record<string, unknown>>();

  const mockAuthRepository = {
    findUserByAuthProviderId: jest.fn((authId: string) => {
      if (authId === ownerAuthId) {
        return Promise.resolve({
          id: ownerUserId,
          authProviderId: ownerAuthId,
          email: 'owner@auragold.test',
          fullName: 'Owner Aura',
          mobileNumber: null,
          status: 'ACTIVE',
          isPlatformAdmin: false,
          mfaEnabled: false,
        });
      }
      if (authId === salesAuthId) {
        return Promise.resolve({
          id: salesUserId,
          authProviderId: salesAuthId,
          email: 'sales@auragold.test',
          fullName: 'Sales Aura',
          mobileNumber: null,
          status: 'ACTIVE',
          isPlatformAdmin: false,
          mfaEnabled: false,
        });
      }
      if (authId === tenantBOwnerAuthId) {
        return Promise.resolve({
          id: tenantBOwnerUserId,
          authProviderId: tenantBOwnerAuthId,
          email: 'owner@otherjewels.test',
          fullName: 'Owner B',
          mobileNumber: null,
          status: 'ACTIVE',
          isPlatformAdmin: false,
          mfaEnabled: false,
        });
      }
      return Promise.resolve(null);
    }),
    isSessionActive: jest.fn().mockResolvedValue(true),
    getRolePermissionCodes: jest.fn((_t: string, _u: string, roleId: string) => {
      if (roleId === 'role-owner') {
        return Promise.resolve([
          'products:view',
          'products:create',
          'products:edit',
          'products:delete',
          'products:approve',
          'products:print',
          'inventory:view',
          'inventory:create',
          'inventory:edit',
          'inventory:approve',
          'inventory:cancel',
        ]);
      }
      return Promise.resolve(['products:view', 'inventory:view']);
    }),
  };

  const mockTenantContextRepository = {
    resolveVerifiedTenantAccess: jest.fn(
      (userId: string, requestedTenantId?: string, requestedBranchId?: string) => {
        if (userId === tenantBOwnerUserId) {
          return Promise.resolve({
            userId: tenantBOwnerUserId,
            tenantId: tenantBId,
            tenantStatus: 'ACTIVE',
            membershipId: 'mem-b',
            roleId: 'role-owner',
            roleCode: 'BUSINESS_OWNER',
            hasAllBranchAccess: true,
            authorizedBranchIds: [],
          });
        }
        if (requestedTenantId === tenantBId) {
          throw new ForbiddenException('Cross-tenant access denied');
        }
        if (userId === salesUserId) {
          if (requestedBranchId && requestedBranchId !== branchA1Id) {
            throw new ForbiddenException('Branch access denied');
          }
          return Promise.resolve({
            userId: salesUserId,
            tenantId: tenantAId,
            tenantStatus: 'ACTIVE',
            membershipId: 'mem-sales',
            roleId: 'role-sales',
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
          roleId: 'role-owner',
          roleCode: 'BUSINESS_OWNER',
          hasAllBranchAccess: true,
          authorizedBranchIds: [branchA1Id, branchA2Id],
          activeBranchId: branchA1Id,
        });
      },
    ),
  };

  const mockTx = {
    select: jest.fn().mockReturnValue({
      from: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue({
          limit: jest.fn().mockResolvedValue([
            {
              id: rateId,
              tenantId: tenantAId,
              purityId,
              branchId: null,
              rateDate: '2026-12-10',
              ratePerGram: '7450.0000',
              status: 'PENDING_APPROVAL',
            },
          ]),
        }),
      }),
    }),
    insert: jest.fn().mockReturnValue({
      values: jest.fn((vals: Record<string, unknown>) => {
        if (typeof vals.barcode === 'string') {
          const key = `${vals.tenantId as string}:${vals.barcode}`;
          if (barcodeStore.has(key)) {
            return {
              returning: jest
                .fn()
                .mockRejectedValue(
                  new Error('duplicate key violates "uq_product_barcodes_tenant_barcode"'),
                ),
            };
          }
          const rec = {
            barcodeId: randomUUID(),
            barcode: vals.barcode,
            barcodeFormat: vals.barcodeFormat ?? 'CODE128',
            barcodeStatus: 'ACTIVE',
            productId,
            productName: '22K Temple Necklace',
            productCode: 'NCK01',
            sku: 'NCK-22K-01',
            metalName: 'Gold',
            purityCode: '22K',
            grossWeight: '32.5000',
            stoneWeight: '2.5000',
            netWeight: '30.0000',
            hsnCode: '7113',
            printPayload: {},
          };
          barcodeStore.set(key, rec);
        }
        return {
          returning: jest.fn().mockResolvedValue([{ id: productId, ...vals }]),
        };
      }),
    }),
    update: jest.fn().mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue({
          returning: jest.fn().mockResolvedValue([{ id: rateId, status: 'APPROVED' }]),
        }),
      }),
    }),
  };

  const mockDatabaseService = {
    db: { select: jest.fn() },
    withTenantContext: jest.fn((_ctx: unknown, cb: (tx: unknown) => Promise<unknown>) =>
      cb(mockTx),
    ),
    healthCheck: jest.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
  };

  const mockRedisService = {
    client: { eval: jest.fn().mockResolvedValue([1, 60000, 0, 0]) },
    getJson: jest.fn().mockResolvedValue(null),
    setJson: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
    delByPattern: jest.fn().mockResolvedValue(0),
    healthCheck: jest.fn().mockResolvedValue({ status: 'up', latencyMs: 1 }),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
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
      .overrideProvider(AuthRepository)
      .useValue(mockAuthRepository)
      .overrideProvider(TenantContextRepository)
      .useValue(mockTenantContextRepository)
      .overrideProvider(AuditLogsService)
      .useValue({ record: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(CatalogRepository)
      .useValue({
        listCategories: jest.fn().mockResolvedValue([{ id: catId, name: 'Necklaces' }]),
        listMetals: jest.fn().mockResolvedValue([{ id: metalId, code: 'GOLD' }]),
        listPurities: jest.fn().mockResolvedValue([{ id: purityId, code: '22K' }]),
        listProducts: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        findProductDetails: jest.fn().mockResolvedValue(null),
      })
      .overrideProvider(BarcodesRepository)
      .useValue({
        findExactByBarcode: jest.fn((tenantId: string, _userId: string, barcode: string) =>
          Promise.resolve(barcodeStore.get(`${tenantId}:${barcode}`) ?? null),
        ),
        getBarcodeHistory: jest.fn().mockResolvedValue([]),
      })
      .overrideProvider(RatesRepository)
      .useValue({
        listGoldRates: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        listSilverRates: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        findEffectiveRates: jest.fn().mockResolvedValue({ gold: [], silver: [] }),
      })
      .overrideProvider(InventoryRepository)
      .useValue({
        findMovementByIdempotencyKey: jest.fn().mockResolvedValue(null),
        lockOrCreateInventoryRow: jest.fn().mockResolvedValue({
          id: 'inv-1',
          quantityOnHand: 0,
          quantityReserved: 0,
          weightOnHand: '0.0000',
          weightReserved: '0.0000',
        }),
        listBranchStock: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        listMovements: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        listWarehouses: jest.fn().mockResolvedValue([]),
        listTransfers: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        listAdjustments: jest.fn().mockResolvedValue({ items: [], total: 0 }),
        listAudits: jest.fn().mockResolvedValue({ items: [], total: 0 }),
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

  it('creates a jewellery product with barcode, prevents duplicates, and isolates barcodes across tenants', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    const createRes = await request(server)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        categoryId: catId,
        metalTypeId: metalId,
        purityId,
        name: '22K Temple Necklace',
        productCode: 'NCK01',
        sku: 'NCK-22K-01',
        barcode: 'GNX-A-10001',
        grossWeight: '32.5000',
        stoneWeight: '2.5000',
        makingChargeType: 'PERCENTAGE',
        makingCharges: '12.0000',
      })
      .expect(201);

    expect((createRes.body as { data: { netWeight: string } }).data.netWeight).toBe('30.0000');

    // Tenant A exact-match lookup succeeds
    const lookupRes = await request(server)
      .get('/api/v1/barcodes/lookup/GNX-A-10001')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect((lookupRes.body as { data: { barcode: string } }).data.barcode).toBe('GNX-A-10001');

    // Duplicate barcode in Tenant A fails with 409
    await request(server)
      .post('/api/v1/barcodes/assign')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        productId,
        barcode: 'GNX-A-10001',
      })
      .expect(409);

    // Tenant B cannot look up Tenant A's barcode (404)
    await request(server)
      .get('/api/v1/barcodes/lookup/GNX-A-10001')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .expect(404);
  });

  it('enforces branch isolation on stock mutations and RBAC permissions on rate & adjustment approvals', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    // Branch-restricted employee cannot access unauthorized branch stock
    await request(server)
      .get(`/api/v1/inventory/stock?branchId=${branchA2Id}`)
      .set('Authorization', `Bearer ${salesToken}`)
      .expect(403);

    // Salesperson cannot approve gold rates (requires products:approve)
    await request(server)
      .patch(`/api/v1/rates/gold/${rateId}/approve`)
      .set('Authorization', `Bearer ${salesToken}`)
      .expect(403);

    // Business Owner approves gold rate
    await request(server)
      .patch(`/api/v1/rates/gold/${rateId}/approve`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // Business Owner records opening stock in branch A1
    await request(server)
      .post('/api/v1/inventory/stock/opening')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', 'open-a1-1')
      .send({
        branchId: branchA1Id,
        productId,
        quantity: 10,
        weightGrams: '300.0000',
      })
      .expect(201);
  });

  it('exposes Phase 5A products, barcodes, rates, and inventory routes in Swagger OpenAPI JSON', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const res = await request(server).get('/api/docs-json').expect(200);
    const body = res.body as { paths: Record<string, unknown> };

    expect(body.paths['/api/v1/products']).toBeDefined();
    expect(body.paths['/api/v1/products/categories']).toBeDefined();
    expect(body.paths['/api/v1/barcodes/lookup/{barcode}']).toBeDefined();
    expect(body.paths['/api/v1/rates/gold']).toBeDefined();
    expect(body.paths['/api/v1/inventory/stock']).toBeDefined();
    expect(body.paths['/api/v1/inventory/transfers']).toBeDefined();
  });
});
