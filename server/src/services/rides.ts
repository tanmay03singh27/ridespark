import type { RideInput } from '../../../shared/schemas.ts';
import type { MyRide, Place, RideDetails, RideStatus, RideSummary } from '../../../shared/types.ts';
import type { Client, Db, Pool } from '../lib/db.ts';
import { withTransaction } from '../lib/db.ts';
import { ApiError, conflict, forbidden, notFound } from '../lib/errors.ts';
import type { Geo } from './geo.ts';
import { notify } from './notifications.ts';

/** Selects everything toRideSummary needs, from "rides r JOIN users d ON d.id = r.driver_id". */
export const RIDE_COLUMNS = `
  r.id, r.driver_id, d.name AS driver_name, d.vehicle AS driver_vehicle,
  r.origin_label, r.origin_lat, r.origin_lng, r.dest_label, r.dest_lat, r.dest_lng,
  r.departure_time, r.seats_total, r.seats_available, r.price, r.price_locked, r.notes, r.status,
  r.distance_km, r.duration_min`;

export interface RideRow {
  id: string;
  driver_id: string;
  driver_name: string;
  driver_vehicle: string | null;
  origin_label: string;
  origin_lat: number;
  origin_lng: number;
  dest_label: string;
  dest_lat: number;
  dest_lng: number;
  departure_time: Date;
  seats_total: number;
  seats_available: number;
  price: number;
  price_locked: boolean;
  notes: string;
  status: RideStatus;
  distance_km: number | null;
  duration_min: number | null;
}

export function toRideSummary(row: RideRow): RideSummary {
  return {
    id: row.id,
    driver: { id: row.driver_id, name: row.driver_name, vehicle: row.driver_vehicle },
    origin: { label: row.origin_label, lat: row.origin_lat, lng: row.origin_lng },
    destination: { label: row.dest_label, lat: row.dest_lat, lng: row.dest_lng },
    departureTime: row.departure_time.toISOString(),
    seatsTotal: row.seats_total,
    seatsAvailable: row.seats_available,
    price: row.price,
    notes: row.notes,
    status: row.status,
    distanceKm: row.distance_km,
    durationMin: row.duration_min,
  };
}

/** "Tambaram, Chennai, Tamil Nadu, India" is too long for a notification: keep the first part. */
export const shortTrip = (row: Pick<RideRow, 'origin_label' | 'dest_label'>) =>
  `${row.origin_label.split(',')[0]} to ${row.dest_label.split(',')[0]}`;

/**
 * Locks the ride until the transaction ends. Every transaction that touches a ride and its bookings
 * calls this first and locks bookings second, so two of them can never wait on each other.
 */
export async function lockRide(client: Client, rideId: string): Promise<RideRow> {
  const { rows } = await client.query<RideRow>('SELECT * FROM rides WHERE id = $1 FOR UPDATE', [rideId]);
  if (!rows[0]) throw notFound('Ride');
  return rows[0];
}

export function assertDriver(ride: { driver_id: string }, userId: string) {
  if (ride.driver_id !== userId) throw forbidden('Only the driver of this ride can do that');
}

export function assertOpen(ride: Pick<RideRow, 'status' | 'departure_time'>) {
  if (ride.status === 'cancelled') throw conflict('ride_cancelled', 'This ride has been cancelled');
  if (ride.departure_time.getTime() <= Date.now()) throw conflict('ride_departed', 'This ride has already departed');
}

/** The ride is worth saving without a distance, so a map failure becomes null instead of an error. */
async function tryRoute(geo: Geo, from: Place, to: Place) {
  try {
    return await geo.route(from, to);
  } catch (error) {
    if (error instanceof ApiError) return null;
    throw error;
  }
}

export async function createRide(pool: Pool, geo: Geo, driverId: string, input: RideInput): Promise<string> {
  // Asked before the transaction starts: a slow map service must never hold database locks.
  const route = await tryRoute(geo, input.origin, input.destination);
  return withTransaction(pool, async (client) => {
    const { rows: users } = await client.query('SELECT role FROM users WHERE id = $1 FOR SHARE', [driverId]);
    if (users[0]?.role !== 'driver') throw forbidden('Only drivers can offer rides. You can switch in your profile.');
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO rides (driver_id, origin_label, origin_lat, origin_lng, dest_label, dest_lat, dest_lng,
                          departure_time, seats_total, seats_available, price, notes, distance_km, duration_min)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, $11, $12, $13)
       RETURNING id`,
      [
        driverId,
        input.origin.label,
        input.origin.lat,
        input.origin.lng,
        input.destination.label,
        input.destination.lat,
        input.destination.lng,
        input.departureTime,
        input.seatsTotal,
        input.price,
        input.notes,
        route?.distanceKm ?? null,
        route?.durationMin ?? null,
      ],
    );
    return rows[0].id;
  });
}

export async function updateRide(pool: Pool, geo: Geo, userId: string, rideId: string, input: RideInput) {
  // Checked before calling the map service, and again below once the row is locked.
  const { rows } = await pool.query('SELECT driver_id FROM rides WHERE id = $1', [rideId]);
  if (!rows[0]) throw notFound('Ride');
  assertDriver(rows[0], userId);
  const route = await tryRoute(geo, input.origin, input.destination);

  await withTransaction(pool, async (client) => {
    const ride = await lockRide(client, rideId);
    assertDriver(ride, userId);
    assertOpen(ride);

    const confirmed = ride.seats_total - ride.seats_available;
    if (input.seatsTotal < confirmed) {
      throw conflict('seats_below_confirmed', `${confirmed} seats are already confirmed, so you cannot offer fewer`);
    }
    if (ride.price_locked && input.price !== ride.price) {
      throw conflict('price_locked', 'The price cannot change after a booking has been confirmed');
    }

    const moved =
      ride.origin_lat !== input.origin.lat ||
      ride.origin_lng !== input.origin.lng ||
      ride.dest_lat !== input.destination.lat ||
      ride.dest_lng !== input.destination.lng;
    const known = { distanceKm: ride.distance_km, durationMin: ride.duration_min };
    const { distanceKm, durationMin } = route ?? (moved ? { distanceKm: null, durationMin: null } : known);

    await client.query(
      `UPDATE rides SET origin_label = $2, origin_lat = $3, origin_lng = $4,
              dest_label = $5, dest_lat = $6, dest_lng = $7, departure_time = $8,
              seats_total = $9, seats_available = $10, price = $11, notes = $12,
              distance_km = $13, duration_min = $14, updated_at = now()
       WHERE id = $1`,
      [
        rideId,
        input.origin.label,
        input.origin.lat,
        input.origin.lng,
        input.destination.label,
        input.destination.lat,
        input.destination.lng,
        input.departureTime,
        input.seatsTotal,
        input.seatsTotal - confirmed,
        input.price,
        input.notes,
        distanceKm,
        durationMin,
      ],
    );

    const rescheduled = ride.departure_time.getTime() !== Date.parse(input.departureTime);
    if (moved || rescheduled || ride.price !== input.price) {
      const { rows: affected } = await client.query<{ passenger_id: string }>(
        `SELECT passenger_id FROM bookings WHERE ride_id = $1 AND status IN ('pending', 'accepted')`,
        [rideId],
      );
      await notify(
        client,
        affected.map((b) => b.passenger_id),
        {
          type: 'ride_updated',
          title: 'Ride details changed',
          body: `The driver changed the ride from ${shortTrip(ride)}. Check that it still works for you.`,
          rideId,
        },
      );
    }
  });
}

export async function cancelRide(pool: Pool, userId: string, rideId: string) {
  await withTransaction(pool, async (client) => {
    const ride = await lockRide(client, rideId);
    assertDriver(ride, userId);
    assertOpen(ride);
    await client.query(
      `UPDATE rides SET status = 'cancelled', seats_available = seats_total, updated_at = now() WHERE id = $1`,
      [rideId],
    );
    const { rows } = await client.query<{ passenger_id: string }>(
      `UPDATE bookings SET status = 'cancelled', updated_at = now()
       WHERE ride_id = $1 AND status IN ('pending', 'accepted') RETURNING passenger_id`,
      [rideId],
    );
    await notify(
      client,
      rows.map((b) => b.passenger_id),
      {
        type: 'ride_cancelled',
        title: 'Ride cancelled',
        body: `The driver cancelled the ride from ${shortTrip(ride)}.`,
        rideId,
      },
    );
  });
}

export async function getRide(db: Db, rideId: string, viewerId: string | null): Promise<RideDetails> {
  const { rows } = await db.query(
    `SELECT ${RIDE_COLUMNS}, d.phone AS driver_phone, d.plate AS driver_plate,
            b.id AS booking_id, b.seats AS booking_seats, b.status AS booking_status
     FROM rides r
     JOIN users d ON d.id = r.driver_id
     LEFT JOIN LATERAL (
       SELECT id, seats, status FROM bookings
       WHERE ride_id = r.id AND passenger_id = $2
       ORDER BY created_at DESC LIMIT 1
     ) b ON true
     WHERE r.id = $1`,
    [rideId, viewerId],
  );
  const row = rows[0];
  if (!row) throw notFound('Ride');
  return {
    ...toRideSummary(row),
    priceLocked: row.price_locked,
    isOwner: row.driver_id === viewerId,
    myBooking: row.booking_id && { id: row.booking_id, seats: row.booking_seats, status: row.booking_status },
    driverContact: row.booking_status === 'accepted' ? { phone: row.driver_phone, plate: row.driver_plate } : null,
  };
}

/** The driver's rides: upcoming ones first (soonest on top), then past and cancelled ones. */
export async function listMyRides(db: Db, driverId: string, only?: { upcoming: true; limit: number }): Promise<MyRide[]> {
  const { rows } = await db.query(
    `SELECT ${RIDE_COLUMNS},
            (SELECT count(*)::int FROM bookings b WHERE b.ride_id = r.id AND b.status = 'pending') AS pending_requests
     FROM rides r JOIN users d ON d.id = r.driver_id
     WHERE r.driver_id = $1 AND (NOT $2 OR (r.status = 'active' AND r.departure_time > now()))
     ORDER BY (r.status = 'active' AND r.departure_time > now()) DESC,
              CASE WHEN r.status = 'active' AND r.departure_time > now() THEN r.departure_time END ASC,
              r.departure_time DESC, r.id
     LIMIT $3`,
    [driverId, only?.upcoming ?? false, only?.limit ?? 200],
  );
  return rows.map((row) => ({
    ...toRideSummary(row),
    priceLocked: row.price_locked,
    pendingRequests: row.pending_requests,
  }));
}
