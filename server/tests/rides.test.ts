import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type Agent,
  createTestApp,
  GUINDY,
  hoursFromNow,
  makeDeparted,
  offerRide,
  rideInput,
  signUp,
  TAMBARAM,
} from './helpers.ts';

const t = createTestApp();
let driver: Agent;
let otherDriver: Agent;
let passenger: Agent;

beforeAll(async () => {
  driver = (await signUp(t, 'driver')).agent;
  otherDriver = (await signUp(t, 'driver')).agent;
  passenger = (await signUp(t, 'passenger')).agent;
});

describe('offering a ride', () => {
  it('saves the ride with its distance and all seats free', async () => {
    const ride = await offerRide(driver, { notes: ' No smoking ' });
    expect(ride).toMatchObject({
      seatsTotal: 3,
      seatsAvailable: 3,
      price: 60,
      status: 'active',
      distanceKm: 12.5,
      durationMin: 30,
      notes: 'No smoking',
      isOwner: true,
      priceLocked: false,
    });
  });

  it('still saves the ride when the route service is down', async () => {
    t.geo.down = true;
    const ride = await offerRide(driver);
    t.geo.down = false;
    expect(ride).toMatchObject({ distanceKm: null, durationMin: null, status: 'active' });
  });

  it('is for signed-in drivers only', async () => {
    await request(t.app).post('/api/rides').send(rideInput()).expect(401);
    await passenger.post('/api/rides').send(rideInput()).expect(403);
  });

  it.each([
    ['departureTime', { departureTime: hoursFromNow(-1) }],
    ['departureTime', { departureTime: 'tomorrow' }],
    ['seatsTotal', { seatsTotal: 0 }],
    ['seatsTotal', { seatsTotal: 9 }],
    ['seatsTotal', { seatsTotal: 1.5 }],
    ['price', { price: -1 }],
    ['destination', { destination: TAMBARAM }],
    ['origin.lat', { origin: { ...TAMBARAM, lat: 91 } }],
    ['notes', { notes: 'x'.repeat(501) }],
  ])('rejects a bad %s', async (field, overrides) => {
    const res = await driver.post('/api/rides').send(rideInput(overrides)).expect(400);
    expect(res.body.error.fields).toHaveProperty([field]);
  });
});

describe('viewing rides', () => {
  it('shows a ride to visitors without contact details', async () => {
    const ride = await offerRide(driver);
    const res = await request(t.app).get(`/api/rides/${ride.id}`).expect(200);
    expect(res.body).toMatchObject({ id: ride.id, isOwner: false, myBooking: null, driverContact: null });
    expect(res.text).not.toMatch(/\+91|TN 01/);
  });

  it('returns 404 for an unknown ride and 400 for a malformed id', async () => {
    await request(t.app).get(`/api/rides/${randomUUID()}`).expect(404);
    await request(t.app).get('/api/rides/not-an-id').expect(400);
  });

  it('lists only my own rides, upcoming ones first', async () => {
    const { agent } = await signUp(t, 'driver');
    const late = await offerRide(agent, { departureTime: hoursFromNow(48) });
    const past = await offerRide(agent);
    const soon = await offerRide(agent, { departureTime: hoursFromNow(2) });
    await makeDeparted(t, past.id);
    const res = await agent.get('/api/rides/mine').expect(200);
    expect(res.body.map((r: { id: string }) => r.id)).toEqual([soon.id, late.id, past.id]);
    await request(t.app).get('/api/rides/mine').expect(401);
  });
});

describe('editing a ride', () => {
  it('updates it and recalculates free seats', async () => {
    const ride = await offerRide(driver);
    const res = await driver
      .put(`/api/rides/${ride.id}`)
      .send(rideInput({ seatsTotal: 5, price: 80 }))
      .expect(200);
    expect(res.body).toMatchObject({ seatsTotal: 5, seatsAvailable: 5, price: 80 });
  });

  it('is refused to everyone but the driver', async () => {
    const ride = await offerRide(driver);
    await request(t.app).put(`/api/rides/${ride.id}`).send(rideInput()).expect(401);
    await passenger.put(`/api/rides/${ride.id}`).send(rideInput()).expect(403);
    await otherDriver.put(`/api/rides/${ride.id}`).send(rideInput()).expect(403);
    await otherDriver.post(`/api/rides/${ride.id}/cancel`).expect(403);
  });

  it('keeps a known distance through a map outage, but not after the route moved', async () => {
    const ride = await offerRide(driver);
    t.geo.down = true;
    const same = await driver.put(`/api/rides/${ride.id}`).send(rideInput({ price: 10 })).expect(200);
    const moved = await driver
      .put(`/api/rides/${ride.id}`)
      .send(rideInput({ destination: { ...GUINDY, lat: 13.1 } }))
      .expect(200);
    t.geo.down = false;
    expect(same.body.distanceKm).toBe(12.5);
    expect(moved.body.distanceKm).toBeNull();
  });

  it('is refused for departed and cancelled rides', async () => {
    const departed = await offerRide(driver);
    await makeDeparted(t, departed.id);
    await driver.put(`/api/rides/${departed.id}`).send(rideInput()).expect(409);
    await driver.post(`/api/rides/${departed.id}/cancel`).expect(409);

    const cancelled = await offerRide(driver);
    const res = await driver.post(`/api/rides/${cancelled.id}/cancel`).expect(200);
    expect(res.body.status).toBe('cancelled');
    await driver.put(`/api/rides/${cancelled.id}`).send(rideInput()).expect(409);
    await driver.post(`/api/rides/${cancelled.id}/cancel`).expect(409);
  });
});

it('stops a driver with upcoming rides from switching to passenger', async () => {
  const { agent } = await signUp(t, 'driver');
  const ride = await offerRide(agent);
  const profile = { name: 'Some Driver', phone: '9876543210', role: 'passenger' };
  const res = await agent.put('/api/profile').send(profile).expect(409);
  expect(res.body.error.code).toBe('has_upcoming_rides');
  await agent.post(`/api/rides/${ride.id}/cancel`).expect(200);
  await agent.put('/api/profile').send(profile).expect(200);
});
