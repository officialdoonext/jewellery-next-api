import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { CreateTransferDto, RejectTransferDto } from '../dto/inventory.dto';
import { TransfersService } from '../services/transfers.service';

@ApiTags('Inventory - Transfers')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('inventory/transfers')
export class TransfersController {
  constructor(private readonly transfersService: TransfersService) {}

  @Post()
  @RequirePermissions('inventory:create')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({ summary: 'Request an inter-branch stock transfer' })
  async createTransfer(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateTransferDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock transfer requested',
      data: await this.transfersService.createTransfer(
        tenant,
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get()
  @RequirePermissions('inventory:view')
  @ApiOperation({ summary: 'List inter-branch stock transfers' })
  async listTransfers(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.transfersService.listTransfers(tenant, query.page, query.limit);
    return {
      message: 'Stock transfers retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('inventory:approve')
  @ApiOperation({ summary: 'Approve a requested stock transfer' })
  async approveTransfer(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock transfer approved',
      data: await this.transfersService.approveTransfer(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post(':id/dispatch')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('inventory:edit')
  @ApiOperation({
    summary:
      'Dispatch approved transfer (atomically deducts source branch stock and sets IN_TRANSIT)',
  })
  async dispatchTransfer(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock transfer dispatched',
      data: await this.transfersService.dispatchTransfer(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post(':id/receive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('inventory:edit')
  @ApiOperation({
    summary: 'Receive in-transit transfer (atomically credits destination branch stock)',
  })
  async receiveTransfer(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock transfer received',
      data: await this.transfersService.receiveTransfer(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('inventory:approve')
  @ApiOperation({ summary: 'Reject a pending stock transfer' })
  async rejectTransfer(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RejectTransferDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock transfer rejected',
      data: await this.transfersService.rejectTransfer(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('inventory:cancel')
  @ApiOperation({ summary: 'Cancel an undispatched stock transfer' })
  async cancelTransfer(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock transfer cancelled',
      data: await this.transfersService.cancelTransfer(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
