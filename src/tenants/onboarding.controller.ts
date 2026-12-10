import { Body, Controller, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, SkipTenantContext } from '../auth/decorators/auth.decorators';
import { REQUEST_ID_HEADER } from '../common/constants/headers.constants';
import { OnboardBusinessDto } from './dto/tenants.dto';
import { TenantsService } from './tenants.service';

@ApiTags('Onboarding')
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Post('business')
  @SkipTenantContext()
  @ApiBearerAuth('supabase-jwt')
  @ApiOperation({
    summary: 'Onboard a new jewellery business tenant',
    description:
      'Atomically creates tenant, owner membership (BUSINESS_OWNER), business profile, settings, first branch, and initial subscription.',
  })
  @ApiResponse({ status: 201, description: 'Business onboarded successfully' })
  async onboardBusiness(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: OnboardBusinessDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    const userAgent = req.headers['user-agent'];
    return {
      message: 'Business onboarded successfully',
      data: await this.tenantsService.onboardBusiness(user, dto, {
        requestId: typeof reqId === 'string' ? reqId : undefined,
        ipAddress: req.ip,
        userAgent: typeof userAgent === 'string' ? userAgent : undefined,
      }),
    };
  }
}
