import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PlatformAdminContext } from '../../auth/auth.types';
import {
  CurrentPlatformAdmin,
  RequirePermissions,
  SuperAdminOnly,
} from '../../auth/decorators/auth.decorators';
import { AdminAuditLogsQueryDto } from '../dto/admin.dto';
import { AdminSecurityService } from '../services/admin-security.service';

@ApiTags('Admin - Audit Logs')
@ApiBearerAuth('supabase-jwt')
@SuperAdminOnly()
@Controller('admin/audit-logs')
export class AdminAuditLogsController {
  constructor(private readonly securityService: AdminSecurityService) {}

  @Get()
  @RequirePermissions('audit_logs:view')
  @ApiOperation({ summary: 'Query immutable platform and tenant security audit logs' })
  async listAuditLogs(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: AdminAuditLogsQueryDto,
  ) {
    const result = await this.securityService.listAuditLogs(admin.userId, query);
    return {
      message: 'Audit logs retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }
}
