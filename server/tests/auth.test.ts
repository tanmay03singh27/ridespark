import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { PASSWORD, registration, signUp, createTestApp } from './helpers.ts';

const t = createTestApp();

describe('register', () => {
  it('creates an account, signs in, and never returns the password hash', async () => {
    const agent = request.agent(t.app);
    const input = registration('driver', { email: '  MiXed@Example.com ' });
    const res = await agent.post('/api/auth/register').send(input).expect(201);
    expect(res.body).toMatchObject({ email: 'mixed@example.com', role: 'driver' });
    expect(JSON.stringify(res.body)).not.toMatch(/hash|token/i);

    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    await agent.get('/api/auth/me').expect(200);

    const { rows } = await t.pool.query('SELECT password_hash FROM users WHERE email = $1', ['mixed@example.com']);
    expect(rows[0].password_hash).toMatch(/^\$2b\$/);
  });

  it('marks the cookie Secure in production', async () => {
    const app = t.appWith({ isProduction: true });
    const res = await request(app).post('/api/auth/register').send(registration('passenger')).expect(201);
    expect(res.headers['set-cookie'][0]).toMatch(/Secure/);
  });

  it('refuses a duplicate email in any letter case', async () => {
    const input = registration('passenger');
    await request(t.app).post('/api/auth/register').send(input).expect(201);
    const res = await request(t.app)
      .post('/api/auth/register')
      .send({ ...input, email: input.email.toUpperCase() })
      .expect(409);
    expect(res.body.error.code).toBe('email_taken');
  });

  it('explains each invalid field', async () => {
    const res = await request(t.app)
      .post('/api/auth/register')
      .send({ name: 'A', email: 'nope', password: 'short', phone: 'x', role: 'driver' })
      .expect(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual([
      'email',
      'name',
      'password',
      'phone',
      'plate',
      'vehicle',
    ]);
  });

  it('requires a vehicle and plate from drivers, and refuses unknown roles', async () => {
    const noCar = await request(t.app)
      .post('/api/auth/register')
      .send(registration('driver', { vehicle: '', plate: '' }))
      .expect(400);
    expect(Object.keys(noCar.body.error.fields).sort()).toEqual(['plate', 'vehicle']);
    await request(t.app).post('/api/auth/register').send(registration('passenger', { role: 'admin' })).expect(400);
  });

  it('refuses passwords longer than bcrypt can use', async () => {
    await request(t.app)
      .post('/api/auth/register')
      .send(registration('passenger', { password: 'é'.repeat(40) }))
      .expect(400);
  });
});

describe('login and logout', () => {
  it('signs in, then signs out', async () => {
    const input = registration('passenger');
    await request(t.app).post('/api/auth/register').send(input).expect(201);
    const agent = request.agent(t.app);
    await agent.post('/api/auth/login').send({ email: input.email, password: PASSWORD }).expect(200);
    await agent.get('/api/auth/me').expect(200);
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const { user } = await signUp(t, 'passenger');
    const wrong = await request(t.app).post('/api/auth/login').send({ email: user.email, password: 'wrong' }).expect(401);
    const unknown = await request(t.app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'wrong' })
      .expect(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('rejects a forged cookie', async () => {
    const { user } = await signUp(t, 'passenger');
    const claims = Buffer.from(JSON.stringify({ sub: user.id, tv: 0 })).toString('base64url');
    const header = Buffer.from('{"alg":"none"}').toString('base64url');
    await request(t.app).get('/api/auth/me').set('Cookie', `ridespark_session=${header}.${claims}.`).expect(401);
  });
});

describe('change password', () => {
  it('needs the current password, and ends every other session', async () => {
    const { agent, user } = await signUp(t, 'passenger');
    const otherDevice = request.agent(t.app);
    await otherDevice.post('/api/auth/login').send({ email: user.email, password: PASSWORD }).expect(200);

    const next = 'a brand new password';
    await agent
      .post('/api/auth/change-password')
      .send({ currentPassword: 'wrong', newPassword: next })
      .expect(400);
    await agent.post('/api/auth/change-password').send({ currentPassword: PASSWORD, newPassword: next }).expect(204);

    await agent.get('/api/auth/me').expect(200);
    await otherDevice.get('/api/auth/me').expect(401);
    await request(t.app).post('/api/auth/login').send({ email: user.email, password: PASSWORD }).expect(401);
    await request(t.app).post('/api/auth/login').send({ email: user.email, password: next }).expect(200);
  });
});

describe('profile', () => {
  it('requires sign-in', async () => {
    await request(t.app).get('/api/profile').expect(401);
    await request(t.app).put('/api/profile').send({}).expect(401);
  });

  it('updates details and lets a passenger become a driver', async () => {
    const { agent } = await signUp(t, 'passenger');
    const profile = { name: 'New Name', phone: '9876543210', role: 'driver' };
    await agent.put('/api/profile').send(profile).expect(400);
    const res = await agent
      .put('/api/profile')
      .send({ ...profile, vehicle: 'Van', plate: 'tn 09 zz 1' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'New Name', role: 'driver', plate: 'TN 09 ZZ 1' });
    expect((await agent.get('/api/profile').expect(200)).body).toEqual(res.body);
  });
});
