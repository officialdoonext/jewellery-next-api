import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';

export const generateBarcodeSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  format: z.enum(['CODE128', 'EAN13', 'QR', 'CUSTOM']).default('CODE128'),
  prefix: z.string().trim().toUpperCase().max(12).default('GNX'),
  printPayload: z.record(z.string(), z.unknown()).default({}),
});
export class GenerateBarcodeDto extends createZodDto(generateBarcodeSchema) {}

export const assignBarcodeSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  barcode: z
    .string()
    .trim()
    .min(4)
    .max(64)
    .regex(/^[A-Za-z0-9._-]+$/, 'Barcode contains invalid characters'),
  format: z.enum(['CODE128', 'EAN13', 'QR', 'CUSTOM']).default('CODE128'),
  printPayload: z.record(z.string(), z.unknown()).default({}),
});
export class AssignBarcodeDto extends createZodDto(assignBarcodeSchema) {}

export const validateBarcodeSchema = z.object({
  barcode: z.string().trim().min(1).max(64),
});
export class ValidateBarcodeDto extends createZodDto(validateBarcodeSchema) {}

export const replaceBarcodeSchema = z.object({
  newBarcode: z
    .string()
    .trim()
    .min(4)
    .max(64)
    .regex(/^[A-Za-z0-9._-]+$/)
    .optional(),
  format: z.enum(['CODE128', 'EAN13', 'QR', 'CUSTOM']).default('CODE128'),
  reason: z.string().trim().min(5).max(500),
});
export class ReplaceBarcodeDto extends createZodDto(replaceBarcodeSchema) {}
