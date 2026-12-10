import {
  Body,
  Controller,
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
import {
  AdminCreateTenantDto,
  AdminListTenantsQueryDto,
  AdminUpdateTenantDto,
  SuspendTenantDto,
} from '../dto/admin.dto';
import { AdminTenantsService } from '../services/admin-tenants.service';

@ApiTags('Admin - Tenants')
@ApiBearerAuth('supabase-jwt')
@SuperAdminOnly()
@Controller('admin/tenants')
export class AdminTenantsController {
  constructor(private readonly adminTenantsService: AdminTenantsService) {}

  @Get()
  @RequirePermissions('platform_tenants:view')
  @ApiOperation({ summary: 'List, search, filter, and sort all registered jewellery tenants' })
  async listTenants(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: AdminListTenantsQueryDto,
  ) {
    const result = await this.adminTenantsService.listTenants(admin.userId, query);
    return {
      message: 'Tenants retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post()
  @RequireMfa()
  @RequirePermissions('platform_tenants:create')
  @ApiOperation({ summary: 'Manually create a tenant, owner membership, branch, and subscription' })
  async createTenant(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Body() dto: AdminCreateTenantDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Tenant created successfully',
      data: await this.adminTenantsService.createTenantManually(
        admin.userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get(':id')
  @RequirePermissions('platform_tenants:view')
  @ApiOperation({ summary: 'View tenant profile, settings, and counts' })
  async getTenant(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Tenant details retrieved',
      data: await this.adminTenantsService.getTenantDetails(admin.userId, id),
    };
  }

  @Patch(':id')
  @RequirePermissions('platform_tenants:edit')
  @ApiOperation({ summary: 'Edit tenant details' })
  async updateTenant(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminUpdateTenantDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Tenant updated successfully',
      data: await this.adminTenantsService.updateTenant(
        admin.userId,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Patch(':id/activate')
  @RequireMfa()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('platform_tenants:edit')
  @ApiOperation({ summary: 'Activate a pending or inactive tenant' })
  async activateTenant(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Tenant activated',
      data: await this.adminTenantsService.activateTenant(
        admin.userId,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Patch(':id/suspend')
  @RequireMfa()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('platform_tenants:edit')
  @ApiOperation({
    summary: 'Suspend a tenant (preserves financial and business records while blocking access)',
  })
  async suspendTenant(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SuspendTenantDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Tenant suspended',
      data: await this.adminTenantsService.suspendTenant(
        admin.userId,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Patch(':id/reactivate')
  @RequireMfa()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('platform_tenants:edit')
  @ApiOperation({ summary: 'Reactivate a suspended tenant' })
  async reactivateTenant(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Tenant reactivated',
      data: await this.adminTenantsService.reactivateTenant(
        admin.userId,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get(':id/branches')
  @RequirePermissions('platform_tenants:view')
  @ApiOperation({ summary: 'List branches of a specific tenant' })
  async getTenantBranches(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.adminTenantsService.listTenantBranches(
      admin.userId,
      id,
      query.page,
      query.limit,
    );
    return {
      message: 'Tenant branches retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get(':id/employees')
  @RequirePermissions('platform_tenants:view')
  @ApiOperation({ summary: 'List employees of a specific tenant' })
  async getTenantEmployees(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.adminTenantsService.listTenantEmployees(
      admin.userId,
      id,
      query.page,
      query.limit,
    );
    return {
      message: 'Tenant employees retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get(':id/subscription')
  @RequirePermissions('platform_tenants:view')
  @ApiOperation({ summary: 'View tenant current subscription' })
  async getTenantSubscription(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Tenant subscription retrieved',
      data: await this.adminTenantsService.getTenantSubscription(admin.userId, id),
    };
  }

  @Get(':id/usage')
  @RequirePermissions('platform_tenants:view')
  @ApiOperation({ summary: 'View tenant usage history' })
  async getTenantUsage(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Tenant usage retrieved',
      data: await this.adminTenantsService.getTenantUsage(admin.userId, id),
    };
  }

  @Get(':id/activity')
  @RequirePermissions('platform_tenants:view')
  @ApiOperation({ summary: 'View tenant audit activity logs' })
  async getTenantActivity(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.adminTenantsService.getTenantActivity(
      admin.userId,
      id,
      query.page,
      query.limit,
    );
    return {
      message: 'Tenant activity retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }
}
