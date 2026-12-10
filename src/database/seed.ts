import 'dotenv/config';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import { seedFoundationalData } from './seeds/foundational.seed';

async function runSeed(): Promise<void> {
  const connectionString = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_MIGRATION_URL or DATABASE_URL must be set to run seeds');
  }

  const pool = new Pool({ connectionString });
  const db = drizzle(pool, { schema });

  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.is_super_admin', 'true', true)`);
      await seedFoundationalData(tx);
    });
    console.log('Foundational roles, permissions, and subscription plans seeded successfully.');
  } finally {
    await pool.end();
  }
}

runSeed().catch((err: unknown) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
