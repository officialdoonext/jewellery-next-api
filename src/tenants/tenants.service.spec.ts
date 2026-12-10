import { BadRequestException } from '@nestjs/common';
import type { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import type { DrizzleTransaction } from '../database/drizzle.types';
import type { SubscriptionsRepository } from '../subscriptions/subscriptions.repository';
import type { TenantsRepository } from './tenants.repository';
import { TenantsService } from './tenants.service';

describe('TenantsService', () => {
  const currentUser: AuthenticatedUser = {
    userId: '11111111-1111-4111-8111-111111111111',
    authProviderId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    email: 'owner@auragold.test',
    fullName: 'Asha Jain',
    mobileNumber: '9876543210',
    status: 'ACTIVE',
    isPlatformAdmin: false,
    mfaEnabled: false,
    aal: 'aal1',
    rawToken: 'jwt',
  };

  const findSystemRoleByCodeMock = jest.fn();
  const tenantsRepository = {
    findSystemRoleByCode: findSystemRoleByCodeMock,
    createTenantBundle: jest.fn(),
    findCurrentTenantDetails: jest.fn(),
  } as unknown as jest.Mocked<TenantsRepository>;

  const subscriptionsRepository = {
    findPlanByCode: jest.fn(),
    createOrReplaceSubscription: jest.fn(),
    findActiveSubscriptionWithUsage: jest.fn(),
  } as unknown as jest.Mocked<SubscriptionsRepository>;

  const database = {
    withTenantContext: jest.fn((_ctx: unknown, cb: (tx: DrizzleTransaction) => Promise<unknown>) =>
      cb({} as DrizzleTransaction),
    ),
  } as unknown as DatabaseService;

  const auditRecordMock = jest.fn().mockResolvedValue(undefined);
  const auditLogs = {
    record: auditRecordMock,
  } as unknown as jest.Mocked<AuditLogsService>;

  let service: TenantsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TenantsService(tenantsRepository, subscriptionsRepository, database, auditLogs);
  });

  it('onboards a business atomically with BUSINESS_OWNER role, first branch, and trial subscription', async () => {
    tenantsRepository.findSystemRoleByCode.mockResolvedValue({
      id: 'role-owner-id',
      code: 'BUSINESS_OWNER',
      scope: 'TENANT',
      isSystem: true,
      isTenantWideDefault: true,
      tenantId: null,
      name: 'Business Owner',
      description: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    subscriptionsRepository.findPlanByCode.mockResolvedValue({
      id: 'plan-starter-id',
      code: 'STARTER_MONTHLY',
      name: 'Starter Jewellery',
      description: null,
      billingCycle: 'MONTHLY',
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
      allowedModules: [],
      archivedAt: null,
      isActive: true,
      isPublic: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    tenantsRepository.createTenantBundle.mockResolvedValue({
      tenant: { id: 'tenant-1', code: 'aura-gold' } as never,
      profile: { id: 'prof-1' } as never,
      settings: { id: 'set-1' } as never,
      membership: { id: 'mem-1', hasAllBranchAccess: true } as never,
      branch: { id: 'br-1', code: 'HQ', isHeadOffice: true } as never,
    });

    subscriptionsRepository.createOrReplaceSubscription.mockResolvedValue({
      id: 'sub-1',
      status: 'TRIAL',
    } as never);

    const result = await service.onboardBusiness(currentUser, {
      businessName: 'Aura Gold Jewellers Pvt Ltd',
      tradeName: 'Aura Gold',
      businessType: 'RETAIL',
      ownerName: 'Asha Jain',
      mobileNumber: '9876543210',
      email: 'owner@auragold.test',
      addressLine1: '12 Bullion Market',
      city: 'Jaipur',
      state: 'Rajasthan',
      postalCode: '302001',
      country: 'IN',
      fiscalYearStartMonth: 4,
      timezone: 'Asia/Kolkata',
      currencyCode: 'INR',
      invoicePrefix: 'AG',
      defaultGstRate: '3.0000',
      planCode: 'STARTER_MONTHLY',
    });

    expect(findSystemRoleByCodeMock).toHaveBeenCalledWith(expect.anything(), 'BUSINESS_OWNER');
    expect(result.membership.hasAllBranchAccess).toBe(true);
    expect(result.firstBranch.isHeadOffice).toBe(true);
    expect(result.subscription.status).toBe('TRIAL');
    expect(result.onboardingProgress.subscriptionAssigned).toBe(true);
    expect(auditRecordMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'TENANT_ONBOARDED' }),
      expect.anything(),
    );
  });

  it('rejects onboarding when an unknown subscription plan code is provided', async () => {
    tenantsRepository.findSystemRoleByCode.mockResolvedValue({
      id: 'role-owner-id',
      code: 'BUSINESS_OWNER',
    } as never);
    subscriptionsRepository.findPlanByCode.mockResolvedValue(null);

    await expect(
      service.onboardBusiness(currentUser, {
        businessName: 'Aura Gold',
        businessType: 'RETAIL',
        ownerName: 'Asha Jain',
        mobileNumber: '9876543210',
        email: 'owner@auragold.test',
        addressLine1: '12 Bullion Market',
        city: 'Jaipur',
        state: 'Rajasthan',
        postalCode: '302001',
        country: 'IN',
        fiscalYearStartMonth: 4,
        timezone: 'Asia/Kolkata',
        currencyCode: 'INR',
        invoicePrefix: 'AG',
        defaultGstRate: '3.0000',
        planCode: 'NON_EXISTENT_PLAN',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
