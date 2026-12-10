import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';

export const assignSubscriptionSchema = z.object({
  planCode: z.string().trim().min(2).max(64),
  mode: z.enum(['TRIAL', 'ACTIVE']).default('TRIAL'),
  durationDays: z.coerce.number().int().min(1).max(3650).optional(),
  autoRenew: z.boolean().default(true),
});

export class AssignSubscriptionDto extends createZodDto(assignSubscriptionSchema) {}
