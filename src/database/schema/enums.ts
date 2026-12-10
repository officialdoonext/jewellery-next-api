import { pgEnum } from 'drizzle-orm/pg-core';

export const tenantStatusEnum = pgEnum('tenant_status', [
  'PENDING_ONBOARDING',
  'TRIAL',
  'ACTIVE',
  'SUSPENDED',
  'CANCELLED',
]);

export const branchTypeEnum = pgEnum('branch_type', ['MAIN', 'RETAIL', 'LOAN_CENTER', 'WAREHOUSE']);

export const userStatusEnum = pgEnum('user_status', ['INVITED', 'ACTIVE', 'SUSPENDED']);

export const membershipStatusEnum = pgEnum('membership_status', ['INVITED', 'ACTIVE', 'SUSPENDED']);

export const roleScopeEnum = pgEnum('role_scope', ['PLATFORM', 'TENANT']);

export const permissionActionEnum = pgEnum('permission_action', [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'cancel',
  'export',
  'print',
]);

export const billingCycleEnum = pgEnum('billing_cycle', ['MONTHLY', 'YEARLY']);

export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'TRIAL',
  'ACTIVE',
  'PAST_DUE',
  'CANCELLED',
  'EXPIRED',
]);

export const subscriptionPaymentStatusEnum = pgEnum('subscription_payment_status', [
  'PENDING',
  'SUCCEEDED',
  'FAILED',
  'REFUNDED',
]);
