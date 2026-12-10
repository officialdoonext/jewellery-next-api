import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { REQUEST_ID_HEADER } from '../../common/constants/headers.constants';
import { Public } from '../../common/decorators/public.decorator';
import { BillingWebhookDto } from '../dto/admin.dto';
import { AdminBillingService } from '../services/admin-billing.service';

@ApiTags('Billing Webhooks')
@Controller('webhooks/billing')
export class BillingWebhooksController {
  constructor(private readonly billingService: AdminBillingService) {}

  @Post(':provider')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'x-webhook-signature',
    required: true,
    description: 'HMAC-SHA256 webhook signature (t=<epoch>,v1=<hex> or <hex>)',
  })
  @ApiOperation({
    summary: 'Verify and idempotently ingest subscription billing provider webhooks',
  })
  async handleWebhook(
    @Param('provider') provider: string,
    @Headers('x-webhook-signature') signatureHeader: string | undefined,
    @Body() dto: BillingWebhookDto,
    @Req() req: RawBodyRequest<Request>,
  ) {
    const rawPayload = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body);
    const reqId = req.headers[REQUEST_ID_HEADER];

    return {
      message: 'Billing webhook processed',
      data: await this.billingService.processWebhook(
        provider,
        rawPayload,
        signatureHeader,
        dto,
        typeof reqId === 'string' ? reqId : undefined,
      ),
    };
  }
}
