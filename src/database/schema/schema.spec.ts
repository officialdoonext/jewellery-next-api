import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getTableColumns, getTableName } from 'drizzle-orm';
import {
  auditLogs,
  billingWebhookEvents,
  branches,
  branchInventory,
  customerAddresses,
  customerDocuments,
  customerGroups,
  customers,
  employeeInvitations,
  exchanges,
  goldRates,
  inventoryMovements,
  invoiceItems,
  invoicePayments,
  invoices,
  invoiceSequences,
  loginHistory,
  metalTypes,
  orderItems,
  orders,
  paymentTransactions,
  permissions,
  platformAdmins,
  platformUsageSnapshots,
  productBarcodes,
  productCategories,
  productImages,
  products,
  productVariants,
  purityMasters,
  quotationItems,
  quotations,
  refunds,
  rolePermissions,
  roles,
  salesReturnItems,
  salesReturns,
  silverRates,
  stockAdjustments,
  stockAudits,
  stockTransferItems,
  stockTransfers,
  subscriptionFeatures,
  subscriptionInvoices,
  subscriptionPayments,
  subscriptionPlans,
  subscriptions,
  supportAccessGrants,
  supportTicketMessages,
  supportTickets,
  tenantMemberships,
  tenantProfiles,
  tenants,
  tenantSettings,
  userBranchAccess,
  userSessions,
  users,
  warehouses,
} from './index';

describe('Phase 2 PostgreSQL Schema & Migrations', () => {
  const tenantOwnedTables = [
    tenantProfiles,
    tenantSettings,
    branches,
    tenantMemberships,
    userBranchAccess,
    subscriptions,
    subscriptionInvoices,
    subscriptionPayments,
    employeeInvitations,
    metalTypes,
    purityMasters,
    productCategories,
    products,
    productVariants,
    productImages,
    productBarcodes,
    goldRates,
    silverRates,
    warehouses,
    branchInventory,
    inventoryMovements,
    stockTransfers,
    stockTransferItems,
    stockAdjustments,
    stockAudits,
    customerGroups,
    customers,
    customerAddresses,
    customerDocuments,
    invoiceSequences,
    quotations,
    quotationItems,
    orders,
    orderItems,
    invoices,
    invoiceItems,
    invoicePayments,
    paymentTransactions,
    salesReturns,
    salesReturnItems,
    exchanges,
    refunds,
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
    billingWebhookEvents,
    userSessions,
    loginHistory,
    auditLogs,
    platformAdmins,
    platformUsageSnapshots,
    supportTickets,
    supportTicketMessages,
    supportAccessGrants,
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
    const migration2 = readFileSync(join(migrationsDir, '0002_silly_starbolt.sql'), 'utf8');
    const migration3 = readFileSync(
      join(migrationsDir, '0003_phase3_rls_force_and_triggers.sql'),
      'utf8',
    );
    const migration5 = readFileSync(join(migrationsDir, '0005_aspiring_penance.sql'), 'utf8');
    const migration6 = readFileSync(
      join(migrationsDir, '0006_phase4_rls_force_and_immutability.sql'),
      'utf8',
    );
    const migration7 = readFileSync(join(migrationsDir, '0007_premium_prima.sql'), 'utf8');
    const migration8 = readFileSync(
      join(migrationsDir, '0008_phase5a_rls_force_and_immutability.sql'),
      'utf8',
    );
    const migration9 = readFileSync(join(migrationsDir, '0009_workable_deadpool.sql'), 'utf8');
    const migration10 = readFileSync(
      join(migrationsDir, '0010_phase5b_rls_force_and_immutability.sql'),
      'utf8',
    );
    const allEnableSql = `${migration0}\n${migration2}\n${migration5}\n${migration7}\n${migration9}`;
    const allForceSql = `${migration1}\n${migration3}\n${migration6}\n${migration8}\n${migration10}`;

    for (const table of allTables) {
      const name = getTableName(table);
      expect(allEnableSql).toContain(`ALTER TABLE "${name}" ENABLE ROW LEVEL SECURITY;`);
      expect(allForceSql).toContain(`ALTER TABLE "${name}" FORCE ROW LEVEL SECURITY;`);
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
    expect(migration2).toContain('uq_employee_invitations_pending_email');

    // Cross-tenant role triggers, barcode index & immutability
    expect(migration1).toContain('enforce_membership_role_tenant');
    expect(migration3).toContain('trg_employee_invitations_role_scope');
    expect(migration6).toContain('trg_audit_logs_immutable');
    expect(migration6).toContain('trg_platform_admins_role_scope');
    expect(migration7).toContain('uq_product_barcodes_tenant_barcode');
    expect(migration8).toContain('trg_inventory_movements_immutable');
    expect(migration9).toContain('uq_invoice_sequences_scope');
    expect(migration10).toContain('trg_payment_transactions_immutable');
    expect(migration10).toContain('trg_invoices_prevent_delete');
    expect(migration10).toContain('trg_invoices_prevent_confirmed_tamper');
  });
});
