import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';

export const createInvitationSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(255)
      .transform((v) => v.toLowerCase()),
    fullName: z.string().trim().min(2).max(150).optional(),
    mobileNumber: z.string().trim().min(7).max(32).optional(),
    roleId: z.string().uuid(),
    hasAllBranchAccess: z.boolean().default(false),
    branchIds: z.array(z.string().uuid()).default([]),
    expiresInHours: z.coerce.number().int().min(1).max(168).default(72),
  })
  .refine((data) => data.hasAllBranchAccess || data.branchIds.length > 0, {
    message: 'Provide at least one branchId unless hasAllBranchAccess is true',
    path: ['branchIds'],
  });
export class CreateInvitationDto extends createZodDto(createInvitationSchema) {}

export const acceptInvitationSchema = z.object({
  token: z.string().trim().min(16).max(256),
});
export class AcceptInvitationDto extends createZodDto(acceptInvitationSchema) {}

export const updateEmployeeStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});
export class UpdateEmployeeStatusDto extends createZodDto(updateEmployeeStatusSchema) {}
