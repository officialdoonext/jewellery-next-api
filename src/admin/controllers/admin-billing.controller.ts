import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { CreateBillingInvoiceDto, RefundPaymentDto } from '../dto/admin.dto';
import { AdminBillingService } from '../services/admin-billing.service';

@ApiTags('Admin - Billing')
@ApiBearerAuth('supabase-jwt')
@SuperAdminOnly()
@Controller('admin/billing')
export class AdminBillingController {
  constructor(private readonly billingService: AdminBillingService) {}

  @Get('invoices')
  @RequirePermissions('platform_billing:view')
  @ApiOperation({ summary: 'List subscription billing invoices' })
  async listInvoices(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: PaginationQueryDto,
    @Query('tenantId') tenantId?: string,
  ) {
    const result = await this.billingService.listInvoices(
      admin.userId,
      query.page,
      query.limit,
      tenantId,
    );
    return {
      message: 'Billing invoices retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('invoices')
  @RequireMfa()
  @RequirePermissions('platform_billing:create')
  @ApiOperation({ summary: 'Create an open subscription billing invoice' })
  async createInvoice(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Body() dto: CreateBillingInvoiceDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Billing invoice created',
      data: await this.billingService.createInvoice(
        admin.userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('payments')
  @RequirePermissions('platform_billing:view')
  @ApiOperation({ summary: 'List subscription payment history' })
  async listPayments(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: PaginationQueryDto,
    @Query('status') status?: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED',
    @Query('tenantId') tenantId?: string,
  ) {
    const result = await this.billingService.listPayments(
      admin.userId,
      query.page,
      query.limit,
      status,
      tenantId,
    );
    return {
      message: 'Subscription payments retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get('payments/failed')
  @RequirePermissions('platform_billing:view')
  @ApiOperation({ summary: 'List failed subscription payments' })
  async listFailedPayments(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.billingService.listPayments(
      admin.userId,
      query.page,
      query.limit,
      'FAILED',
    );
    return {
      message: 'Failed payments retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('payments/:id/refund')
  @RequireMfa()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('platform_billing:edit')
  @ApiOperation({ summary: 'Record a partial or full subscription payment refund' })
  async refundPayment(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RefundPaymentDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Payment refund recorded',
      data: await this.billingService.refundPayment(
        admin.userId,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
