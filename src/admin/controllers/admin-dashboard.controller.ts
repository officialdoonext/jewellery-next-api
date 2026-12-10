import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PlatformAdminContext } from '../../auth/auth.types';
import {
  CurrentPlatformAdmin,
  RequirePermissions,
  SuperAdminOnly,
} from '../../auth/decorators/auth.decorators';
import { DateRangeQueryDto } from '../dto/admin.dto';
import { AdminDashboardService } from '../services/admin-dashboard.service';

@ApiTags('Admin - Dashboard')
@ApiBearerAuth('supabase-jwt')
@SuperAdminOnly()
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dashboardService: AdminDashboardService) {}

  @Get()
  @RequirePermissions('platform_dashboard:view')
  @ApiOperation({
    summary: 'Get SaaS platform KPIs, MRR, revenue, tenant counts, renewals, and usage summary',
  })
  async getDashboard(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: DateRangeQueryDto,
  ) {
    return {
      message: 'Platform dashboard summary retrieved',
      data: await this.dashboardService.getDashboard(admin.userId, query.from, query.to),
    };
  }
}
