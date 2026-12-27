import type { BookingInput } from '../../../shared/schemas.ts';
import type { BookingStatus, MyBooking, RideRequest } from '../../../shared/types.ts';
import type { Client, Db, Pool } from '../lib/db.ts';
import { isUniqueViolation, withTransaction } from '../lib/db.ts';
import { conflict, forbidden, notFound } from '../lib/errors.ts';
import { notify } from './notifications.ts';
import { assertDriver, assertOpen, lockRide, RIDE_COLUMNS, type RideRow, shortTrip, toRideSummary } from './rides.ts';

interface BookingRow {
  id: string;
  ride_id: string;
  passenger_id: string;
  seats: number;
  status: BookingStatus;
}

const countSeats = (n: number) => (n === 1 ? '1 seat' : `${n} seats`);

async function nameOf(db: Db, userId: string): Promise<string> {
  const { rows } = await db.query<{ name: string }>('SELECT name FROM users WHERE id = $1', [userId]);
  return rows[0].name;
}

/** Locks the ride first and the booking second: the one order used everywhere, so no deadlocks. */
async function lockRideAndBooking(client: Client, bookingId: string): Promise<{ ride: RideRow; booking: BookingRow }> {
  // This read takes no lock. It only finds which ride to lock, and a booking never changes ride.
  const found = await client.query<{ ride_id: string }>('SELECT ride_id FROM bookings WHERE id = $1', [bookingId]);
  if (!found.rows[0]) throw notFound('Booking');
  const ride = await lockRide(client, found.rows[0].ride_id);
  const { rows } = await client.query<BookingRow>(
    'SELECT id, ride_id, passenger_id, seats, status FROM bookings WHERE id = $1 FOR UPDATE',
    [bookingId],
  );
  return { ride, booking: rows[0] };
}

function assertPending(booking: BookingRow) {
  if (booking.status !== 'pending') {
    throw conflict('not_pending', `This request has already been ${booking.status}`);
  }
}

const setStatus = (client: Client, bookingId: string, status: BookingStatus) =>
  client.query('UPDATE bookings SET status = $2, updated_at = now() WHERE id = $1', [bookingId, status]);

/** Asks the driver for seats. This does not reduce seats_available: only an accept does. */
export async function requestBooking(
  pool: Pool,
  passengerId: string,
  rideId: string,
  input: BookingInput,
): Promise<string> {
  try {
    return await withTransaction(pool, async (client) => {
      const ride = await lockRide(client, rideId);
      if (ride.driver_id === passengerId) throw forbidden('You cannot book your own ride');
      assertOpen(ride);
      if (input.seats > ride.seats_available) {
        throw conflict('not_enough_seats', `Only ${countSeats(ride.seats_available)} left on this ride`);
      }
      const { rows } = await client.query<{ id: string }>(
        'INSERT INTO bookings (ride_id, passenger_id, seats, message) VALUES ($1, $2, $3, $4) RETURNING id',
        [rideId, passengerId, input.seats, input.message],
      );
      const bookingId = rows[0].id;
      await notify(client, [ride.driver_id], {
        type: 'booking_requested',
        title: 'New seat request',
        body: `${await nameOf(client, passengerId)} asked for ${countSeats(input.seats)} from ${shortTrip(ride)}.`,
        rideId,
        bookingId,
      });
      return bookingId;
    });
  } catch (error) {
    if (isUniqueViolation(error, 'bookings_one_open_per_passenger')) {
      throw conflict('already_requested', 'You already have a request on this ride');
    }
    throw error;
  }
}

export async function acceptBooking(pool: Pool, driverId: string, bookingId: string) {
  await withTransaction(pool, async (client) => {
    const { ride, booking } = await lockRideAndBooking(client, bookingId);
    assertDriver(ride, driverId);
    assertPending(booking);
    assertOpen(ride);

    // The lock already prevents a race. The condition and the table's CHECK are second and third nets.
    const taken = await client.query(
      `UPDATE rides SET seats_available = seats_available - $2, price_locked = true, updated_at = now()
       WHERE id = $1 AND seats_available >= $2`,
      [ride.id, booking.seats],
    );
    if (taken.rowCount !== 1) {
      throw conflict('not_enough_seats', `Only ${countSeats(ride.seats_available)} left, but this request needs ${booking.seats}`);
    }
    await setStatus(client, booking.id, 'accepted');
    await notify(client, [booking.passenger_id], {
      type: 'booking_accepted',
      title: 'Seat confirmed',
      body: `Your ${countSeats(booking.seats)} from ${shortTrip(ride)} ${booking.seats === 1 ? 'is' : 'are'} confirmed. You can now see the driver's phone and plate.`,
      rideId: ride.id,
      bookingId: booking.id,
    });
  });
}

export async function rejectBooking(pool: Pool, driverId: string, bookingId: string) {
  await withTransaction(pool, async (client) => {
    const { ride, booking } = await lockRideAndBooking(client, bookingId);
    assertDriver(ride, driverId);
    assertPending(booking);
    await setStatus(client, booking.id, 'rejected');
    await notify(client, [booking.passenger_id], {
      type: 'booking_rejected',
      title: 'Request declined',
      body: `The driver could not take you from ${shortTrip(ride)}.`,
      rideId: ride.id,
      bookingId: booking.id,
    });
  });
}

export async function cancelBooking(pool: Pool, passengerId: string, bookingId: string) {
  await withTransaction(pool, async (client) => {
    const { ride, booking } = await lockRideAndBooking(client, bookingId);
    if (booking.passenger_id !== passengerId) throw forbidden('Only the passenger can cancel this booking');
    // A second cancel stops here, which is why seats can only ever be returned once.
    if (booking.status !== 'pending' && booking.status !== 'accepted') {
      throw conflict('not_cancellable', `This booking has already been ${booking.status}`);
    }
    assertOpen(ride);
    if (booking.status === 'accepted') {
      await client.query(
        'UPDATE rides SET seats_available = seats_available + $2, updated_at = now() WHERE id = $1',
        [ride.id, booking.seats],
      );
    }
    await setStatus(client, booking.id, 'cancelled');
    await notify(client, [ride.driver_id], {
      type: 'booking_cancelled',
      title: booking.status === 'accepted' ? 'Confirmed passenger cancelled' : 'Request withdrawn',
      body: `${await nameOf(client, passengerId)} cancelled ${countSeats(booking.seats)} from ${shortTrip(ride)}.`,
      rideId: ride.id,
      bookingId: booking.id,
    });
  });
}

const MY_BOOKINGS = `
  SELECT ${RIDE_COLUMNS}, d.phone AS driver_phone, d.plate AS driver_plate,
         b.id AS booking_id, b.seats AS booking_seats, b.message AS booking_message,
         b.status AS booking_status, b.created_at AS booking_created_at
  FROM bookings b
  JOIN rides r ON r.id = b.ride_id
  JOIN users d ON d.id = r.driver_id
  WHERE b.passenger_id = $1`;

type MyBookingRow = RideRow & {
  driver_phone: string;
  driver_plate: string;
  booking_id: string;
  booking_seats: number;
  booking_message: string;
  booking_status: BookingStatus;
  booking_created_at: Date;
};

const toMyBooking = (row: MyBookingRow): MyBooking => ({
  id: row.booking_id,
  seats: row.booking_seats,
  message: row.booking_message,
  status: row.booking_status,
  createdAt: row.booking_created_at.toISOString(),
  ride: toRideSummary(row),
  driverContact: row.booking_status === 'accepted' ? { phone: row.driver_phone, plate: row.driver_plate } : null,
});

export async function listMyBookings(db: Db, passengerId: string): Promise<MyBooking[]> {
  const { rows } = await db.query<MyBookingRow>(`${MY_BOOKINGS} ORDER BY b.created_at DESC, b.id LIMIT 200`, [
    passengerId,
  ]);
  return rows.map(toMyBooking);
}

/** Confirmed trips that have not left yet, soonest first. */
export async function listNextTrips(db: Db, passengerId: string, limit: number): Promise<MyBooking[]> {
  const { rows } = await db.query<MyBookingRow>(
    `${MY_BOOKINGS} AND b.status = 'accepted' AND r.departure_time > now()
     ORDER BY r.departure_time, b.id LIMIT $2`,
    [passengerId, limit],
  );
  return rows.map(toMyBooking);
}

/** Requests on one ride, for its driver. A passenger's phone appears only once they are confirmed. */
export async function listRideRequests(db: Db, driverId: string, rideId: string): Promise<RideRequest[]> {
  const ride = await db.query<{ driver_id: string }>('SELECT driver_id FROM rides WHERE id = $1', [rideId]);
  if (!ride.rows[0]) throw notFound('Ride');
  assertDriver(ride.rows[0], driverId);
  const { rows } = await db.query(
    `SELECT b.id, b.seats, b.message, b.status, b.created_at, p.id AS passenger_id, p.name,
            CASE WHEN b.status = 'accepted' THEN p.phone END AS phone
     FROM bookings b JOIN users p ON p.id = b.passenger_id
     WHERE b.ride_id = $1
     ORDER BY array_position(ARRAY['pending', 'accepted', 'rejected', 'cancelled'], b.status), b.created_at, b.id`,
    [rideId],
  );
  return rows.map((row) => ({
    id: row.id,
    seats: row.seats,
    message: row.message,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    passenger: { id: row.passenger_id, name: row.name, phone: row.phone },
  }));
}
