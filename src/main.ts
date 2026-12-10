import { initTelemetry, shutdownTelemetry } from './telemetry/tracing';

// Initialize OpenTelemetry before importing NestJS / HTTP modules
initTelemetry();

import { ForbiddenException, type INestApplication, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import {
  BRANCH_ID_HEADER,
  IDEMPOTENCY_KEY_HEADER,
  REQUEST_ID_HEADER,
  TENANT_ID_HEADER,
} from './common/constants/headers.constants';
import { AppConfigService } from './config/app-config.service';

export function configureApp(app: INestApplication): AppConfigService {
  const config = app.get(AppConfigService);

  const expressApp = app.getHttpAdapter().getInstance() as {
    set?: (setting: string, val: unknown) => void;
  };
  if (config.trustProxy && typeof expressApp.set === 'function') {
    expressApp.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: config.isProduction ? undefined : false,
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (config.corsOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(
        new ForbiddenException(`Origin "${origin}" is not permitted by CORS allowlist`),
        false,
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      REQUEST_ID_HEADER,
      IDEMPOTENCY_KEY_HEADER,
      TENANT_ID_HEADER,
      BRANCH_ID_HEADER,
    ],
    exposedHeaders: ['X-Request-Id'],
  });

  app.setGlobalPrefix(config.apiPrefix);
  app.enableShutdownHooks();

  if (config.swagger.enabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle(config.appName)
      .setDescription(
        'Multi-tenant centralized REST API for Gamanext Jewellery ERP (Super Admin, Business Owner, and Branch Employee portals).',
      )
      .setVersion(config.appVersion)
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Supabase access token (JWT)',
        },
        'supabase-jwt',
      )
      .addApiKey(
        {
          type: 'apiKey',
          in: 'header',
          name: TENANT_ID_HEADER,
          description:
            'Optional active tenant UUID when a user belongs to multiple businesses (validated server-side)',
        },
        'tenant-id',
      )
      .addApiKey(
        {
          type: 'apiKey',
          in: 'header',
          name: BRANCH_ID_HEADER,
          description:
            'Optional active branch UUID for branch-scoped operations (validated server-side)',
        },
        'branch-id',
      )
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup(config.swagger.path, app, document, {
      swaggerOptions: {
        persistAuthorization: true,
      },
    });
  }

  return config;
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });

  app.useLogger(app.get(PinoLogger));
  const config = configureApp(app);

  await app.listen(config.port);
  const bootstrapLogger = new Logger('Bootstrap');
  bootstrapLogger.log(
    `${config.appName} listening on port ${config.port} (prefix: /${config.apiPrefix}, env: ${config.nodeEnv})`,
  );

  if (config.swagger.enabled) {
    bootstrapLogger.log(`Swagger OpenAPI UI available at /${config.swagger.path}`);
  }

  const handleShutdown = () => {
    void shutdownTelemetry().catch(() => undefined);
  };
  process.once('SIGTERM', handleShutdown);
  process.once('SIGINT', handleShutdown);
}

if (require.main === module) {
  void bootstrap();
}
