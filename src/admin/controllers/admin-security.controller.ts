import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { PlatformAdminContext } from '../../auth/auth.types';
import {
  CurrentPlatformAdmin,
  RequireMfa,
  RequirePermissions,
  SuperAdminOnly,
} from '../../auth/decorators/auth.decorators';
import { REQUEST_ID_HEADER } from '../../common/constants/headers.constants';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { AdminSecurityService } from '../services/admin-security.service';

@ApiTags('Admin - Security')
@ApiBearerAuth('supabase-jwt')
@SuperAdminOnly()
@Controller('admin/security')
export class AdminSecurityController {
  constructor(private readonly securityService: AdminSecurityService) {}

  @Get('events')
  @RequirePermissions('platform_security:view')
  @ApiOperation({ summary: 'View platform security events and suspicious activity' })
  async listSecurityEvents(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.securityService.listAuditLogs(admin.userId, {
      page: query.page,
      limit: query.limit,
    });
    return {
      message: 'Security events retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get('failed-logins')
  @RequirePermissions('platform_security:view')
  @ApiOperation({ summary: 'List failed authentication attempts across the platform' })
  async listFailedLogins(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.securityService.listFailedLogins(
      admin.userId,
      query.page,
      query.limit,
    );
    return {
      message: 'Failed login attempts retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get('sessions')
  @RequirePermissions('platform_security:view')
  @ApiOperation({ summary: 'List active admin and user sessions' })
  async listSessions(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.securityService.listActiveSessions(
      admin.userId,
      query.page,
      query.limit,
    );
    return {
      message: 'Active sessions retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('sessions/:id/revoke')
  @RequireMfa()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('platform_security:edit')
  @ApiOperation({ summary: 'Force-revoke an active session for security incident response' })
  async revokeSession(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Session revoked by security administrator',
      data: await this.securityService.revokeSessionByAdmin(
        admin.userId,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
