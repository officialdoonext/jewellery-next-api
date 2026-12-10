import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

async function runMigrations(): Promise<void> {
  const connectionString = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_MIGRATION_URL or DATABASE_URL must be set to run migrations');
  }

  const pool = new Pool({ connectionString });
  const db = drizzle(pool);

  try {
    console.log('Running Drizzle PostgreSQL migrations...');
    await migrate(db, { migrationsFolder: './src/database/migrations' });
    console.log('Migrations completed successfully.');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((err: unknown) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
