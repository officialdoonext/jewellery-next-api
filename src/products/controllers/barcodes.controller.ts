import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { TenantRequestContext } from '../../auth/auth.types';
import { CurrentTenant, RequirePermissions } from '../../auth/decorators/auth.decorators';
import { REQUEST_ID_HEADER } from '../../common/constants/headers.constants';
import {
  AssignBarcodeDto,
  GenerateBarcodeDto,
  ReplaceBarcodeDto,
  ValidateBarcodeDto,
} from '../dto/barcodes.dto';
import { BarcodesService } from '../services/barcodes.service';

@ApiTags('Barcodes')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('barcodes')
export class BarcodesController {
  constructor(private readonly barcodesService: BarcodesService) {}

  @Post('generate')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Generate and assign a unique tenant-scoped barcode' })
  async generate(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: GenerateBarcodeDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Barcode generated and assigned',
      data: await this.barcodesService.generateBarcode(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('assign')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Assign a custom barcode to a product or variant' })
  async assign(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: AssignBarcodeDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Barcode assigned',
      data: await this.barcodesService.assignBarcode(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('lookup/:barcode')
  @RequirePermissions('products:view')
  @ApiOperation({
    summary: 'High-speed indexed exact-match barcode lookup designed for millions of records',
  })
  async lookup(@CurrentTenant() tenant: TenantRequestContext, @Param('barcode') barcode: string) {
    return {
      message: 'Barcode record retrieved',
      data: await this.barcodesService.lookupBarcode(tenant, barcode),
    };
  }

  @Post('validate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'Validate whether a barcode is already assigned in the tenant' })
  async validate(@CurrentTenant() tenant: TenantRequestContext, @Body() dto: ValidateBarcodeDto) {
    return {
      message: 'Barcode validation completed',
      data: await this.barcodesService.validateBarcode(tenant, dto.barcode),
    };
  }

  @Get(':barcode/print-data')
  @RequirePermissions('products:print')
  @ApiOperation({ summary: 'Get label printing payload for a barcode' })
  async getPrintData(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('barcode') barcode: string,
  ) {
    return {
      message: 'Barcode print payload retrieved',
      data: await this.barcodesService.getPrintData(tenant, barcode),
    };
  }

  @Post(':id/replace')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Replace an active barcode while preserving replacement audit history' })
  async replace(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReplaceBarcodeDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Barcode replaced successfully',
      data: await this.barcodesService.replaceBarcode(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('history/:productId')
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'Get barcode assignment and replacement history for a product' })
  async getHistory(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('productId', new ParseUUIDPipe()) productId: string,
  ) {
    return {
      message: 'Barcode history retrieved',
      data: await this.barcodesService.getHistory(tenant, productId),
    };
  }
}
