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
  AdminAssignSubscriptionDto,
  CancelSubscriptionDto,
  ChangeSubscriptionPlanDto,
  RenewSubscriptionDto,
  UpdateTrialDto,
} from '../dto/admin.dto';
import { AdminSubscriptionsService } from '../services/admin-subscriptions.service';

@ApiTags('Admin - Subscriptions')
@ApiBearerAuth('supabase-jwt')
@SuperAdminOnly()
@Controller('admin/subscriptions')
export class AdminSubscriptionsController {
  constructor(private readonly adminSubscriptionsService: AdminSubscriptionsService) {}

  @Get()
  @RequirePermissions('platform_plans:view')
  @ApiOperation({ summary: 'List all tenant subscriptions' })
  async listSubscriptions(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: PaginationQueryDto,
    @Query('status') status?: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED',
  ) {
    const result = await this.adminSubscriptionsService.listSubscriptions(
      admin.userId,
      query.page,
      query.limit,
      status,
    );
    return {
      message: 'Subscriptions retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('assign')
  @RequireMfa()
  @RequirePermissions('platform_plans:edit')
  @ApiOperation({ summary: 'Assign a subscription plan and optional overrides to a tenant' })
  async assignSubscription(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Body() dto: AdminAssignSubscriptionDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Subscription assigned',
      data: await this.adminSubscriptionsService.assignSubscription(
        admin.userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post(':id/upgrade')
  @RequireMfa()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('platform_plans:edit')
  @ApiOperation({ summary: 'Upgrade a tenant subscription plan' })
  async upgrade(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ChangeSubscriptionPlanDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Subscription upgraded',
      data: await this.adminSubscriptionsService.changePlan(
        admin.userId,
        id,
        dto,
        'UPGRADE',
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post(':id/downgrade')
  @RequireMfa()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('platform_plans:edit')
  @ApiOperation({
    summary: 'Downgrade a tenant subscription plan (validates current usage limits)',
  })
  async downgrade(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ChangeSubscriptionPlanDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Subscription downgraded',
      data: await this.adminSubscriptionsService.changePlan(
        admin.userId,
        id,
        dto,
        'DOWNGRADE',
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post(':id/renew')
  @RequireMfa()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('platform_plans:edit')
  @ApiOperation({ summary: 'Renew subscription period' })
  async renew(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RenewSubscriptionDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Subscription renewed',
      data: await this.adminSubscriptionsService.renewSubscription(
        admin.userId,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Patch(':id/trial')
  @RequireMfa()
  @RequirePermissions('platform_plans:edit')
  @ApiOperation({ summary: 'Update subscription trial duration' })
  async updateTrial(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateTrialDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Trial updated',
      data: await this.adminSubscriptionsService.updateTrial(
        admin.userId,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post(':id/cancel')
  @RequireMfa()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('platform_plans:edit')
  @ApiOperation({ summary: 'Cancel a subscription' })
  async cancel(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelSubscriptionDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Subscription cancelled',
      data: await this.adminSubscriptionsService.cancelSubscription(
        admin.userId,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
