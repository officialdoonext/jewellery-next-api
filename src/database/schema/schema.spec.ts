import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getTableColumns, getTableName } from 'drizzle-orm';
import {
  branches,
  permissions,
  rolePermissions,
  roles,
  subscriptionFeatures,
  subscriptionPayments,
  subscriptionPlans,
  subscriptions,
  tenantMemberships,
  tenantProfiles,
  tenants,
  tenantSettings,
  userBranchAccess,
  users,
} from './index';

describe('Phase 2 PostgreSQL Schema & Migrations', () => {
  const tenantOwnedTables = [
    tenantProfiles,
    tenantSettings,
    branches,
    tenantMemberships,
    userBranchAccess,
    subscriptions,
    subscriptionPayments,
  ];

  const allTables = [
    tenants,
    ...tenantOwnedTables,
    users,
    roles,
    permissions,
    rolePermissions,
    subscriptionPlans,
    subscriptionFeatures,
  ];

  it('includes id, tenant_id, created_at, and updated_at on every tenant-owned table', () => {
    for (const table of tenantOwnedTables) {
      const cols = Object.keys(getTableColumns(table));
      expect(cols).toEqual(expect.arrayContaining(['id', 'tenantId', 'createdAt', 'updatedAt']));
    }
  });

  it('generates RLS enablement, FORCE RLS, composite FKs, and role-scope triggers in migrations', () => {
    const migrationsDir = join(__dirname, '..', 'migrations');
    const migration0 = readFileSync(join(migrationsDir, '0000_cold_siren.sql'), 'utf8');
    const migration1 = readFileSync(join(migrationsDir, '0001_rls_force_and_triggers.sql'), 'utf8');

    for (const table of allTables) {
      const name = getTableName(table);
      expect(migration0).toContain(`ALTER TABLE "${name}" ENABLE ROW LEVEL SECURITY;`);
      expect(migration1).toContain(`ALTER TABLE "${name}" FORCE ROW LEVEL SECURITY;`);
    }

    // Composite foreign keys enforcing same-tenant relationships
    expect(migration0).toContain(
      'CONSTRAINT "fk_uba_tenant_membership" FOREIGN KEY ("tenant_id","membership_id") REFERENCES "public"."tenant_memberships"("tenant_id","id")',
    );
    expect(migration0).toContain(
      'CONSTRAINT "fk_uba_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id")',
    );
    expect(migration0).toContain(
      'CONSTRAINT "fk_subscription_payments_tenant_sub" FOREIGN KEY ("tenant_id","subscription_id") REFERENCES "public"."subscriptions"("tenant_id","id")',
    );

    // Partial unique indexes
    expect(migration0).toContain('uq_subscriptions_one_active_per_tenant');
    expect(migration0).toContain('uq_branches_head_office_per_tenant');

    // Cross-tenant role trigger
    expect(migration1).toContain('enforce_membership_role_tenant');
  });
});
