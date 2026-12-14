// Applies migrations to the test database once before the suite runs.
export default async function setup() {
  process.env.NODE_ENV = 'test';
  const { migrate } = await import('../src/db/migrate.ts');
  const { pool } = await import('../src/db/pool.ts');
  await migrate(() => undefined);
  await pool.end();
}
