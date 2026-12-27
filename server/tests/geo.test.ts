import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createGeo } from '../src/services/geo.ts';
import { createTestApp } from './helpers.ts';

const t = createTestApp();

const settings = {
  nominatimUrl: 'http://nominatim.test',
  osrmUrl: 'http://osrm.test',
  userAgent: 'my-app (me@example.com)',
  minIntervalMs: 0,
  timeoutMs: 500,
};
const A = { lat: 12.9249, lng: 80.1 };
const B = { lat: 13.0067, lng: 80.2206 };
const place = { display_name: 'Guindy, Chennai', lat: '13.0067', lon: '80.2206' };
const osrm = {
  code: 'Ok',
  routes: [{ distance: 18_240, duration: 1_810, geometry: { coordinates: [[80.1, 12.92], [80.22, 13.0]] } }],
};
const fakeFetch = (reply: () => unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(reply()), { status }));

describe('map services', () => {
  it('searches places once per query, with our User-Agent', async () => {
    const fetchFn = fakeFetch(() => [place]);
    const geo = createGeo(settings, fetchFn);
    const results = await Promise.all([geo.search('Guindy'), geo.search('  guindy ')]);
    expect(results[0]).toEqual([{ label: 'Guindy, Chennai', lat: 13.0067, lng: 80.2206 }]);
    expect(results[1]).toEqual(results[0]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('http://nominatim.test/search?q=Guindy&format=jsonv2&limit=5');
    expect(init?.headers).toMatchObject({ 'User-Agent': 'my-app (me@example.com)' });
  });

  it('converts a route to km, minutes and [lat, lng] points', async () => {
    const fetchFn = fakeFetch(() => osrm);
    const geo = createGeo(settings, fetchFn);
    expect(await geo.route(A, B)).toEqual({ distanceKm: 18.2, durationMin: 30, path: [[12.92, 80.1], [13.0, 80.22]] });
    expect(fetchFn.mock.calls[0][0]).toContain('/80.10000,12.92490;80.22060,13.00670?');
  });

  it('leaves at least the configured gap between requests', async () => {
    const starts: number[] = [];
    const fetchFn = fakeFetch(() => (starts.push(performance.now()), [place]));
    const geo = createGeo({ ...settings, minIntervalMs: 100 }, fetchFn);
    await Promise.all(['one', 'two', 'three'].map((q) => geo.search(q)));
    const gaps = [starts[1] - starts[0], starts[2] - starts[1]];
    // Timers may fire a few milliseconds early.
    for (const gap of gaps) expect(gap).toBeGreaterThan(90);
  });

  it('reports outages as 503 and does not cache them', async () => {
    let up = false;
    const fetchFn = vi.fn<typeof fetch>(async () => {
      if (!up) throw new TypeError('fetch failed');
      return new Response(JSON.stringify(osrm));
    });
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const geo = createGeo(settings, fetchFn);
    await expect(geo.route(A, B)).rejects.toMatchObject({ status: 503 });
    up = true;
    await expect(geo.route(A, B)).resolves.toMatchObject({ distanceKm: 18.2 });
    quiet.mockRestore();
  });

  it('gives up on a service that never answers', async () => {
    const fetchFn = vi.fn<typeof fetch>(
      (_url, init) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
    );
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(createGeo({ ...settings, timeoutMs: 30 }, fetchFn).route(A, B)).rejects.toMatchObject({ status: 503 });
    quiet.mockRestore();
  });

  it('refuses to queue without limit, and says when there is no road', async () => {
    const geo = createGeo({ ...settings, minIntervalMs: 20 }, fakeFetch(() => ({ code: 'NoRoute' })));
    await expect(geo.route(A, B)).rejects.toMatchObject({ status: 404, code: 'no_route' });
    const flood = await Promise.allSettled(Array.from({ length: 15 }, (_, i) => geo.search(`place ${i}`)));
    expect(flood.filter((r) => r.status === 'rejected').length).toBeGreaterThan(0);
  });
});

describe('map endpoints', () => {
  it('validate input and work without an account', async () => {
    await request(t.app).get('/api/geo/search').query({ q: 'ab' }).expect(400);
    await request(t.app).get('/api/geo/search').query({ q: 'Guindy' }).expect(200, []);
    await request(t.app).get('/api/geo/route').query({ originLat: 1 }).expect(400);
    const route = { originLat: A.lat, originLng: A.lng, destLat: B.lat, destLng: B.lng };
    await request(t.app).get('/api/geo/route').query(route).expect(200);
    t.geo.down = true;
    await request(t.app).get('/api/geo/route').query(route).expect(503);
    t.geo.down = false;
  });

  it('have their own rate limit', async () => {
    const app = t.appWith({ limits: { auth: 10, api: 1000, geo: 1 } });
    await request(app).get('/api/geo/search').query({ q: 'Guindy' }).expect(200);
    await request(app).get('/api/geo/search').query({ q: 'Guindy' }).expect(429);
  });
});
