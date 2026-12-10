import { z } from 'zod';
import { createZodDto } from '../../common/dto/zod-dto';

const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number');

export const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(255)
    .transform((v) => v.toLowerCase()),
  password: passwordSchema,
  fullName: z.string().trim().min(2).max(150),
  mobileNumber: z.string().trim().min(7).max(32).optional(),
});
export class RegisterDto extends createZodDto(registerSchema) {}

export const verifyEmailSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(255)
      .transform((v) => v.toLowerCase())
      .optional(),
    token: z.string().trim().min(4).max(64).optional(),
    tokenHash: z.string().trim().min(8).max(256).optional(),
  })
  .refine((data) => Boolean(data.tokenHash || (data.email && data.token)), {
    message: 'Provide either tokenHash or both email and verification token',
  });
export class VerifyEmailDto extends createZodDto(verifyEmailSchema) {}

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(255)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
});
export class LoginDto extends createZodDto(loginSchema) {}

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(10),
});
export class RefreshTokenDto extends createZodDto(refreshTokenSchema) {}

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(255)
    .transform((v) => v.toLowerCase()),
  redirectTo: z.string().url().optional(),
});
export class ForgotPasswordDto extends createZodDto(forgotPasswordSchema) {}

export const resetPasswordSchema = z.object({
  newPassword: passwordSchema,
});
export class ResetPasswordDto extends createZodDto(resetPasswordSchema) {}

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  mobileNumber: z.string().trim().min(7).max(32).nullable().optional(),
  avatarKey: z.string().trim().max(512).nullable().optional(),
});
export class UpdateProfileDto extends createZodDto(updateProfileSchema) {}

export const mfaEnrollSchema = z.object({
  friendlyName: z.string().trim().min(2).max(80).optional(),
});
export class MfaEnrollDto extends createZodDto(mfaEnrollSchema) {}

export const mfaVerifySchema = z.object({
  factorId: z.string().trim().min(4).max(128),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'TOTP code must be 6 digits'),
});
export class MfaVerifyDto extends createZodDto(mfaVerifySchema) {}
