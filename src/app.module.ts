import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import { LoggerModule } from 'nestjs-pino';
import { AdminModule } from './admin/admin.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { MfaGuard } from './auth/guards/mfa.guard';
import { PermissionsGuard } from './auth/guards/permissions.guard';
import { SuperAdminGuard } from './auth/guards/super-admin.guard';
import { TenantContextGuard } from './auth/guards/tenant-context.guard';
import { BranchesModule } from './branches/branches.module';
import { CustomersModule } from './customers/customers.module';
import { REQUEST_ID_HEADER } from './common/constants/headers.constants';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor';
import { HttpsEnforcementMiddleware } from './common/middleware/https-enforcement.middleware';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { ZodValidationPipe } from './common/pipes/zod-validation.pipe';
import { AppConfigService } from './config/app-config.service';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { InventoryModule } from './inventory/inventory.module';
import { ProductsModule } from './products/products.module';
import { QueueModule } from './queue/queue.module';
import { RedisThrottlerStorage } from './redis/redis-throttler.storage';
import { RedisModule } from './redis/redis.module';
import { SalesModule } from './sales/sales.module';
import { StorageModule } from './storage/storage.module';
import { SubscriptionEnforcementGuard } from './subscriptions/subscription-enforcement.guard';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { TenantsModule } from './tenants/tenants.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        pinoHttp: {
          level: config.logging.level,
          genReqId: (req) => {
            const requestId = (req as Request).headers[REQUEST_ID_HEADER];
            return typeof requestId === 'string' ? requestId : 'unknown';
          },
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.headers["x-api-key"]',
              'req.body.password',
              'req.body.newPassword',
              'req.body.token',
              'req.body.refreshToken',
              'req.body.otp',
            ],
            censor: '[REDACTED]',
          },
          transport: config.logging.pretty
            ? {
                target: 'pino-pretty',
                options: {
                  colorize: true,
                  singleLine: true,
                  translateTime: 'SYS:standard',
                },
              }
            : undefined,
          autoLogging: !config.isTest,
        },
      }),
    }),
    RedisModule,
    ThrottlerModule.forRootAsync({
      inject: [AppConfigService, RedisThrottlerStorage],
      useFactory: (config: AppConfigService, storage: RedisThrottlerStorage) => ({
        throttlers: [
          {
            name: 'default',
            ttl: config.rateLimitTtlMs,
            limit: config.rateLimitMax,
          },
        ],
        storage,
      }),
    }),
    DatabaseModule,
    QueueModule,
    StorageModule,
    AuditLogsModule,
    AuthModule,
    SubscriptionsModule,
    TenantsModule,
    BranchesModule,
    UsersModule,
    AdminModule,
    ProductsModule,
    InventoryModule,
    CustomersModule,
    SalesModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: SuperAdminGuard,
    },
    {
      provide: APP_GUARD,
      useClass: MfaGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantContextGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
    {
      provide: APP_GUARD,
      useClass: SubscriptionEnforcementGuard,
    },
    {
      provide: APP_PIPE,
      useClass: ZodValidationPipe,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseEnvelopeInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware, HttpsEnforcementMiddleware).forRoutes('*');
  }
}
