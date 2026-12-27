import { beforeAll, describe, expect, it } from 'vitest';
import { type Agent, createTestApp, offerRide, requestSeats, seatsAvailable, signUp } from './helpers.ts';

const t = createTestApp();
let driver: Agent;
let passengers: Agent[];

beforeAll(async () => {
  driver = (await signUp(t, 'driver')).agent;
  passengers = await Promise.all(Array.from({ length: 8 }, async () => (await signUp(t, 'passenger')).agent));
});

const tally = (responses: { status: number }[]) =>
  responses.reduce<Record<number, number>>((counts, r) => ({ ...counts, [r.status]: (counts[r.status] ?? 0) + 1 }), {});

/** The invariant behind every rule: free seats are exactly the seats nobody was confirmed for. */
async function expectSeatsConsistent(rideId: string) {
  const { rows } = await t.pool.query(
    `SELECT seats_total - seats_available AS taken,
            (SELECT coalesce(sum(seats), 0)::int FROM bookings WHERE ride_id = r.id AND status = 'accepted') AS confirmed
     FROM rides r WHERE id = $1`,
    [rideId],
  );
  expect(rows[0].taken).toBe(rows[0].confirmed);
}

describe('simultaneous requests', () => {
  it('8 accepts on a 3-seat ride: exactly 3 succeed', async () => {
    const ride = await offerRide(driver, { seatsTotal: 3 });
    const bookings = await Promise.all(passengers.map((p) => requestSeats(p, ride.id)));
    const responses = await Promise.all(bookings.map((id) => driver.post(`/api/bookings/${id}/accept`)));
    expect(tally(responses)).toEqual({ 200: 3, 409: 5 });
    expect(await seatsAvailable(t, ride.id)).toBe(0);
    await expectSeatsConsistent(ride.id);
  });

  it('5 identical requests: exactly 1 succeeds', async () => {
    const ride = await offerRide(driver);
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => passengers[0].post(`/api/rides/${ride.id}/bookings`).send({ seats: 1 })),
    );
    expect(tally(responses)).toEqual({ 201: 1, 409: 4 });
    const { rowCount } = await t.pool.query('SELECT 1 FROM bookings WHERE ride_id = $1', [ride.id]);
    expect(rowCount).toBe(1);
  });

  it('the same request accepted 5 times takes its seats once', async () => {
    const ride = await offerRide(driver);
    const booking = await requestSeats(passengers[0], ride.id);
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => driver.post(`/api/bookings/${booking}/accept`)),
    );
    expect(tally(responses)).toEqual({ 200: 1, 409: 4 });
    expect(await seatsAvailable(t, ride.id)).toBe(2);
  });

  it('an accepted booking cancelled 5 times returns its seats once', async () => {
    const ride = await offerRide(driver);
    const [mine, other] = await Promise.all([requestSeats(passengers[0], ride.id), requestSeats(passengers[1], ride.id, 2)]);
    await driver.post(`/api/bookings/${mine}/accept`).expect(200);
    await driver.post(`/api/bookings/${other}/accept`).expect(200);
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => passengers[0].post(`/api/bookings/${mine}/cancel`)),
    );
    expect(tally(responses)).toEqual({ 200: 1, 409: 4 });
    expect(await seatsAvailable(t, ride.id)).toBe(1);
    await expectSeatsConsistent(ride.id);
  });

  it('cancel and accept together: the seat count stays correct', async () => {
    for (let round = 0; round < 12; round += 1) {
      const ride = await offerRide(driver);
      const booking = await requestSeats(passengers[0], ride.id, 2);
      const accept = () => driver.post(`/api/bookings/${booking}/accept`);
      const cancel = () => passengers[0].post(`/api/bookings/${booking}/cancel`);
      // Alternate who is sent first so that both orders really happen.
      const [accepted, cancelled] =
        round % 2
          ? await Promise.all([accept(), cancel()])
          : (await Promise.all([cancel(), accept()])).toReversed();
      // Cancelling works whether it lands before or after the accept, so the seats always end up free.
      expect(cancelled.status).toBe(200);
      expect([200, 409]).toContain(accepted.status);
      expect(await seatsAvailable(t, ride.id)).toBe(3);
      await expectSeatsConsistent(ride.id);
    }
  });

  it('cancelling the ride while accepting requests leaves nothing confirmed', async () => {
    const ride = await offerRide(driver);
    const bookings = await Promise.all(passengers.slice(0, 3).map((p) => requestSeats(p, ride.id)));
    const [cancelled, ...accepts] = await Promise.all([
      driver.post(`/api/rides/${ride.id}/cancel`),
      ...bookings.map((id) => driver.post(`/api/bookings/${id}/accept`)),
    ]);
    expect(cancelled.status).toBe(200);
    expect(accepts.every((r) => r.status === 200 || r.status === 409)).toBe(true);
    expect(await seatsAvailable(t, ride.id)).toBe(3);
    await expectSeatsConsistent(ride.id);
  });
});
