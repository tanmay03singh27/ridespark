import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type Agent,
  createTestApp,
  makeDeparted,
  offerRide,
  requestSeats,
  rideInput,
  seatsAvailable,
  signUp,
} from './helpers.ts';

const t = createTestApp();
let driver: Agent;
let otherDriver: Agent;
let passenger: Agent;
let otherPassenger: Agent;

beforeAll(async () => {
  const accounts = await Promise.all([signUp(t, 'driver'), signUp(t, 'driver'), signUp(t, 'passenger'), signUp(t, 'passenger')]);
  [driver, otherDriver, passenger, otherPassenger] = accounts.map((a) => a.agent);
});

describe('requesting seats', () => {
  it('creates a pending request that does not hold a seat', async () => {
    const ride = await offerRide(driver);
    const res = await passenger.post(`/api/rides/${ride.id}/bookings`).send({ seats: 2, message: 'Hi' }).expect(201);
    expect(res.body.status).toBe('pending');
    expect(await seatsAvailable(t, ride.id)).toBe(3);
  });

  it('requires sign-in and valid input', async () => {
    const ride = await offerRide(driver);
    const url = `/api/rides/${ride.id}/bookings`;
    await request(t.app).post(url).send({ seats: 1 }).expect(401);
    await passenger.post(url).send({ seats: 0 }).expect(400);
    await passenger.post(url).send({}).expect(400);
    await passenger.post(`/api/rides/${randomUUID()}/bookings`).send({ seats: 1 }).expect(404);
  });

  it('refuses your own ride, but lets a driver book someone else’s', async () => {
    const ride = await offerRide(driver);
    await driver.post(`/api/rides/${ride.id}/bookings`).send({ seats: 1 }).expect(403);
    await requestSeats(otherDriver, ride.id);
  });

  it('refuses departed, cancelled and too-small rides', async () => {
    const departed = await offerRide(driver);
    await makeDeparted(t, departed.id);
    await passenger.post(`/api/rides/${departed.id}/bookings`).send({ seats: 1 }).expect(409);

    const cancelled = await offerRide(driver);
    await driver.post(`/api/rides/${cancelled.id}/cancel`).expect(200);
    await passenger.post(`/api/rides/${cancelled.id}/bookings`).send({ seats: 1 }).expect(409);

    const small = await offerRide(driver, { seatsTotal: 1 });
    const res = await passenger.post(`/api/rides/${small.id}/bookings`).send({ seats: 2 }).expect(409);
    expect(res.body.error.code).toBe('not_enough_seats');
  });

  it('allows one open request per ride, and a new one after cancelling', async () => {
    const ride = await offerRide(driver);
    const first = await requestSeats(passenger, ride.id);
    const again = await passenger.post(`/api/rides/${ride.id}/bookings`).send({ seats: 1 }).expect(409);
    expect(again.body.error.code).toBe('already_requested');
    await passenger.post(`/api/bookings/${first}/cancel`).expect(200);
    await requestSeats(passenger, ride.id);
  });
});

describe('answering requests', () => {
  it('takes seats on accept, and only once', async () => {
    const ride = await offerRide(driver);
    const booking = await requestSeats(passenger, ride.id, 2);
    await driver.post(`/api/bookings/${booking}/accept`).expect(200);
    expect(await seatsAvailable(t, ride.id)).toBe(1);
    await driver.post(`/api/bookings/${booking}/accept`).expect(409);
    await driver.post(`/api/bookings/${booking}/reject`).expect(409);
    expect(await seatsAvailable(t, ride.id)).toBe(1);
  });

  it('refuses an accept that no longer fits, and leaves the request pending', async () => {
    const ride = await offerRide(driver);
    const a = await requestSeats(passenger, ride.id, 2);
    const b = await requestSeats(otherPassenger, ride.id, 2);
    await driver.post(`/api/bookings/${a}/accept`).expect(200);
    const res = await driver.post(`/api/bookings/${b}/accept`).expect(409);
    expect(res.body.error.code).toBe('not_enough_seats');
    const list = await driver.get(`/api/rides/${ride.id}/bookings`).expect(200);
    expect(list.body.find((r: { id: string }) => r.id === b).status).toBe('pending');
  });

  it('rejects without touching seats', async () => {
    const ride = await offerRide(driver);
    const booking = await requestSeats(passenger, ride.id);
    await driver.post(`/api/bookings/${booking}/reject`).expect(200);
    expect(await seatsAvailable(t, ride.id)).toBe(3);
    await driver.post(`/api/bookings/${booking}/accept`).expect(409);
  });

  it('is only for the driver of that ride', async () => {
    const ride = await offerRide(driver);
    const booking = await requestSeats(passenger, ride.id);
    for (const action of ['accept', 'reject']) {
      await request(t.app).post(`/api/bookings/${booking}/${action}`).expect(401);
      await passenger.post(`/api/bookings/${booking}/${action}`).expect(403);
      await otherDriver.post(`/api/bookings/${booking}/${action}`).expect(403);
    }
    await otherDriver.get(`/api/rides/${ride.id}/bookings`).expect(403);
    await passenger.get(`/api/rides/${ride.id}/bookings`).expect(403);
    await driver.post(`/api/bookings/${randomUUID()}/accept`).expect(404);
  });

  it('is refused after departure', async () => {
    const ride = await offerRide(driver);
    const booking = await requestSeats(passenger, ride.id);
    await makeDeparted(t, ride.id);
    await driver.post(`/api/bookings/${booking}/accept`).expect(409);
  });
});

describe('cancelling', () => {
  it('returns accepted seats exactly once', async () => {
    const ride = await offerRide(driver);
    const booking = await requestSeats(passenger, ride.id, 2);
    await driver.post(`/api/bookings/${booking}/accept`).expect(200);
    await passenger.post(`/api/bookings/${booking}/cancel`).expect(200);
    expect(await seatsAvailable(t, ride.id)).toBe(3);
    await passenger.post(`/api/bookings/${booking}/cancel`).expect(409);
    expect(await seatsAvailable(t, ride.id)).toBe(3);
  });

  it('is only for the passenger who booked', async () => {
    const ride = await offerRide(driver);
    const booking = await requestSeats(passenger, ride.id);
    await otherPassenger.post(`/api/bookings/${booking}/cancel`).expect(403);
    await driver.post(`/api/bookings/${booking}/cancel`).expect(403);
    await request(t.app).post(`/api/bookings/${booking}/cancel`).expect(401);
  });

  it('of the whole ride cancels every open booking', async () => {
    const ride = await offerRide(driver);
    const accepted = await requestSeats(passenger, ride.id);
    const pending = await requestSeats(otherPassenger, ride.id);
    await driver.post(`/api/bookings/${accepted}/accept`).expect(200);
    await driver.post(`/api/rides/${ride.id}/cancel`).expect(200);
    const list = await driver.get(`/api/rides/${ride.id}/bookings`).expect(200);
    expect(list.body.map((b: { status: string }) => b.status)).toEqual(['cancelled', 'cancelled']);
    expect(await seatsAvailable(t, ride.id)).toBe(3);
    await driver.post(`/api/bookings/${pending}/accept`).expect(409);
  });
});

describe('editing a ride with confirmed seats', () => {
  it('keeps seats at or above the confirmed count', async () => {
    const ride = await offerRide(driver);
    const booking = await requestSeats(passenger, ride.id, 2);
    await driver.post(`/api/bookings/${booking}/accept`).expect(200);
    const res = await driver.put(`/api/rides/${ride.id}`).send(rideInput({ seatsTotal: 1 })).expect(409);
    expect(res.body.error.code).toBe('seats_below_confirmed');
    const ok = await driver.put(`/api/rides/${ride.id}`).send(rideInput({ seatsTotal: 2 })).expect(200);
    expect(ok.body).toMatchObject({ seatsTotal: 2, seatsAvailable: 0 });
  });

  it('locks the price from the first confirmation, even after it is cancelled', async () => {
    const ride = await offerRide(driver);
    const booking = await requestSeats(passenger, ride.id);
    await driver.put(`/api/rides/${ride.id}`).send(rideInput({ price: 70 })).expect(200);
    await driver.post(`/api/bookings/${booking}/accept`).expect(200);
    await passenger.post(`/api/bookings/${booking}/cancel`).expect(200);
    const res = await driver.put(`/api/rides/${ride.id}`).send(rideInput({ price: 100 })).expect(409);
    expect(res.body.error.code).toBe('price_locked');
    await driver.put(`/api/rides/${ride.id}`).send(rideInput({ price: 70, notes: 'New note' })).expect(200);
  });
});

describe('my bookings', () => {
  it('lists only my own', async () => {
    const { agent } = await signUp(t, 'passenger');
    const ride = await offerRide(driver);
    await requestSeats(passenger, ride.id);
    const mine = await requestSeats(agent, ride.id);
    const res = await agent.get('/api/bookings/mine').expect(200);
    expect(res.body.map((b: { id: string }) => b.id)).toEqual([mine]);
    await request(t.app).get('/api/bookings/mine').expect(401);
  });
});
