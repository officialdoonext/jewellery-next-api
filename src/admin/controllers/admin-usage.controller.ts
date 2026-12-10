import { Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PlatformAdminContext } from '../../auth/auth.types';
import {
  CurrentPlatformAdmin,
  RequirePermissions,
  SuperAdminOnly,
} from '../../auth/decorators/auth.decorators';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { AdminUsageService } from '../services/admin-usage.service';

@ApiTags('Admin - Usage')
@ApiBearerAuth('supabase-jwt')
@SuperAdminOnly()
@Controller('admin/usage')
export class AdminUsageController {
  constructor(private readonly usageService: AdminUsageService) {}

  @Get('platform')
  @RequirePermissions('platform_usage:view')
  @ApiOperation({ summary: 'Get precomputed global platform usage snapshots' })
  async getPlatformUsage(@CurrentPlatformAdmin() admin: PlatformAdminContext) {
    return {
      message: 'Platform usage retrieved',
      data: await this.usageService.getPlatformUsage(admin.userId),
    };
  }

  @Get('tenants')
  @RequirePermissions('platform_usage:view')
  @ApiOperation({ summary: 'List tenant usage consumption snapshots' })
  async listTenantUsage(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.usageService.listTenantUsage(admin.userId, query.page, query.limit);
    return {
      message: 'Tenant usage retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('snapshots')
  @RequirePermissions('platform_usage:create')
  @ApiOperation({ summary: 'Compute and store today platform usage snapshot' })
  async computeSnapshot(@CurrentPlatformAdmin() admin: PlatformAdminContext) {
    return {
      message: 'Platform usage snapshot computed',
      data: await this.usageService.computeGlobalUsageSnapshot(admin.userId),
    };
  }
}
