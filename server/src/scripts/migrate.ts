import { loadEnvFile, requireDatabaseUrl } from '../lib/config.ts';
import { createPool } from '../lib/db.ts';
import { migrate } from '../lib/migrate.ts';

loadEnvFile();
const pool = createPool(requireDatabaseUrl());
try {
  const applied = await migrate(pool);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
} finally {
  await pool.end();
}
