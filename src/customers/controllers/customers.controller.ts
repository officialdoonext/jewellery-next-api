import {
  Body,
  Controller,
  Delete,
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
import {
  CreateCustomerAddressDto,
  CreateCustomerDto,
  CreateCustomerGroupDto,
  ListCustomersQueryDto,
  UpdateCustomerAddressDto,
  UpdateCustomerDto,
  UpdateCustomerStatusDto,
  UploadCustomerDocumentDto,
} from '../dto/customers.dto';
import { CustomersService } from '../services/customers.service';

@ApiTags('Customers')
@ApiBearerAuth('supabase-jwt')
@ApiSecurity('tenant-id')
@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Post('groups')
  @RequirePermissions('customers:create')
  @ApiOperation({ summary: 'Create a customer group / loyalty tier' })
  async createGroup(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateCustomerGroupDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Customer group created',
      data: await this.customersService.createGroup(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('groups')
  @RequirePermissions('customers:view')
  @ApiOperation({ summary: 'List customer groups for current tenant' })
  async listGroups(@CurrentTenant() tenant: TenantRequestContext) {
    return {
      message: 'Customer groups retrieved',
      data: await this.customersService.listGroups(tenant),
    };
  }

  @Post()
  @RequirePermissions('customers:create')
  @ApiOperation({ summary: 'Register a new jewellery customer' })
  async create(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateCustomerDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Customer registered',
      data: await this.customersService.createCustomer(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get()
  @RequirePermissions('customers:view')
  @ApiOperation({ summary: 'Search and list customers with pagination' })
  async list(@CurrentTenant() tenant: TenantRequestContext, @Query() query: ListCustomersQueryDto) {
    const result = await this.customersService.listCustomers(tenant, query);
    return {
      message: 'Customers retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Get(':id')
  @RequirePermissions('customers:view')
  @ApiOperation({ summary: 'Get full customer profile including addresses and documents' })
  async getProfile(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Customer profile retrieved',
      data: await this.customersService.getCustomerProfile(tenant, id),
    };
  }

  @Patch(':id')
  @RequirePermissions('customers:edit')
  @ApiOperation({ summary: 'Update customer profile fields' })
  async update(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCustomerDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Customer updated',
      data: await this.customersService.updateCustomer(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('customers:edit')
  @ApiOperation({ summary: 'Activate, deactivate, or block a customer account' })
  async updateStatus(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCustomerStatusDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Customer status updated',
      data: await this.customersService.updateCustomerStatus(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post(':id/addresses')
  @RequirePermissions('customers:edit')
  @ApiOperation({ summary: 'Add an address to a customer profile' })
  async addAddress(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateCustomerAddressDto,
  ) {
    return {
      message: 'Customer address added',
      data: await this.customersService.addAddress(tenant, id, dto),
    };
  }

  @Patch(':id/addresses/:addressId')
  @RequirePermissions('customers:edit')
  @ApiOperation({ summary: 'Update a customer address' })
  async updateAddress(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('addressId', new ParseUUIDPipe()) addressId: string,
    @Body() dto: UpdateCustomerAddressDto,
  ) {
    return {
      message: 'Customer address updated',
      data: await this.customersService.updateAddress(tenant, id, addressId, dto),
    };
  }

  @Delete(':id/addresses/:addressId')
  @RequirePermissions('customers:edit')
  @ApiOperation({ summary: 'Remove a customer address' })
  async deleteAddress(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('addressId', new ParseUUIDPipe()) addressId: string,
  ) {
    return {
      message: 'Customer address removed',
      data: await this.customersService.deleteAddress(tenant, id, addressId),
    };
  }

  @Post(':id/documents')
  @RequirePermissions('customers:edit')
  @ApiOperation({ summary: 'Upload and validate a customer KYC reference document' })
  async uploadDocument(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UploadCustomerDocumentDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Customer document uploaded',
      data: await this.customersService.uploadDocument(
        tenant,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get(':id/documents')
  @RequirePermissions('customers:view')
  @ApiOperation({ summary: 'List customer KYC documents metadata' })
  async listDocuments(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Customer documents retrieved',
      data: await this.customersService.listDocuments(tenant, id),
    };
  }

  @Get(':id/ledger')
  @RequirePermissions('customers:view')
  @ApiOperation({ summary: 'Get customer financial ledger and transaction history' })
  async getLedger(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Customer ledger retrieved',
      data: await this.customersService.getCustomerLedger(tenant, id),
    };
  }
}
