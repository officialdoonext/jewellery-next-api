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
import type { AuthenticatedUser, TenantRequestContext } from '../auth/auth.types';
import {
  CurrentTenant,
  CurrentUser,
  RequirePermissions,
  SkipTenantContext,
} from '../auth/decorators/auth.decorators';
import { REQUEST_ID_HEADER } from '../common/constants/headers.constants';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { AcceptInvitationDto, CreateInvitationDto, UpdateEmployeeStatusDto } from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('Users & Invitations')
@ApiBearerAuth('supabase-jwt')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post('invitations')
  @ApiSecurity('tenant-id')
  @RequirePermissions('users:create')
  @ApiOperation({
    summary: 'Invite an employee to the current tenant with role and branch access',
  })
  async inviteEmployee(
    @CurrentTenant() tenant: TenantRequestContext,
    @Body() dto: CreateInvitationDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Employee invitation created successfully',
      data: await this.usersService.inviteEmployee(
        tenant,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('invitations')
  @ApiSecurity('tenant-id')
  @RequirePermissions('users:view')
  @ApiOperation({ summary: 'List employee invitations for the current tenant' })
  async listInvitations(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.usersService.listInvitations(tenant, query.page, query.limit);
    return {
      message: 'Invitations retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('invitations/:id/resend')
  @ApiSecurity('tenant-id')
  @RequirePermissions('users:create')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate token and extend expiry for a pending invitation' })
  async resendInvitation(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Invitation resent successfully',
      data: await this.usersService.resendInvitation(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Delete('invitations/:id')
  @ApiSecurity('tenant-id')
  @RequirePermissions('users:edit')
  @ApiOperation({ summary: 'Revoke a pending employee invitation' })
  async revokeInvitation(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Invitation revoked successfully',
      data: await this.usersService.revokeInvitation(
        tenant,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('invitations/accept')
  @SkipTenantContext()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a tenant employee invitation using the invitation token' })
  async acceptInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AcceptInvitationDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Invitation accepted successfully',
      data: await this.usersService.acceptInvitation(
        user,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get()
  @ApiSecurity('tenant-id')
  @RequirePermissions('users:view')
  @ApiOperation({ summary: 'List users and branch assignments in the current tenant' })
  async listUsers(
    @CurrentTenant() tenant: TenantRequestContext,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.usersService.listTenantUsers(tenant, query.page, query.limit);
    return {
      message: 'Users retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Patch(':userId/status')
  @ApiSecurity('tenant-id')
  @RequirePermissions('users:edit')
  @ApiOperation({ summary: 'Activate or suspend an employee membership in the current tenant' })
  async updateEmployeeStatus(
    @CurrentTenant() tenant: TenantRequestContext,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: UpdateEmployeeStatusDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Employee status updated successfully',
      data: await this.usersService.updateEmployeeStatus(
        tenant,
        userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
