import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';

export const createMetalRateSchema = z.object({
  purityId: z.string().uuid(),
  branchId: z.string().uuid().nullable().optional(),
  rateDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'rateDate must be YYYY-MM-DD'),
  effectiveFrom: z.coerce.date().optional(),
  ratePerGram: z.string().regex(/^\d+(\.\d{1,4})?$/),
});
export class CreateMetalRateDto extends createZodDto(createMetalRateSchema) {}

export const listRatesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  purityId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  status: z.enum(['PENDING_APPROVAL', 'APPROVED', 'SUPERSEDED']).optional(),
});
export class ListRatesQueryDto extends createZodDto(listRatesQuerySchema) {}
