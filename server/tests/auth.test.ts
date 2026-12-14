import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app, hoursFromNow, offerRide, requestSeat, resetDb, signUp } from './helpers.ts';

beforeEach(resetDb);

describe('registration', () => {
  it('creates an account, starts a session and never returns the password hash', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/register').send({
      fullName: '  Asha Rao ',
      email: 'Asha@Example.com',
      password: 'secret123',
      role: 'driver',
      phone: '',
    });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ fullName: 'Asha Rao', email: 'asha@example.com', role: 'driver', phone: null });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/rs_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const me = await agent.get('/api/auth/me');
    expect(me.body.user.email).toBe('asha@example.com');
  });

  it('rejects invalid input with per-field messages', async () => {
    const res = await request(app).post('/api/auth/register').send({ fullName: 'A', email: 'nope', password: 'short', role: 'admin' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['email', 'fullName', 'password', 'role']);
  });

  it('requires a letter and a number in the password', async () => {
    const res = await request(app).post('/api/auth/register').send({ fullName: 'Asha', email: 'a@b.co', password: 'abcdefgh', role: 'passenger' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.password).toMatch(/number/);
  });

  it('refuses a duplicate email regardless of letter case', async () => {
    await signUp('passenger', { email: 'dup@example.com' });
    const res = await request(app).post('/api/auth/register').send({ fullName: 'Second', email: 'DUP@example.com', password: 'secret123', role: 'passenger' });
    expect(res.status).toBe(409);
    expect(res.body.error.fields.email).toMatch(/already exists/);
  });

  it('rejects non-JSON writes (CSRF guard)', async () => {
    const res = await request(app).post('/api/auth/register').type('form').send('fullName=x&email=x@y.z');
    expect(res.status).toBe(415);
  });
});

describe('login and sessions', () => {
  it('logs in with correct credentials and out again', async () => {
    const { user } = await signUp('passenger');
    const agent = request.agent(app);
    const login = await agent.post('/api/auth/login').send({ email: user.email.toUpperCase(), password: 'secret123' });
    expect(login.status).toBe(200);
    expect((await agent.get('/api/auth/me')).body.user.id).toBe(user.id);

    const logout = await agent.post('/api/auth/logout').send({});
    expect(logout.status).toBe(204);
    expect((await agent.get('/api/auth/me')).body.user).toBeNull();
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    const { user } = await signUp('passenger');
    const wrong = await request(app).post('/api/auth/login').send({ email: user.email, password: 'wrongpass1' });
    const unknown = await request(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'secret123' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('ignores a tampered session cookie', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'rs_session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.forged');
    expect(res.body.user).toBeNull();
    const protectedRes = await request(app).get('/api/notifications').set('Cookie', 'rs_session=forged');
    expect(protectedRes.status).toBe(401);
  });

  it('signs out other sessions when the password changes', async () => {
    const { agent, user } = await signUp('passenger');
    const otherDevice = request.agent(app);
    await otherDevice.post('/api/auth/login').send({ email: user.email, password: 'secret123' });

    const wrongCurrent = await agent.post('/api/users/me/password').send({ currentPassword: 'nope', newPassword: 'newpass123' });
    expect(wrongCurrent.status).toBe(400);

    const change = await agent.post('/api/users/me/password').send({ currentPassword: 'secret123', newPassword: 'newpass123' });
    expect(change.status).toBe(204);
    expect((await agent.get('/api/auth/me')).body.user?.id).toBe(user.id); // this device stays signed in
    expect((await otherDevice.get('/api/auth/me')).body.user).toBeNull(); // the other one is signed out

    const relogin = await request(app).post('/api/auth/login').send({ email: user.email, password: 'newpass123' });
    expect(relogin.status).toBe(200);
  });
});

describe('profile', () => {
  it('updates profile fields and validates them', async () => {
    const { agent } = await signUp('driver');
    const ok = await agent.patch('/api/users/me').send({ fullName: 'New Name', bio: 'Daily commuter', vehicleModel: 'Honda City', vehiclePlate: 'KA 05 XY 9999' });
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ fullName: 'New Name', bio: 'Daily commuter', vehicleModel: 'Honda City' });

    const bad = await agent.patch('/api/users/me').send({ phone: 'call me maybe' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields.phone).toBeDefined();

    const empty = await agent.patch('/api/users/me').send({});
    expect(empty.status).toBe(400);
  });

  it('requires a session', async () => {
    const res = await request(app).patch('/api/users/me').send({ fullName: 'X Y' });
    expect(res.status).toBe(401);
  });

  it('blocks role switches that would strand live rides or bookings', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent);
    const toPassenger = await driver.agent.patch('/api/users/me').send({ role: 'passenger' });
    expect(toPassenger.status).toBe(409);

    const passenger = await signUp('passenger');
    expect((await requestSeat(passenger.agent, ride.id)).status).toBe(201);
    const toDriver = await passenger.agent.patch('/api/users/me').send({ role: 'driver' });
    expect(toDriver.status).toBe(409);

    // With nothing upcoming, switching is allowed.
    const fresh = await signUp('passenger');
    const switched = await fresh.agent.patch('/api/users/me').send({ role: 'driver' });
    expect(switched.status).toBe(200);
    expect(switched.body.user.role).toBe('driver');
    const created = await fresh.agent.post('/api/rides').send({
      origin: { label: 'A place', lat: 12.9, lng: 77.6 },
      destination: { label: 'B place', lat: 13.0, lng: 77.7 },
      departureAt: hoursFromNow(5),
      seatsTotal: 2,
      pricePerSeat: 50,
      vehicleModel: 'Hyundai i20',
    });
    expect(created.status).toBe(201);
  });
});

describe('api basics', () => {
  it('returns JSON 404s for unknown endpoints and reports health', async () => {
    expect((await request(app).get('/api/nope')).status).toBe(404);
    expect((await request(app).get('/api/health')).body).toEqual({ ok: true });
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_json');
  });
});
