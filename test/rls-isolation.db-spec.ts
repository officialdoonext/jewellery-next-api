import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as schema from '../src/database/schema';
import {
  branches,
  roles,
  subscriptionPlans,
  subscriptions,
  tenantMemberships,
  tenantProfiles,
  tenants,
  tenantSettings,
  userBranchAccess,
  users,
} from '../src/database/schema';
import { seedFoundationalData } from '../src/database/seeds/foundational.seed';

/**
 * Live PostgreSQL Migration, Composite FK, and Row Level Security (RLS) Integration Suite.
 * Executes against DATABASE_URL (non-superuser gamanext_app with NOBYPASSRLS)
 * after applying Drizzle migrations via DATABASE_MIGRATION_URL.
 */
describe('PostgreSQL Multi-Tenant RLS & Isolation (Live DB)', () => {
  const migrationUrl = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  const appUrl = process.env.DATABASE_URL;

  let adminPool: Pool;
  let appPool: Pool;

  const tenantAId = randomUUID();
  const tenantBId = randomUUID();
  const ownerAId = randomUUID();
  const ownerBId = randomUUID();
  const salespersonAId = randomUUID();
  const branchA1Id = randomUUID();
  const branchA2Id = randomUUID();
  const branchB1Id = randomUUID();

  beforeAll(async () => {
    if (!migrationUrl || !appUrl) {
      throw new Error('DATABASE_MIGRATION_URL and DATABASE_URL are required for test:db');
    }

    adminPool = new Pool({ connectionString: migrationUrl });
    appPool = new Pool({ connectionString: appUrl, max: 1 });

    const adminDb = drizzle(adminPool, { schema });
    await migrate(adminDb, { migrationsFolder: './src/database/migrations' });

    await adminDb.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.is_super_admin', 'true', true)`);
      await seedFoundationalData(tx);

      const [ownerRole] = await tx
        .select()
        .from(roles)
        .where(eq(roles.code, 'BUSINESS_OWNER'))
        .limit(1);
      const [salesRole] = await tx
        .select()
        .from(roles)
        .where(eq(roles.code, 'SALESPERSON'))
        .limit(1);
      const [plan] = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.code, 'GROWTH_MONTHLY'))
        .limit(1);

      if (!ownerRole || !salesRole || !plan) {
        throw new Error('Seeded foundational roles or plans missing');
      }

      await tx.insert(tenants).values([
        {
          id: tenantAId,
          code: `tenant-a-${tenantAId.slice(0, 8)}`,
          legalName: 'Tenant A Jewellers Pvt Ltd',
          tradeName: 'Tenant A Gold',
          status: 'ACTIVE',
        },
        {
          id: tenantBId,
          code: `tenant-b-${tenantBId.slice(0, 8)}`,
          legalName: 'Tenant B Jewellers Pvt Ltd',
          tradeName: 'Tenant B Gold',
          status: 'ACTIVE',
        },
      ]);

      await tx.insert(tenantProfiles).values([
        {
          tenantId: tenantAId,
          email: `owner-a-${tenantAId.slice(0, 8)}@example.com`,
          phone: '9000000001',
          addressLine1: 'MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
        },
        {
          tenantId: tenantBId,
          email: `owner-b-${tenantBId.slice(0, 8)}@example.com`,
          phone: '9000000002',
          addressLine1: 'Zaveri Bazaar',
          city: 'Mumbai',
          state: 'Maharashtra',
          postalCode: '400002',
        },
      ]);

      await tx.insert(tenantSettings).values([{ tenantId: tenantAId }, { tenantId: tenantBId }]);

      await tx.insert(branches).values([
        {
          id: branchA1Id,
          tenantId: tenantAId,
          code: 'HQ',
          name: 'Tenant A Main Branch',
          addressLine1: 'MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
          isHeadOffice: true,
        },
        {
          id: branchA2Id,
          tenantId: tenantAId,
          code: 'IND',
          name: 'Tenant A Indiranagar',
          addressLine1: '100ft Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560038',
          isHeadOffice: false,
        },
        {
          id: branchB1Id,
          tenantId: tenantBId,
          code: 'HQ',
          name: 'Tenant B Main Branch',
          addressLine1: 'Zaveri Bazaar',
          city: 'Mumbai',
          state: 'Maharashtra',
          postalCode: '400002',
          isHeadOffice: true,
        },
      ]);

      await tx.insert(users).values([
        {
          id: ownerAId,
          authProviderId: randomUUID(),
          email: `owner-a-${ownerAId.slice(0, 8)}@example.com`,
          fullName: 'Owner A',
        },
        {
          id: salespersonAId,
          authProviderId: randomUUID(),
          email: `sales-a-${salespersonAId.slice(0, 8)}@example.com`,
          fullName: 'Salesperson A',
        },
        {
          id: ownerBId,
          authProviderId: randomUUID(),
          email: `owner-b-${ownerBId.slice(0, 8)}@example.com`,
          fullName: 'Owner B',
        },
      ]);

      const [membershipSalesA] = await tx
        .insert(tenantMemberships)
        .values([
          {
            tenantId: tenantAId,
            userId: salespersonAId,
            roleId: salesRole.id,
            hasAllBranchAccess: false,
          },
          {
            tenantId: tenantAId,
            userId: ownerAId,
            roleId: ownerRole.id,
            hasAllBranchAccess: true,
          },
          {
            tenantId: tenantBId,
            userId: ownerBId,
            roleId: ownerRole.id,
            hasAllBranchAccess: true,
          },
        ])
        .returning();

      if (!membershipSalesA) {
        throw new Error('Failed to create salesperson A membership');
      }

      await tx.insert(userBranchAccess).values({
        tenantId: tenantAId,
        membershipId: membershipSalesA.id,
        userId: salespersonAId,
        branchId: branchA1Id,
        isDefault: true,
      });

      const now = new Date();
      const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      await tx.insert(subscriptions).values([
        {
          tenantId: tenantAId,
          planId: plan.id,
          status: 'ACTIVE',
          currentPeriodStartsAt: now,
          currentPeriodEndsAt: nextMonth,
        },
        {
          tenantId: tenantBId,
          planId: plan.id,
          status: 'ACTIVE',
          currentPeriodStartsAt: now,
          currentPeriodEndsAt: nextMonth,
        },
      ]);
    });
  });

  afterAll(async () => {
    if (adminPool) {
      await adminPool.end();
    }
    if (appPool) {
      await appPool.end();
    }
  });

  it('fails closed when no tenant context is set on the pooled connection', async () => {
    const appDb = drizzle(appPool, { schema });
    const visibleProfiles = await appDb.select().from(tenantProfiles);
    const visibleBranches = await appDb.select().from(branches);

    expect(visibleProfiles).toHaveLength(0);
    expect(visibleBranches).toHaveLength(0);
  });

  it('isolates Tenant A from Tenant B and prevents pool leakage between consecutive requests', async () => {
    const appDb = drizzle(appPool, { schema });

    // Request 1: Tenant A Owner
    const tenantABranches = await appDb.transaction(async (tx) => {
      await tx.execute(sql`SELECT
        set_config('app.current_tenant_id', ${tenantAId}, true),
        set_config('app.current_user_id', ${ownerAId}, true),
        set_config('app.has_all_branch_access', 'true', true),
        set_config('app.is_super_admin', 'false', true)`);

      return tx.select().from(branches);
    });

    expect(tenantABranches.map((b) => b.id).sort()).toEqual([branchA1Id, branchA2Id].sort());

    // Request 2 on same single-connection pool without context: must still return 0 rows
    const afterCommitProfiles = await appDb.select().from(tenantProfiles);
    expect(afterCommitProfiles).toHaveLength(0);

    // Request 3: Tenant B trying to read Tenant A profile by ID
    const crossTenantAttempt = await appDb.transaction(async (tx) => {
      await tx.execute(sql`SELECT
        set_config('app.current_tenant_id', ${tenantBId}, true),
        set_config('app.current_user_id', ${ownerBId}, true),
        set_config('app.has_all_branch_access', 'true', true),
        set_config('app.is_super_admin', 'false', true)`);

      return tx.select().from(tenantProfiles).where(eq(tenantProfiles.tenantId, tenantAId));
    });

    expect(crossTenantAttempt).toHaveLength(0);
  });

  it('enforces branch-level RLS for restricted employees inside the same tenant', async () => {
    const appDb = drizzle(appPool, { schema });

    const visibleToSalesperson = await appDb.transaction(async (tx) => {
      await tx.execute(sql`SELECT
        set_config('app.current_tenant_id', ${tenantAId}, true),
        set_config('app.current_user_id', ${salespersonAId}, true),
        set_config('app.has_all_branch_access', 'false', true),
        set_config('app.is_super_admin', 'false', true)`);

      return tx.select().from(branches);
    });

    expect(visibleToSalesperson.map((b) => b.id)).toEqual([branchA1Id]);
  });

  it('rejects cross-tenant branch assignment via composite foreign key fk_uba_tenant_branch', async () => {
    const appDb = drizzle(appPool, { schema });

    await expect(
      appDb.transaction(async (tx) => {
        await tx.execute(sql`SELECT
          set_config('app.current_tenant_id', ${tenantAId}, true),
          set_config('app.current_user_id', ${ownerAId}, true),
          set_config('app.has_all_branch_access', 'true', true),
          set_config('app.is_super_admin', 'false', true)`);

        const [membership] = await tx
          .select()
          .from(tenantMemberships)
          .where(eq(tenantMemberships.userId, ownerAId))
          .limit(1);

        await tx.insert(userBranchAccess).values({
          tenantId: tenantAId,
          membershipId: membership!.id,
          userId: ownerAId,
          branchId: branchB1Id,
        });
      }),
    ).rejects.toThrow();
  });
});
