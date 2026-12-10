import { z } from 'zod';

/**
 * Parses environment boolean strings explicitly so 'false' and '0' evaluate to false.
 */
const envBoolean = (defaultValue: boolean) =>
  z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') {
        return defaultValue;
      }
      if (typeof val === 'boolean') {
        return val;
      }
      const normalized = val.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
        return true;
      }
      if (normalized === 'false' || normalized === '0' || normalized === 'no') {
        return false;
      }
      throw new Error(`Invalid boolean environment value: "${val}"`);
    });

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    API_PREFIX: z.string().trim().min(1).default('api/v1'),
    APP_NAME: z.string().trim().min(1).default('Gamanext Jewellery ERP API'),
    APP_VERSION: z.string().trim().min(1).default('1.0.0'),
    TRUST_PROXY: envBoolean(false),
    ENFORCE_HTTPS: envBoolean(false),

    // CORS
    CORS_ORIGINS: z
      .string()
      .trim()
      .default('http://localhost:3001')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0),
      ),

    // Rate limiting
    RATE_LIMIT_TTL_MS: z.coerce.number().int().positive().default(60_000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),

    // PostgreSQL
    DATABASE_URL: z.string().trim().min(1, 'DATABASE_URL is required'),
    DATABASE_MIGRATION_URL: z.string().trim().optional(),
    DATABASE_POOL_MIN: z.coerce.number().int().min(1).max(100).default(2),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(200).default(20),
    DATABASE_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30_000),
    DATABASE_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).default(5_000),
    DATABASE_SSL: envBoolean(false),
    DATABASE_LOG_QUERIES: envBoolean(false),

    // Redis
    REDIS_HOST: z.string().trim().min(1).default('localhost'),
    REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
    REDIS_PASSWORD: z.string().optional().default(''),
    REDIS_DB: z.coerce.number().int().min(0).max(15).default(0),
    REDIS_TLS: envBoolean(false),
    REDIS_KEY_PREFIX: z.string().trim().default('gamanext:'),

    // BullMQ
    BULLMQ_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(5),
    BULLMQ_DEFAULT_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
    BULLMQ_BACKOFF_DELAY_MS: z.coerce.number().int().min(100).default(2000),

    // Supabase
    SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
    SUPABASE_ANON_KEY: z.string().trim().min(10, 'SUPABASE_ANON_KEY is required'),
    SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(10, 'SUPABASE_SERVICE_ROLE_KEY is required'),
    SUPABASE_JWT_SECRET: z.string().trim().optional().default(''),
    SUPABASE_STORAGE_BUCKET: z.string().trim().min(1).default('gamanext-documents'),

    // Storage Abstraction
    STORAGE_DRIVER: z.enum(['supabase', 's3']).default('supabase'),
    S3_BUCKET: z.string().trim().optional().default(''),
    S3_REGION: z.string().trim().optional().default(''),
    S3_ENDPOINT: z.string().trim().optional().default(''),
    S3_ACCESS_KEY_ID: z.string().trim().optional().default(''),
    S3_SECRET_ACCESS_KEY: z.string().trim().optional().default(''),

    // Logging
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    LOG_PRETTY: envBoolean(false),

    // OpenTelemetry
    OTEL_ENABLED: envBoolean(false),
    OTEL_SERVICE_NAME: z.string().trim().min(1).default('gamanext-jewellery-erp-api'),
    OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().default('http://localhost:4318/v1/traces'),

    // Billing Webhooks
    PAYMENT_WEBHOOK_PROVIDER: z.enum(['hmac', 'razorpay', 'stripe']).default('hmac'),
    PAYMENT_WEBHOOK_SECRET: z.string().trim().optional().default(''),
    PAYMENT_WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),

    // Swagger
    SWAGGER_ENABLED: envBoolean(true),
    SWAGGER_PATH: z.string().trim().min(1).default('api/docs'),
  })
  .superRefine((env, ctx) => {
    if (env.DATABASE_POOL_MIN > env.DATABASE_POOL_MAX) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_POOL_MIN'],
        message: 'DATABASE_POOL_MIN cannot exceed DATABASE_POOL_MAX',
      });
    }

    if (env.CORS_ORIGINS.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'Wildcard "*" is not permitted in CORS_ORIGINS; provide explicit origin allowlist',
      });
    }

    if (env.STORAGE_DRIVER === 's3' && (!env.S3_BUCKET || !env.S3_REGION)) {
      ctx.addIssue({
        code: 'custom',
        path: ['S3_BUCKET'],
        message: 'S3_BUCKET and S3_REGION are required when STORAGE_DRIVER=s3',
      });
    }

    if (env.NODE_ENV === 'production') {
      if (env.CORS_ORIGINS.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS'],
          message: 'CORS_ORIGINS must specify at least one allowed origin in production',
        });
      }
      if (env.SUPABASE_SERVICE_ROLE_KEY.includes('placeholder')) {
        ctx.addIssue({
          code: 'custom',
          path: ['SUPABASE_SERVICE_ROLE_KEY'],
          message: 'Placeholder SUPABASE_SERVICE_ROLE_KEY cannot be used in production',
        });
      }
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

/**
 * Validates raw process environment variables against the strict Zod schema.
 * Fails fast on startup when any required configuration is invalid or missing.
 */
export function validateEnv(rawEnv: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'ENV'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Environment validation failed:\n${formatted}`);
  }
  return parsed.data;
}
