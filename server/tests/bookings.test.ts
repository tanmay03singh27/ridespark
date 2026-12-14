import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, offerRide, requestSeat, resetDb, signUp } from './helpers.ts';

beforeEach(resetDb);

async function seatsLeft(rideId: number) {
  const { rows } = await pool.query<{ seats_available: number }>('SELECT seats_available FROM rides WHERE id = $1', [rideId]);
  return rows[0].seats_available;
}

async function notificationTypes(agent: request.Agent) {
  const res = await agent.get('/api/notifications');
  return res.body.items.map((n: { type: string }) => n.type);
}

describe('requesting a seat', () => {
  it('creates a pending request without taking a seat, and notifies the driver', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent, { seatsTotal: 3 });
    const passenger = await signUp('passenger');

    const res = await requestSeat(passenger.agent, ride.id, 2);
    expect(res.status).toBe(201);
    expect(res.body.booking).toMatchObject({ status: 'pending', seats: 2, rideId: ride.id, message: 'Hi!' });
    expect(await seatsLeft(ride.id)).toBe(3);
    expect(await notificationTypes(driver.agent)).toEqual(['booking_requested']);
    expect((await driver.agent.get('/api/notifications/unread-count')).body.unread).toBe(1);
  });

  it('refuses duplicates, drivers, too many seats and unauthenticated callers', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent, { seatsTotal: 2 });
    const passenger = await signUp('passenger');

    expect((await request(app).post(`/api/rides/${ride.id}/bookings`).send({ seats: 1 })).status).toBe(401);
    expect((await requestSeat(driver.agent, ride.id)).status).toBe(403);
    expect((await requestSeat(passenger.agent, ride.id, 3)).status).toBe(409);
    expect((await requestSeat(passenger.agent, ride.id, 0)).status).toBe(400);
    expect((await requestSeat(passenger.agent, 999999)).status).toBe(404);
    expect((await requestSeat(passenger.agent, ride.id)).status).toBe(201);
    const dup = await requestSeat(passenger.agent, ride.id);
    expect(dup.status).toBe(409);
    expect(dup.body.error.message).toMatch(/already have a request/);
  });

  it('refuses requests on cancelled or departed rides', async () => {
    const driver = await signUp('driver');
    const cancelled = await offerRide(driver.agent);
    const departed = await offerRide(driver.agent);
    await driver.agent.post(`/api/rides/${cancelled.id}/cancel`).send({});
    await pool.query(`UPDATE rides SET departure_at = now() - interval '1 minute' WHERE id = $1`, [departed.id]);
    const passenger = await signUp('passenger');
    expect((await requestSeat(passenger.agent, cancelled.id)).status).toBe(409);
    expect((await requestSeat(passenger.agent, departed.id)).status).toBe(409);
  });
});

describe('accepting and rejecting', () => {
  it('accepting takes the seats, notifies the passenger and shares contact details', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent, { seatsTotal: 3 });
    const passenger = await signUp('passenger');
    const booking = (await requestSeat(passenger.agent, ride.id, 2)).body.booking;

    const res = await driver.agent.post(`/api/bookings/${booking.id}/accept`).send({});
    expect(res.status).toBe(200);
    expect(res.body.booking.status).toBe('accepted');
    expect(res.body.booking.passenger.phone).toBe(passenger.user.phone);
    expect(await seatsLeft(ride.id)).toBe(1);
    expect(await notificationTypes(passenger.agent)).toEqual(['booking_accepted']);

    const again = await driver.agent.post(`/api/bookings/${booking.id}/accept`).send({});
    expect(again.status).toBe(409);
    expect(await seatsLeft(ride.id)).toBe(1);
  });

  it('hides a pending passenger\'s phone from the driver', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent);
    const passenger = await signUp('passenger');
    await requestSeat(passenger.agent, ride.id);
    const list = await driver.agent.get(`/api/rides/${ride.id}/bookings`);
    expect(list.status).toBe(200);
    expect(list.body.items[0].passenger).toMatchObject({ fullName: passenger.user.fullName, phone: null });
  });

  it('rejecting notifies the passenger and blocks a repeat request', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent);
    const passenger = await signUp('passenger');
    const booking = (await requestSeat(passenger.agent, ride.id)).body.booking;

    const res = await driver.agent.post(`/api/bookings/${booking.id}/reject`).send({});
    expect(res.body.booking.status).toBe('rejected');
    expect(await seatsLeft(ride.id)).toBe(3);
    expect(await notificationTypes(passenger.agent)).toEqual(['booking_rejected']);
    expect((await requestSeat(passenger.agent, ride.id)).status).toBe(409);
    expect((await driver.agent.post(`/api/bookings/${booking.id}/accept`).send({})).status).toBe(409);
  });

  it('refuses to accept more seats than are left', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent, { seatsTotal: 2 });
    const a = await signUp('passenger');
    const b = await signUp('passenger');
    const ba = (await requestSeat(a.agent, ride.id, 2)).body.booking;
    const bb = (await requestSeat(b.agent, ride.id, 1)).body.booking;
    expect((await driver.agent.post(`/api/bookings/${ba.id}/accept`).send({})).status).toBe(200);
    const res = await driver.agent.post(`/api/bookings/${bb.id}/accept`).send({});
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/full/);
    expect(await seatsLeft(ride.id)).toBe(0);
  });

  it('does not let another driver act on, or even see, someone else\'s booking', async () => {
    const driver = await signUp('driver');
    const intruder = await signUp('driver');
    const ride = await offerRide(driver.agent);
    const passenger = await signUp('passenger');
    const booking = (await requestSeat(passenger.agent, ride.id)).body.booking;

    expect((await intruder.agent.post(`/api/bookings/${booking.id}/accept`).send({})).status).toBe(404);
    expect((await intruder.agent.post(`/api/bookings/${booking.id}/reject`).send({})).status).toBe(404);
    expect((await intruder.agent.get(`/api/bookings/${booking.id}`)).status).toBe(404);
    expect((await passenger.agent.post(`/api/bookings/${booking.id}/accept`).send({})).status).toBe(403);
  });
});

describe('cancelling', () => {
  it('a passenger cancelling a confirmed booking gives the seats back and tells the driver', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent, { seatsTotal: 3 });
    const passenger = await signUp('passenger');
    const booking = (await requestSeat(passenger.agent, ride.id, 2)).body.booking;
    await driver.agent.post(`/api/bookings/${booking.id}/accept`).send({});
    expect(await seatsLeft(ride.id)).toBe(1);

    const res = await passenger.agent.post(`/api/bookings/${booking.id}/cancel`).send({});
    expect(res.status).toBe(200);
    expect(res.body.booking.status).toBe('cancelled');
    expect(await seatsLeft(ride.id)).toBe(3);
    expect((await notificationTypes(driver.agent))[0]).toBe('booking_cancelled');
    expect((await passenger.agent.post(`/api/bookings/${booking.id}/cancel`).send({})).status).toBe(409);

    // After cancelling, the passenger may request again.
    expect((await requestSeat(passenger.agent, ride.id)).status).toBe(201);
  });

  it('only the passenger who made a booking can cancel or view it', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent);
    const owner = await signUp('passenger');
    const stranger = await signUp('passenger');
    const booking = (await requestSeat(owner.agent, ride.id)).body.booking;

    expect((await stranger.agent.post(`/api/bookings/${booking.id}/cancel`).send({})).status).toBe(404);
    expect((await stranger.agent.get(`/api/bookings/${booking.id}`)).status).toBe(404);
    expect((await stranger.agent.get('/api/bookings/mine')).body.items).toEqual([]);
    expect((await owner.agent.get(`/api/bookings/${booking.id}`)).status).toBe(200);
    expect((await driver.agent.get(`/api/bookings/${booking.id}`)).status).toBe(200);
  });

  it('a driver cancelling a ride releases every live booking and notifies each passenger', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent, { seatsTotal: 3 });
    const accepted = await signUp('passenger');
    const pending = await signUp('passenger');
    const rejected = await signUp('passenger');
    const ba = (await requestSeat(accepted.agent, ride.id)).body.booking;
    await requestSeat(pending.agent, ride.id);
    const br = (await requestSeat(rejected.agent, ride.id)).body.booking;
    await driver.agent.post(`/api/bookings/${ba.id}/accept`).send({});
    await driver.agent.post(`/api/bookings/${br.id}/reject`).send({});

    await driver.agent.post(`/api/rides/${ride.id}/cancel`).send({});
    const { rows } = await pool.query<{ status: string }>('SELECT status FROM bookings WHERE ride_id = $1 ORDER BY id', [ride.id]);
    expect(rows.map((row) => row.status)).toEqual(['ride_cancelled', 'ride_cancelled', 'rejected']);
    expect((await notificationTypes(accepted.agent))[0]).toBe('ride_cancelled');
    expect((await notificationTypes(pending.agent))[0]).toBe('ride_cancelled');
    expect(await notificationTypes(rejected.agent)).toEqual(['booking_rejected']);
  });

  it('notifies passengers when the driver changes the time', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent);
    const passenger = await signUp('passenger');
    await requestSeat(passenger.agent, ride.id);
    await driver.agent.patch(`/api/rides/${ride.id}`).send({ departureAt: new Date(Date.now() + 50 * 3600_000).toISOString() });
    expect(await notificationTypes(passenger.agent)).toEqual(['ride_updated']);
  });
});

describe('concurrency', () => {
  it('never overbooks when many accepts for the same ride arrive at once', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent, { seatsTotal: 3 });
    const bookingIds: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      const passenger = await signUp('passenger');
      bookingIds.push((await requestSeat(passenger.agent, ride.id, 1)).body.booking.id);
    }

    const results = await Promise.all(bookingIds.map((id) => driver.agent.post(`/api/bookings/${id}/accept`).send({})));
    const statuses = results.map((res) => res.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(3);
    expect(statuses.filter((s) => s === 409)).toHaveLength(5);
    expect(await seatsLeft(ride.id)).toBe(0);
    const { rows } = await pool.query<{ seats: number }>(`SELECT coalesce(sum(seats), 0)::int AS seats FROM bookings WHERE ride_id = $1 AND status = 'accepted'`, [ride.id]);
    expect(rows[0].seats).toBe(3);
  });

  it('allows only one live request when a passenger double-submits', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent);
    const passenger = await signUp('passenger');
    const results = await Promise.all(Array.from({ length: 5 }, () => requestSeat(passenger.agent, ride.id)));
    expect(results.filter((res) => res.status === 201)).toHaveLength(1);
    expect(results.filter((res) => res.status === 409)).toHaveLength(4);
  });

  it('keeps seats consistent when cancellations and accepts interleave', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent, { seatsTotal: 2 });
    const passengers = await Promise.all(Array.from({ length: 4 }, () => signUp('passenger')));
    const bookings = [];
    for (const p of passengers) bookings.push((await requestSeat(p.agent, ride.id, 1)).body.booking);
    await driver.agent.post(`/api/bookings/${bookings[0].id}/accept`).send({});
    await driver.agent.post(`/api/bookings/${bookings[1].id}/accept`).send({});

    await Promise.all([
      passengers[0].agent.post(`/api/bookings/${bookings[0].id}/cancel`).send({}),
      driver.agent.post(`/api/bookings/${bookings[2].id}/accept`).send({}),
      driver.agent.post(`/api/bookings/${bookings[3].id}/accept`).send({}),
    ]);
    const { rows } = await pool.query<{ accepted: number; available: number; total: number }>(
      `SELECT (SELECT coalesce(sum(seats), 0)::int FROM bookings WHERE ride_id = $1 AND status = 'accepted') AS accepted,
              seats_available AS available, seats_total AS total FROM rides WHERE id = $1`,
      [ride.id],
    );
    expect(rows[0].accepted + rows[0].available).toBe(rows[0].total);
    expect(rows[0].accepted).toBeLessThanOrEqual(2);
  });

  it('the database itself refuses a negative seat count', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent, { seatsTotal: 1 });
    await expect(pool.query('UPDATE rides SET seats_available = -1 WHERE id = $1', [ride.id])).rejects.toThrow(/seats_available_in_range/);
  });
});
