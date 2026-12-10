import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { TenantRequestContext } from '../../auth/auth.types';
import { CurrentTenant, RequirePermissions } from '../../auth/decorators/auth.decorators';
import {
  IDEMPOTENCY_KEY_HEADER,
  REQUEST_ID_HEADER,
} from '../../common/constants/headers.constants';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import {
  CancelInvoiceDto,
  CreateExchangeDto,
  CreateInvoiceDto,
  CreateRefundDto,
  CreateSalesReturnDto,
  InspectSalesReturnDto,
  ListInvoicesQueryDto,
  RecordPaymentsDto,
  ShareInvoiceDto,
  UpdateDraftInvoiceDto,
  VerifyPaymentDto,
} from '../dto/sales.dto';
import { InvoicesService } from '../services/invoices.service';
import { PaymentsService } from '../services/payments.service';
import { ReturnsExchangesService } from '../services/returns-exchanges.service';

@ApiTags('Sales, Billing, Payments, Returns & Exchanges')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('sales')
export class SalesController {
  constructor(
    private readonly invoicesService: InvoicesService,
    private readonly paymentsService: PaymentsService,
    private readonly returnsExchangesService: ReturnsExchangesService,
  ) {}

  @Post('invoices')
  @RequirePermissions('sales:create')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({
    summary:
      'Create a sales invoice (save draft or immediately confirm with atomic stock deduction)',
  })
  async createInvoice(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateInvoiceDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: dto.saveAsDraft ? 'Draft invoice saved' : 'Sales invoice confirmed',
      data: await this.invoicesService.createInvoice(
        tenant,
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('invoices')
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'List and search branch invoices with pagination' })
  async listInvoices(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: ListInvoicesQueryDto,
  ) {
    const result = await this.invoicesService.listInvoices(tenant, query);
    return {
      message: 'Invoices retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get('invoices/:id')
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'Get invoice details including line items and payments' })
  async getInvoice(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Invoice retrieved',
      data: await this.invoicesService.getInvoiceDetails(tenant, id),
    };
  }

  @Patch('invoices/:id/draft')
  @RequirePermissions('sales:edit')
  @ApiOperation({ summary: 'Update a DRAFT invoice before confirmation' })
  async updateDraft(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDraftInvoiceDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Draft invoice updated',
      data: await this.invoicesService.updateDraft(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('invoices/:id/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('sales:create')
  @ApiOperation({
    summary: 'Confirm a draft invoice, allocate sequence number, and deduct inventory atomically',
  })
  async confirmDraft(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Invoice confirmed',
      data: await this.invoicesService.confirmDraft(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('invoices/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('sales:cancel')
  @ApiOperation({
    summary: 'Cancel an invoice cleanly and restore inventory if previously confirmed',
  })
  async cancelInvoice(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelInvoiceDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Invoice cancelled',
      data: await this.invoicesService.cancelInvoice(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('invoices/:id/pdf')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('sales:print')
  @ApiOperation({ summary: 'Generate and store invoice PDF and enqueue PDF worker metadata' })
  async generatePdf(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Invoice PDF generated',
      data: await this.invoicesService.generateInvoicePdf(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('invoices/:id/print-data')
  @RequirePermissions('sales:print')
  @ApiOperation({ summary: 'Get structured printable tax invoice payload' })
  async getPrintData(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Invoice print data retrieved',
      data: await this.invoicesService.getPrintData(tenant, id),
    };
  }

  @Post('invoices/:id/share')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'Queue invoice delivery over WhatsApp, Email, or SMS' })
  async shareInvoice(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ShareInvoiceDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Invoice share notification queued',
      data: await this.invoicesService.shareInvoice(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('payments')
  @RequirePermissions('sales:create')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({
    summary: 'Record single or split multi-method payments with external verification gating',
  })
  async recordPayments(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: RecordPaymentsDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Payment recorded',
      data: await this.paymentsService.recordPayments(
        tenant,
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('payments/:id/verify')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('sales:approve')
  @ApiOperation({ summary: 'Confirm or fail an external payment (UPI/Card/Bank Transfer)' })
  async verifyPayment(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: VerifyPaymentDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'External payment status updated',
      data: await this.paymentsService.verifyExternalPayment(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('payments/:id/receipt')
  @RequirePermissions('sales:print')
  @ApiOperation({ summary: 'Get payment receipt and immutable payment transaction ledger entries' })
  async getReceipt(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Payment receipt retrieved',
      data: await this.paymentsService.getPaymentReceipt(tenant, id),
    };
  }

  @Post('refunds')
  @RequirePermissions('sales:create')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({ summary: 'Request a customer refund (requires sales:approve authorization)' })
  async requestRefund(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateRefundDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Refund requested',
      data: await this.paymentsService.requestRefund(
        tenant,
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('refunds')
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'List refund requests' })
  async listRefunds(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.paymentsService.listRefunds(tenant, query.page, query.limit);
    return {
      message: 'Refunds retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('refunds/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('sales:approve')
  @ApiOperation({ summary: 'Approve and process a pending refund' })
  async approveRefund(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Refund approved and processed',
      data: await this.paymentsService.approveRefund(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('returns')
  @RequirePermissions('sales:create')
  @ApiOperation({
    summary: 'Initiate a sales return (pending mandatory inspection before stock restoration)',
  })
  async createReturn(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateSalesReturnDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Sales return initiated (pending inspection)',
      data: await this.returnsExchangesService.createSalesReturn(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('returns')
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'List sales returns' })
  async listReturns(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.returnsExchangesService.listReturns(tenant, query.page, query.limit);
    return {
      message: 'Sales returns retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get('returns/:id')
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'Get sales return details' })
  async getReturn(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Sales return retrieved',
      data: await this.returnsExchangesService.getReturnDetails(tenant, id),
    };
  }

  @Post('returns/:id/inspect-and-restock')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('sales:approve', 'inventory:approve')
  @ApiOperation({
    summary: 'Verify returned jewellery inspection and restock approved items into inventory',
  })
  async inspectAndRestock(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: InspectSalesReturnDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: dto.passed
        ? 'Sales return inspected and restocked'
        : 'Sales return failed inspection and was not restocked',
      data: await this.returnsExchangesService.inspectAndRestockReturn(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('exchanges')
  @RequirePermissions('sales:create')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({
    summary: 'Create a jewellery exchange settling a verified return against a new invoice',
  })
  async createExchange(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateExchangeDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Jewellery exchange completed',
      data: await this.returnsExchangesService.createExchange(
        tenant,
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('exchanges')
  @RequirePermissions('sales:view')
  @ApiOperation({ summary: 'List jewellery exchanges' })
  async listExchanges(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.returnsExchangesService.listExchanges(
      tenant,
      query.page,
      query.limit,
    );
    return {
      message: 'Exchanges retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }
}
