/**
 * Ride creation, editing, cancellation, lookup and search.
 * Ownership checks happen here (not only in the UI): a driver can only change
 * rides whose driver_id is their own id.
 */
import type { z } from 'zod';
import type { rideCreateSchema, rideSearchSchema, rideUpdateSchema } from '../../../shared/schemas.ts';
import type { Ride } from '../../../shared/types.ts';
import { pool, withTransaction, type Db } from '../db/pool.ts';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.ts';
import { toRide, type RideRow, type UserRow } from '../lib/serialize.ts';
import { likeEscape, Sql } from '../lib/sql.ts';
import type { GeoProvider } from './geo.ts';
import { notify } from './notifications.ts';

type RideCreate = z.output<typeof rideCreateSchema>;
type RideUpdate = z.output<typeof rideUpdateSchema>;
type RideSearch = z.output<typeof rideSearchSchema>;

const MAX_DAYS_AHEAD = 365;

/**
 * The SELECT used everywhere a ride is returned. It joins the driver's public
 * details and the viewer's most recent booking on the ride (if any), which the
 * serialiser uses to decide whether contact details may be shown.
 */
export function rideSelect(q: Sql, viewerId: number | null, extraColumns = ''): string {
  const viewer = q.p(viewerId);
  return `
    SELECT r.*,
      (r.departure_at <= now()) AS is_past,
      u.full_name AS driver_name, u.phone AS driver_phone, u.created_at AS driver_since,
      (SELECT count(*)::int FROM rides r2 WHERE r2.driver_id = r.driver_id AND r2.status = 'active') AS driver_rides,
      mb.id AS my_booking_id, mb.status AS my_booking_status, mb.seats AS my_booking_seats,
      (SELECT count(*)::int FROM bookings b WHERE b.ride_id = r.id AND b.status = 'pending') AS pending_count,
      (SELECT coalesce(sum(b.seats), 0)::int FROM bookings b WHERE b.ride_id = r.id AND b.status = 'accepted') AS accepted_count
      ${extraColumns}
    FROM rides r
    JOIN users u ON u.id = r.driver_id
    LEFT JOIN LATERAL (
      SELECT b.id, b.status, b.seats FROM bookings b
      WHERE b.ride_id = r.id AND b.passenger_id = ${viewer}
      ORDER BY b.id DESC LIMIT 1
    ) mb ON true`;
}

export async function getRide(id: number, viewerId: number | null, db: Db = pool): Promise<Ride> {
  const q = new Sql();
  const sql = `${rideSelect(q, viewerId)} WHERE r.id = ${q.p(id)}`;
  const { rows } = await db.query<RideRow>(sql, q.values);
  if (!rows[0]) throw notFound('Ride not found');
  return toRide(rows[0], viewerId);
}

export async function getRidesByIds(ids: number[], viewerId: number | null): Promise<Map<number, Ride>> {
  if (!ids.length) return new Map();
  const q = new Sql();
  const { rows } = await pool.query<RideRow>(`${rideSelect(q, viewerId)} WHERE r.id = ANY(${q.p(ids)}::bigint[])`, q.values);
  return new Map(rows.map((row) => [row.id, toRide(row, viewerId)]));
}

function assertDepartureWindow(departureAt: string) {
  const when = new Date(departureAt).getTime();
  if (when <= Date.now()) throw badRequest('Departure must be in the future', { departureAt: 'Departure must be in the future' });
  if (when > Date.now() + MAX_DAYS_AHEAD * 86_400_000) {
    throw badRequest('Departure is too far ahead', { departureAt: `Rides can be offered at most ${MAX_DAYS_AHEAD} days ahead` });
  }
}

async function routeOrNull(geo: GeoProvider, from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  try {
    return await geo.route(from, to);
  } catch {
    // Routing is an enhancement: if the provider is down we still save the ride,
    // with distance unknown, rather than block the driver.
    return null;
  }
}

export async function createRide(driver: UserRow, input: RideCreate, geo: GeoProvider): Promise<Ride> {
  assertDepartureWindow(input.departureAt);
  const route = await routeOrNull(geo, input.origin, input.destination);
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO rides (
       driver_id, origin_label, origin_lat, origin_lng, dest_label, dest_lat, dest_lng, pickup_notes,
       departure_at, seats_total, seats_available, price_per_seat, vehicle_model, vehicle_color, vehicle_plate,
       notes, distance_m, duration_s, route_geojson)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     RETURNING id`,
    [
      driver.id,
      input.origin.label, input.origin.lat, input.origin.lng,
      input.destination.label, input.destination.lat, input.destination.lng,
      input.pickupNotes,
      input.departureAt,
      input.seatsTotal,
      input.pricePerSeat,
      input.vehicleModel, input.vehicleColor, input.vehiclePlate,
      input.notes,
      route?.distanceM ?? null, route?.durationS ?? null,
      route ? JSON.stringify({ type: 'LineString', coordinates: route.coordinates }) : null,
    ],
  );
  return getRide(rows[0].id, driver.id);
}

interface LockedRide {
  id: number;
  driver_id: number;
  status: 'active' | 'cancelled';
  is_past: boolean;
  seats_total: number;
  seats_available: number;
  price_per_seat: number;
  origin_label: string;
  origin_lat: number;
  origin_lng: number;
  dest_label: string;
  dest_lat: number;
  dest_lng: number;
}

/**
 * Reads the ride's control fields. With a mode, also row-locks it for the rest of the
 * surrounding transaction: FOR UPDATE serialises every seat change on this ride.
 */
export async function lockRide(db: Db, rideId: number, mode: 'UPDATE' | 'SHARE' | null = 'UPDATE'): Promise<LockedRide> {
  const { rows } = await db.query<LockedRide>(
    `SELECT id, driver_id, status, (departure_at <= now()) AS is_past, seats_total, seats_available, price_per_seat,
            origin_label, origin_lat, origin_lng, dest_label, dest_lat, dest_lng
     FROM rides WHERE id = $1 ${mode ? `FOR ${mode}` : ''}`,
    [rideId],
  );
  if (!rows[0]) throw notFound('Ride not found');
  return rows[0];
}

function assertEditable(ride: LockedRide, driverId: number) {
  if (ride.driver_id !== driverId) throw forbidden('You can only change your own rides');
  if (ride.status === 'cancelled') throw conflict('This ride has been cancelled');
  if (ride.is_past) throw conflict('This ride has already departed');
}

export async function updateRide(driver: UserRow, rideId: number, input: RideUpdate, geo: GeoProvider): Promise<Ride> {
  if (input.departureAt) assertDepartureWindow(input.departureAt);

  // Work out the route before taking locks: a slow routing call must not hold a row lock.
  let route: Awaited<ReturnType<GeoProvider['route']>> | undefined;
  if (input.origin || input.destination) {
    const current = await lockRide(pool, rideId, null);
    assertEditable(current, driver.id);
    const from = input.origin ?? { lat: current.origin_lat, lng: current.origin_lng };
    const to = input.destination ?? { lat: current.dest_lat, lng: current.dest_lng };
    if (Math.abs(from.lat - to.lat) < 1e-4 && Math.abs(from.lng - to.lng) < 1e-4) {
      throw badRequest('Start and destination must be different places', { destination: 'Start and destination must be different places' });
    }
    route = await routeOrNull(geo, from, to);
  }

  await withTransaction(async (client) => {
    const ride = await lockRide(client, rideId);
    assertEditable(ride, driver.id);
    const booked = ride.seats_total - ride.seats_available;

    const q = new Sql();
    const sets: string[] = [];
    const set = (column: string, value: unknown) => sets.push(`${column} = ${q.p(value)}`);

    if (input.origin) {
      set('origin_label', input.origin.label);
      set('origin_lat', input.origin.lat);
      set('origin_lng', input.origin.lng);
    }
    if (input.destination) {
      set('dest_label', input.destination.label);
      set('dest_lat', input.destination.lat);
      set('dest_lng', input.destination.lng);
    }
    if (route !== undefined) {
      set('distance_m', route?.distanceM ?? null);
      set('duration_s', route?.durationS ?? null);
      set('route_geojson', route ? JSON.stringify({ type: 'LineString', coordinates: route.coordinates }) : null);
    }
    if (input.departureAt !== undefined) set('departure_at', input.departureAt);
    if (input.seatsTotal !== undefined) {
      if (input.seatsTotal < booked) {
        throw conflict(`${booked} seat${booked === 1 ? ' is' : 's are'} already booked, so the ride needs at least ${booked} seat${booked === 1 ? '' : 's'}`);
      }
      set('seats_total', input.seatsTotal);
      set('seats_available', input.seatsTotal - booked);
    }
    if (input.pricePerSeat !== undefined && input.pricePerSeat !== ride.price_per_seat) {
      if (booked > 0) throw conflict('The price cannot change after passengers have been confirmed');
      set('price_per_seat', input.pricePerSeat);
    }
    if (input.pickupNotes !== undefined) set('pickup_notes', input.pickupNotes);
    if (input.vehicleModel !== undefined) set('vehicle_model', input.vehicleModel);
    if (input.vehicleColor !== undefined) set('vehicle_color', input.vehicleColor);
    if (input.vehiclePlate !== undefined) set('vehicle_plate', input.vehiclePlate);
    if (input.notes !== undefined) set('notes', input.notes);
    if (!sets.length) return;

    await client.query(`UPDATE rides SET ${sets.join(', ')}, updated_at = now() WHERE id = ${q.p(rideId)}`, q.values);

    // Tell passengers about changes that affect their trip.
    const tripChanged = input.origin || input.destination || input.departureAt !== undefined || input.pickupNotes !== undefined;
    if (tripChanged) {
      const { rows } = await client.query<{ id: number; passenger_id: number }>(
        `SELECT id, passenger_id FROM bookings WHERE ride_id = $1 AND status IN ('pending', 'accepted')`,
        [rideId],
      );
      for (const booking of rows) {
        await notify(client, booking.passenger_id, 'ride_updated', 'Ride details changed',
          `${driver.full_name} updated the time or place for ${ride.origin_label.split(',')[0]} → ${ride.dest_label.split(',')[0]}. Please check the new details.`,
          { rideId, bookingId: booking.id });
      }
    }
  });
  return getRide(rideId, driver.id);
}

export async function cancelRide(driver: UserRow, rideId: number): Promise<Ride> {
  await withTransaction(async (client) => {
    const ride = await lockRide(client, rideId);
    assertEditable(ride, driver.id);
    await client.query(`UPDATE rides SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = $1`, [rideId]);
    const { rows } = await client.query<{ id: number; passenger_id: number }>(
      `UPDATE bookings SET status = 'ride_cancelled', cancelled_at = now(), updated_at = now()
       WHERE ride_id = $1 AND status IN ('pending', 'accepted')
       RETURNING id, passenger_id`,
      [rideId],
    );
    for (const booking of rows) {
      await notify(client, booking.passenger_id, 'ride_cancelled', 'Ride cancelled',
        `${driver.full_name} cancelled the ride ${ride.origin_label.split(',')[0]} → ${ride.dest_label.split(',')[0]}. Your booking has been released.`,
        { rideId, bookingId: booking.id });
    }
  });
  return getRide(rideId, driver.id);
}

export type RideScope = 'upcoming' | 'past' | 'cancelled' | 'all';

export async function listDriverRides(driverId: number, scope: RideScope, limit = 50): Promise<Ride[]> {
  const q = new Sql();
  const where = [`r.driver_id = ${q.p(driverId)}`];
  let order = 'r.departure_at ASC';
  if (scope === 'upcoming') where.push(`r.status = 'active' AND r.departure_at > now()`);
  if (scope === 'past') {
    where.push(`r.status = 'active' AND r.departure_at <= now()`);
    order = 'r.departure_at DESC';
  }
  if (scope === 'cancelled') {
    where.push(`r.status = 'cancelled'`);
    order = 'r.departure_at DESC';
  }
  if (scope === 'all') order = 'r.departure_at DESC';
  const sql = `${rideSelect(q, driverId)} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${q.p(limit)}`;
  const { rows } = await pool.query<RideRow>(sql, q.values);
  return rows.map((row) => toRide(row, driverId));
}

/**
 * Ride discovery. Only active, future rides with enough free seats are returned.
 * Location matching uses coordinates (within `radiusKm` of the searched start and
 * end) when the passenger picked a place, or a text match on the label otherwise.
 */
export async function searchRides(query: RideSearch, viewerId: number | null) {
  const q = new Sql();
  const where = [`r.status = 'active'`, `r.departure_at > now()`, `r.seats_available >= ${q.p(query.minSeats)}`];
  let extra = '';

  // Placeholders can be referenced more than once, so each coordinate is bound once
  // and reused in both the distance column and the radius filter.
  const from = query.fromLat !== undefined && query.fromLng !== undefined ? [q.p(query.fromLat), q.p(query.fromLng)] : null;
  const to = query.toLat !== undefined && query.toLng !== undefined ? [q.p(query.toLat), q.p(query.toLng)] : null;
  const pickupKm = from ? `km_between(${from[0]}, ${from[1]}, r.origin_lat, r.origin_lng)` : null;
  const dropoffKm = to ? `km_between(${to[0]}, ${to[1]}, r.dest_lat, r.dest_lng)` : null;
  if (pickupKm) extra += `, ${pickupKm} AS pickup_km`;
  if (dropoffKm) extra += `, ${dropoffKm} AS dropoff_km`;
  const select = rideSelect(q, viewerId, `${extra}, count(*) OVER () AS total_count`);

  if (pickupKm) where.push(`${pickupKm} <= ${q.p(query.radiusKm)}`);
  else if (query.fromLabel) where.push(`r.origin_label ILIKE ${q.p(`%${likeEscape(query.fromLabel)}%`)}`);

  if (dropoffKm) where.push(`${dropoffKm} <= ${q.p(query.radiusKm)}`);
  else if (query.toLabel) where.push(`r.dest_label ILIKE ${q.p(`%${likeEscape(query.toLabel)}%`)}`);

  if (query.departAfter) where.push(`r.departure_at >= ${q.p(query.departAfter)}`);
  if (query.departBefore) where.push(`r.departure_at < ${q.p(query.departBefore)}`);
  if (query.maxPrice !== undefined) where.push(`r.price_per_seat <= ${q.p(query.maxPrice)}`);
  if (viewerId !== null) where.push(`r.driver_id <> ${q.p(viewerId)}`);

  const order = {
    departure: 'r.departure_at ASC, r.id ASC',
    price: 'r.price_per_seat ASC, r.departure_at ASC, r.id ASC',
    seats: 'r.seats_available DESC, r.departure_at ASC, r.id ASC',
  }[query.sort];

  const sql = `${select} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${q.p(query.limit)} OFFSET ${q.p(query.offset)}`;
  const { rows } = await pool.query<RideRow & { total_count: number }>(sql, q.values);
  const total = rows[0]?.total_count ?? 0;

  if (query.offset === 0 && (from || to || query.fromLabel || query.toLabel)) {
    void recordSearch(query, total);
  }

  return {
    items: rows.map((row) => {
      const ride = toRide(row, viewerId);
      if (ride.match) {
        ride.match = {
          pickupKm: ride.match.pickupKm === null ? null : Math.round(ride.match.pickupKm * 10) / 10,
          dropoffKm: ride.match.dropoffKm === null ? null : Math.round(ride.match.dropoffKm * 10) / 10,
        };
      }
      return ride;
    }),
    total,
    limit: query.limit,
    offset: query.offset,
  };
}

/** Anonymous demand signal for Insights. No user id; coordinates rounded to ~1 km. */
async function recordSearch(query: RideSearch, resultCount: number) {
  const round = (value: number | undefined) => (value === undefined ? null : Math.round(value * 100) / 100);
  try {
    await pool.query(
      `INSERT INTO search_events (origin_label, dest_label, origin_lat, origin_lng, dest_lat, dest_lng, result_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [query.fromLabel || null, query.toLabel || null, round(query.fromLat), round(query.fromLng), round(query.toLat), round(query.toLng), resultCount],
    );
  } catch (error) {
    console.warn('could not record search event', (error as Error).message);
  }
}
