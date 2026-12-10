import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { DatabaseService } from '../database/database.service';
import { tenantProfiles, tenants, tenantSettings } from '../database/schema/tenants.schema';
import { SubscriptionsRepository } from '../subscriptions/subscriptions.repository';
import type { OnboardBusinessDto, UpdateCurrentTenantDto } from './dto/tenants.dto';
import { TenantsRepository } from './tenants.repository';

function toSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'jewellery'}-${randomUUID().slice(0, 6)}`;
}

@Injectable()
export class TenantsService {
  constructor(
    private readonly tenantsRepository: TenantsRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async onboardBusiness(
    currentUser: AuthenticatedUser,
    dto: OnboardBusinessDto,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ) {
    const newTenantId = randomUUID();
    const tenantCode = dto.businessCode ?? toSlug(dto.businessName);

    try {
      return await this.database.withTenantContext(
        { tenantId: newTenantId, userId: currentUser.userId, hasAllBranchAccess: true },
        async (tx) => {
          const ownerRole = await this.tenantsRepository.findSystemRoleByCode(tx, 'BUSINESS_OWNER');
          if (!ownerRole) {
            throw new InternalServerErrorException(
              'BUSINESS_OWNER system role is not seeded in database',
            );
          }

          const plan = await this.subscriptionsRepository.findPlanByCode(dto.planCode, tx);
          if (!plan) {
            throw new BadRequestException(`Subscription plan "${dto.planCode}" is not available`);
          }

          const branchInput = dto.branch ?? {
            code: 'HQ',
            name: `${dto.tradeName ?? dto.businessName} - Head Office`,
            branchType: 'MAIN' as const,
            addressLine1: dto.addressLine1,
            addressLine2: dto.addressLine2,
            city: dto.city,
            state: dto.state,
            postalCode: dto.postalCode,
            country: dto.country,
            contactNumber: dto.mobileNumber,
            email: dto.email,
            gstin: dto.gstin,
            invoicePrefix: dto.invoicePrefix,
            isWarehouse: false,
            warehouseConfig: {},
            isActive: true,
          };

          const created = await this.tenantsRepository.createTenantBundle(tx, {
            tenantId: newTenantId,
            code: tenantCode,
            legalName: dto.businessName,
            tradeName: dto.tradeName ?? dto.businessName,
            businessType: dto.businessType,
            ownerName: dto.ownerName,
            timezone: dto.timezone,
            currencyCode: dto.currencyCode,
            status: plan.trialDays > 0 ? 'TRIAL' : 'ACTIVE',
            ownerUserId: currentUser.userId,
            ownerRoleId: ownerRole.id,
            profile: {
              email: dto.email,
              phone: dto.mobileNumber,
              gstin: dto.gstin,
              pan: dto.pan,
              addressLine1: dto.addressLine1,
              addressLine2: dto.addressLine2,
              city: dto.city,
              state: dto.state,
              postalCode: dto.postalCode,
              country: dto.country,
              logoKey: dto.logoKey,
            },
            settings: {
              fiscalYearStartMonth: dto.fiscalYearStartMonth,
              invoicePrefix: dto.invoicePrefix,
              defaultGstRate: dto.defaultGstRate,
            },
            firstBranch: {
              code: branchInput.code,
              name: branchInput.name,
              branchType: branchInput.branchType,
              phone: branchInput.contactNumber ?? dto.mobileNumber,
              email: branchInput.email ?? dto.email,
              gstin: branchInput.gstin ?? dto.gstin,
              addressLine1: branchInput.addressLine1,
              addressLine2: branchInput.addressLine2,
              city: branchInput.city,
              state: branchInput.state,
              postalCode: branchInput.postalCode,
              country: branchInput.country,
              timezone: dto.timezone,
              openingDate: branchInput.openingDate,
              invoicePrefix: branchInput.invoicePrefix,
              isWarehouse: branchInput.isWarehouse,
              warehouseConfig: branchInput.warehouseConfig,
              isActive: branchInput.isActive,
            },
          });

          const now = new Date();
          const trialDays = Math.max(plan.trialDays, 1);
          const periodEnd = new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000);
          const subStatus = plan.trialDays > 0 ? 'TRIAL' : 'ACTIVE';

          const subscription = await this.subscriptionsRepository.createOrReplaceSubscription(tx, {
            tenantId: newTenantId,
            planId: plan.id,
            status: subStatus,
            trialStartsAt: subStatus === 'TRIAL' ? now : null,
            trialEndsAt: subStatus === 'TRIAL' ? periodEnd : null,
            currentPeriodStartsAt: now,
            currentPeriodEndsAt: periodEnd,
            autoRenew: true,
          });

          await this.auditLogs.record(
            {
              tenantId: newTenantId,
              branchId: created.branch.id,
              actorUserId: currentUser.userId,
              action: 'TENANT_ONBOARDED',
              resourceType: 'tenant',
              resourceId: newTenantId,
              requestId: meta?.requestId,
              ipAddress: meta?.ipAddress,
              userAgent: meta?.userAgent,
              metadata: {
                planCode: plan.code,
                branchCode: created.branch.code,
              },
            },
            tx,
          );

          return {
            tenant: created.tenant,
            profile: created.profile,
            settings: created.settings,
            membership: created.membership,
            firstBranch: created.branch,
            subscription,
            onboardingProgress: {
              userVerified: true,
              tenantCreated: true,
              ownerRoleAssigned: true,
              businessProfileInitialized: true,
              settingsInitialized: true,
              firstBranchCreated: true,
              subscriptionAssigned: true,
            },
          };
        },
      );
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('uq_tenants_code') || error.message.includes('duplicate key'))
      ) {
        throw new ConflictException(`Business code "${tenantCode}" is already registered`);
      }
      throw error;
    }
  }

  async getCurrentTenant(tenantId: string, userId: string, hasAllBranchAccess: boolean) {
    const details = await this.tenantsRepository.findCurrentTenantDetails(
      tenantId,
      userId,
      hasAllBranchAccess,
    );
    if (!details) {
      throw new NotFoundException('Current tenant not found');
    }

    const subscription = await this.subscriptionsRepository.findActiveSubscriptionWithUsage(
      tenantId,
      userId,
    );

    return {
      ...details,
      subscription,
    };
  }

  async updateCurrentTenant(
    tenantId: string,
    actorUserId: string,
    dto: UpdateCurrentTenantDto,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ) {
    return this.database.withTenantContext(
      { tenantId, userId: actorUserId, hasAllBranchAccess: true },
      async (tx) => {
        const tenantPatch: Record<string, unknown> = {};
        if (dto.legalName !== undefined) tenantPatch.legalName = dto.legalName;
        if (dto.tradeName !== undefined) tenantPatch.tradeName = dto.tradeName;
        if (dto.businessType !== undefined) tenantPatch.businessType = dto.businessType;
        if (dto.ownerName !== undefined) tenantPatch.ownerName = dto.ownerName;
        if (dto.timezone !== undefined) tenantPatch.timezone = dto.timezone;
        if (dto.currencyCode !== undefined) tenantPatch.currencyCode = dto.currencyCode;

        if (Object.keys(tenantPatch).length > 0) {
          await tx.update(tenants).set(tenantPatch).where(eq(tenants.id, tenantId));
        }

        if (dto.profile && Object.keys(dto.profile).length > 0) {
          await tx
            .update(tenantProfiles)
            .set(dto.profile)
            .where(eq(tenantProfiles.tenantId, tenantId));
        }

        if (dto.settings && Object.keys(dto.settings).length > 0) {
          await tx
            .update(tenantSettings)
            .set(dto.settings)
            .where(eq(tenantSettings.tenantId, tenantId));
        }

        await this.auditLogs.record(
          {
            tenantId,
            actorUserId,
            action: 'TENANT_PROFILE_UPDATED',
            resourceType: 'tenant',
            resourceId: tenantId,
            requestId: meta?.requestId,
            ipAddress: meta?.ipAddress,
            userAgent: meta?.userAgent,
          },
          tx,
        );

        const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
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

        return { tenant, profile, settings };
      },
    );
  }
}
