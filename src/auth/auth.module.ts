import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { MfaGuard } from './guards/mfa.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { SuperAdminGuard } from './guards/super-admin.guard';
import { TenantContextGuard } from './guards/tenant-context.guard';
import { JwtVerifierService } from './jwt-verifier.service';
import { SUPABASE_AUTH_PORT } from './supabase-auth.port';
import { SupabaseAuthService } from './supabase-auth.service';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    JwtVerifierService,
    SupabaseAuthService,
    {
      provide: SUPABASE_AUTH_PORT,
      useExisting: SupabaseAuthService,
    },
    AuthRepository,
    AuthService,
    JwtAuthGuard,
    TenantContextGuard,
    PermissionsGuard,
    MfaGuard,
    SuperAdminGuard,
  ],
  exports: [
    JwtVerifierService,
    SUPABASE_AUTH_PORT,
    AuthRepository,
    AuthService,
    JwtAuthGuard,
    TenantContextGuard,
    PermissionsGuard,
    MfaGuard,
    SuperAdminGuard,
  ],
})
export class AuthModule {}
