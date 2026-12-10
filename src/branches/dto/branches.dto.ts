import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';

const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Invalid GSTIN format')
  .optional();

export const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(150),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z0-9_-]{2,32}$/,
      'Branch code must be 2-32 alphanumeric/underscore/hyphen characters',
    ),
  branchType: z.enum(['MAIN', 'RETAIL', 'LOAN_CENTER', 'WAREHOUSE']).default('RETAIL'),
  addressLine1: z.string().trim().min(3).max(255),
  addressLine2: z.string().trim().max(255).optional(),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(4).max(20),
  country: z.string().trim().toUpperCase().length(2).default('IN'),
  timezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
  phone: z.string().trim().min(7).max(32).optional(),
  email: z.string().trim().email().max(255).optional(),
  gstin: gstinSchema,
  managerUserId: z.string().uuid().optional(),
  openingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'openingDate must be YYYY-MM-DD')
    .optional(),
  invoicePrefix: z.string().trim().toUpperCase().min(1).max(16).default('INV'),
  isWarehouse: z.boolean().default(false),
  warehouseConfig: z.record(z.string(), z.unknown()).default({}),
  isActive: z.boolean().default(true),
});
export class CreateBranchDto extends createZodDto(createBranchSchema) {}

export const updateBranchSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  branchType: z.enum(['MAIN', 'RETAIL', 'LOAN_CENTER', 'WAREHOUSE']).optional(),
  addressLine1: z.string().trim().min(3).max(255).optional(),
  addressLine2: z.string().trim().max(255).nullable().optional(),
  city: z.string().trim().min(2).max(100).optional(),
  state: z.string().trim().min(2).max(100).optional(),
  postalCode: z.string().trim().min(4).max(20).optional(),
  country: z.string().trim().toUpperCase().length(2).optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
  phone: z.string().trim().min(7).max(32).nullable().optional(),
  email: z.string().trim().email().max(255).nullable().optional(),
  gstin: gstinSchema.nullable().optional(),
  managerUserId: z.string().uuid().nullable().optional(),
  openingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'openingDate must be YYYY-MM-DD')
    .nullable()
    .optional(),
  invoicePrefix: z.string().trim().toUpperCase().min(1).max(16).optional(),
  isWarehouse: z.boolean().optional(),
  warehouseConfig: z.record(z.string(), z.unknown()).optional(),
  isActive: z.boolean().optional(),
});
export class UpdateBranchDto extends createZodDto(updateBranchSchema) {}
