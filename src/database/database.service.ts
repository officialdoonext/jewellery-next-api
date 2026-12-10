import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { AppConfigService } from '../config/app-config.service';
import type { DrizzleDatabase, DrizzleTransaction, TenantDbContext } from './drizzle.types';
import * as schema from './schema';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Central PostgreSQL & Drizzle ORM service.
 * Enforces transaction-local Row Level Security (RLS) context via `set_config(..., true)`
 * so tenant context never leaks across pooled connections.
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool;
  public readonly db: DrizzleDatabase;

  constructor(private readonly config: AppConfigService) {
    const dbConfig = this.config.database;

    this.pool = new Pool({
      connectionString: dbConfig.url,
      min: dbConfig.poolMin,
      max: dbConfig.poolMax,
      idleTimeoutMillis: dbConfig.idleTimeoutMs,
      connectionTimeoutMillis: dbConfig.connectionTimeoutMs,
      ssl: dbConfig.ssl ? { rejectUnauthorized: false } : undefined,
    });

    this.pool.on('error', (err) => {
      this.logger.error({ err: err.message }, 'Unexpected PostgreSQL pool client error');
    });

    this.db = drizzle(this.pool, {
      schema,
      logger: dbConfig.logQueries,
    });
  }

  /**
   * Executes database work within an ACID transaction with transaction-local tenant RLS variables.
   * Never uses persistent connection-level settings.
   */
  async withTenantContext<T>(
    ctx: TenantDbContext,
    fn: (tx: DrizzleTransaction) => Promise<T>,
  ): Promise<T> {
    if (!UUID_REGEX.test(ctx.tenantId)) {
      throw new Error('Invalid tenantId UUID supplied to withTenantContext');
    }
    if (!UUID_REGEX.test(ctx.userId)) {
      throw new Error('Invalid userId UUID supplied to withTenantContext');
    }
    if (ctx.branchId !== undefined && !UUID_REGEX.test(ctx.branchId)) {
      throw new Error('Invalid branchId UUID supplied to withTenantContext');
    }

    const allBranchFlag = ctx.hasAllBranchAccess ? 'true' : 'false';

    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT
          set_config('app.current_tenant_id', ${ctx.tenantId}, true),
          set_config('app.current_user_id', ${ctx.userId}, true),
          set_config('app.current_branch_id', ${ctx.branchId ?? ''}, true),
          set_config('app.has_all_branch_access', ${allBranchFlag}, true),
          set_config('app.is_super_admin', 'false', true)`,
      );

      return fn(tx);
    });
  }

  /**
   * Executes pre-tenant identity/membership bootstrap queries scoped only to the authenticated userId.
   * Prevents cross-user data leakage before an active tenantId is resolved.
   */
  async withAuthBootstrapContext<T>(
    userId: string,
    fn: (tx: DrizzleTransaction) => Promise<T>,
    invitationTokenHash?: string,
  ): Promise<T> {
    if (!UUID_REGEX.test(userId)) {
      throw new Error('Invalid userId UUID supplied to withAuthBootstrapContext');
    }

    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT
          set_config('app.current_tenant_id', '', true),
          set_config('app.current_user_id', ${userId}, true),
          set_config('app.current_auth_provider_id', '', true),
          set_config('app.current_branch_id', '', true),
          set_config('app.has_all_branch_access', 'false', true),
          set_config('app.invitation_token_hash', ${invitationTokenHash ?? ''}, true),
          set_config('app.is_super_admin', 'false', true)`,
      );

      return fn(tx);
    });
  }

  /**
   * Resolves local user profile from verified Supabase auth_provider_id (`sub` claim)
   * without granting broad table access.
   */
  async withIdentityLookupContext<T>(
    authProviderId: string,
    fn: (tx: DrizzleTransaction) => Promise<T>,
  ): Promise<T> {
    if (!UUID_REGEX.test(authProviderId)) {
      throw new Error('Invalid authProviderId UUID supplied to withIdentityLookupContext');
    }

    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT
          set_config('app.current_tenant_id', '', true),
          set_config('app.current_user_id', '', true),
          set_config('app.current_auth_provider_id', ${authProviderId}, true),
          set_config('app.current_branch_id', '', true),
          set_config('app.has_all_branch_access', 'false', true),
          set_config('app.invitation_token_hash', '', true),
          set_config('app.is_super_admin', 'false', true)`,
      );

      return fn(tx);
    });
  }

  /**
   * Executes platform-level Super Admin work inside an explicit transaction-local RLS context.
   */
  async withSuperAdminContext<T>(
    userId: string,
    fn: (tx: DrizzleTransaction) => Promise<T>,
  ): Promise<T> {
    if (!UUID_REGEX.test(userId)) {
      throw new Error('Invalid userId UUID supplied to withSuperAdminContext');
    }

    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT
          set_config('app.current_tenant_id', '', true),
          set_config('app.current_user_id', ${userId}, true),
          set_config('app.current_branch_id', '', true),
          set_config('app.has_all_branch_access', 'true', true),
          set_config('app.is_super_admin', 'true', true)`,
      );

      return fn(tx);
    });
  }

  /**
   * Verifies database connectivity and measures round-trip latency.
   */
  async healthCheck(): Promise<{ status: 'up' | 'down'; latencyMs: number; error?: string }> {
    const start = performance.now();
    try {
      await this.pool.query('SELECT 1');
      return {
        status: 'up',
        latencyMs: Number((performance.now() - start).toFixed(2)),
      };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: Number((performance.now() - start).toFixed(2)),
        error: error instanceof Error ? error.message : 'Database connection failed',
      };
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
