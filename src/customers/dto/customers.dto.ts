import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';
import { paginationQuerySchema } from '../../common/dto/pagination.dto';

const decimalSchema = z.string().regex(/^\d+(\.\d{1,4})?$/, 'Must be a non-negative decimal');
const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD format');

export const createCustomerGroupSchema = z.object({
  code: z.string().trim().min(2).max(32).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  defaultDiscountPercent: decimalSchema.default('0.0000'),
});
export class CreateCustomerGroupDto extends createZodDto(createCustomerGroupSchema) {}

export const createCustomerSchema = z.object({
  branchId: z.string().uuid().optional(),
  groupId: z.string().uuid().optional(),
  customerCode: z.string().trim().min(2).max(48).toUpperCase().optional(),
  fullName: z.string().trim().min(2).max(200),
  mobileNumber: z.string().trim().min(7).max(32),
  email: z.string().trim().email().max(255).optional(),
  dateOfBirth: dateStringSchema.optional(),
  addressLine1: z.string().trim().max(255).optional(),
  addressLine2: z.string().trim().max(255).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(20).optional(),
  country: z.string().trim().length(2).toUpperCase().default('IN'),
  gstin: z.string().trim().min(10).max(20).toUpperCase().optional(),
  kycReference: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export class CreateCustomerDto extends createZodDto(createCustomerSchema) {}

export const updateCustomerSchema = createCustomerSchema.omit({ customerCode: true }).partial();
export class UpdateCustomerDto extends createZodDto(updateCustomerSchema) {}

export const updateCustomerStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'BLOCKED']),
  notes: z.string().trim().max(500).optional(),
});
export class UpdateCustomerStatusDto extends createZodDto(updateCustomerStatusSchema) {}

export const listCustomersQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['ACTIVE', 'INACTIVE', 'BLOCKED']).optional(),
  groupId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
});
export class ListCustomersQueryDto extends createZodDto(listCustomersQuerySchema) {}

export const createCustomerAddressSchema = z.object({
  addressType: z.enum(['BILLING', 'SHIPPING', 'RESIDENTIAL', 'OFFICE']).default('BILLING'),
  addressLine1: z.string().trim().min(3).max(255),
  addressLine2: z.string().trim().max(255).optional(),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(3).max(20),
  country: z.string().trim().length(2).toUpperCase().default('IN'),
  isDefault: z.boolean().default(false),
});
export class CreateCustomerAddressDto extends createZodDto(createCustomerAddressSchema) {}

export const updateCustomerAddressSchema = createCustomerAddressSchema.partial();
export class UpdateCustomerAddressDto extends createZodDto(updateCustomerAddressSchema) {}

export const uploadCustomerDocumentSchema = z.object({
  documentType: z.enum(['KYC_ID', 'GST_CERTIFICATE', 'PAN_REF', 'PASSPORT_REF', 'OTHER']),
  referenceNumber: z.string().trim().min(2).max(64).optional(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  base64Content: z.string().min(16),
});
export class UploadCustomerDocumentDto extends createZodDto(uploadCustomerDocumentSchema) {}
