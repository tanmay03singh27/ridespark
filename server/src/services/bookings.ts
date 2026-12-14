/**
 * Booking workflow: request -> (accept | reject) -> optional cancel.
 *
 * Seat accounting rule: a seat is only taken when the DRIVER ACCEPTS. A pending
 * request does not hold a seat, so one passenger can't block a ride by requesting
 * and never being answered.
 *
 * Overbooking is prevented in three layers:
 *   1. Every operation that changes seats first locks the ride row
 *      (SELECT ... FOR UPDATE). Two simultaneous accepts on the same ride run one
 *      after the other, and the second sees the seats the first one took.
 *   2. The seat decrement is conditional: UPDATE ... WHERE seats_available >= n.
 *   3. A CHECK constraint (seats_available BETWEEN 0 AND seats_total) makes the
 *      database itself refuse a negative seat count.
 *
 * Lock order is always ride, then booking, so two transactions can't deadlock
 * by taking the same locks in opposite order.
 */
import type { z } from 'zod';
import type { bookingRequestSchema } from '../../../shared/schemas.ts';
import type { Booking } from '../../../shared/types.ts';
import { pool, withTransaction, type Db } from '../db/pool.ts';
import { badRequest, conflict, notFound } from '../lib/errors.ts';
import { toBooking, type BookingRow, type UserRow } from '../lib/serialize.ts';
import { PG_UNIQUE_VIOLATION, pgErrorCode } from '../lib/sql.ts';
import { notify } from './notifications.ts';
import { getRide, getRidesByIds, lockRide } from './rides.ts';

type BookingRequest = z.output<typeof bookingRequestSchema>;

const BOOKING_SELECT = `
  SELECT b.*, u.full_name AS passenger_name, u.phone AS passenger_phone
  FROM bookings b JOIN users u ON u.id = b.passenger_id`;

const short = (label: string) => label.split(',')[0];

async function lockBooking(db: Db, bookingId: number): Promise<BookingRow> {
  const { rows } = await db.query<BookingRow>(`${BOOKING_SELECT} WHERE b.id = $1 FOR UPDATE OF b`, [bookingId]);
  if (!rows[0]) throw notFound('Booking not found');
  return rows[0];
}

async function rideIdForBooking(db: Db, bookingId: number): Promise<number> {
  const { rows } = await db.query<{ ride_id: number }>('SELECT ride_id FROM bookings WHERE id = $1', [bookingId]);
  if (!rows[0]) throw notFound('Booking not found');
  return rows[0].ride_id;
}

export async function requestBooking(passenger: UserRow, rideId: number, input: BookingRequest): Promise<Booking> {
  const bookingId = await withTransaction(async (client) => {
    // FOR SHARE: lets other requests proceed in parallel but waits for (and is
    // blocked by) a concurrent cancellation, so we never book onto a ride that
    // is being cancelled at the same moment.
    const ride = await lockRide(client, rideId, 'SHARE');
    if (ride.driver_id === passenger.id) throw badRequest('You cannot book your own ride');
    if (ride.status === 'cancelled') throw conflict('This ride has been cancelled');
    if (ride.is_past) throw conflict('This ride has already departed');
    if (input.seats > ride.seats_available) {
      throw conflict(ride.seats_available === 0 ? 'This ride is full' : `Only ${ride.seats_available} seat${ride.seats_available === 1 ? '' : 's'} left on this ride`);
    }
    const { rows: declined } = await client.query(
      `SELECT 1 FROM bookings WHERE ride_id = $1 AND passenger_id = $2 AND status = 'rejected' LIMIT 1`,
      [rideId, passenger.id],
    );
    if (declined.length) throw conflict('The driver has already declined your request for this ride');

    let id: number;
    try {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO bookings (ride_id, passenger_id, seats, message) VALUES ($1, $2, $3, $4) RETURNING id`,
        [rideId, passenger.id, input.seats, input.message],
      );
      id = rows[0].id;
    } catch (error) {
      // The partial unique index allows only one pending/accepted booking per passenger per ride.
      if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) throw conflict('You already have a request for this ride');
      throw error;
    }
    await notify(client, ride.driver_id, 'booking_requested', 'New seat request',
      `${passenger.full_name} requested ${input.seats} seat${input.seats === 1 ? '' : 's'} on ${short(ride.origin_label)} → ${short(ride.dest_label)}.`,
      { rideId, bookingId: id });
    return id;
  });
  return getBookingFor(passenger, bookingId);
}

export async function acceptBooking(driver: UserRow, bookingId: number): Promise<Booking> {
  await withTransaction(async (client) => {
    const rideId = await rideIdForBooking(client, bookingId);
    const ride = await lockRide(client, rideId); // FOR UPDATE: one seat change at a time per ride
    const booking = await lockBooking(client, bookingId);
    // Not the driver of this ride? Behave as if the booking doesn't exist.
    if (ride.driver_id !== driver.id) throw notFound('Booking not found');
    if (booking.status !== 'pending') throw conflict(`This request is already ${booking.status.replace('_', ' ')}`);
    if (ride.status === 'cancelled') throw conflict('This ride has been cancelled');
    if (ride.is_past) throw conflict('This ride has already departed');

    const { rowCount } = await client.query(
      `UPDATE rides SET seats_available = seats_available - $2, updated_at = now()
       WHERE id = $1 AND seats_available >= $2`,
      [rideId, booking.seats],
    );
    if (!rowCount) {
      throw conflict(ride.seats_available === 0
        ? 'The ride is full. Reject this request or add seats first.'
        : `Only ${ride.seats_available} seat${ride.seats_available === 1 ? '' : 's'} left, but this request is for ${booking.seats}`);
    }
    await client.query(`UPDATE bookings SET status = 'accepted', decided_at = now(), updated_at = now() WHERE id = $1`, [bookingId]);
    await notify(client, booking.passenger_id, 'booking_accepted', 'Booking confirmed',
      `${driver.full_name} accepted your request for ${short(ride.origin_label)} → ${short(ride.dest_label)}.`,
      { rideId, bookingId });
  });
  return getBookingFor(driver, bookingId);
}

export async function rejectBooking(driver: UserRow, bookingId: number): Promise<Booking> {
  await withTransaction(async (client) => {
    const rideId = await rideIdForBooking(client, bookingId);
    const ride = await lockRide(client, rideId);
    const booking = await lockBooking(client, bookingId);
    if (ride.driver_id !== driver.id) throw notFound('Booking not found');
    if (booking.status !== 'pending') throw conflict(`This request is already ${booking.status.replace('_', ' ')}`);
    await client.query(`UPDATE bookings SET status = 'rejected', decided_at = now(), updated_at = now() WHERE id = $1`, [bookingId]);
    await notify(client, booking.passenger_id, 'booking_rejected', 'Request declined',
      `${driver.full_name} couldn't take your request for ${short(ride.origin_label)} → ${short(ride.dest_label)}.`,
      { rideId, bookingId });
  });
  return getBookingFor(driver, bookingId);
}

export async function cancelBooking(passenger: UserRow, bookingId: number): Promise<Booking> {
  await withTransaction(async (client) => {
    const rideId = await rideIdForBooking(client, bookingId);
    const ride = await lockRide(client, rideId);
    const booking = await lockBooking(client, bookingId);
    if (booking.passenger_id !== passenger.id) throw notFound('Booking not found');
    if (booking.status !== 'pending' && booking.status !== 'accepted') {
      throw conflict(`This booking is already ${booking.status.replace('_', ' ')}`);
    }
    if (ride.is_past) throw conflict('This ride has already departed');

    if (booking.status === 'accepted') {
      // Give the seats back.
      await client.query(`UPDATE rides SET seats_available = seats_available + $2, updated_at = now() WHERE id = $1`, [rideId, booking.seats]);
    }
    await client.query(`UPDATE bookings SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = $1`, [bookingId]);
    await notify(client, ride.driver_id, 'booking_cancelled', 'Passenger cancelled',
      `${passenger.full_name} cancelled their ${booking.status === 'accepted' ? 'confirmed booking' : 'request'} for ${short(ride.origin_label)} → ${short(ride.dest_label)}.`,
      { rideId, bookingId });
  });
  return getBookingFor(passenger, bookingId);
}

/** A booking is visible only to its passenger and to the driver of its ride. */
export async function getBookingFor(user: UserRow, bookingId: number): Promise<Booking> {
  const { rows } = await pool.query<BookingRow & { driver_id: number }>(
    `SELECT b.*, u.full_name AS passenger_name, u.phone AS passenger_phone, r.driver_id
     FROM bookings b JOIN users u ON u.id = b.passenger_id JOIN rides r ON r.id = b.ride_id
     WHERE b.id = $1`,
    [bookingId],
  );
  const row = rows[0];
  if (!row || (row.passenger_id !== user.id && row.driver_id !== user.id)) throw notFound('Booking not found');
  const ride = await getRide(row.ride_id, user.id);
  return toBooking(row, ride);
}

/** All bookings on one ride; only the ride's driver may list them. */
export async function listRideBookings(driver: UserRow, rideId: number): Promise<Booking[]> {
  const ride = await lockRide(pool, rideId, null);
  if (ride.driver_id !== driver.id) throw notFound('Ride not found');
  const { rows } = await pool.query<BookingRow>(
    `${BOOKING_SELECT} WHERE b.ride_id = $1
     ORDER BY CASE b.status WHEN 'pending' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END, b.created_at ASC`,
    [rideId],
  );
  return rows.map((row) => toBooking(row));
}

export type BookingScope = 'upcoming' | 'past' | 'cancelled' | 'all';

/** A passenger's own bookings, each with its ride. */
export async function listPassengerBookings(passenger: UserRow, scope: BookingScope, limit = 50): Promise<Booking[]> {
  const where = ['b.passenger_id = $1'];
  let order = 'r.departure_at ASC';
  if (scope === 'upcoming') where.push(`b.status IN ('pending', 'accepted') AND r.departure_at > now() AND r.status = 'active'`);
  if (scope === 'past') {
    // Completed or expired trips, plus requests the driver declined.
    where.push(`((r.departure_at <= now() AND b.status IN ('accepted', 'pending')) OR b.status = 'rejected')`);
    order = 'r.departure_at DESC';
  }
  if (scope === 'cancelled') {
    where.push(`b.status IN ('cancelled', 'ride_cancelled')`);
    order = 'b.updated_at DESC';
  }
  if (scope === 'all') order = 'b.created_at DESC';
  const { rows } = await pool.query<BookingRow>(
    `${BOOKING_SELECT} JOIN rides r ON r.id = b.ride_id WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT $2`,
    [passenger.id, limit],
  );
  const rides = await getRidesByIds([...new Set(rows.map((row) => row.ride_id))], passenger.id);
  return rows.map((row) => toBooking(row, rides.get(row.ride_id)));
}
