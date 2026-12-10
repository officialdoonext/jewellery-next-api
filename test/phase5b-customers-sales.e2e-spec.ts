import { createHmac, randomUUID } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import { ForbiddenException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getTableName, type Table } from 'drizzle-orm';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuditLogsService } from '../src/audit-logs/audit-logs.service';
import { AuthRepository } from '../src/auth/auth.repository';
import { CustomersRepository } from '../src/customers/repositories/customers.repository';
import { DatabaseService } from '../src/database/database.service';
import { TenantContextRepository } from '../src/database/tenant-context.repository';
import { InventoryRepository } from '../src/inventory/repositories/inventory.repository';
import { StockService } from '../src/inventory/services/stock.service';
import { configureApp } from '../src/main';
import { QUEUE_NAMES } from '../src/queue/queue.constants';
import { RedisService } from '../src/redis/redis.service';
import { SalesRepository } from '../src/sales/repositories/sales.repository';
import { STORAGE_PORT } from '../src/storage/storage.port';

function signTestJwt(payload: Record<string, unknown>): string {
  const secret =
    process.env.SUPABASE_JWT_SECRET || 'test-jwt-secret-with-at-least-32-characters-long';
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

describe('Phase 5B Customers, Sales, Billing, Payments, Returns & Exchanges (e2e)', () => {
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
  const customerAId = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
  const productId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
  const invoiceItemAId = 'ffffffff-ffff-4fff-8fff-fffffffffff1';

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

  const invoiceStore = new Map<string, Record<string, unknown>>();
  const returnStore = new Map<string, Record<string, unknown>>();
  let seqCounter = 0;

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
          'customers:view',
          'customers:create',
          'customers:edit',
          'sales:view',
          'sales:create',
          'sales:edit',
          'sales:approve',
          'sales:cancel',
          'sales:print',
          'inventory:approve',
        ]);
      }
      return Promise.resolve([
        'customers:view',
        'customers:create',
        'sales:view',
        'sales:create',
        'sales:print',
      ]);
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

  const mockStockService = {
    applyMovementInTx: jest.fn().mockResolvedValue({ movement: { id: randomUUID() } }),
  };

  const mockTx = {
    select: jest.fn().mockImplementation(() => ({
      from: jest.fn().mockImplementation((table: Table) => {
        const tableName = getTableName(table);
        const resolveRows = () => {
          if (tableName === 'branches') {
            return [{ invoicePrefix: 'AURA' }];
          }
          if (tableName === 'tenant_settings') {
            return [{ fiscalYearStartMonth: 4 }];
          }
          if (tableName === 'invoices') {
            const first = Array.from(invoiceStore.values())[0];
            return first ? [first] : [];
          }
          if (tableName === 'invoice_items') {
            return [
              {
                id: invoiceItemAId,
                productId,
                variantId: null,
                itemName: '22K Temple Necklace',
                quantity: 1,
                returnedQuantity: 0,
                grossWeight: '10.0000',
                returnedWeight: '0.0000',
              },
            ];
          }
          if (tableName === 'sales_returns') {
            const first = Array.from(returnStore.values())[0];
            return first ? [first] : [];
          }
          return [];
        };

        return {
          where: jest.fn().mockImplementation(() => ({
            limit: jest.fn().mockImplementation(() => Promise.resolve(resolveRows())),
            for: jest.fn().mockImplementation(() => {
              const rows = resolveRows();
              return Object.assign(Promise.resolve(rows), {
                limit: jest.fn().mockImplementation(() => Promise.resolve(rows)),
              });
            }),
          })),
        };
      }),
    })),
    insert: jest.fn().mockImplementation(() => ({
      values: jest.fn().mockImplementation((vals: unknown) => {
        if (Array.isArray(vals)) {
          return {
            returning: jest
              .fn()
              .mockResolvedValue(
                vals.map((v: Record<string, unknown>) => ({ id: invoiceItemAId, ...v })),
              ),
          };
        }
        const rec = vals as Record<string, unknown>;
        if ('currentNumber' in rec) {
          return {
            onConflictDoUpdate: jest.fn().mockReturnValue({
              returning: jest.fn().mockImplementation(() => {
                seqCounter += 1;
                return Promise.resolve([{ currentNumber: seqCounter, prefix: rec.prefix }]);
              }),
            }),
          };
        }
        const id =
          'invoiceNumber' in rec
            ? randomUUID()
            : 'returnNumber' in rec
              ? randomUUID()
              : randomUUID();
        const stored = { id, ...rec };
        if ('invoiceNumber' in rec) {
          invoiceStore.set(id, stored);
        }
        if ('returnNumber' in rec) {
          returnStore.set(id, stored);
        }
        return {
          returning: jest.fn().mockResolvedValue([stored]),
        };
      }),
    })),
    update: jest.fn().mockImplementation(() => ({
      set: jest.fn().mockImplementation((vals: Record<string, unknown>) => ({
        where: jest.fn().mockImplementation(() => ({
          returning: jest
            .fn()
            .mockResolvedValue([{ id: Array.from(returnStore.keys())[0] ?? 'updated-1', ...vals }]),
        })),
      })),
    })),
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

  const mockCustomersRepo = {
    listGroups: jest.fn().mockResolvedValue([]),
    listCustomers: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    findCustomerById: jest.fn((tenantId: string, _u: string, customerId: string) =>
      tenantId === tenantAId && customerId === customerAId
        ? Promise.resolve({ id: customerAId, fullName: 'Asha Devi', addresses: [], documents: [] })
        : Promise.resolve(null),
    ),
    listDocuments: jest.fn().mockResolvedValue([]),
    getCustomerLedgerData: jest.fn().mockResolvedValue(null),
  };

  const mockSalesRepo = {
    findCustomerByIdInTx: jest.fn().mockResolvedValue({ id: customerAId, status: 'ACTIVE' }),
    resolveBillingLinesInTx: jest.fn().mockResolvedValue([
      {
        productId,
        variantId: null,
        barcodeId: null,
        barcode: 'GNX-RING-01',
        itemName: '22K Temple Necklace',
        productCode: 'NCK01',
        hsnCode: '7113',
        purityCode: '22K',
        pricingMethod: 'WEIGHT_BASED',
        grossWeight: '10.0000',
        stoneWeight: '0.0000',
        metalRatePerGram: '7500.0000',
        wastageType: 'PERCENTAGE',
        wastageValue: '0.0000',
        makingChargeType: 'FIXED',
        makingChargeInput: '0.0000',
        stoneValue: '0.0000',
        discountAmount: '0.0000',
        gstRate: '3.0000',
        quantity: 1,
      },
    ]),
    findInvoiceDetails: jest.fn((tenantId: string, _u: string, _all: boolean, id: string) => {
      const inv = invoiceStore.get(id);
      if (!inv || inv.tenantId !== tenantId) {
        return Promise.resolve(null);
      }
      return Promise.resolve({ ...inv, items: [], payments: [] });
    }),
    listInvoices: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    listOrders: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    findOrderDetails: jest.fn().mockResolvedValue(null),
    findQuotationDetails: jest.fn().mockResolvedValue(null),
    listQuotations: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    findPaymentReceipt: jest.fn().mockResolvedValue(null),
    findReturnDetails: jest.fn().mockResolvedValue(null),
    listReturns: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    listExchanges: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    listRefunds: jest.fn().mockResolvedValue({ items: [], total: 0 }),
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
      .overrideProvider(CustomersRepository)
      .useValue(mockCustomersRepo)
      .overrideProvider(SalesRepository)
      .useValue(mockSalesRepo)
      .overrideProvider(StockService)
      .useValue(mockStockService)
      .overrideProvider(InventoryRepository)
      .useValue({
        findMovementByIdempotencyKey: jest.fn().mockResolvedValue(null),
        lockOrCreateInventoryRow: jest.fn().mockResolvedValue({
          id: 'inv-row-1',
          quantityOnHand: 10,
          quantityReserved: 0,
          weightOnHand: '100.0000',
          weightReserved: '0.0000',
        }),
      })
      .overrideProvider(STORAGE_PORT)
      .useValue({
        uploadObject: jest.fn().mockResolvedValue({ key: 'mock-key' }),
        createSignedReadUrl: jest.fn().mockResolvedValue('https://signed.example.test/doc'),
        deleteObject: jest.fn().mockResolvedValue(undefined),
      });

    for (const queueName of Object.values(QUEUE_NAMES)) {
      builder.overrideProvider(getQueueToken(queueName)).useValue({
        add: jest.fn().mockResolvedValue({ id: 'job-1' }),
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

  it('registers customer, masks KYC reference, and enforces cross-tenant customer isolation', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    const custRes = await request(server)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        branchId: branchA1Id,
        fullName: 'Asha Devi',
        mobileNumber: '+919876543210',
        kycReference: 'ABCDE1234F',
      })
      .expect(201);

    expect((custRes.body as { data: { kycReference: string } }).data.kycReference).toBe(
      '******234F',
    );

    // Tenant B cannot view Tenant A's customer profile (returns 404)
    await request(server)
      .get(`/api/v1/customers/${customerAId}`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .expect(404);
  });

  it('creates confirmed invoice with GST + stock deduction, rejects unauthorized discount & cross-branch sales', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    // Branch-restricted salesperson rejected on unauthorized branch
    await request(server)
      .post('/api/v1/sales/invoices')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({
        branchId: branchA2Id,
        customerId: customerAId,
        invoiceDate: '2026-12-10',
        items: [{ productId, quantity: 1 }],
      })
      .expect(403);

    // Salesperson blocked from >5% discount without sales:approve
    await request(server)
      .post('/api/v1/sales/invoices')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({
        branchId: branchA1Id,
        customerId: customerAId,
        invoiceDate: '2026-12-10',
        discountAmount: '10000.0000',
        items: [{ productId, quantity: 1 }],
      })
      .expect(403);

    // Owner confirms invoice cleanly: 10g * 7500 = 75000 + 3% GST (2250) = 77250.0000
    const invRes = await request(server)
      .post('/api/v1/sales/invoices')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', 'e2e-inv-1')
      .send({
        branchId: branchA1Id,
        customerId: customerAId,
        invoiceDate: '2026-12-10',
        items: [{ productId, quantity: 1 }],
      })
      .expect(201);

    const invData = (
      invRes.body as { data: { id: string; grandTotal: string; invoiceNumber: string } }
    ).data;
    expect(invData.grandTotal).toBe('77250.0000');
    expect(invData.invoiceNumber).toContain('AURA/2026-27/');
    expect(mockStockService.applyMovementInTx).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({ movementType: 'OUTWARD', quantity: 1 }),
      expect.anything(),
    );

    // Tenant B cannot view Tenant A's invoice (404)
    await request(server)
      .get(`/api/v1/sales/invoices/${invData.id}`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .expect(404);
  });

  it('requires inspection before return restock and exposes Phase 5B routes in Swagger JSON', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const confirmedInvoiceId = Array.from(invoiceStore.keys())[0]!;

    // Initiate return -> PENDING_INSPECTION & restocked: false
    const retRes = await request(server)
      .post('/api/v1/sales/returns')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        branchId: branchA1Id,
        originalInvoiceId: confirmedInvoiceId,
        returnDate: '2026-12-10',
        reason: 'Customer exchange for heavier necklace',
        items: [
          {
            originalInvoiceItemId: invoiceItemAId,
            quantity: 1,
            returnedGrossWeight: '10.0000',
            returnedNetWeight: '10.0000',
            returnValuation: '75000.0000',
          },
        ],
      })
      .expect(201);

    const retData = (retRes.body as { data: { id: string; status: string; restocked: boolean } })
      .data;
    expect(retData.status).toBe('PENDING_INSPECTION');
    expect(retData.restocked).toBe(false);

    // Swagger OpenAPI docs verification
    const docsRes = await request(server).get('/api/docs-json').expect(200);
    const docsBody = docsRes.body as { paths: Record<string, unknown> };

    expect(docsBody.paths['/api/v1/customers']).toBeDefined();
    expect(docsBody.paths['/api/v1/customers/{id}/ledger']).toBeDefined();
    expect(docsBody.paths['/api/v1/sales/invoices']).toBeDefined();
    expect(docsBody.paths['/api/v1/sales/payments']).toBeDefined();
    expect(docsBody.paths['/api/v1/sales/refunds']).toBeDefined();
    expect(docsBody.paths['/api/v1/sales/orders']).toBeDefined();
    expect(docsBody.paths['/api/v1/sales/quotations']).toBeDefined();
    expect(docsBody.paths['/api/v1/sales/returns']).toBeDefined();
    expect(docsBody.paths['/api/v1/sales/exchanges']).toBeDefined();
  });
});
