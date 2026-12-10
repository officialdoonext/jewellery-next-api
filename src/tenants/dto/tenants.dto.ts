import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';

const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Invalid GSTIN format')
  .optional();

const panSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Invalid PAN format')
  .optional();

const initialBranchSchema = z.object({
  name: z.string().trim().min(2).max(150),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z0-9_-]{2,32}$/,
      'Branch code must be 2-32 alphanumeric/underscore/hyphen characters',
    )
    .default('HQ'),
  branchType: z.enum(['MAIN', 'RETAIL', 'LOAN_CENTER', 'WAREHOUSE']).default('MAIN'),
  addressLine1: z.string().trim().min(3).max(255),
  addressLine2: z.string().trim().max(255).optional(),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(4).max(20),
  country: z.string().trim().toUpperCase().length(2).default('IN'),
  contactNumber: z.string().trim().min(7).max(32).optional(),
  email: z.string().trim().email().max(255).optional(),
  gstin: gstinSchema,
  openingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'openingDate must be YYYY-MM-DD')
    .optional(),
  invoicePrefix: z.string().trim().toUpperCase().min(1).max(16).default('INV'),
  isWarehouse: z.boolean().default(false),
  warehouseConfig: z.record(z.string(), z.unknown()).default({}),
  isActive: z.boolean().default(true),
});

export const onboardBusinessSchema = z.object({
  businessName: z.string().trim().min(2).max(200),
  tradeName: z.string().trim().min(2).max(200).optional(),
  businessCode: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{3,64}$/, 'businessCode must be lowercase alphanumeric with hyphens')
    .optional(),
  businessType: z
    .enum(['RETAIL', 'WHOLESALE', 'MANUFACTURING', 'GOLD_LOAN', 'MULTI_FORMAT'])
    .default('RETAIL'),
  ownerName: z.string().trim().min(2).max(150),
  mobileNumber: z.string().trim().min(7).max(32),
  email: z
    .string()
    .trim()
    .email()
    .max(255)
    .transform((v) => v.toLowerCase()),
  gstin: gstinSchema,
  pan: panSchema,
  addressLine1: z.string().trim().min(3).max(255),
  addressLine2: z.string().trim().max(255).optional(),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(4).max(20),
  country: z.string().trim().toUpperCase().length(2).default('IN'),
  logoKey: z.string().trim().max(512).optional(),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12).default(4),
  timezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
  currencyCode: z.string().trim().toUpperCase().length(3).default('INR'),
  invoicePrefix: z.string().trim().toUpperCase().min(1).max(16).default('INV'),
  defaultGstRate: z
    .string()
    .regex(/^\d+(\.\d{1,4})?$/, 'Invalid decimal GST rate')
    .default('3.0000'),
  planCode: z.string().trim().min(2).max(64).default('STARTER_MONTHLY'),
  branch: initialBranchSchema.optional(),
});

export class OnboardBusinessDto extends createZodDto(onboardBusinessSchema) {}

export const updateCurrentTenantSchema = z.object({
  legalName: z.string().trim().min(2).max(200).optional(),
  tradeName: z.string().trim().min(2).max(200).optional(),
  businessType: z
    .enum(['RETAIL', 'WHOLESALE', 'MANUFACTURING', 'GOLD_LOAN', 'MULTI_FORMAT'])
    .optional(),
  ownerName: z.string().trim().min(2).max(150).optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
  currencyCode: z.string().trim().toUpperCase().length(3).optional(),
  profile: z
    .object({
      email: z
        .string()
        .trim()
        .email()
        .max(255)
        .transform((v) => v.toLowerCase())
        .optional(),
      phone: z.string().trim().min(7).max(32).optional(),
      gstin: gstinSchema.nullable(),
      pan: panSchema.nullable(),
      website: z.string().trim().url().max(255).nullable().optional(),
      addressLine1: z.string().trim().min(3).max(255).optional(),
      addressLine2: z.string().trim().max(255).nullable().optional(),
      city: z.string().trim().min(2).max(100).optional(),
      state: z.string().trim().min(2).max(100).optional(),
      postalCode: z.string().trim().min(4).max(20).optional(),
      country: z.string().trim().toUpperCase().length(2).optional(),
      logoKey: z.string().trim().max(512).nullable().optional(),
    })
    .optional(),
  settings: z
    .object({
      fiscalYearStartMonth: z.coerce.number().int().min(1).max(12).optional(),
      invoicePrefix: z.string().trim().toUpperCase().min(1).max(16).optional(),
      loanPrefix: z.string().trim().toUpperCase().min(1).max(16).optional(),
      schemePrefix: z.string().trim().toUpperCase().min(1).max(16).optional(),
      defaultGstRate: z
        .string()
        .regex(/^\d+(\.\d{1,4})?$/)
        .optional(),
      enableMakerChecker: z.boolean().optional(),
      requireMfaForGoldRelease: z.boolean().optional(),
      allowNegativeStock: z.boolean().optional(),
    })
    .optional(),
});

export class UpdateCurrentTenantDto extends createZodDto(updateCurrentTenantSchema) {}
