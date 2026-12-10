import { getQueueToken } from '@nestjs/bullmq';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { configureApp } from '../src/main';
import { QUEUE_NAMES } from '../src/queue/queue.constants';
import { RedisService } from '../src/redis/redis.service';

interface EnvelopeBody<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  error?: { code: string };
  meta: {
    requestId: string;
    timestamp: string;
  };
}

describe('Phase 1 Core HTTP Pipeline (e2e)', () => {
  let app: INestApplication;

  const mockDatabaseService = {
    healthCheck: jest.fn().mockResolvedValue({ status: 'up', latencyMs: 1.1 }),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
  };

  const mockRedisService = {
    client: {
      eval: jest.fn().mockResolvedValue([1, 60000, 0, 0]),
    },
    healthCheck: jest.fn().mockResolvedValue({ status: 'up', latencyMs: 0.7 }),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
  };

  const mockQueue = {
    add: jest.fn(),
    close: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';

    const builder = Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DatabaseService)
      .useValue(mockDatabaseService)
      .overrideProvider(RedisService)
      .useValue(mockRedisService);

    for (const queueName of Object.values(QUEUE_NAMES)) {
      builder.overrideProvider(getQueueToken(queueName)).useValue(mockQueue);
    }

    const moduleRef = await builder.compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health/live returns standardized envelope and security headers', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(server)
      .get('/api/v1/health/live')
      .set('Origin', 'http://localhost:3001')
      .expect(200);
    const body = response.body as EnvelopeBody<{ status: string; environment: string }>;

    expect(response.headers['x-request-id']).toMatch(/^req_/);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3001');

    expect(body.success).toBe(true);
    expect(body.message).toBe('Service is live');
    expect(body.data?.status).toBe('ok');
    expect(body.data?.environment).toBe('test');
    expect(typeof body.meta.requestId).toBe('string');
    expect(typeof body.meta.timestamp).toBe('string');
  });

  it('GET /api/v1/health/ready verifies PostgreSQL and Redis status', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(server).get('/api/v1/health/ready').expect(200);
    const body = response.body as EnvelopeBody<{
      checks: {
        postgres: { status: string };
        redis: { status: string };
      };
    }>;

    expect(body.success).toBe(true);
    expect(body.data?.checks.postgres.status).toBe('up');
    expect(body.data?.checks.redis.status).toBe('up');
  });

  it('GET /api/docs-json exposes OpenAPI specification', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(server).get('/api/docs-json').expect(200);
    const body = response.body as {
      openapi?: string;
      paths: Record<string, unknown>;
      components: { securitySchemes: Record<string, unknown> };
    };

    expect(body.openapi).toBeDefined();
    expect(body.paths['/api/v1/health/live']).toBeDefined();
    expect(body.components.securitySchemes['supabase-jwt']).toBeDefined();
  });

  it('rejects disallowed CORS origins', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(server)
      .get('/api/v1/health/live')
      .set('Origin', 'https://evil-attacker.example.com')
      .expect(403);

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns standardized 404 envelope on unknown routes without leaking stack traces', async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(server).get('/api/v1/non-existent-route').expect(404);
    const body = response.body as EnvelopeBody;

    expect(body.success).toBe(false);
    expect(body.error?.code).toBe('NOT_FOUND');
    expect(typeof body.meta.requestId).toBe('string');
    expect(typeof body.meta.timestamp).toBe('string');
    expect(JSON.stringify(body)).not.toContain('stack');
  });
});
