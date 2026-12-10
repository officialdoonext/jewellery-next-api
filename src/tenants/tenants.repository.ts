import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import type { DrizzleTransaction } from '../database/drizzle.types';
import { branches } from '../database/schema/branches.schema';
import { roles, tenantMemberships } from '../database/schema/rbac.schema';
import { tenantProfiles, tenants, tenantSettings } from '../database/schema/tenants.schema';

@Injectable()
export class TenantsRepository {
  constructor(private readonly database: DatabaseService) {}

  async findSystemRoleByCode(tx: DrizzleTransaction, code: string) {
    const [role] = await tx
      .select()
      .from(roles)
      .where(and(eq(roles.code, code), eq(roles.isSystem, true)))
      .limit(1);
    return role ?? null;
  }

  async createTenantBundle(
    tx: DrizzleTransaction,
    input: {
      tenantId: string;
      code: string;
      legalName: string;
      tradeName: string;
      businessType: string;
      ownerName: string;
      timezone: string;
      currencyCode: string;
      status: 'TRIAL' | 'ACTIVE';
      ownerUserId: string;
      ownerRoleId: string;
      profile: {
        email: string;
        phone: string;
        gstin?: string;
        pan?: string;
        addressLine1: string;
        addressLine2?: string;
        city: string;
        state: string;
        postalCode: string;
        country: string;
        logoKey?: string;
      };
      settings: {
        fiscalYearStartMonth: number;
        invoicePrefix: string;
        defaultGstRate: string;
      };
      firstBranch: {
        code: string;
        name: string;
        branchType: 'MAIN' | 'RETAIL' | 'LOAN_CENTER' | 'WAREHOUSE';
        phone?: string;
        email?: string;
        gstin?: string;
        addressLine1: string;
        addressLine2?: string;
        city: string;
        state: string;
        postalCode: string;
        country: string;
        timezone: string;
        openingDate?: string;
        invoicePrefix: string;
        isWarehouse: boolean;
        warehouseConfig: Record<string, unknown>;
        isActive: boolean;
      };
    },
  ) {
    const now = new Date();

    const [tenant] = await tx
      .insert(tenants)
      .values({
        id: input.tenantId,
        code: input.code,
        legalName: input.legalName,
        tradeName: input.tradeName,
        businessType: input.businessType,
        ownerName: input.ownerName,
        status: input.status,
        timezone: input.timezone,
        currencyCode: input.currencyCode,
        onboardingCompletedAt: now,
      })
      .returning();

    const [profile] = await tx
      .insert(tenantProfiles)
      .values({
        tenantId: input.tenantId,
        email: input.profile.email,
        phone: input.profile.phone,
        gstin: input.profile.gstin ?? null,
        pan: input.profile.pan ?? null,
        addressLine1: input.profile.addressLine1,
        addressLine2: input.profile.addressLine2 ?? null,
        city: input.profile.city,
        state: input.profile.state,
        postalCode: input.profile.postalCode,
        country: input.profile.country,
        logoKey: input.profile.logoKey ?? null,
      })
      .returning();

    const [settings] = await tx
      .insert(tenantSettings)
      .values({
        tenantId: input.tenantId,
        fiscalYearStartMonth: input.settings.fiscalYearStartMonth,
        invoicePrefix: input.settings.invoicePrefix,
        defaultGstRate: input.settings.defaultGstRate,
      })
      .returning();

    const [membership] = await tx
      .insert(tenantMemberships)
      .values({
        tenantId: input.tenantId,
        userId: input.ownerUserId,
        roleId: input.ownerRoleId,
        status: 'ACTIVE',
        hasAllBranchAccess: true,
        joinedAt: now,
      })
      .returning();

    const [branch] = await tx
      .insert(branches)
      .values({
        tenantId: input.tenantId,
        code: input.firstBranch.code,
        name: input.firstBranch.name,
        branchType: input.firstBranch.branchType,
        phone: input.firstBranch.phone ?? null,
        email: input.firstBranch.email ?? null,
        gstin: input.firstBranch.gstin ?? null,
        addressLine1: input.firstBranch.addressLine1,
        addressLine2: input.firstBranch.addressLine2 ?? null,
        city: input.firstBranch.city,
        state: input.firstBranch.state,
        postalCode: input.firstBranch.postalCode,
        country: input.firstBranch.country,
        timezone: input.firstBranch.timezone,
        managerUserId: input.ownerUserId,
        openingDate: input.firstBranch.openingDate ?? null,
        invoicePrefix: input.firstBranch.invoicePrefix,
        isHeadOffice: true,
        isWarehouse: input.firstBranch.isWarehouse,
        warehouseConfig: input.firstBranch.warehouseConfig,
        isActive: input.firstBranch.isActive,
      })
      .returning();

    return {
      tenant: tenant!,
      profile: profile!,
      settings: settings!,
      membership: membership!,
      branch: branch!,
    };
  }

  async findCurrentTenantDetails(tenantId: string, userId: string, hasAllBranchAccess: boolean) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant) {
        return null;
      }
      const [profile] = await tx
        .select()
        .from(tenantProfiles)
        .where(eq(tenantProfiles.tenantId, tenantId))
        .limit(1);
      const [settings] = await tx
        .select()
        .from(tenantSettings)
        .where(eq(tenantSettings.tenantId, tenantId))
        .limit(1);

      return { tenant, profile: profile ?? null, settings: settings ?? null };
    });
  }
}
