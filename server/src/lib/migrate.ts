import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from './db.ts';
import { withTransaction } from './db.ts';

// Commands are always run from the repository root, both from source and from dist-server.
const MIGRATIONS_DIR = path.resolve('netlify/database/migrations');
const LOCK_ID = 727274;

/** Applies pending .sql files in filename order. All of them commit together, or none do. */
export async function migrate(pool: Pool): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  return withTransaction(pool, async (client) => {
    // Two servers starting together must not apply the same file twice.
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID]);
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((r) => r.name));
    const pending = files.filter((f) => !done.has(f));
    for (const file of pending) {
      await client.query(await readFile(path.join(MIGRATIONS_DIR, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    }
    return pending;
  });
}
