import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { TenantRequestContext } from '../auth/auth.types';
import { CurrentTenant, RequirePermissions } from '../auth/decorators/auth.decorators';
import { REQUEST_ID_HEADER } from '../common/constants/headers.constants';
import { Public } from '../common/decorators/public.decorator';
import { AssignSubscriptionDto } from './dto/subscriptions.dto';
import { SubscriptionsService } from './subscriptions.service';

@ApiTags('Subscriptions')
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Get('plans')
  @Public()
  @ApiOperation({ summary: 'List active public subscription plans, limits, and features' })
  async listPlans() {
    return {
      message: 'Subscription plans retrieved',
      data: await this.subscriptionsService.listPublicPlans(),
    };
  }

  @Get('current')
  @RequirePermissions('subscriptions:view')
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({
    summary: 'Get active tenant subscription, limits, usage, and feature availability',
  })
  async getCurrent(@CurrentTenant() tenant: TenantRequestContext) {
    return {
      message: 'Current subscription retrieved',
      data: await this.subscriptionsService.getCurrentSubscription(tenant.tenantId, tenant.userId),
    };
  }

  @Post('assign')
  @RequirePermissions('subscriptions:edit')
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({ summary: 'Assign or switch subscription plan for the current tenant' })
  async assignPlan(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: AssignSubscriptionDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Subscription assigned successfully',
      data: await this.subscriptionsService.assignSubscriptionForTenant(
        tenant.tenantId,
        tenant.userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
