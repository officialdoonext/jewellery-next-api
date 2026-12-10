import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';

const decimalStr = z.string().regex(/^\d+(\.\d{1,4})?$/, 'Must be a non-negative decimal');

export const createCategorySchema = z.object({
  parentId: z.string().uuid().nullable().optional(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,64}$/),
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1000).optional(),
  hsnCode: z.string().trim().max(16).optional(),
  defaultGstRate: decimalStr.default('3.0000'),
});
export class CreateCategoryDto extends createZodDto(createCategorySchema) {}

export const updateCategorySchema = z.object({
  parentId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  hsnCode: z.string().trim().max(16).nullable().optional(),
  defaultGstRate: decimalStr.optional(),
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
});
export class UpdateCategoryDto extends createZodDto(updateCategorySchema) {}

export const createMetalTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,32}$/),
  name: z.string().trim().min(2).max(100),
  symbol: z.string().trim().max(16).optional(),
});
export class CreateMetalTypeDto extends createZodDto(createMetalTypeSchema) {}

export const createPurityMasterSchema = z.object({
  metalTypeId: z.string().uuid(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,32}$/),
  name: z.string().trim().min(2).max(100),
  karat: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/)
    .optional(),
  finenessPercent: z.string().regex(/^\d+(\.\d{1,4})?$/),
});
export class CreatePurityMasterDto extends createZodDto(createPurityMasterSchema) {}

export const createProductSchema = z.object({
  categoryId: z.string().uuid(),
  metalTypeId: z.string().uuid(),
  purityId: z.string().uuid(),
  name: z.string().trim().min(2).max(200),
  productCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,64}$/),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,64}$/),
  barcode: z.string().trim().min(4).max(64).optional(),
  pricingMethod: z
    .enum(['WEIGHT_BASED', 'FIXED_MRP', 'STONE_PLUS_METAL', 'RATE_ON_WEIGHT'])
    .default('WEIGHT_BASED'),
  makingChargeType: z.enum(['PER_GRAM', 'PERCENTAGE', 'FIXED']).default('PERCENTAGE'),
  makingCharges: decimalStr.default('0.0000'),
  wastagePercent: decimalStr.default('0.0000'),
  grossWeight: decimalStr.default('0.0000'),
  stoneWeight: decimalStr.default('0.0000'),
  stoneDetails: z.record(z.string(), z.unknown()).default({}),
  hsnCode: z.string().trim().min(2).max(16).default('7113'),
  gstRate: decimalStr.default('3.0000'),
  supplierName: z.string().trim().max(150).optional(),
  purchaseCost: decimalStr.default('0.0000'),
  sellingPrice: decimalStr.default('0.0000'),
  isSerialized: z.boolean().default(false),
  reorderLevel: z.coerce.number().int().min(0).default(0),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED', 'DISCONTINUED']).default('ACTIVE'),
});
export class CreateProductDto extends createZodDto(createProductSchema) {}

export const updateProductSchema = createProductSchema
  .partial()
  .omit({ productCode: true, sku: true, barcode: true });
export class UpdateProductDto extends createZodDto(updateProductSchema) {}

export const listProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  categoryId: z.string().uuid().optional(),
  metalTypeId: z.string().uuid().optional(),
  purityId: z.string().uuid().optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED', 'DISCONTINUED']).optional(),
});
export class ListProductsQueryDto extends createZodDto(listProductsQuerySchema) {}

export const createVariantSchema = z.object({
  variantCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,64}$/),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,64}$/),
  size: z.string().trim().max(32).optional(),
  length: z.string().trim().max(32).optional(),
  finish: z.string().trim().max(64).optional(),
  grossWeight: decimalStr.default('0.0000'),
  stoneWeight: decimalStr.default('0.0000'),
  makingCharges: decimalStr.default('0.0000'),
  sellingPrice: decimalStr.default('0.0000'),
});
export class CreateVariantDto extends createZodDto(createVariantSchema) {}

export const uploadProductImageSchema = z.object({
  fileName: z.string().trim().min(3).max(120),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  base64Content: z.string().min(10),
  isPrimary: z.boolean().default(false),
  sortOrder: z.coerce.number().int().min(0).default(0),
});
export class UploadProductImageDto extends createZodDto(uploadProductImageSchema) {}
