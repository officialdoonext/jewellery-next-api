import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { TenantRequestContext } from '../auth/auth.types';
import { CurrentTenant, RequirePermissions } from '../auth/decorators/auth.decorators';
import { REQUEST_ID_HEADER } from '../common/constants/headers.constants';
import { UpdateCurrentTenantDto } from './dto/tenants.dto';
import { TenantsService } from './tenants.service';

@ApiTags('Tenants')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get('current')
  @RequirePermissions('tenants:view')
  @ApiOperation({
    summary: 'Get current verified tenant, business profile, settings, and subscription',
  })
  async getCurrent(@CurrentTenant() tenant: TenantRequestContext) {
    return {
      message: 'Tenant details retrieved',
      data: await this.tenantsService.getCurrentTenant(
        tenant.tenantId,
        tenant.userId,
        tenant.hasAllBranchAccess,
      ),
    };
  }

  @Patch('current')
  @RequirePermissions('tenants:edit')
  @ApiOperation({ summary: 'Update current tenant business profile and financial settings' })
  async updateCurrent(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: UpdateCurrentTenantDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    const userAgent = req.headers['user-agent'];
    return {
      message: 'Tenant profile updated successfully',
      data: await this.tenantsService.updateCurrentTenant(tenant.tenantId, tenant.userId, dto, {
        requestId: typeof reqId === 'string' ? reqId : undefined,
        ipAddress: req.ip,
        userAgent: typeof userAgent === 'string' ? userAgent : undefined,
      }),
    };
  }
}
