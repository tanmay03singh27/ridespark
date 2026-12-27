import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SearchResult } from '../../shared/types.ts';
import { type Agent, createTestApp, GUINDY, hoursFromNow, makeDeparted, offerRide, signUp, TAMBARAM } from './helpers.ts';

const t = createTestApp();
const POTHERI = { label: 'Potheri', lat: 12.8236, lng: 80.044 }; // about 13 km from Tambaram
let driver: Agent;

beforeAll(async () => {
  driver = (await signUp(t, 'driver')).agent;
});
beforeEach(async () => {
  await t.pool.query('DELETE FROM rides');
  await t.pool.query('DELETE FROM search_events');
});

async function search(query: Record<string, unknown> = {}): Promise<SearchResult> {
  return (await request(t.app).get('/api/rides/search').query(query).expect(200)).body;
}
const ids = (result: SearchResult) => result.rides.map((r) => r.id);
const nearTambaram = { originLat: TAMBARAM.lat, originLng: TAMBARAM.lng };

describe('distance filters', () => {
  it('matches the start within its radius', async () => {
    const near = await offerRide(driver);
    const far = await offerRide(driver, { origin: POTHERI });
    expect(ids(await search({ ...nearTambaram, originRadiusKm: 5 }))).toEqual([near.id]);
    expect(ids(await search({ ...nearTambaram, originRadiusKm: 20 })).sort()).toEqual([near.id, far.id].sort());
  });

  it('matches the destination within its radius', async () => {
    const toGuindy = await offerRide(driver);
    await offerRide(driver, { destination: POTHERI });
    expect(ids(await search({ destLat: GUINDY.lat, destLng: GUINDY.lng, destRadiusKm: 5 }))).toEqual([toGuindy.id]);
  });

  it('measures real kilometres', async () => {
    // Tambaram to Guindy is 15.9 km in a straight line.
    const { rows } = await t.pool.query('SELECT distance_km($1, $2, $3, $4) AS km', [
      TAMBARAM.lat,
      TAMBARAM.lng,
      GUINDY.lat,
      GUINDY.lng,
    ]);
    expect(rows[0].km).toBeCloseTo(15.9, 1);
  });

  it('needs latitude and longitude together', async () => {
    await request(t.app).get('/api/rides/search').query({ originLat: 12 }).expect(400);
  });
});

describe('other filters', () => {
  it('filters by calendar day in the given time zone', async () => {
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    // 20:00 UTC is already the next day in India.
    const ride = await offerRide(driver, { departureTime: `${day}T20:00:00Z` });
    expect(ids(await search({ date: day, tz: 'UTC' }))).toEqual([ride.id]);
    expect(ids(await search({ date: day, tz: 'Asia/Kolkata' }))).toEqual([]);
    const next = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
    expect(ids(await search({ date: next, tz: 'Asia/Calcutta' }))).toEqual([ride.id]);
  });

  it('filters by price and free seats', async () => {
    const cheap = await offerRide(driver, { price: 30, seatsTotal: 1 });
    const roomy = await offerRide(driver, { price: 90, seatsTotal: 4 });
    expect(ids(await search({ maxPrice: 50 }))).toEqual([cheap.id]);
    expect(ids(await search({ seats: 2 }))).toEqual([roomy.id]);
  });

  it('treats blank filters as not set', async () => {
    const ride = await offerRide(driver, { price: 90 });
    expect(ids(await search({ maxPrice: '', originLat: '', originLng: '', date: '' }))).toEqual([ride.id]);
  });

  it('never returns cancelled or departed rides', async () => {
    const cancelled = await offerRide(driver);
    await driver.post(`/api/rides/${cancelled.id}/cancel`).expect(200);
    await makeDeparted(t, (await offerRide(driver)).id);
    expect(await search()).toMatchObject({ rides: [], total: 0 });
  });

  it.each([
    { sort: 'price; DROP TABLE rides' },
    { seats: 0 },
    { page: 0 },
    { pageSize: 1000 },
    { date: '2026-02-31' },
    { tz: 'Mars/Base' },
    { tz: '+05:30' },
    { maxPrice: 'abc' },
  ])('rejects %j', async (query) => {
    await request(t.app).get('/api/rides/search').query(query).expect(400);
  });
});

describe('sorting and pages', () => {
  it('sorts by time, price and seats', async () => {
    const a = await offerRide(driver, { departureTime: hoursFromNow(3), price: 90, seatsTotal: 2 });
    const b = await offerRide(driver, { departureTime: hoursFromNow(1), price: 60, seatsTotal: 1 });
    const c = await offerRide(driver, { departureTime: hoursFromNow(2), price: 30, seatsTotal: 4 });
    expect(ids(await search())).toEqual([b.id, c.id, a.id]);
    expect(ids(await search({ sort: 'price' }))).toEqual([c.id, b.id, a.id]);
    expect(ids(await search({ sort: 'seats' }))).toEqual([c.id, a.id, b.id]);
  });

  it('pages through every ride exactly once', async () => {
    const departureTime = hoursFromNow(5);
    const all = [];
    for (let i = 0; i < 5; i += 1) all.push((await offerRide(driver, { departureTime })).id);
    const pages = await Promise.all([1, 2, 3, 4].map((page) => search({ page, pageSize: 2 })));
    expect(pages.map((p) => p.rides.length)).toEqual([2, 2, 1, 0]);
    expect(pages.every((p) => p.total === 5)).toBe(true);
    expect(pages.flatMap(ids).sort()).toEqual(all.sort());
  });
});

describe('search log', () => {
  it('stores rounded places and the result count, and nothing about the user', async () => {
    const { agent } = await signUp(t, 'passenger');
    await agent.get('/api/rides/search').query({ originLat: 12.92494, originLng: 80.10049 }).expect(200);
    const { rows } = await t.pool.query('SELECT * FROM search_events');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ origin_lat: '12.92', origin_lng: '80.10', dest_lat: null, result_count: 0 });
    expect(Object.keys(rows[0]).join()).not.toMatch(/user/);
  });

  it('ignores browsing without a place, and later pages', async () => {
    await search();
    await search({ ...nearTambaram, page: 2 });
    expect((await t.pool.query('SELECT 1 FROM search_events')).rowCount).toBe(0);
  });
});
