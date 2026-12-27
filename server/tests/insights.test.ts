import request from 'supertest';
import { expect, it } from 'vitest';
import type { Insights } from '../../shared/types.ts';
import { createTestApp, GUINDY, offerRide, requestSeats, signUp, TAMBARAM } from './helpers.ts';

const t = createTestApp();

it('requires sign-in, and is empty when nothing has happened', async () => {
  await request(t.app).get('/api/insights').expect(401);
  const { agent } = await signUp(t, 'passenger');
  const { body } = await agent.get('/api/insights').expect(200);
  expect(body).toMatchObject({ totals: { rides: 0, searches: 0, searchesWithNoRide: 0 }, busiestRoutes: [], unmetSearches: [] });
  expect(body.departuresByHour).toHaveLength(24);
  await agent.get('/api/insights').query({ tz: 'Mars/Base' }).expect(400);
});

it('is computed from real rides and searches', async () => {
  const [{ agent: driver }, { agent: passenger }] = await Promise.all([signUp(t, 'driver'), signUp(t, 'passenger')]);
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const at = (time: string) => ({ departureTime: `${day}T${time}:00Z` });
  const first = await offerRide(driver, at('03:00')); // 08:30 in India
  // A few metres away, in the same grid cell: still the same route.
  await offerRide(driver, { ...at('03:20'), origin: { ...TAMBARAM, lat: TAMBARAM.lat - 0.0001 } });
  await offerRide(driver, { ...at('12:00'), origin: GUINDY, destination: TAMBARAM });
  const cancelled = await offerRide(driver, at('03:00'));
  await driver.post(`/api/rides/${cancelled.id}/cancel`).expect(200);
  const booking = await requestSeats(passenger, first.id, 2);
  await driver.post(`/api/bookings/${booking}/accept`).expect(200);

  const search = (query: object) => request(t.app).get('/api/rides/search').query(query).expect(200);
  await search({ originLat: TAMBARAM.lat, originLng: TAMBARAM.lng });
  await search({ originLat: 28.61391, originLng: 77.20902 });
  await search({ originLat: 28.61392, originLng: 77.20901 });

  const body: Insights = (await passenger.get('/api/insights').query({ tz: 'Asia/Kolkata' }).expect(200)).body;
  expect(body.totals).toEqual({ rides: 3, searches: 3, searchesWithNoRide: 2 });
  expect(body.busiestRoutes).toEqual([
    { origin: 'Tambaram', destination: 'Guindy', rides: 2, seatsConfirmed: 2 },
    { origin: 'Guindy', destination: 'Tambaram', rides: 1, seatsConfirmed: 0 },
  ]);
  expect(body.unmetSearches).toEqual([{ originLat: 28.61, originLng: 77.21, destLat: null, destLng: null, searches: 2 }]);
  expect(body.departuresByHour.filter((h) => h.rides)).toEqual([
    { hour: 8, rides: 2 },
    { hour: 17, rides: 1 },
  ]);
});

it('works in every time zone a browser can report', async () => {
  const names = Intl.supportedValuesOf('timeZone');
  expect(names.length).toBeGreaterThan(300);
  const { agent } = await signUp(t, 'passenger');
  const failed: string[] = [];
  for (const tz of names) {
    const insights = await agent.get('/api/insights').query({ tz });
    const search = await agent.get('/api/rides/search').query({ date: '2030-06-01', tz });
    if (insights.status !== 200 || search.status !== 200) failed.push(tz);
  }
  expect(failed).toEqual([]);
}, 60_000);
