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
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { TenantRequestContext } from '../../auth/auth.types';
import { CurrentTenant, RequirePermissions } from '../../auth/decorators/auth.decorators';
import { REQUEST_ID_HEADER } from '../../common/constants/headers.constants';
import { CreateMetalRateDto, ListRatesQueryDto } from '../dto/rates.dto';
import { RatesService } from '../services/rates.service';

@ApiTags('Gold & Silver Rates')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('rates')
export class RatesController {
  constructor(private readonly ratesService: RatesService) {}

  @Post('gold')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Submit a daily gold rate (requires approval before becoming active)' })
  async createGoldRate(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateMetalRateDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Gold rate submitted for approval',
      data: await this.ratesService.createGoldRate(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('gold')
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'List historical and current gold rates' })
  async listGoldRates(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: ListRatesQueryDto,
  ) {
    const result = await this.ratesService.listGoldRates(tenant, query);
    return {
      message: 'Gold rates retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Patch('gold/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products:approve')
  @ApiOperation({
    summary: 'Approve a gold rate and supersede prior active rate for that purity/branch',
  })
  async approveGoldRate(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Gold rate approved',
      data: await this.ratesService.approveGoldRate(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('silver')
  @RequirePermissions('products:edit')
  @ApiOperation({
    summary: 'Submit a daily silver rate (requires approval before becoming active)',
  })
  async createSilverRate(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateMetalRateDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Silver rate submitted for approval',
      data: await this.ratesService.createSilverRate(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('silver')
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'List historical and current silver rates' })
  async listSilverRates(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: ListRatesQueryDto,
  ) {
    const result = await this.ratesService.listSilverRates(tenant, query);
    return {
      message: 'Silver rates retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Patch('silver/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products:approve')
  @ApiOperation({ summary: 'Approve a silver rate' })
  async approveSilverRate(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Silver rate approved',
      data: await this.ratesService.approveSilverRate(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('effective')
  @RequirePermissions('products:view')
  @ApiOperation({
    summary:
      'Get currently effective approved gold and silver rates (branch override or tenant default)',
  })
  async getEffectiveRates(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query('branchId') branchId?: string,
  ) {
    return {
      message: 'Effective metal rates retrieved',
      data: await this.ratesService.getEffectiveRates(tenant, branchId ?? tenant.activeBranchId),
    };
  }
}
