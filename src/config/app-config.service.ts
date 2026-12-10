import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from './env.schema';

/**
 * Strongly typed wrapper around NestJS ConfigService backed by validated Zod environment schema.
 */
@Injectable()
export class AppConfigService {
  constructor(private readonly configService: ConfigService<EnvConfig, true>) {}

  get nodeEnv(): EnvConfig['NODE_ENV'] {
    return this.configService.get('NODE_ENV', { infer: true });
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get isTest(): boolean {
    return this.nodeEnv === 'test';
  }

  get port(): number {
    return this.configService.get('PORT', { infer: true });
  }

  get apiPrefix(): string {
    return this.configService.get('API_PREFIX', { infer: true });
  }

  get appName(): string {
    return this.configService.get('APP_NAME', { infer: true });
  }

  get appVersion(): string {
    return this.configService.get('APP_VERSION', { infer: true });
  }

  get trustProxy(): boolean {
    return this.configService.get('TRUST_PROXY', { infer: true });
  }

  get enforceHttps(): boolean {
    return this.configService.get('ENFORCE_HTTPS', { infer: true });
  }

  get corsOrigins(): string[] {
    return this.configService.get('CORS_ORIGINS', { infer: true });
  }

  get rateLimitTtlMs(): number {
    return this.configService.get('RATE_LIMIT_TTL_MS', { infer: true });
  }

  get rateLimitMax(): number {
    return this.configService.get('RATE_LIMIT_MAX', { infer: true });
  }

  get database() {
    return {
      url: this.configService.get('DATABASE_URL', { infer: true }),
      migrationUrl: this.configService.get('DATABASE_MIGRATION_URL', { infer: true }),
      poolMin: this.configService.get('DATABASE_POOL_MIN', { infer: true }),
      poolMax: this.configService.get('DATABASE_POOL_MAX', { infer: true }),
      idleTimeoutMs: this.configService.get('DATABASE_IDLE_TIMEOUT_MS', { infer: true }),
      connectionTimeoutMs: this.configService.get('DATABASE_CONNECTION_TIMEOUT_MS', {
        infer: true,
      }),
      ssl: this.configService.get('DATABASE_SSL', { infer: true }),
      logQueries: this.configService.get('DATABASE_LOG_QUERIES', { infer: true }),
    };
  }

  get redis() {
    return {
      host: this.configService.get('REDIS_HOST', { infer: true }),
      port: this.configService.get('REDIS_PORT', { infer: true }),
      password: this.configService.get('REDIS_PASSWORD', { infer: true }),
      db: this.configService.get('REDIS_DB', { infer: true }),
      tls: this.configService.get('REDIS_TLS', { infer: true }),
      keyPrefix: this.configService.get('REDIS_KEY_PREFIX', { infer: true }),
    };
  }

  get bullmq() {
    return {
      concurrency: this.configService.get('BULLMQ_CONCURRENCY', { infer: true }),
      defaultAttempts: this.configService.get('BULLMQ_DEFAULT_ATTEMPTS', { infer: true }),
      backoffDelayMs: this.configService.get('BULLMQ_BACKOFF_DELAY_MS', { infer: true }),
    };
  }

  get supabase() {
    return {
      url: this.configService.get('SUPABASE_URL', { infer: true }),
      anonKey: this.configService.get('SUPABASE_ANON_KEY', { infer: true }),
      serviceRoleKey: this.configService.get('SUPABASE_SERVICE_ROLE_KEY', { infer: true }),
      jwtSecret: this.configService.get('SUPABASE_JWT_SECRET', { infer: true }),
      storageBucket: this.configService.get('SUPABASE_STORAGE_BUCKET', { infer: true }),
    };
  }

  get storage() {
    return {
      driver: this.configService.get('STORAGE_DRIVER', { infer: true }),
      s3Bucket: this.configService.get('S3_BUCKET', { infer: true }),
      s3Region: this.configService.get('S3_REGION', { infer: true }),
      s3Endpoint: this.configService.get('S3_ENDPOINT', { infer: true }),
      s3AccessKeyId: this.configService.get('S3_ACCESS_KEY_ID', { infer: true }),
      s3SecretAccessKey: this.configService.get('S3_SECRET_ACCESS_KEY', { infer: true }),
    };
  }

  get logging() {
    return {
      level: this.configService.get('LOG_LEVEL', { infer: true }),
      pretty: this.configService.get('LOG_PRETTY', { infer: true }),
    };
  }

  get swagger() {
    return {
      enabled: this.configService.get('SWAGGER_ENABLED', { infer: true }),
      path: this.configService.get('SWAGGER_PATH', { infer: true }),
    };
  }

  get billing() {
    return {
      webhookProvider: this.configService.get('PAYMENT_WEBHOOK_PROVIDER', { infer: true }),
      webhookSecret: this.configService.get('PAYMENT_WEBHOOK_SECRET', { infer: true }),
      webhookToleranceSeconds: this.configService.get('PAYMENT_WEBHOOK_TOLERANCE_SECONDS', {
        infer: true,
      }),
    };
  }
}
