import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  @Public()
  @ApiOperation({
    summary: 'Liveness probe',
    description: 'Checks if the NestJS API process is alive.',
  })
  @ApiResponse({ status: 200, description: 'Process is alive' })
  getLiveness() {
    return {
      message: 'Service is live',
      data: this.healthService.getLiveness(),
    };
  }

  @Get('ready')
  @Public()
  @ApiOperation({
    summary: 'Readiness probe',
    description: 'Verifies PostgreSQL and Redis connectivity before accepting production traffic.',
  })
  @ApiResponse({ status: 200, description: 'All downstream dependencies are healthy' })
  @ApiResponse({ status: 503, description: 'One or more dependencies are unavailable' })
  async getReadiness(@Res({ passthrough: true }) res: Response) {
    const report = await this.healthService.getReadiness();
    if (report.status !== 'ok') {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    return {
      message: report.status === 'ok' ? 'Service is ready' : 'Service is degraded',
      data: report,
    };
  }
}
