import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppNotification } from '../../shared/types.ts';
import { type Agent, createTestApp, hoursFromNow, offerRide, requestSeats, rideInput, signUp } from './helpers.ts';

const t = createTestApp();
let driver: Agent;
let passenger: Agent;

beforeEach(async () => {
  [driver, passenger] = (await Promise.all([signUp(t, 'driver'), signUp(t, 'passenger')])).map((a) => a.agent);
});

const list = async (agent: Agent): Promise<AppNotification[]> => (await agent.get('/api/notifications').expect(200)).body;
const types = async (agent: Agent) => (await list(agent)).map((n) => n.type);
const unread = async (agent: Agent) => (await agent.get('/api/notifications/unread-count').expect(200)).body.unread;

describe('notifications', () => {
  it('tell each side about requests, answers and cancellations', async () => {
    const ride = await offerRide(driver);
    const first = await requestSeats(passenger, ride.id);
    const [requested] = await list(driver);
    expect(requested).toMatchObject({ type: 'booking_requested', rideId: ride.id, bookingId: first, readAt: null });
    expect(requested.body).toMatch(/asked for 1 seat from Tambaram to Guindy/);

    await driver.post(`/api/bookings/${first}/accept`).expect(200);
    await passenger.post(`/api/bookings/${first}/cancel`).expect(200);
    const second = await requestSeats(passenger, ride.id);
    await driver.post(`/api/bookings/${second}/reject`).expect(200);

    expect(await types(passenger)).toEqual(['booking_rejected', 'booking_accepted']);
    expect(await types(driver)).toEqual(['booking_requested', 'booking_cancelled', 'booking_requested']);
  });

  it('tell passengers when the driver changes or cancels the ride', async () => {
    const ride = await offerRide(driver);
    await requestSeats(passenger, ride.id);
    // Same time and place: nothing a passenger needs to hear about.
    await driver
      .put(`/api/rides/${ride.id}`)
      .send(rideInput({ departureTime: ride.departureTime, notes: 'Small change' }))
      .expect(200);
    expect(await types(passenger)).toEqual([]);
    await driver.put(`/api/rides/${ride.id}`).send(rideInput({ departureTime: hoursFromNow(30) })).expect(200);
    await driver.post(`/api/rides/${ride.id}/cancel`).expect(200);
    expect(await types(passenger)).toEqual(['ride_cancelled', 'ride_updated']);
  });

  it('are not created when the action fails', async () => {
    const ride = await offerRide(driver, { seatsTotal: 1 });
    await passenger.post(`/api/rides/${ride.id}/bookings`).send({ seats: 2 }).expect(409);
    expect(await list(driver)).toEqual([]);
  });

  it('can be counted and marked read, one or all', async () => {
    const rides = await Promise.all([offerRide(driver), offerRide(driver), offerRide(driver)]);
    for (const ride of rides) await requestSeats(passenger, ride.id);
    expect(await unread(driver)).toBe(3);
    const [first] = await list(driver);
    await driver.post(`/api/notifications/${first.id}/read`).expect(204);
    expect(await unread(driver)).toBe(2);
    await driver.post('/api/notifications/read-all').expect(204);
    expect(await unread(driver)).toBe(0);
  });

  it('are private', async () => {
    const ride = await offerRide(driver);
    await requestSeats(passenger, ride.id);
    const [mine] = await list(driver);
    await passenger.post(`/api/notifications/${mine.id}/read`).expect(404);
    expect(await unread(driver)).toBe(1);
    await request(t.app).get('/api/notifications').expect(401);
    await request(t.app).get('/api/notifications/unread-count').expect(401);
    await request(t.app).post('/api/notifications/read-all').expect(401);
  });
});
