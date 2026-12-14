import { afterAll } from 'vitest';
import { pool } from '../src/db/pool.ts';

afterAll(async () => {
  await pool.end();
});
