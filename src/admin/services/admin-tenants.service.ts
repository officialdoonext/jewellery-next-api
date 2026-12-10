import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { DatabaseService } from '../../database/database.service';
import { tenants } from '../../database/schema/tenants.schema';
import { users } from '../../database/schema/users.schema';
import { SubscriptionsRepository } from '../../subscriptions/subscriptions.repository';
import { TenantsRepository } from '../../tenants/tenants.repository';
import type {
  AdminCreateTenantDto,
  AdminListTenantsQueryDto,
  AdminUpdateTenantDto,
  SuspendTenantDto,
} from '../dto/admin.dto';
import { AdminTenantsRepository } from '../repositories/admin-tenants.repository';

@Injectable()
export class AdminTenantsService {
  constructor(
    private readonly adminTenantsRepository: AdminTenantsRepository,
    private readonly tenantsRepository: TenantsRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async listTenants(adminUserId: string, query: AdminListTenantsQueryDto) {
    const { items, total } = await this.adminTenantsRepository.listTenants(adminUserId, query);
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getTenantDetails(adminUserId: string, tenantId: string) {
    const details = await this.adminTenantsRepository.getTenantDetails(adminUserId, tenantId);
    if (!details) {
      throw new NotFoundException('Tenant not found');
    }
    return details;
  }

  async createTenantManually(adminUserId: string, dto: AdminCreateTenantDto, requestId?: string) {
    const newTenantId = randomUUID();
    const code =
      dto.businessCode ??
      `${dto.businessName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48)}-${randomUUID().slice(0, 6)}`;

    try {
      return await this.database.withSuperAdminContext(adminUserId, async (tx) => {
        const ownerRole = await this.tenantsRepository.findSystemRoleByCode(tx, 'BUSINESS_OWNER');
        if (!ownerRole) {
          throw new BadRequestException('BUSINESS_OWNER system role not found');
        }

        const plan = await this.subscriptionsRepository.findPlanByCode(dto.planCode, tx);
        if (!plan) {
          throw new BadRequestException(`Subscription plan "${dto.planCode}" not found`);
        }

        let ownerUserId = dto.ownerUserId;
        if (ownerUserId) {
          const [existingUser] = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.id, ownerUserId))
            .limit(1);
          if (!existingUser) {
            throw new BadRequestException('Specified ownerUserId does not exist');
          }
        } else {
          const [byEmail] = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, dto.ownerEmail))
            .limit(1);
          if (byEmail) {
            ownerUserId = byEmail.id;
          } else {
            const [createdUser] = await tx
              .insert(users)
              .values({
                authProviderId: randomUUID(),
                email: dto.ownerEmail,
                fullName: dto.ownerName,
                mobileNumber: dto.mobileNumber,
                status: 'INVITED',
                isPlatformAdmin: false,
              })
              .returning({ id: users.id });
            ownerUserId = createdUser!.id;
          }
        }

        const created = await this.tenantsRepository.createTenantBundle(tx, {
          tenantId: newTenantId,
          code,
          legalName: dto.businessName,
          tradeName: dto.tradeName ?? dto.businessName,
          businessType: dto.businessType,
          ownerName: dto.ownerName,
          timezone: dto.timezone,
          currencyCode: dto.currencyCode,
          status: dto.subscriptionStatus === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
          ownerUserId,
          ownerRoleId: ownerRole.id,
          profile: {
            email: dto.ownerEmail,
            phone: dto.mobileNumber,
            addressLine1: dto.addressLine1,
            city: dto.city,
            state: dto.state,
            postalCode: dto.postalCode,
            country: dto.country,
          },
          settings: {
            fiscalYearStartMonth: 4,
            invoicePrefix: 'INV',
            defaultGstRate: '3.0000',
          },
          firstBranch: {
            code: 'HQ',
            name: `${dto.tradeName ?? dto.businessName} - Head Office`,
            branchType: 'MAIN',
            phone: dto.mobileNumber,
            email: dto.ownerEmail,
            addressLine1: dto.addressLine1,
            city: dto.city,
            state: dto.state,
            postalCode: dto.postalCode,
            country: dto.country,
            timezone: dto.timezone,
            invoicePrefix: 'INV',
            isWarehouse: false,
            warehouseConfig: {},
            isActive: true,
          },
        });

        const now = new Date();
        const days = dto.subscriptionStatus === 'TRIAL' ? Math.max(plan.trialDays, 1) : 30;
        const periodEnd = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

        const subscription = await this.subscriptionsRepository.createOrReplaceSubscription(tx, {
          tenantId: newTenantId,
          planId: plan.id,
          status: dto.subscriptionStatus,
          trialStartsAt: dto.subscriptionStatus === 'TRIAL' ? now : null,
          trialEndsAt: dto.subscriptionStatus === 'TRIAL' ? periodEnd : null,
          currentPeriodStartsAt: now,
          currentPeriodEndsAt: periodEnd,
          autoRenew: true,
        });

        await this.auditLogs.record(
          {
            tenantId: newTenantId,
            actorUserId: adminUserId,
            action: 'ADMIN_TENANT_CREATED',
            resourceType: 'tenant',
            resourceId: newTenantId,
            requestId,
            metadata: { code, planCode: plan.code },
          },
          tx,
        );

        return { ...created, subscription };
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('uq_tenants_code') || error.message.includes('duplicate key'))
      ) {
        throw new ConflictException(`Tenant code "${code}" already exists`);
      }
      throw error;
    }
  }

  async updateTenant(
    adminUserId: string,
    tenantId: string,
    dto: AdminUpdateTenantDto,
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const [updated] = await tx
        .update(tenants)
        .set(dto)
        .where(eq(tenants.id, tenantId))
        .returning();

      if (!updated) {
        throw new NotFoundException('Tenant not found');
      }

      await this.auditLogs.record(
        {
          tenantId,
          actorUserId: adminUserId,
          action: 'ADMIN_TENANT_UPDATED',
          resourceType: 'tenant',
          resourceId: tenantId,
          requestId,
          metadata: dto as unknown as Record<string, unknown>,
        },
        tx,
      );

      return updated;
    });
  }

  async activateTenant(adminUserId: string, tenantId: string, requestId?: string) {
    return this.changeTenantStatus(
      adminUserId,
      tenantId,
      'ACTIVE',
      undefined,
      'ADMIN_TENANT_ACTIVATED',
      requestId,
    );
  }

  async suspendTenant(
    adminUserId: string,
    tenantId: string,
    dto: SuspendTenantDto,
    requestId?: string,
  ) {
    return this.changeTenantStatus(
      adminUserId,
      tenantId,
      'SUSPENDED',
      dto.reason,
      'ADMIN_TENANT_SUSPENDED',
      requestId,
    );
  }

  async reactivateTenant(adminUserId: string, tenantId: string, requestId?: string) {
    return this.changeTenantStatus(
      adminUserId,
      tenantId,
      'ACTIVE',
      undefined,
      'ADMIN_TENANT_REACTIVATED',
      requestId,
    );
  }

  private async changeTenantStatus(
    adminUserId: string,
    tenantId: string,
    status: 'ACTIVE' | 'SUSPENDED',
    reason: string | undefined,
    auditAction: string,
    requestId?: string,
  ) {
    return this.database.withSuperAdminContext(adminUserId, async (tx) => {
      const updated = await this.adminTenantsRepository.updateTenantStatus(
        tx,
        tenantId,
        status,
        reason,
      );
      if (!updated) {
        throw new NotFoundException('Tenant not found');
      }

      // Tenant suspension preserves all business/financial records intact while blocking operational logins
      await this.auditLogs.record(
        {
          tenantId,
          actorUserId: adminUserId,
          action: auditAction,
          resourceType: 'tenant',
          resourceId: tenantId,
          requestId,
          metadata: { status, ...(reason ? { reason } : {}) },
        },
        tx,
      );

      return updated;
    });
  }

  async listTenantBranches(adminUserId: string, tenantId: string, page: number, limit: number) {
    const { items, total } = await this.adminTenantsRepository.listTenantBranches(
      adminUserId,
      tenantId,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async listTenantEmployees(adminUserId: string, tenantId: string, page: number, limit: number) {
    const { items, total } = await this.adminTenantsRepository.listTenantEmployees(
      adminUserId,
      tenantId,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getTenantSubscription(adminUserId: string, tenantId: string) {
    const data = await this.adminTenantsRepository.getTenantSubscriptionAndUsage(
      adminUserId,
      tenantId,
    );
    return data.subscription;
  }

  async getTenantUsage(adminUserId: string, tenantId: string) {
    const data = await this.adminTenantsRepository.getTenantSubscriptionAndUsage(
      adminUserId,
      tenantId,
    );
    return data.usageHistory;
  }

  async getTenantActivity(adminUserId: string, tenantId: string, page: number, limit: number) {
    const { items, total } = await this.adminTenantsRepository.getTenantActivity(
      adminUserId,
      tenantId,
      page,
      limit,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }
}
