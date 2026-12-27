import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll } from 'vitest';
import type { Me, RideDetails } from '../../shared/types.ts';
import { createApp } from '../src/app.ts';
import type { Config } from '../src/lib/config.ts';
import { createPool, type Pool } from '../src/lib/db.ts';
import { ApiError } from '../src/lib/errors.ts';
import type { Geo } from '../src/services/geo.ts';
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
  /** Stands in for the map services, which tests must never call. Set `down` to simulate an outage. */
  geo: Geo & { down: boolean };
  /** A second app on the same database with some settings changed. */
  appWith(overrides: Partial<Config>): ReturnType<typeof createApp>;
}

/** Gives the calling test file its own real database, cloned from the migrated template. */
export function createTestApp(): TestContext {
  const name = `ridespark_test_${randomUUID().replaceAll('-', '')}`;
  const geo: TestContext['geo'] = {
    down: false,
    async search() {
      return [];
    },
    async route() {
      if (geo.down) throw new ApiError(503, 'map_service_unavailable', 'down');
      return { distanceKm: 12.5, durationMin: 30, path: [] };
    },
  };
  const context = { geo } as TestContext;

  beforeAll(async () => {
    const admin = createPool(ADMIN_URL);
    await admin.query(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE}`);
    // These databases are thrown away, so commits need not wait for the disk.
    await admin.query(`ALTER DATABASE ${name} SET synchronous_commit = off`);
    await admin.end();
    context.pool = createPool(databaseUrl(name));
    context.appWith = (overrides) => createApp({ pool: context.pool, geo, config: { ...config, ...overrides } });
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

export const TAMBARAM = { label: 'Tambaram, Chennai', lat: 12.9249, lng: 80.1 };
export const GUINDY = { label: 'Guindy, Chennai', lat: 13.0067, lng: 80.2206 };

export const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

export function rideInput(overrides: Record<string, unknown> = {}) {
  return {
    origin: TAMBARAM,
    destination: GUINDY,
    departureTime: hoursFromNow(24),
    seatsTotal: 3,
    price: 60,
    notes: '',
    ...overrides,
  };
}

export async function offerRide(driver: Agent, overrides: Record<string, unknown> = {}): Promise<RideDetails> {
  const response = await driver.post('/api/rides').send(rideInput(overrides)).expect(201);
  return response.body;
}

/** Moves a ride into the past, which the API rightly refuses to do. */
export async function makeDeparted(context: TestContext, rideId: string) {
  await context.pool.query("UPDATE rides SET departure_time = now() - interval '1 hour' WHERE id = $1", [rideId]);
}

/** Requests seats and returns the new booking's id. */
export async function requestSeats(passenger: Agent, rideId: string, seats = 1): Promise<string> {
  const response = await passenger.post(`/api/rides/${rideId}/bookings`).send({ seats }).expect(201);
  return response.body.id;
}

export async function seatsAvailable(context: TestContext, rideId: string): Promise<number> {
  const { rows } = await context.pool.query('SELECT seats_available FROM rides WHERE id = $1', [rideId]);
  return rows[0].seats_available;
}
