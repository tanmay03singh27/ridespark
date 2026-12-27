import { readdir, readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import type { SearchResult } from '../../shared/types.ts';
import { netlifySetup, toFetchHandler } from '../src/lib/netlify.ts';
import { DEMO_PASSWORD, resetDemo } from '../src/services/demo.ts';
import { databaseUrl } from './database.ts';
import { createTestApp, registration } from './helpers.ts';

const t = createTestApp();
const SITE = 'https://ridespark.example';

function visitor(app = t.appWith({ isProduction: true, trustProxy: 1 })) {
  const handle = toFetchHandler(app);
  return (path: string, init: RequestInit = {}, ip = '203.0.113.7') => handle(new Request(SITE + path, init), ip);
}
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

describe('running inside a Netlify Function', () => {
  it('passes requests, bodies, cookies and statuses through', async () => {
    const send = visitor();
    const created = await send('/api/auth/register', json('POST', registration('passenger')));
    expect(created.status).toBe(201);
    const [cookie] = created.headers.getSetCookie();
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);

    const session = { headers: { Cookie: cookie.split(';')[0] } };
    expect((await send('/api/notifications', session)).status).toBe(200);
    expect((await send('/api/notifications')).status).toBe(401);
    expect((await send('/api/auth/logout', { method: 'POST', ...session })).status).toBeLessThan(300);
    expect((await send('/api/rides/search?date=nonsense')).status).toBe(400);
    expect((await send('/api/nothing-here')).status).toBe(404);
  });

  it('limits each visitor by real address, whatever address they claim', async () => {
    const send = visitor(t.appWith({ trustProxy: 1, limits: { auth: 2, api: 1000, geo: 1000 } }));
    const attempt = (claimed: string, ip?: string) => {
      const init = json('POST', { email: 'nobody@example.com', password: 'not the password' });
      return send('/api/auth/login', { ...init, headers: { ...init.headers, 'X-Forwarded-For': claimed } }, ip);
    };
    expect((await attempt('198.51.100.1')).status).toBe(401);
    expect((await attempt('198.51.100.2')).status).toBe(401);
    expect((await attempt('198.51.100.3')).status).toBe(429);
    expect((await attempt('198.51.100.3', '203.0.113.8')).status).toBe(401);
  });

  it('uses the database Netlify provides, and makes one signing key that every copy shares', async () => {
    const { rows } = await t.pool.query<{ name: string }>('SELECT current_database() AS name');
    const NETLIFY_DB_URL = databaseUrl(rows[0].name);
    const copies = await Promise.all([1, 2, 3].map(() => netlifySetup({ NETLIFY_DB_URL })));
    await Promise.all(copies.map(({ pool }) => pool.end()));
    expect(copies[0].config).toMatchObject({ databaseUrl: NETLIFY_DB_URL, isProduction: true, trustProxy: 1 });
    const keys = new Set(copies.map(({ config }) => config.jwtSecret));
    expect(keys.size).toBe(1);
    expect([...keys][0].length).toBeGreaterThanOrEqual(32);

    const chosen = await netlifySetup({ NETLIFY_DB_URL, JWT_SECRET: 'x'.repeat(40) });
    await chosen.pool.end();
    expect(chosen.config.jwtSecret).toBe('x'.repeat(40));
    await expect(netlifySetup({})).rejects.toThrow('DATABASE_URL');
  });
});

it('names migrations the way Netlify requires', async () => {
  const files = await readdir('netlify/database/migrations');
  for (const file of files) expect(file).toMatch(/^\d+_[a-z0-9_-]+\.sql$/);
});

it('serves pages with the same security policy on Netlify as from Express', async () => {
  const response = await visitor(t.appWith({}))('/api/health');
  const rules = (policy: string) => new Set(policy.split(';').map((rule) => rule.trim()));
  const fromExpress = rules(response.headers.get('content-security-policy')!);
  // Same meaning under default-src, or already covered by Strict-Transport-Security.
  fromExpress.delete("script-src-attr 'none'");
  const toml = await readFile('netlify.toml', 'utf8');
  expect(rules(/Content-Security-Policy = "(.+)"/.exec(toml)![1])).toEqual(fromExpress);
});

it('resets the demo accounts as often as needed', async () => {
  const send = visitor();
  for (let i = 0; i < 2; i += 1) {
    await resetDemo(t.pool, t.geo, 4);
    const found = (await (await send('/api/rides/search')).json()) as SearchResult;
    expect(found.total).toBe(4);
  }
  const login = json('POST', { email: 'driver@example.com', password: DEMO_PASSWORD });
  expect((await send('/api/auth/login', login)).status).toBe(200);
});
