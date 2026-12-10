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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { PlatformAdminContext } from '../../auth/auth.types';
import {
  CurrentPlatformAdmin,
  RequireMfa,
  RequirePermissions,
  SuperAdminOnly,
} from '../../auth/decorators/auth.decorators';
import { REQUEST_ID_HEADER } from '../../common/constants/headers.constants';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import {
  AddTicketMessageDto,
  CreateSupportAccessGrantDto,
  CreateSupportTicketDto,
  UpdateSupportTicketDto,
} from '../dto/admin.dto';
import { AdminSupportService } from '../services/admin-support.service';

@ApiTags('Admin - Support')
@ApiBearerAuth('supabase-jwt')
@SuperAdminOnly()
@Controller('admin/support')
export class AdminSupportController {
  constructor(private readonly supportService: AdminSupportService) {}

  @Get('tickets')
  @RequirePermissions('platform_support:view')
  @ApiOperation({ summary: 'List platform support tickets' })
  async listTickets(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Query() query: PaginationQueryDto,
    @Query('status') status?: 'OPEN' | 'IN_PROGRESS' | 'WAITING_ON_TENANT' | 'RESOLVED' | 'CLOSED',
    @Query('priority') priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
  ) {
    const result = await this.supportService.listTickets(
      admin.userId,
      query.page,
      query.limit,
      status,
      priority,
    );
    return {
      message: 'Support tickets retrieved',
      data: result.items,
      meta: { pagination: result.meta },
    };
  }

  @Post('tickets')
  @RequirePermissions('platform_support:create')
  @ApiOperation({ summary: 'Create a platform support ticket' })
  async createTicket(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Body() dto: CreateSupportTicketDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Support ticket created',
      data: await this.supportService.createTicket(
        admin.userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Get('tickets/:id')
  @RequirePermissions('platform_support:view')
  @ApiOperation({ summary: 'Get support ticket details, messages, and internal notes' })
  async getTicket(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      message: 'Support ticket retrieved',
      data: await this.supportService.getTicketDetails(admin.userId, id),
    };
  }

  @Patch('tickets/:id')
  @RequirePermissions('platform_support:edit')
  @ApiOperation({ summary: 'Update support ticket status, priority, assignment, or resolution' })
  async updateTicket(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSupportTicketDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Support ticket updated',
      data: await this.supportService.updateTicket(
        admin.userId,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('tickets/:id/messages')
  @RequirePermissions('platform_support:edit')
  @ApiOperation({ summary: 'Add a reply or internal note to a support ticket' })
  async addMessage(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AddTicketMessageDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Ticket message added',
      data: await this.supportService.addTicketMessage(
        admin.userId,
        id,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Post('access-grants')
  @RequireMfa()
  @RequirePermissions('platform_support:edit')
  @ApiOperation({
    summary: 'Grant explicit, time-limited, audited support access to a tenant',
  })
  async createAccessGrant(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Body() dto: CreateSupportAccessGrantDto,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Time-limited support access granted',
      data: await this.supportService.grantExceptionalSupportAccess(
        admin.userId,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }

  @Delete('access-grants/:id')
  @RequireMfa()
  @RequirePermissions('platform_support:edit')
  @ApiOperation({ summary: 'Revoke an exceptional tenant support access grant' })
  async revokeAccessGrant(
    @CurrentPlatformAdmin() admin: PlatformAdminContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    const reqId = req.headers[REQUEST_ID_HEADER];
    return {
      message: 'Support access grant revoked',
      data: await this.supportService.revokeSupportAccessGrant(
        admin.userId,
        id,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
