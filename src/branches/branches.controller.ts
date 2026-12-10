import {
  Body,
  Controller,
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
import type { TenantRequestContext } from '../auth/auth.types';
import { CurrentTenant, RequirePermissions } from '../auth/decorators/auth.decorators';
import { REQUEST_ID_HEADER } from '../common/constants/headers.constants';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { BranchesService } from './branches.service';
import { CreateBranchDto, UpdateBranchDto } from './dto/branches.dto';

@ApiTags('Branches')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('branches')
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Post()
  @RequirePermissions('branches:create')
  @ApiOperation({
    summary: 'Create a new branch under the current tenant (enforces plan branch limit)',
  })
  async create(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateBranchDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Branch created successfully',
      data: await this.branchesService.createBranch(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get()
  @RequirePermissions('branches:view')
  @ApiOperation({ summary: 'List branches authorized for the current user' })
  async list(@CurrentTenant() tenant: TenantRequestContext, @Query() query: PaginationQueryDto) {
    const result = await this.branchesService.listBranches(tenant, query);
    return {
      message: 'Branches retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get(':id')
  @RequirePermissions('branches:view')
  @ApiOperation({ summary: 'Get branch details by ID (enforces tenant & branch access)' })
  async getById(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Branch retrieved',
      data: await this.branchesService.getBranchById(tenant, id),
    };
  }

  @Patch(':id')
  @RequirePermissions('branches:edit')
  @ApiOperation({ summary: 'Update branch settings, manager, warehouse configuration, or status' })
  async update(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateBranchDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Branch updated successfully',
      data: await this.branchesService.updateBranch(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
