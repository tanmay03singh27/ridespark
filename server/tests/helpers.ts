import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll } from 'vitest';
import type { Me } from '../../shared/types.ts';
import { createApp } from '../src/app.ts';
import type { Config } from '../src/lib/config.ts';
import { createPool, type Pool } from '../src/lib/db.ts';
import { ADMIN_URL, databaseUrl, TEMPLATE } from './database.ts';

export const PASSWORD = 'correct horse battery';

const config: Config = {
  databaseUrl: '',
  jwtSecret: 'test-secret-test-secret-test-secret-test',
  port: 0,
  isProduction: false,
  trustProxy: 0,
  bcryptCost: 4,
  limits: { auth: 10_000, api: 10_000, geo: 10_000 },
  geo: { nominatimUrl: 'http://nominatim.test', osrmUrl: 'http://osrm.test', userAgent: 'test', minIntervalMs: 0, timeoutMs: 1000 },
};

export interface TestContext {
  pool: Pool;
  app: ReturnType<typeof createApp>;
  /** A second app on the same database with some settings changed. */
  appWith(overrides: Partial<Config>): ReturnType<typeof createApp>;
}

/** Gives the calling test file its own real database, cloned from the migrated template. */
export function createTestApp(): TestContext {
  const name = `ridespark_test_${randomUUID().replaceAll('-', '')}`;
  const context = {} as TestContext;

  beforeAll(async () => {
    const admin = createPool(ADMIN_URL);
    await admin.query(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE}`);
    await admin.end();
    context.pool = createPool(databaseUrl(name));
    context.appWith = (overrides) => createApp({ pool: context.pool, config: { ...config, ...overrides } });
    context.app = context.appWith({});
  });

  afterAll(async () => {
    await context.pool?.end();
    const admin = createPool(ADMIN_URL);
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end();
  });

  return context;
}

export type Agent = ReturnType<typeof request.agent>;
let counter = 0;

export function registration(role: 'driver' | 'passenger', overrides: Record<string, unknown> = {}) {
  counter += 1;
  return {
    name: `Test ${role} ${counter}`,
    email: `${role}${counter}@example.com`,
    password: PASSWORD,
    phone: `+91 90000 ${String(counter).padStart(5, '0')}`,
    role,
    ...(role === 'driver' && { vehicle: 'Blue hatchback', plate: `TN 01 AB ${1000 + counter}` }),
    ...overrides,
  };
}

/** Registers a new account and returns an agent that carries its session cookie. */
export async function signUp(
  context: TestContext,
  role: 'driver' | 'passenger',
): Promise<{ agent: Agent; user: Me }> {
  const agent = request.agent(context.app);
  const response = await agent.post('/api/auth/register').send(registration(role)).expect(201);
  return { agent, user: response.body };
}
