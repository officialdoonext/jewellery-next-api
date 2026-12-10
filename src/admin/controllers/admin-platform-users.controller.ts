import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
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
import {
  CreatePlatformAdminDto,
  UpdatePlatformAdminPermissionsDto,
  UpdatePlatformAdminStatusDto,
} from '../dto/admin.dto';
import { AdminSecurityService } from '../services/admin-security.service';

@ApiTags('Admin - Platform Users')
@ApiBearerAuth('supabase-jwt')
@SuperAdminOnly()
@Controller('admin/platform-users')
export class AdminPlatformUsersController {
  constructor(private readonly securityService: AdminSecurityService) {}

  @Get()
  @RequirePermissions('platform_users:view')
  @ApiOperation({ summary: 'List platform administrators and permission assignments' })
  async listPlatformUsers(@CurrentPlatformAdmin() admin: PlatformAdminContext) {
    return {
      message: 'Platform administrators retrieved',
      data: await this.securityService.listPlatformUsers(admin.userId),
    };
  }

  @Post()
  @RequireMfa()
  @RequirePermissions('platform_users:create')
  @ApiOperation({ summary: 'Grant platform administrator access to an existing verified user' })
  async createPlatformUser(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Body() dto: CreatePlatformAdminDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Platform administrator provisioned',
      data: await this.securityService.createPlatformAdmin(
        admin.userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Patch(':userId/permissions')
  @RequireMfa()
  @RequirePermissions('platform_users:edit')
  @ApiOperation({ summary: 'Update custom permissions and MFA requirement for a platform admin' })
  async updatePermissions(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: UpdatePlatformAdminPermissionsDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Platform administrator permissions updated',
      data: await this.securityService.updatePlatformAdminPermissions(
        admin.userId,
        userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Patch(':userId/status')
  @RequireMfa()
  @RequirePermissions('platform_users:edit')
  @ApiOperation({ summary: 'Activate or suspend a platform administrator' })
  async updateStatus(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: UpdatePlatformAdminStatusDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Platform administrator status updated',
      data: await this.securityService.updatePlatformAdminStatus(
        admin.userId,
        userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
