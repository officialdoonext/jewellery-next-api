import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';

const weightDecimal = z
  .string()
  .regex(/^\d+(\.\d{1,4})?$/, 'Weight must be a non-negative decimal');

export const createWarehouseSchema = z.object({
  branchId: z.string().uuid(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,32}$/),
  name: z.string().trim().min(2).max(150),
  warehouseType: z
    .enum(['VAULT', 'SHOWROOM_SAFE', 'MAIN_STORAGE', 'TRANSIT'])
    .default('MAIN_STORAGE'),
  isDefault: z.boolean().default(false),
  securityConfig: z.record(z.string(), z.unknown()).default({}),
});
export class CreateWarehouseDto extends createZodDto(createWarehouseSchema) {}

export const stockMutationSchema = z.object({
  branchId: z.string().uuid(),
  warehouseId: z.string().uuid().optional(),
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  quantity: z.coerce.number().int().positive(),
  weightGrams: weightDecimal,
  minStockLevel: z.coerce.number().int().min(0).optional(),
  referenceType: z.string().trim().max(64).optional(),
  referenceId: z.string().uuid().optional(),
  notes: z.string().trim().max(500).optional(),
});
export class StockMutationDto extends createZodDto(stockMutationSchema) {}

export const listStockQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  branchId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  lowStockOnly: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === 'true'),
});
export class ListStockQueryDto extends createZodDto(listStockQuerySchema) {}

export const createTransferSchema = z
  .object({
    fromBranchId: z.string().uuid(),
    toBranchId: z.string().uuid(),
    notes: z.string().trim().max(500).optional(),
    items: z
      .array(
        z.object({
          productId: z.string().uuid(),
          variantId: z.string().uuid().optional(),
          barcodeId: z.string().uuid().optional(),
          requestedQuantity: z.coerce.number().int().positive(),
          weightGrams: weightDecimal,
        }),
      )
      .min(1),
  })
  .refine((data) => data.fromBranchId !== data.toBranchId, {
    message: 'Source and destination branches must be different',
    path: ['toBranchId'],
  });
export class CreateTransferDto extends createZodDto(createTransferSchema) {}

export const rejectTransferSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});
export class RejectTransferDto extends createZodDto(rejectTransferSchema) {}

export const createAdjustmentSchema = z.object({
  branchId: z.string().uuid(),
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  adjustmentType: z.enum(['INCREASE', 'DECREASE']),
  quantity: z.coerce.number().int().positive(),
  weightGrams: weightDecimal,
  reason: z.string().trim().min(5).max(500),
});
export class CreateAdjustmentDto extends createZodDto(createAdjustmentSchema) {}

export const rejectAdjustmentSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});
export class RejectAdjustmentDto extends createZodDto(rejectAdjustmentSchema) {}

export const createStockAuditSchema = z.object({
  branchId: z.string().uuid(),
  warehouseId: z.string().uuid().optional(),
  countedItems: z
    .array(
      z.object({
        productId: z.string().uuid(),
        variantId: z.string().uuid().optional(),
        countedQuantity: z.coerce.number().int().min(0),
        countedWeight: weightDecimal,
      }),
    )
    .min(1),
});
export class CreateStockAuditDto extends createZodDto(createStockAuditSchema) {}
