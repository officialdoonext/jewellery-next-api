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
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import {
  ConvertQuotationDto,
  CreateOrderDto,
  CreateQuotationDto,
  UpdateOrderStatusDto,
  UpdateQuotationDto,
} from '../dto/sales.dto';
import { OrdersService } from '../services/orders.service';
import { QuotationsService } from '../services/quotations.service';

@ApiTags('Sales - Orders & Quotations')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('sales')
export class OrdersQuotationsController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly quotationsService: QuotationsService,
  ) {}

  @Post('orders')
  @RequirePermissions('sales:create')
  @ApiOperation({ summary: 'Create a custom jewellery order with optional advance payment' })
  async createOrder(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateOrderDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Custom order created',
      data: await this.ordersService.createOrder(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('orders')
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'List custom jewellery orders' })
  async listOrders(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
    @Query('branchId') branchId?: string,
  ) {
    const result = await this.ordersService.listOrders(tenant, query.page, query.limit, branchId);
    return {
      message: 'Orders retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get('orders/:id')
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'Get order details, custom specifications, and status history' })
  async getOrder(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Order retrieved',
      data: await this.ordersService.getOrderDetails(tenant, id),
    };
  }

  @Patch('orders/:id/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('sales:edit')
  @ApiOperation({ summary: 'Advance or update custom order lifecycle status' })
  async updateOrderStatus(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateOrderStatusDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Order status updated',
      data: await this.ordersService.updateOrderStatus(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('quotations')
  @RequirePermissions('sales:create')
  @ApiOperation({ summary: 'Create a jewellery price quotation with expiry date' })
  async createQuotation(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateQuotationDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Quotation created',
      data: await this.quotationsService.createQuotation(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('quotations')
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'List quotations' })
  async listQuotations(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
    @Query('branchId') branchId?: string,
  ) {
    const result = await this.quotationsService.listQuotations(
      tenant,
      query.page,
      query.limit,
      branchId,
    );
    return {
      message: 'Quotations retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get('quotations/:id')
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'Get quotation details and line items' })
  async getQuotation(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Quotation retrieved',
      data: await this.quotationsService.getQuotationDetails(tenant, id),
    };
  }

  @Patch('quotations/:id')
  @RequirePermissions('sales:edit')
  @ApiOperation({ summary: 'Update an active unconverted quotation' })
  async updateQuotation(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateQuotationDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Quotation updated',
      data: await this.quotationsService.updateQuotation(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('quotations/:id/convert')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('sales:create')
  @ApiOperation({ summary: 'Convert an unexpired quotation into a custom Order or Invoice' })
  async convertQuotation(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ConvertQuotationDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: `Quotation converted to ${dto.target}`,
      data: await this.quotationsService.convertQuotation(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
