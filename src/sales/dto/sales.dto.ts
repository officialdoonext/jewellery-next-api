import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';
import { paginationQuerySchema } from '../../common/dto/pagination.dto';

const decimalSchema = z.string().regex(/^\d+(\.\d{1,4})?$/, 'Must be a non-negative decimal');
const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD format');

export const invoiceLineItemSchema = z.object({
  productId: z.string().uuid().optional(),
  variantId: z.string().uuid().optional(),
  barcode: z.string().trim().min(1).max(64).optional(),
  quantity: z.coerce.number().int().min(1).max(1000).default(1),
  grossWeight: decimalSchema.optional(),
  stoneWeight: decimalSchema.optional(),
  metalRatePerGram: decimalSchema.optional(),
  wastageType: z.enum(['PERCENTAGE', 'FIXED_GRAMS', 'FIXED_AMOUNT']).default('PERCENTAGE'),
  wastageValue: decimalSchema.optional(),
  makingChargeType: z.enum(['PER_GRAM', 'PERCENTAGE', 'FIXED']).optional(),
  makingChargeInput: decimalSchema.optional(),
  stoneValue: decimalSchema.default('0.0000'),
  fixedUnitPrice: decimalSchema.optional(),
  discountAmount: decimalSchema.default('0.0000'),
  gstRate: decimalSchema.optional(),
});

export const createInvoiceSchema = z.object({
  branchId: z.string().uuid(),
  customerId: z.string().uuid(),
  invoiceDate: dateStringSchema,
  saveAsDraft: z.boolean().default(false),
  discountAmount: decimalSchema.default('0.0000'),
  roundingRule: z.enum(['NONE', 'NEAREST_UNIT']).default('NEAREST_UNIT'),
  orderId: z.string().uuid().optional(),
  quotationId: z.string().uuid().optional(),
  notes: z.string().trim().max(1000).optional(),
  items: z.array(invoiceLineItemSchema).min(1),
});
export class CreateInvoiceDto extends createZodDto(createInvoiceSchema) {}

export const updateDraftInvoiceSchema = z.object({
  invoiceDate: dateStringSchema.optional(),
  discountAmount: decimalSchema.optional(),
  roundingRule: z.enum(['NONE', 'NEAREST_UNIT']).default('NEAREST_UNIT'),
  notes: z.string().trim().max(1000).optional(),
  items: z.array(invoiceLineItemSchema).min(1),
});
export class UpdateDraftInvoiceDto extends createZodDto(updateDraftInvoiceSchema) {}

export const cancelInvoiceSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
export class CancelInvoiceDto extends createZodDto(cancelInvoiceSchema) {}

export const shareInvoiceSchema = z.object({
  channel: z.enum(['WHATSAPP', 'EMAIL', 'SMS']),
  recipient: z.string().trim().min(3).max(255),
});
export class ShareInvoiceDto extends createZodDto(shareInvoiceSchema) {}

export const listInvoicesQuerySchema = paginationQuerySchema.extend({
  branchId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  status: z.enum(['DRAFT', 'CONFIRMED', 'CANCELLED']).optional(),
  paymentStatus: z
    .enum(['UNPAID', 'PARTIALLY_PAID', 'PAID', 'REFUNDED', 'PARTIALLY_REFUNDED'])
    .optional(),
});
export class ListInvoicesQueryDto extends createZodDto(listInvoicesQuerySchema) {}

export const paymentEntrySchema = z.object({
  paymentMethod: z.enum([
    'CASH',
    'UPI',
    'CARD',
    'BANK_TRANSFER',
    'CHEQUE',
    'ADVANCE_ADJUSTMENT',
    'EXCHANGE_CREDIT',
  ]),
  amount: z.string().regex(/^\d+(\.\d{1,4})?$/),
  gatewayReference: z.string().trim().max(128).optional(),
  verifiedConfirmation: z.boolean().default(false),
  notes: z.string().trim().max(500).optional(),
});

export const recordInvoicePaymentsSchema = z.object({
  branchId: z.string().uuid(),
  invoiceId: z.string().uuid().optional(),
  orderId: z.string().uuid().optional(),
  customerId: z.string().uuid(),
  isAdvance: z.boolean().default(false),
  payments: z.array(paymentEntrySchema).min(1),
});
export class RecordPaymentsDto extends createZodDto(recordInvoicePaymentsSchema) {}

export const verifyPaymentSchema = z.object({
  gatewayReference: z.string().trim().min(3).max(128),
  succeeded: z.boolean(),
  notes: z.string().trim().max(500).optional(),
});
export class VerifyPaymentDto extends createZodDto(verifyPaymentSchema) {}

export const createRefundSchema = z.object({
  branchId: z.string().uuid(),
  customerId: z.string().uuid(),
  invoiceId: z.string().uuid().optional(),
  salesReturnId: z.string().uuid().optional(),
  refundMethod: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE']),
  amount: decimalSchema,
  reason: z.string().trim().min(3).max(500),
});
export class CreateRefundDto extends createZodDto(createRefundSchema) {}

export const createOrderSchema = z.object({
  branchId: z.string().uuid(),
  customerId: z.string().uuid(),
  orderDate: dateStringSchema,
  expectedDeliveryDate: dateStringSchema.optional(),
  assignedEmployeeId: z.string().uuid().optional(),
  advancePaid: decimalSchema.default('0.0000'),
  advancePaymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE']).optional(),
  notes: z.string().trim().max(1000).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid().optional(),
        itemDescription: z.string().trim().min(2).max(255),
        purityCode: z.string().trim().min(1).max(32),
        estimatedGrossWeight: decimalSchema,
        estimatedNetWeight: decimalSchema,
        quantity: z.coerce.number().int().min(1).default(1),
        customSpecifications: z.record(z.string(), z.unknown()).default({}),
        estimatedPrice: decimalSchema,
      }),
    )
    .min(1),
});
export class CreateOrderDto extends createZodDto(createOrderSchema) {}

export const updateOrderStatusSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'IN_PRODUCTION', 'READY', 'DELIVERED', 'CANCELLED']),
  notes: z.string().trim().max(500).optional(),
});
export class UpdateOrderStatusDto extends createZodDto(updateOrderStatusSchema) {}

export const createQuotationSchema = z.object({
  branchId: z.string().uuid(),
  customerId: z.string().uuid(),
  quotationDate: dateStringSchema,
  expiryDate: dateStringSchema,
  discountAmount: decimalSchema.default('0.0000'),
  notes: z.string().trim().max(1000).optional(),
  items: z.array(invoiceLineItemSchema).min(1),
});
export class CreateQuotationDto extends createZodDto(createQuotationSchema) {}

export const updateQuotationSchema = createQuotationSchema
  .omit({ branchId: true, customerId: true })
  .partial()
  .extend({
    status: z.enum(['DRAFT', 'SENT', 'ACCEPTED', 'EXPIRED', 'CANCELLED']).optional(),
  });
export class UpdateQuotationDto extends createZodDto(updateQuotationSchema) {}

export const convertQuotationSchema = z.object({
  target: z.enum(['ORDER', 'INVOICE']),
  expectedDeliveryDate: dateStringSchema.optional(),
  saveInvoiceAsDraft: z.boolean().default(true),
});
export class ConvertQuotationDto extends createZodDto(convertQuotationSchema) {}

export const createSalesReturnSchema = z.object({
  branchId: z.string().uuid(),
  originalInvoiceId: z.string().uuid(),
  returnDate: dateStringSchema,
  deductionAmount: decimalSchema.default('0.0000'),
  reason: z.string().trim().min(3).max(500),
  items: z
    .array(
      z.object({
        originalInvoiceItemId: z.string().uuid(),
        quantity: z.coerce.number().int().min(1),
        returnedGrossWeight: decimalSchema,
        returnedNetWeight: decimalSchema,
        returnValuation: decimalSchema,
      }),
    )
    .min(1),
});
export class CreateSalesReturnDto extends createZodDto(createSalesReturnSchema) {}

export const inspectSalesReturnSchema = z.object({
  passed: z.boolean(),
  warehouseId: z.string().uuid().optional(),
  notes: z.string().trim().min(3).max(500),
});
export class InspectSalesReturnDto extends createZodDto(inspectSalesReturnSchema) {}

export const createExchangeSchema = z.object({
  branchId: z.string().uuid(),
  customerId: z.string().uuid(),
  salesReturnId: z.string().uuid(),
  replacementInvoice: createInvoiceSchema.omit({ branchId: true, customerId: true }),
  notes: z.string().trim().max(500).optional(),
});
export class CreateExchangeDto extends createZodDto(createExchangeSchema) {}
