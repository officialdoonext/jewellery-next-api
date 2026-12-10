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
import {
  CreateAdjustmentDto,
  CreateStockAuditDto,
  CreateWarehouseDto,
  ListStockQueryDto,
  RejectAdjustmentDto,
  StockMutationDto,
} from '../dto/inventory.dto';
import { AdjustmentsAuditsService } from '../services/adjustments-audits.service';
import { StockService } from '../services/stock.service';

@ApiTags('Inventory & Stock')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly stockService: StockService,
    private readonly adjustmentsAuditsService: AdjustmentsAuditsService,
  ) {}

  @Post('warehouses')
  @RequirePermissions('inventory:create')
  @ApiOperation({ summary: 'Create a vault or storage warehouse inside an authorized branch' })
  async createWarehouse(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateWarehouseDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Warehouse created',
      data: await this.stockService.createWarehouse(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('warehouses')
  @RequirePermissions('inventory:view')
  @ApiOperation({ summary: 'List warehouses for authorized branches' })
  async listWarehouses(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query('branchId') branchId?: string,
  ) {
    return {
      message: 'Warehouses retrieved',
      data: await this.stockService.listWarehouses(tenant, branchId),
    };
  }

  @Get('stock')
  @RequirePermissions('inventory:view')
  @ApiOperation({
    summary: 'Get branch-wise stock overview with pagination and low-stock filtering',
  })
  async listStock(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: ListStockQueryDto,
  ) {
    const result = await this.stockService.listBranchStock(tenant, query);
    return {
      message: 'Branch stock retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get('stock/low-alerts')
  @RequirePermissions('inventory:view')
  @ApiOperation({ summary: 'List items at or below minimum stock reorder levels' })
  async listLowStockAlerts(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: ListStockQueryDto,
  ) {
    const result = await this.stockService.listBranchStock(tenant, {
      ...query,
      lowStockOnly: true,
    });
    return {
      message: 'Low stock alerts retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('stock/opening')
  @RequirePermissions('inventory:create')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({ summary: 'Record opening stock balance for a branch' })
  async openingStock(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: StockMutationDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Opening stock recorded',
      data: await this.stockService.applyStockOperation(
        tenant,
        'OPENING',
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('stock/inward')
  @RequirePermissions('inventory:create')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({ summary: 'Record stock inward movement (idempotent & row-locked)' })
  async inwardStock(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: StockMutationDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock inward recorded',
      data: await this.stockService.applyStockOperation(
        tenant,
        'INWARD',
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('stock/outward')
  @RequirePermissions('inventory:edit')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({ summary: 'Record stock outward movement (checks available unreserved balance)' })
  async outwardStock(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: StockMutationDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock outward recorded',
      data: await this.stockService.applyStockOperation(
        tenant,
        'OUTWARD',
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('stock/reserve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('inventory:edit')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({ summary: 'Reserve unreserved stock in a branch' })
  async reserveStock(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: StockMutationDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock reserved',
      data: await this.stockService.applyStockOperation(
        tenant,
        'RESERVATION',
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('stock/release-reservation')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('inventory:edit')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({ summary: 'Release previously reserved stock in a branch' })
  async releaseReservation(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: StockMutationDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock reservation released',
      data: await this.stockService.applyStockOperation(
        tenant,
        'RELEASE_RESERVATION',
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('movements')
  @RequirePermissions('inventory:view')
  @ApiOperation({ summary: 'Get immutable stock movement ledger history' })
  async listMovements(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
    @Query('branchId') branchId?: string,
    @Query('productId') productId?: string,
  ) {
    const result = await this.stockService.listMovements(
      tenant,
      query.page,
      query.limit,
      branchId,
      productId,
    );
    return {
      message: 'Stock movements retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('adjustments')
  @RequirePermissions('inventory:create')
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: false })
  @ApiOperation({ summary: 'Request a branch stock adjustment (requires inventory:approve)' })
  async createAdjustment(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateAdjustmentDto,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock adjustment requested',
      data: await this.adjustmentsAuditsService.createAdjustment(
        tenant,
        dto,
        idempotencyKey,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('adjustments')
  @RequirePermissions('inventory:view')
  @ApiOperation({ summary: 'List stock adjustment requests' })
  async listAdjustments(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.adjustmentsAuditsService.listAdjustments(
      tenant,
      query.page,
      query.limit,
    );
    return {
      message: 'Stock adjustments retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('adjustments/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('inventory:approve')
  @ApiOperation({ summary: 'Approve stock adjustment and apply movement atomically' })
  async approveAdjustment(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock adjustment approved',
      data: await this.adjustmentsAuditsService.approveAdjustment(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('adjustments/:id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('inventory:approve')
  @ApiOperation({ summary: 'Reject a pending stock adjustment' })
  async rejectAdjustment(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RejectAdjustmentDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock adjustment rejected',
      data: await this.adjustmentsAuditsService.rejectAdjustment(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('audits')
  @RequirePermissions('inventory:create')
  @ApiOperation({
    summary: 'Submit physical stock audit counts and compute expected vs counted variance',
  })
  async createAudit(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateStockAuditDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Physical stock audit recorded',
      data: await this.adjustmentsAuditsService.createStockAudit(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('audits')
  @RequirePermissions('inventory:view')
  @ApiOperation({ summary: 'List physical stock audits' })
  async listAudits(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.adjustmentsAuditsService.listAudits(tenant, query.page, query.limit);
    return {
      message: 'Stock audits retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('audits/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('inventory:approve')
  @ApiOperation({ summary: 'Approve a completed physical stock audit' })
  async approveAudit(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Stock audit approved',
      data: await this.adjustmentsAuditsService.approveStockAudit(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
