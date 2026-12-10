import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { REQUEST_ID_HEADER } from '../common/constants/headers.constants';
import { Public } from '../common/decorators/public.decorator';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { AuthService, type RequestMetadata } from './auth.service';
import type { AuthenticatedUser } from './auth.types';
import { CurrentUser, SkipTenantContext } from './decorators/auth.decorators';
import {
  ForgotPasswordDto,
  LoginDto,
  MfaEnrollDto,
  MfaVerifyDto,
  RefreshTokenDto,
  RegisterDto,
  ResetPasswordDto,
  UpdateProfileDto,
  VerifyEmailDto,
} from './dto/auth.dto';

function extractMeta(req: Request): RequestMetadata {
  const reqId = req.headers[REQUEST_ID_HEADER];
  const userAgent = req.headers['user-agent'];
  return {
    requestId: typeof reqId === 'string' ? reqId : undefined,
    ipAddress: req.ip,
    userAgent: typeof userAgent === 'string' ? userAgent : undefined,
  };
}

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Register a new user account via Supabase Auth' })
  @ApiResponse({ status: 201, description: 'User account created' })
  async register(@Body() dto: RegisterDto, @Req() req: Request) {
    return {
      message: 'User registered successfully',
      data: await this.authService.register(dto, extractMeta(req)),
    };
  }

  @Post('verify-email')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verify email address using OTP or token hash' })
  async verifyEmail(@Body() dto: VerifyEmailDto, @Req() req: Request) {
    return {
      message: 'Email verified successfully',
      data: await this.authService.verifyEmail(dto, extractMeta(req)),
    };
  }

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: 'Authenticate user and issue Supabase session' })
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    return {
      message: 'Login successful',
      data: await this.authService.login(dto, extractMeta(req)),
    };
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Refresh Supabase access and refresh tokens' })
  async refresh(@Body() dto: RefreshTokenDto, @Req() req: Request) {
    return {
      message: 'Session refreshed successfully',
      data: await this.authService.refresh(dto, extractMeta(req)),
    };
  }

  @Post('logout')
  @SkipTenantContext()
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({ summary: 'Logout and revoke current session' })
  async logout(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return {
      message: 'Logout successful',
      data: await this.authService.logout(user, extractMeta(req)),
    };
  }

  @Post('forgot-password')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Request password recovery email',
    description: 'Returns a generic response without leaking whether the email is registered.',
  })
  async forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    const result = await this.authService.forgotPassword(dto, extractMeta(req));
    return {
      message: result.message,
      data: { accepted: result.accepted },
    };
  }

  @Post('reset-password')
  @SkipTenantContext()
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({
    summary: 'Reset password for authenticated recovery session and revoke all sessions',
  })
  async resetPassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ResetPasswordDto,
    @Req() req: Request,
  ) {
    return {
      message: 'Password updated successfully',
      data: await this.authService.resetPassword(user, dto, extractMeta(req)),
    };
  }

  @Get('me')
  @SkipTenantContext()
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({ summary: 'Get authenticated user profile and tenant memberships' })
  async getMe(@CurrentUser() user: AuthenticatedUser) {
    return {
      message: 'User profile retrieved',
      data: await this.authService.getMe(user),
    };
  }

  @Patch('me')
  @SkipTenantContext()
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({ summary: 'Update authenticated user profile' })
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
    @Req() req: Request,
  ) {
    return {
      message: 'Profile updated successfully',
      data: await this.authService.updateMe(user, dto, extractMeta(req)),
    };
  }

  @Post('mfa/enroll')
  @SkipTenantContext()
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({ summary: 'Enroll TOTP MFA factor via Supabase Auth' })
  async enrollMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MfaEnrollDto,
    @Req() req: Request,
  ) {
    return {
      message: 'MFA enrollment initiated',
      data: await this.authService.enrollMfa(user, dto, extractMeta(req)),
    };
  }

  @Post('mfa/verify')
  @SkipTenantContext()
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({ summary: 'Verify TOTP MFA challenge and upgrade session to aal2' })
  async verifyMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MfaVerifyDto,
    @Req() req: Request,
  ) {
    return {
      message: 'MFA verified successfully',
      data: await this.authService.verifyMfa(user, dto, extractMeta(req)),
    };
  }

  @Get('sessions')
  @SkipTenantContext()
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({ summary: 'List active and recent sessions for the authenticated user' })
  async listSessions(@CurrentUser() user: AuthenticatedUser) {
    return {
      message: 'Sessions retrieved',
      data: await this.authService.listSessions(user),
    };
  }

  @Delete('sessions/:sessionId')
  @SkipTenantContext()
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({ summary: 'Revoke a specific user session' })
  async revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Req() req: Request,
  ) {
    return {
      message: 'Session revoked successfully',
      data: await this.authService.revokeSession(user, sessionId, extractMeta(req)),
    };
  }

  @Post('sessions/revoke-all')
  @SkipTenantContext()
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({ summary: 'Revoke all active sessions for the authenticated user' })
  async revokeAllSessions(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return {
      message: 'All sessions revoked successfully',
      data: await this.authService.revokeAllSessions(user, extractMeta(req)),
    };
  }

  @Get('login-history')
  @SkipTenantContext()
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({ summary: 'Retrieve login and authentication audit history for current user' })
  async getLoginHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    return {
      message: 'Login history retrieved',
      data: await this.authService.getLoginHistory(user, query.page, query.limit),
    };
  }
}
