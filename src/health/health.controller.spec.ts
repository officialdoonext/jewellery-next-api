import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { HealthController } from './health.controller';
import type { HealthService } from './health.service';

describe('HealthController', () => {
  it('returns 200 readiness when PostgreSQL and Redis are up', async () => {
    const healthService = {
      getLiveness: jest.fn().mockReturnValue({ status: 'ok' }),
      getReadiness: jest.fn().mockResolvedValue({
        status: 'ok',
        checks: {
          postgres: { status: 'up', latencyMs: 1.2 },
          redis: { status: 'up', latencyMs: 0.8 },
        },
      }),
    } as unknown as HealthService;

    const controller = new HealthController(healthService);
    const statusSpy = jest.fn();
    const res = { status: statusSpy } as unknown as Response;

    const result = await controller.getReadiness(res);
    expect(result.data.status).toBe('ok');
    expect(statusSpy).not.toHaveBeenCalled();
  });

  it('sets HTTP 503 when a dependency is down', async () => {
    const healthService = {
      getLiveness: jest.fn(),
      getReadiness: jest.fn().mockResolvedValue({
        status: 'degraded',
        checks: {
          postgres: { status: 'down', latencyMs: 5.0, error: 'ECONNREFUSED' },
          redis: { status: 'up', latencyMs: 0.9 },
        },
      }),
    } as unknown as HealthService;

    const controller = new HealthController(healthService);
    const statusSpy = jest.fn();
    const res = { status: statusSpy } as unknown as Response;

    const result = await controller.getReadiness(res);
    expect(result.data.status).toBe('degraded');
    expect(statusSpy).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
  });
});
