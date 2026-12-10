import {
  Body,
  Controller,
  Delete,
  Get,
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
import {
  CreateMetalTypeDto,
  CreateProductDto,
  CreatePurityMasterDto,
  CreateVariantDto,
  ListProductsQueryDto,
  UpdateProductDto,
  UploadProductImageDto,
} from '../dto/products.dto';
import { CatalogService } from '../services/catalog.service';

@ApiTags('Products & Catalog')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('products')
export class ProductsController {
  constructor(private readonly catalogService: CatalogService) {}

  @Post('metals')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Create a metal master (Gold, Silver, Platinum, Diamond)' })
  async createMetal(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateMetalTypeDto,
  ) {
    return {
      message: 'Metal type created',
      data: await this.catalogService.createMetal(tenant, dto),
    };
  }

  @Get('metals')
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'List configured metal masters' })
  async listMetals(@CurrentTenant() tenant: TenantRequestContext) {
    return {
      message: 'Metal types retrieved',
      data: await this.catalogService.listMetals(tenant),
    };
  }

  @Post('purities')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Create a purity master (e.g. 18K, 20K, 22K, 24K, 925 Silver)' })
  async createPurity(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreatePurityMasterDto,
  ) {
    return {
      message: 'Purity master created',
      data: await this.catalogService.createPurity(tenant, dto),
    };
  }

  @Get('purities')
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'List configured purity masters' })
  async listPurities(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query('metalTypeId') metalTypeId?: string,
  ) {
    return {
      message: 'Purity masters retrieved',
      data: await this.catalogService.listPurities(tenant, metalTypeId),
    };
  }

  @Post()
  @RequirePermissions('products:create')
  @ApiOperation({
    summary:
      'Create a jewellery product with weights, purity, making charges, and optional barcode',
  })
  async createProduct(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateProductDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Product created successfully',
      data: await this.catalogService.createProduct(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get()
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'List and filter products with pagination' })
  async listProducts(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: ListProductsQueryDto,
  ) {
    const result = await this.catalogService.listProducts(tenant, query);
    return {
      message: 'Products retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get(':id')
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'Get product details, variants, and images' })
  async getProduct(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Product retrieved',
      data: await this.catalogService.getProductDetails(tenant, id),
    };
  }

  @Patch(':id')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Update product metadata, weights, pricing, or status' })
  async updateProduct(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProductDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Product updated successfully',
      data: await this.catalogService.updateProduct(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post(':id/variants')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Add a size/length/finish variant to a product' })
  async createVariant(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateVariantDto,
  ) {
    return {
      message: 'Product variant created',
      data: await this.catalogService.createVariant(tenant, id, dto),
    };
  }

  @Post(':id/images')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Securely validate magic bytes and upload a product image' })
  async uploadImage(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UploadProductImageDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Product image uploaded',
      data: await this.catalogService.uploadProductImage(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Delete(':id/images/:imageId')
  @RequirePermissions('products:delete')
  @ApiOperation({ summary: 'Delete a product image' })
  async deleteImage(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('imageId', new ParseUUIDPipe()) imageId: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Product image deleted',
      data: await this.catalogService.deleteProductImage(
        tenant,
        id,
        imageId,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
