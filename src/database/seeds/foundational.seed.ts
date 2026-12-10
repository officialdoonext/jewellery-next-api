import { eq } from 'drizzle-orm';
import type { DrizzleTransaction } from '../drizzle.types';
import { permissions, rolePermissions, roles } from '../schema/rbac.schema';
import { subscriptionFeatures, subscriptionPlans } from '../schema/subscriptions.schema';

export const SYSTEM_ROLE_DEFINITIONS = [
  {
    code: 'SUPER_ADMIN',
    name: 'Super Admin',
    scope: 'PLATFORM',
    isTenantWideDefault: false,
    description: 'Platform-wide administrator managing tenants, plans, and security.',
  },
  {
    code: 'BUSINESS_OWNER',
    name: 'Business Owner',
    scope: 'TENANT',
    isTenantWideDefault: true,
    description: 'Full control across all branches and financials of the jewellery business.',
  },
  {
    code: 'GENERAL_MANAGER',
    name: 'General Manager',
    scope: 'TENANT',
    isTenantWideDefault: true,
    description: 'Multi-branch operational oversight and approvals.',
  },
  {
    code: 'BRANCH_MANAGER',
    name: 'Branch Manager',
    scope: 'TENANT',
    isTenantWideDefault: false,
    description: 'Manages assigned branch operations, staff, stock, and approvals.',
  },
  {
    code: 'ACCOUNTANT',
    name: 'Accountant',
    scope: 'TENANT',
    isTenantWideDefault: false,
    description: 'Manages ledgers, journal entries, expenses, reconciliation, and reports.',
  },
  {
    code: 'SALESPERSON',
    name: 'Salesperson',
    scope: 'TENANT',
    isTenantWideDefault: false,
    description: 'Creates quotations, orders, invoices, exchanges, and customer records.',
  },
  {
    code: 'LOAN_OFFICER',
    name: 'Loan Officer',
    scope: 'TENANT',
    isTenantWideDefault: false,
    description: 'Originates gold loans, processes repayments, renewals, and closures.',
  },
  {
    code: 'GOLD_APPRAISER',
    name: 'Gold Appraiser',
    scope: 'TENANT',
    isTenantWideDefault: false,
    description: 'Appraises pledged gold purity, weight, and valuation.',
  },
  {
    code: 'SCHEME_MANAGER',
    name: 'Scheme Manager',
    scope: 'TENANT',
    isTenantWideDefault: false,
    description: 'Manages jewellery savings schemes, enrollments, and payouts.',
  },
  {
    code: 'CASHIER',
    name: 'Cashier',
    scope: 'TENANT',
    isTenantWideDefault: false,
    description: 'Handles cash book, invoice receipts, and installment collections.',
  },
  {
    code: 'INVENTORY_MANAGER',
    name: 'Inventory Manager',
    scope: 'TENANT',
    isTenantWideDefault: false,
    description: 'Manages products, barcodes, branch stock, transfers, and audits.',
  },
] as const;

export const ERP_MODULES = [
  'tenants',
  'branches',
  'users',
  'roles',
  'subscriptions',
  'sales',
  'products',
  'inventory',
  'customers',
  'gold_loans',
  'schemes',
  'accounting',
  'reports',
  'audit_logs',
  'platform_dashboard',
  'platform_tenants',
  'platform_plans',
  'platform_billing',
  'platform_usage',
  'platform_support',
  'platform_users',
  'platform_security',
] as const;

export const PERMISSION_ACTIONS = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'cancel',
  'export',
  'print',
] as const;

type ErpModule = (typeof ERP_MODULES)[number];
type PermAction = (typeof PERMISSION_ACTIONS)[number];

const ROLE_PERMISSION_MATRIX: Record<string, string[]> = {
  BUSINESS_OWNER: ERP_MODULES.filter((mod) => !mod.startsWith('platform_')).flatMap((mod) =>
    PERMISSION_ACTIONS.map((act) => `${mod}:${act}`),
  ),
  GENERAL_MANAGER: [
    'branches:view',
    'branches:create',
    'branches:edit',
    'users:view',
    'users:create',
    'users:edit',
    'roles:view',
    'sales:view',
    'sales:create',
    'sales:edit',
    'sales:approve',
    'sales:cancel',
    'sales:export',
    'sales:print',
    'products:view',
    'products:create',
    'products:edit',
    'inventory:view',
    'inventory:create',
    'inventory:edit',
    'inventory:approve',
    'customers:view',
    'customers:create',
    'customers:edit',
    'gold_loans:view',
    'gold_loans:approve',
    'gold_loans:export',
    'schemes:view',
    'schemes:approve',
    'accounting:view',
    'reports:view',
    'reports:export',
    'audit_logs:view',
  ],
  BRANCH_MANAGER: [
    'branches:view',
    'users:view',
    'sales:view',
    'sales:create',
    'sales:edit',
    'sales:approve',
    'sales:cancel',
    'sales:print',
    'products:view',
    'inventory:view',
    'inventory:create',
    'inventory:approve',
    'customers:view',
    'customers:create',
    'customers:edit',
    'gold_loans:view',
    'gold_loans:approve',
    'schemes:view',
    'schemes:approve',
    'accounting:view',
    'reports:view',
  ],
  ACCOUNTANT: [
    'accounting:view',
    'accounting:create',
    'accounting:edit',
    'accounting:approve',
    'accounting:export',
    'accounting:print',
    'sales:view',
    'sales:export',
    'gold_loans:view',
    'schemes:view',
    'reports:view',
    'reports:export',
    'reports:print',
  ],
  SALESPERSON: [
    'products:view',
    'inventory:view',
    'customers:view',
    'customers:create',
    'customers:edit',
    'sales:view',
    'sales:create',
    'sales:edit',
    'sales:print',
  ],
  LOAN_OFFICER: [
    'customers:view',
    'customers:create',
    'customers:edit',
    'gold_loans:view',
    'gold_loans:create',
    'gold_loans:edit',
    'gold_loans:print',
  ],
  GOLD_APPRAISER: ['customers:view', 'gold_loans:view', 'gold_loans:create', 'gold_loans:edit'],
  SCHEME_MANAGER: [
    'customers:view',
    'customers:create',
    'schemes:view',
    'schemes:create',
    'schemes:edit',
    'schemes:print',
    'reports:view',
  ],
  CASHIER: [
    'sales:view',
    'sales:create',
    'sales:print',
    'gold_loans:view',
    'gold_loans:print',
    'schemes:view',
    'schemes:print',
    'accounting:view',
    'accounting:create',
  ],
  INVENTORY_MANAGER: [
    'products:view',
    'products:create',
    'products:edit',
    'products:print',
    'inventory:view',
    'inventory:create',
    'inventory:edit',
    'inventory:export',
    'reports:view',
  ],
};

export const DEFAULT_SUBSCRIPTION_PLANS = [
  {
    code: 'STARTER_MONTHLY',
    name: 'Starter Jewellery',
    description: 'Single-branch retail POS, barcode inventory, and GST billing.',
    billingCycle: 'MONTHLY' as const,
    priceAmount: '2499.0000',
    monthlyPriceAmount: '2499.0000',
    annualPriceAmount: '24990.0000',
    currencyCode: 'INR',
    trialDays: 14,
    maxBranches: 1,
    maxUsers: 5,
    maxProducts: 25000,
    maxStorageMb: 5120,
    apiRateLimitPerMin: 120,
    monthlyApiQuota: 250000,
    allowedModules: [
      'sales',
      'products',
      'inventory',
      'customers',
      'schemes',
      'accounting',
      'reports',
    ],
    features: {
      gold_loans: false,
      schemes: true,
      accounting: true,
      multi_branch_transfers: false,
      whatsapp_notifications: true,
      custom_roles: false,
    },
  },
  {
    code: 'GROWTH_MONTHLY',
    name: 'Growth Multi-Branch',
    description: 'Multi-branch retail, gold loans, schemes, and full accounting.',
    billingCycle: 'MONTHLY' as const,
    priceAmount: '5999.0000',
    monthlyPriceAmount: '5999.0000',
    annualPriceAmount: '59990.0000',
    currencyCode: 'INR',
    trialDays: 14,
    maxBranches: 5,
    maxUsers: 30,
    maxProducts: 250000,
    maxStorageMb: 25600,
    apiRateLimitPerMin: 300,
    monthlyApiQuota: 1500000,
    allowedModules: [
      'sales',
      'products',
      'inventory',
      'customers',
      'gold_loans',
      'schemes',
      'accounting',
      'reports',
    ],
    features: {
      gold_loans: true,
      schemes: true,
      accounting: true,
      multi_branch_transfers: true,
      whatsapp_notifications: true,
      custom_roles: true,
    },
  },
  {
    code: 'ENTERPRISE_MONTHLY',
    name: 'Enterprise Bullion & Chain',
    description: 'High-volume jewellery chains with millions of barcodes and priority queues.',
    billingCycle: 'MONTHLY' as const,
    priceAmount: '14999.0000',
    monthlyPriceAmount: '14999.0000',
    annualPriceAmount: '149990.0000',
    currencyCode: 'INR',
    trialDays: 30,
    maxBranches: 50,
    maxUsers: 500,
    maxProducts: 5000000,
    maxStorageMb: 102400,
    apiRateLimitPerMin: 1000,
    monthlyApiQuota: 10000000,
    allowedModules: [
      'sales',
      'products',
      'inventory',
      'customers',
      'gold_loans',
      'schemes',
      'accounting',
      'reports',
    ],
    features: {
      gold_loans: true,
      schemes: true,
      accounting: true,
      multi_branch_transfers: true,
      whatsapp_notifications: true,
      custom_roles: true,
    },
  },
] as const;

export async function seedFoundationalData(tx: DrizzleTransaction): Promise<void> {
  // 1. Seed permissions
  const permissionRecords: Array<{
    module: ErpModule;
    action: PermAction;
    code: string;
    description: string;
  }> = [];

  for (const mod of ERP_MODULES) {
    for (const act of PERMISSION_ACTIONS) {
      permissionRecords.push({
        module: mod,
        action: act,
        code: `${mod}:${act}`,
        description: `Permission to ${act} ${mod.replace('_', ' ')}`,
      });
    }
  }

  await tx.insert(permissions).values(permissionRecords).onConflictDoNothing({
    target: permissions.code,
  });

  const allPermissions = await tx.select().from(permissions);
  const permissionIdByCode = new Map(allPermissions.map((p) => [p.code, p.id]));

  // 2. Seed system roles (tenantId IS NULL)
  for (const roleDef of SYSTEM_ROLE_DEFINITIONS) {
    const existing = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.code, roleDef.code))
      .limit(1);

    let roleId: string;
    if (existing[0]) {
      roleId = existing[0].id;
    } else {
      const [inserted] = await tx
        .insert(roles)
        .values({
          tenantId: null,
          scope: roleDef.scope,
          code: roleDef.code,
          name: roleDef.name,
          description: roleDef.description,
          isSystem: true,
          isTenantWideDefault: roleDef.isTenantWideDefault,
        })
        .returning({ id: roles.id });
      if (!inserted) {
        throw new Error(`Failed to insert system role ${roleDef.code}`);
      }
      roleId = inserted.id;
    }

    const permCodes =
      roleDef.code === 'SUPER_ADMIN'
        ? Array.from(permissionIdByCode.keys())
        : (ROLE_PERMISSION_MATRIX[roleDef.code] ?? []);

    const mappings = permCodes
      .map((code) => {
        const permissionId = permissionIdByCode.get(code);
        return permissionId ? { roleId, permissionId, tenantId: null } : null;
      })
      .filter(
        (item): item is { roleId: string; permissionId: string; tenantId: null } => item !== null,
      );

    if (mappings.length > 0) {
      await tx
        .insert(rolePermissions)
        .values(mappings)
        .onConflictDoNothing({
          target: [rolePermissions.roleId, rolePermissions.permissionId],
        });
    }
  }

  // 3. Seed subscription plans & features
  for (const planDef of DEFAULT_SUBSCRIPTION_PLANS) {
    await tx
      .insert(subscriptionPlans)
      .values({
        code: planDef.code,
        name: planDef.name,
        description: planDef.description,
        billingCycle: planDef.billingCycle,
        priceAmount: planDef.priceAmount,
        monthlyPriceAmount: planDef.monthlyPriceAmount,
        annualPriceAmount: planDef.annualPriceAmount,
        currencyCode: planDef.currencyCode,
        trialDays: planDef.trialDays,
        maxBranches: planDef.maxBranches,
        maxUsers: planDef.maxUsers,
        maxProducts: planDef.maxProducts,
        maxStorageMb: planDef.maxStorageMb,
        apiRateLimitPerMin: planDef.apiRateLimitPerMin,
        monthlyApiQuota: planDef.monthlyApiQuota,
        allowedModules: [...planDef.allowedModules],
        isActive: true,
        isPublic: true,
      })
      .onConflictDoNothing({ target: subscriptionPlans.code });

    const [plan] = await tx
      .select({ id: subscriptionPlans.id })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.code, planDef.code))
      .limit(1);

    if (!plan) {
      throw new Error(`Failed to resolve seeded subscription plan ${planDef.code}`);
    }

    const featureRows = Object.entries(planDef.features).map(([featureKey, isEnabled]) => ({
      planId: plan.id,
      featureKey,
      isEnabled,
      metadata: {},
    }));

    await tx
      .insert(subscriptionFeatures)
      .values(featureRows)
      .onConflictDoNothing({
        target: [subscriptionFeatures.planId, subscriptionFeatures.featureKey],
      });
  }
}
