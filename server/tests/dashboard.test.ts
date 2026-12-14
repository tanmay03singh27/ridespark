import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { parseNominatim, parseOsrm, shortLabel } from '../src/services/geo.ts';
import { app, geo, offerRide, PLACES, requestSeat, resetDb, signUp } from './helpers.ts';

beforeEach(resetDb);

async function scenario() {
  const driver = await signUp('driver');
  const p1 = await signUp('passenger');
  const p2 = await signUp('passenger');
  const upcoming = await offerRide(driver.agent, { seatsTotal: 3 });
  const second = await offerRide(driver.agent, { seatsTotal: 2, origin: PLACES.hsrLayout, destination: PLACES.electronicCity });
  const completed = await offerRide(driver.agent, { seatsTotal: 2 });
  const cancelled = await offerRide(driver.agent);

  const a = (await requestSeat(p1.agent, upcoming.id, 2)).body.booking;
  await driver.agent.post(`/api/bookings/${a.id}/accept`).send({});
  await requestSeat(p2.agent, upcoming.id, 1); // stays pending
  const c = (await requestSeat(p1.agent, completed.id, 1)).body.booking;
  await driver.agent.post(`/api/bookings/${c.id}/accept`).send({});
  const d = (await requestSeat(p2.agent, cancelled.id, 1)).body.booking;
  await driver.agent.post(`/api/bookings/${d.id}/accept`).send({});
  await driver.agent.post(`/api/rides/${cancelled.id}/cancel`).send({});
  await pool.query(`UPDATE rides SET departure_at = now() - interval '3 hours' WHERE id = $1`, [completed.id]);
  return { driver, p1, p2, upcoming, second, completed, cancelled };
}

describe('dashboards', () => {
  it('driver dashboard reflects real rides and requests', async () => {
    const { driver, upcoming, completed } = await scenario();
    const res = await driver.agent.get('/api/dashboard/driver');
    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual({
      upcomingRides: 2,
      pastRides: 1,
      cancelledRides: 1,
      pendingRequests: 1,
      acceptedPassengers: 1,
      seatsFilledUpcoming: 2,
      seatsOfferedUpcoming: 5,
    });
    expect(res.body.upcomingRides.map((r: { id: number }) => r.id)).toContain(upcoming.id);
    expect(res.body.recentRides.map((r: { id: number }) => r.id)).toEqual([completed.id]);
    expect(res.body.pendingRequests).toHaveLength(1);
    expect(res.body.pendingRequests[0].ride.id).toBe(upcoming.id);
    expect(res.body.monthly).toHaveLength(6);
    const total = res.body.monthly.reduce((sum: number, m: { rides: number }) => sum + m.rides, 0);
    expect(total).toBe(1);
  });

  it('passenger dashboard separates upcoming, pending, completed and cancelled', async () => {
    const { p1, p2 } = await scenario();
    const one = (await p1.agent.get('/api/dashboard/passenger')).body;
    expect(one.counts).toEqual({ upcoming: 1, pending: 0, completed: 1, cancelled: 0 });
    const two = (await p2.agent.get('/api/dashboard/passenger')).body;
    expect(two.counts).toEqual({ upcoming: 0, pending: 1, completed: 0, cancelled: 1 });
    expect(two.upcoming[0].ride.origin.label).toBe(PLACES.koramangala.label);

    const cancelledList = await p2.agent.get('/api/bookings/mine').query({ scope: 'cancelled' });
    expect(cancelledList.body.items.map((b: { status: string }) => b.status)).toEqual(['ride_cancelled']);
  });

  it('each dashboard is role-restricted', async () => {
    const { driver, p1 } = await scenario();
    expect((await driver.agent.get('/api/dashboard/passenger')).status).toBe(403);
    expect((await p1.agent.get('/api/dashboard/driver')).status).toBe(403);
    expect((await request(app).get('/api/dashboard/driver')).status).toBe(401);
  });
});

describe('insights', () => {
  it('aggregates corridors, demand and unmet searches from real activity', async () => {
    const { p1 } = await scenario();
    await request(app).get('/api/rides').query({ fromLabel: 'Mysuru', toLabel: 'Ooty' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const res = await p1.agent.get('/api/insights');
    expect(res.status).toBe(200);
    expect(res.body.totals).toMatchObject({ activeUpcomingRides: 2, bookingRequests: 4, acceptanceRate: 100, searchesWithNoResults30d: 1 });
    const kw = res.body.corridors.find((c: { origin: string; destination: string }) => c.origin === 'Koramangala' && c.destination === 'Whitefield');
    expect(kw).toMatchObject({ rides: 2, seatsOffered: 5, seatsRequested: 4, seatsBooked: 3 });
    expect(res.body.unmetSearches).toEqual([{ origin: 'Mysuru', destination: 'Ooty', searches: 1 }]);
    expect(res.body.departureHours).toHaveLength(24);
    expect(res.body.weekdays).toHaveLength(7);
    expect((await request(app).get('/api/insights')).status).toBe(401);
  });
});

describe('notifications', () => {
  it('marks one or all as read, scoped to the owner', async () => {
    const { driver, p1 } = await scenario();
    const list = (await driver.agent.get('/api/notifications')).body;
    expect(list.unread).toBeGreaterThan(0);
    const first = list.items[0].id;
    expect((await p1.agent.post(`/api/notifications/${first}/read`).send({})).status).toBe(404);
    expect((await driver.agent.post(`/api/notifications/${first}/read`).send({})).status).toBe(204);
    expect((await driver.agent.get('/api/notifications')).body.unread).toBe(list.unread - 1);
    await driver.agent.post('/api/notifications/read-all').send({});
    expect((await driver.agent.get('/api/notifications/unread-count')).body.unread).toBe(0);
  });
});

describe('geo', () => {
  it('proxies location search and requires a session', async () => {
    const { agent } = await signUp('passenger');
    expect((await request(app).get('/api/geo/search').query({ q: 'Koramangala' })).status).toBe(401);
    const res = await agent.get('/api/geo/search').query({ q: 'Koramangala' });
    expect(res.body.items[0].label).toMatch(/Koramangala/);
    expect((await agent.get('/api/geo/search').query({ q: 'ab' })).status).toBe(400);
  });

  it('returns 502 when the routing provider fails on a direct route lookup', async () => {
    const { agent } = await signUp('driver');
    geo.failRoutes = true;
    const res = await agent.get('/api/geo/route').query({ fromLat: 12.9, fromLng: 77.6, toLat: 13, toLng: 77.7 });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('geo_unavailable');
  });

  it('parses Nominatim and OSRM responses as documented', () => {
    expect(shortLabel('Koramangala, Bengaluru, Bangalore South, Bengaluru Urban, Karnataka, 560034, India')).toBe('Koramangala, Bengaluru, Bangalore South');
    expect(parseNominatim({ display_name: 'MG Road, Bengaluru, Karnataka, India', lat: '12.9756', lon: '77.6057', type: 'road' }))
      .toEqual({ label: 'MG Road, Bengaluru, Karnataka', lat: 12.9756, lng: 77.6057, type: 'road' });
    expect(parseOsrm({ code: 'Ok', routes: [{ distance: 15234.6, duration: 1830.2, geometry: { type: 'LineString', coordinates: [[77.62, 12.93], [77.75, 12.97]] } }] }))
      .toEqual({ distanceM: 15235, durationS: 1830, coordinates: [[77.62, 12.93], [77.75, 12.97]] });
    expect(parseOsrm({ code: 'NoRoute' })).toBeNull();
  });
});
