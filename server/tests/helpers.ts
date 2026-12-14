/**
 * Test helpers. Tests run against a real PostgreSQL database (ridespark_test) so
 * that transactions, row locks and constraints are exercised for real.
 */
import request from 'supertest';
import type { GeoPlace, GeoRoute } from '../../shared/types.ts';
import { createApp } from '../src/app.ts';
import { pool } from '../src/db/pool.ts';
import { geoUnavailable, type GeoProvider } from '../src/services/geo.ts';

/**
 * Deterministic stand-in for the OpenStreetMap provider (the real services are not
 * reachable from CI). It returns a two-point line and a straight-line distance.
 */
export class StubGeo implements GeoProvider {
  failRoutes = false;
  routeCalls = 0;
  async search(query: string): Promise<GeoPlace[]> {
    return [{ label: `${query}, Bengaluru, Karnataka`, lat: 12.97, lng: 77.59 }];
  }
  async reverse(lat: number, lng: number): Promise<GeoPlace | null> {
    return { label: `Pinned location, Bengaluru`, lat, lng };
  }
  async route(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<GeoRoute | null> {
    this.routeCalls += 1;
    if (this.failRoutes) throw geoUnavailable();
    const km = haversineKm(from, to);
    return { distanceM: Math.round(km * 1000), durationS: Math.round((km / 30) * 3600), coordinates: [[from.lng, from.lat], [to.lng, to.lat]] };
  }
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}

export const geo = new StubGeo();
export const app = createApp({ geo });

export const PLACES = {
  koramangala: { label: 'Koramangala, Bengaluru, Karnataka', lat: 12.9352, lng: 77.6245 },
  whitefield: { label: 'Whitefield, Bengaluru, Karnataka', lat: 12.9698, lng: 77.75 },
  indiranagar: { label: 'Indiranagar, Bengaluru, Karnataka', lat: 12.9784, lng: 77.6408 },
  electronicCity: { label: 'Electronic City, Bengaluru, Karnataka', lat: 12.8452, lng: 77.6602 },
  hsrLayout: { label: 'HSR Layout, Bengaluru, Karnataka', lat: 12.9116, lng: 77.6474 },
};

export async function resetDb() {
  await pool.query('TRUNCATE notifications, bookings, rides, users, search_events RESTART IDENTITY CASCADE');
  geo.failRoutes = false;
}

let counter = 0;
export type Agent = ReturnType<typeof request.agent>;

export async function signUp(role: 'driver' | 'passenger', overrides: Record<string, unknown> = {}) {
  counter += 1;
  const agent = request.agent(app);
  const body = {
    fullName: `${role === 'driver' ? 'Driver' : 'Passenger'} ${counter}`,
    email: `${role}${counter}@example.com`,
    password: 'secret123',
    role,
    phone: `+91 98765 ${String(10000 + counter).slice(-5)}`,
    ...overrides,
  };
  const res = await agent.post('/api/auth/register').send(body);
  if (res.status !== 201) throw new Error(`signUp failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.user as { id: number; email: string; fullName: string; phone: string }, password: body.password };
}

export const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

export function rideBody(overrides: Record<string, unknown> = {}) {
  return {
    origin: PLACES.koramangala,
    destination: PLACES.whitefield,
    departureAt: hoursFromNow(24),
    seatsTotal: 3,
    pricePerSeat: 150,
    vehicleModel: 'Maruti Swift',
    vehicleColor: 'White',
    vehiclePlate: 'KA 01 AB 1234',
    pickupNotes: 'Outside Forum Mall gate 2',
    notes: 'No smoking please',
    ...overrides,
  };
}

export async function offerRide(agent: Agent, overrides: Record<string, unknown> = {}) {
  const res = await agent.post('/api/rides').send(rideBody(overrides));
  if (res.status !== 201) throw new Error(`offerRide failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.ride as { id: number; seatsAvailable: number };
}

export async function requestSeat(agent: Agent, rideId: number, seats = 1) {
  return agent.post(`/api/rides/${rideId}/bookings`).send({ seats, message: 'Hi!' });
}
