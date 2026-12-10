import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';

export const dateRangeQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export class DateRangeQueryDto extends createZodDto(dateRangeQuerySchema) {}

export const adminListTenantsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  status: z.enum(['PENDING_ONBOARDING', 'TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED']).optional(),
  sortBy: z.enum(['createdAt', 'tradeName', 'status']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
export class AdminListTenantsQueryDto extends createZodDto(adminListTenantsQuerySchema) {}

export const adminCreateTenantSchema = z.object({
  businessName: z.string().trim().min(2).max(200),
  tradeName: z.string().trim().min(2).max(200).optional(),
  businessCode: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{3,64}$/)
    .optional(),
  businessType: z
    .enum(['RETAIL', 'WHOLESALE', 'MANUFACTURING', 'GOLD_LOAN', 'MULTI_FORMAT'])
    .default('RETAIL'),
  ownerUserId: z.string().uuid().optional(),
  ownerEmail: z
    .string()
    .trim()
    .email()
    .max(255)
    .transform((v) => v.toLowerCase()),
  ownerName: z.string().trim().min(2).max(150),
  mobileNumber: z.string().trim().min(7).max(32),
  addressLine1: z.string().trim().min(3).max(255),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(4).max(20),
  country: z.string().trim().toUpperCase().length(2).default('IN'),
  timezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
  currencyCode: z.string().trim().toUpperCase().length(3).default('INR'),
  planCode: z.string().trim().min(2).max(64).default('STARTER_MONTHLY'),
  subscriptionStatus: z.enum(['TRIAL', 'ACTIVE']).default('TRIAL'),
});
export class AdminCreateTenantDto extends createZodDto(adminCreateTenantSchema) {}

export const adminUpdateTenantSchema = z.object({
  legalName: z.string().trim().min(2).max(200).optional(),
  tradeName: z.string().trim().min(2).max(200).optional(),
  businessType: z
    .enum(['RETAIL', 'WHOLESALE', 'MANUFACTURING', 'GOLD_LOAN', 'MULTI_FORMAT'])
    .optional(),
  ownerName: z.string().trim().min(2).max(150).optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
  currencyCode: z.string().trim().toUpperCase().length(3).optional(),
});
export class AdminUpdateTenantDto extends createZodDto(adminUpdateTenantSchema) {}

export const suspendTenantSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});
export class SuspendTenantDto extends createZodDto(suspendTenantSchema) {}

export const createPlanSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{3,64}$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  billingCycle: z.enum(['MONTHLY', 'YEARLY']).default('MONTHLY'),
  priceAmount: z.string().regex(/^\d+(\.\d{1,4})?$/),
  monthlyPriceAmount: z.string().regex(/^\d+(\.\d{1,4})?$/),
  annualPriceAmount: z.string().regex(/^\d+(\.\d{1,4})?$/),
  currencyCode: z.string().trim().toUpperCase().length(3).default('INR'),
  trialDays: z.coerce.number().int().min(0).max(365).default(14),
  maxBranches: z.coerce.number().int().min(1),
  maxUsers: z.coerce.number().int().min(1),
  maxProducts: z.coerce.number().int().min(1),
  maxStorageMb: z.coerce.number().int().min(100).default(5120),
  apiRateLimitPerMin: z.coerce.number().int().min(10).default(120),
  monthlyApiQuota: z.coerce.number().int().min(1000).default(500000),
  allowedModules: z.array(z.string().trim().min(1)).default([]),
  isPublic: z.boolean().default(true),
  features: z.record(z.string(), z.boolean()).default({}),
});
export class CreatePlanDto extends createZodDto(createPlanSchema) {}

export const updatePlanSchema = createPlanSchema.partial().omit({ code: true }).extend({
  isActive: z.boolean().optional(),
});
export class UpdatePlanDto extends createZodDto(updatePlanSchema) {}

export const adminAssignSubscriptionSchema = z.object({
  tenantId: z.string().uuid(),
  planCode: z.string().trim().min(2).max(64),
  status: z.enum(['TRIAL', 'ACTIVE']).default('ACTIVE'),
  durationDays: z.coerce.number().int().min(1).max(3650).optional(),
  autoRenew: z.boolean().default(true),
  maxBranchesOverride: z.coerce.number().int().min(1).nullable().optional(),
  maxUsersOverride: z.coerce.number().int().min(1).nullable().optional(),
  maxStorageMbOverride: z.coerce.number().int().min(100).nullable().optional(),
  apiRateLimitOverride: z.coerce.number().int().min(10).nullable().optional(),
});
export class AdminAssignSubscriptionDto extends createZodDto(adminAssignSubscriptionSchema) {}

export const changeSubscriptionPlanSchema = z.object({
  planCode: z.string().trim().min(2).max(64),
});
export class ChangeSubscriptionPlanDto extends createZodDto(changeSubscriptionPlanSchema) {}

export const renewSubscriptionSchema = z.object({
  durationDays: z.coerce.number().int().min(1).max(3650).default(30),
});
export class RenewSubscriptionDto extends createZodDto(renewSubscriptionSchema) {}

export const updateTrialSchema = z.object({
  trialEndsAt: z.coerce.date(),
});
export class UpdateTrialDto extends createZodDto(updateTrialSchema) {}

export const cancelSubscriptionSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});
export class CancelSubscriptionDto extends createZodDto(cancelSubscriptionSchema) {}

export const createBillingInvoiceSchema = z.object({
  tenantId: z.string().uuid(),
  subscriptionId: z.string().uuid(),
  subtotalAmount: z.string().regex(/^\d+(\.\d{1,4})?$/),
  taxAmount: z
    .string()
    .regex(/^\d+(\.\d{1,4})?$/)
    .default('0.0000'),
  currencyCode: z.string().trim().toUpperCase().length(3).default('INR'),
  billingPeriodStart: z.coerce.date(),
  billingPeriodEnd: z.coerce.date(),
  dueDate: z.coerce.date(),
});
export class CreateBillingInvoiceDto extends createZodDto(createBillingInvoiceSchema) {}

export const refundPaymentSchema = z.object({
  refundAmount: z.string().regex(/^\d+(\.\d{1,4})?$/),
  reason: z.string().trim().min(5).max(500),
});
export class RefundPaymentDto extends createZodDto(refundPaymentSchema) {}

export const billingWebhookSchema = z.object({
  eventId: z.string().trim().min(3).max(128),
  eventType: z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
  tenantId: z.string().uuid(),
  subscriptionId: z.string().uuid(),
  invoiceId: z.string().uuid().optional(),
  providerReference: z.string().trim().min(3).max(128),
  amount: z.string().regex(/^\d+(\.\d{1,4})?$/),
  currencyCode: z.string().trim().toUpperCase().length(3).default('INR'),
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
  failureCode: z.string().trim().max(64).optional(),
  failureReason: z.string().trim().max(500).optional(),
});
export class BillingWebhookDto extends createZodDto(billingWebhookSchema) {}

export const createSupportTicketSchema = z.object({
  tenantId: z.string().uuid().optional(),
  category: z
    .enum(['BILLING', 'TECHNICAL', 'ONBOARDING', 'SECURITY', 'FEATURE_REQUEST', 'OTHER'])
    .default('TECHNICAL'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  subject: z.string().trim().min(3).max(200),
  description: z.string().trim().min(5).max(5000),
});
export class CreateSupportTicketDto extends createZodDto(createSupportTicketSchema) {}

export const updateSupportTicketSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'WAITING_ON_TENANT', 'RESOLVED', 'CLOSED']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  assignedAdminId: z.string().uuid().nullable().optional(),
  resolutionSummary: z.string().trim().max(2000).optional(),
});
export class UpdateSupportTicketDto extends createZodDto(updateSupportTicketSchema) {}

export const addTicketMessageSchema = z.object({
  message: z.string().trim().min(1).max(5000),
  isInternalNote: z.boolean().default(false),
  attachments: z.array(z.string().trim().max(512)).default([]),
});
export class AddTicketMessageDto extends createZodDto(addTicketMessageSchema) {}

export const createSupportAccessGrantSchema = z.object({
  tenantId: z.string().uuid(),
  ticketId: z.string().uuid().optional(),
  reason: z.string().trim().min(10).max(500),
  durationMinutes: z.coerce.number().int().min(5).max(240).default(60),
});
export class CreateSupportAccessGrantDto extends createZodDto(createSupportAccessGrantSchema) {}

export const createPlatformAdminSchema = z.object({
  userId: z.string().uuid(),
  requireMfa: z.boolean().default(true),
  customPermissions: z.array(z.string().trim().min(3)).default([]),
});
export class CreatePlatformAdminDto extends createZodDto(createPlatformAdminSchema) {}

export const updatePlatformAdminPermissionsSchema = z.object({
  customPermissions: z.array(z.string().trim().min(3)),
  requireMfa: z.boolean().optional(),
});
export class UpdatePlatformAdminPermissionsDto extends createZodDto(
  updatePlatformAdminPermissionsSchema,
) {}

export const updatePlatformAdminStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});
export class UpdatePlatformAdminStatusDto extends createZodDto(updatePlatformAdminStatusSchema) {}

export const adminAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  tenantId: z.string().uuid().optional(),
  actorUserId: z.string().uuid().optional(),
  action: z.string().trim().max(120).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export class AdminAuditLogsQueryDto extends createZodDto(adminAuditLogsQuerySchema) {}
