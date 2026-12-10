import {
  Body,
  Controller,
  Delete,
  Get,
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
import { CreatePlanDto, UpdatePlanDto } from '../dto/admin.dto';
import { AdminPlansService } from '../services/admin-plans.service';

@ApiTags('Admin - Plans')
@ApiBearerAuth('supabase-jwt')
@SuperAdminOnly()
@Controller('admin/plans')
export class AdminPlansController {
  constructor(private readonly plansService: AdminPlansService) {}

  @Get()
  @RequirePermissions('platform_plans:view')
  @ApiOperation({ summary: 'List subscription plans and feature entitlements' })
  async listPlans(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query('includeArchived') includeArchived?: string,
  ) {
    return {
      message: 'Subscription plans retrieved',
      data: await this.plansService.listPlans(admin.userId, includeArchived === 'true'),
    };
  }

  @Post()
  @RequireMfa()
  @RequirePermissions('platform_plans:create')
  @ApiOperation({ summary: 'Create a new SaaS subscription plan with limits and features' })
  async createPlan(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Body() dto: CreatePlanDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Subscription plan created',
      data: await this.plansService.createPlan(
        admin.userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get(':id')
  @RequirePermissions('platform_plans:view')
  @ApiOperation({ summary: 'View plan details and feature flags' })
  async getPlan(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Subscription plan retrieved',
      data: await this.plansService.getPlanById(admin.userId, id),
    };
  }

  @Patch(':id')
  @RequireMfa()
  @RequirePermissions('platform_plans:edit')
  @ApiOperation({ summary: 'Update subscription plan pricing, limits, and features' })
  async updatePlan(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePlanDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Subscription plan updated',
      data: await this.plansService.updatePlan(
        admin.userId,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Delete(':id')
  @RequireMfa()
  @RequirePermissions('platform_plans:delete')
  @ApiOperation({
    summary: 'Archive a subscription plan (preserves existing subscriber references)',
  })
  async archivePlan(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Subscription plan archived',
      data: await this.plansService.archivePlan(
        admin.userId,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
