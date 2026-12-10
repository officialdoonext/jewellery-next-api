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
import { CreateCategoryDto, UpdateCategoryDto } from '../dto/products.dto';
import { CatalogService } from '../services/catalog.service';

@ApiTags('Products - Categories')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('products/categories')
export class CategoriesController {
  constructor(private readonly catalogService: CatalogService) {}

  @Post()
  @RequirePermissions('products:create')
  @ApiOperation({
    summary: 'Create a jewellery product category (supports parent-child hierarchy)',
  })
  async create(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateCategoryDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Product category created',
      data: await this.catalogService.createCategory(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get()
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'List product categories for the current tenant' })
  async list(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query('includeArchived') includeArchived?: string,
  ) {
    return {
      message: 'Product categories retrieved',
      data: await this.catalogService.listCategories(tenant, includeArchived === 'true'),
    };
  }

  @Patch(':id')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Update a product category' })
  async update(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCategoryDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Product category updated',
      data: await this.catalogService.updateCategory(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Delete(':id')
  @RequirePermissions('products:delete')
  @ApiOperation({ summary: 'Archive a product category' })
  async archive(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Product category archived',
      data: await this.catalogService.archiveCategory(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
