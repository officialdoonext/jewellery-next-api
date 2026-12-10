import { validateEnv } from './env.schema';

const baseValidEnv: Record<string, string> = {
  NODE_ENV: 'development',
  PORT: '3000',
  CORS_ORIGINS: 'http://localhost:3001,http://localhost:3002',
  DATABASE_URL: 'postgresql://gamanext_app:secret@localhost:5432/gamanext_erp',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'valid-anon-key-123456',
  SUPABASE_SERVICE_ROLE_KEY: 'valid-service-role-key-123456',
};

describe('validateEnv', () => {
  it('parses valid environment configuration with explicit boolean values', () => {
    const parsed = validateEnv({
      ...baseValidEnv,
      DATABASE_SSL: 'false',
      SWAGGER_ENABLED: 'true',
      ENFORCE_HTTPS: '0',
    });

    expect(parsed.DATABASE_SSL).toBe(false);
    expect(parsed.SWAGGER_ENABLED).toBe(true);
    expect(parsed.ENFORCE_HTTPS).toBe(false);
    expect(parsed.CORS_ORIGINS).toEqual(['http://localhost:3001', 'http://localhost:3002']);
  });

  it('rejects wildcard CORS origin', () => {
    expect(() =>
      validateEnv({
        ...baseValidEnv,
        CORS_ORIGINS: '*',
      }),
    ).toThrow(/Wildcard "\*" is not permitted/);
  });

  it('rejects DATABASE_POOL_MIN greater than DATABASE_POOL_MAX', () => {
    expect(() =>
      validateEnv({
        ...baseValidEnv,
        DATABASE_POOL_MIN: '25',
        DATABASE_POOL_MAX: '10',
      }),
    ).toThrow(/DATABASE_POOL_MIN cannot exceed DATABASE_POOL_MAX/);
  });

  it('rejects placeholder service role key in production', () => {
    expect(() =>
      validateEnv({
        ...baseValidEnv,
        NODE_ENV: 'production',
        SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-placeholder-minimum-length',
      }),
    ).toThrow(/Placeholder SUPABASE_SERVICE_ROLE_KEY cannot be used in production/);
  });

  it('requires S3 bucket and region when STORAGE_DRIVER=s3', () => {
    expect(() =>
      validateEnv({
        ...baseValidEnv,
        STORAGE_DRIVER: 's3',
      }),
    ).toThrow(/S3_BUCKET and S3_REGION are required/);
  });
});
