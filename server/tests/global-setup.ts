import { createPool } from '../src/lib/db.ts';
import { migrate } from '../src/lib/migrate.ts';
import { ADMIN_URL, databaseUrl, TEMPLATE } from './database.ts';

/** Builds one migrated template database. Each test file then clones it, so files run in parallel. */
export default async function setup() {
  const admin = createPool(ADMIN_URL);
  try {
    // Remove leftovers from a run that was killed before it could clean up.
    const { rows } = await admin.query("SELECT datname FROM pg_database WHERE datname LIKE 'ridespark\\_test\\_%'");
    for (const { datname } of rows) await admin.query(`DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${TEMPLATE}`);
  } finally {
    await admin.end();
  }
  const pool = createPool(databaseUrl(TEMPLATE));
  await migrate(pool);
  await pool.end();
}
