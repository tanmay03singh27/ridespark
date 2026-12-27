import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createTestApp } from './helpers.ts';

const t = createTestApp();

describe('errors', () => {
  it('reports health', async () => {
    await request(t.app).get('/api/health').expect(200, { status: 'ok' });
  });

  it('returns JSON 404 for unknown endpoints', async () => {
    const res = await request(t.app).get('/api/nope').expect(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('returns 400 for malformed JSON without echoing parser details', async () => {
    const res = await request(t.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')
      .expect(400);
    expect(res.text).not.toMatch(/SyntaxError|node_modules|position/);
  });

  it('hides unexpected errors behind a plain 500', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = vi.spyOn(t.pool, 'query').mockImplementation(() => {
      throw new Error('secret table name');
    });
    const res = await request(t.app).post('/api/auth/login').send({ email: 'a@example.com', password: 'x' });
    failure.mockRestore();
    expect(res.status).toBe(500);
    expect(res.text).not.toMatch(/secret|stack|\.ts/);
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it('returns 429 after too many sign-in attempts', async () => {
    const app = t.appWith({ limits: { auth: 2, api: 1000, geo: 1000 } });
    const attempt = () => request(app).post('/api/auth/login').send({ email: 'a@example.com', password: 'x' });
    await attempt().expect(401);
    await attempt().expect(401);
    const res = await attempt().expect(429);
    expect(res.body.error.code).toBe('rate_limited');
  });

  it('sends security headers and a referrer policy that map tiles accept', async () => {
    const res = await request(t.app).get('/api/health');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  });
});
