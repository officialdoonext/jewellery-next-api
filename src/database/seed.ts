import 'dotenv/config';
import { Pool } from 'pg';

async function runSeed(): Promise<void> {
  const connectionString = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_MIGRATION_URL or DATABASE_URL must be set to run seeds');
  }

  const pool = new Pool({ connectionString });
  try {
    await pool.query('SELECT 1');
    console.log('Database connection verified. Phase 2 will populate foundational seed records.');
  } finally {
    await pool.end();
  }
}

runSeed().catch((err: unknown) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
