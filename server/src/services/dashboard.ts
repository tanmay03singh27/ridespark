/** Dashboard numbers. Every figure is a direct query over real rides and bookings. */
import type { DriverDashboard, PassengerDashboard } from '../../../shared/types.ts';
import { config } from '../config.ts';
import { pool } from '../db/pool.ts';
import type { UserRow } from '../lib/serialize.ts';
import { toBooking, type BookingRow } from '../lib/serialize.ts';
import { getRidesByIds, listDriverRides } from './rides.ts';
import { listPassengerBookings } from './bookings.ts';

export async function driverDashboard(driver: UserRow): Promise<DriverDashboard> {
  const [counts, upcomingRides, recentRides, pending, monthly] = await Promise.all([
    pool.query<DriverDashboard['counts']>(
      `SELECT
         count(*) FILTER (WHERE r.status = 'active' AND r.departure_at > now())::int AS "upcomingRides",
         count(*) FILTER (WHERE r.status = 'active' AND r.departure_at <= now())::int AS "pastRides",
         count(*) FILTER (WHERE r.status = 'cancelled')::int AS "cancelledRides",
         coalesce(sum(r.seats_total - r.seats_available) FILTER (WHERE r.status = 'active' AND r.departure_at > now()), 0)::int AS "seatsFilledUpcoming",
         coalesce(sum(r.seats_total) FILTER (WHERE r.status = 'active' AND r.departure_at > now()), 0)::int AS "seatsOfferedUpcoming",
         (SELECT count(*)::int FROM bookings b JOIN rides r2 ON r2.id = b.ride_id
            WHERE r2.driver_id = $1 AND b.status = 'pending' AND r2.status = 'active' AND r2.departure_at > now()) AS "pendingRequests",
         (SELECT count(*)::int FROM bookings b JOIN rides r2 ON r2.id = b.ride_id
            WHERE r2.driver_id = $1 AND b.status = 'accepted' AND r2.status = 'active' AND r2.departure_at > now()) AS "acceptedPassengers"
       FROM rides r WHERE r.driver_id = $1`,
      [driver.id],
    ),
    listDriverRides(driver.id, 'upcoming', 5),
    listDriverRides(driver.id, 'past', 5),
    pool.query<BookingRow>(
      `SELECT b.*, u.full_name AS passenger_name, u.phone AS passenger_phone
       FROM bookings b JOIN users u ON u.id = b.passenger_id JOIN rides r ON r.id = b.ride_id
       WHERE r.driver_id = $1 AND b.status = 'pending' AND r.status = 'active' AND r.departure_at > now()
       ORDER BY r.departure_at ASC, b.created_at ASC LIMIT 10`,
      [driver.id],
    ),
    // Last 6 calendar months (including the current one) of completed rides.
    pool.query<{ month: string; rides: number; passengers: number }>(
      `WITH months AS (
         SELECT generate_series(date_trunc('month', now() AT TIME ZONE $2) - interval '5 months',
                                date_trunc('month', now() AT TIME ZONE $2), interval '1 month') AS m
       )
       SELECT to_char(months.m, 'Mon') AS month,
              count(r.id)::int AS rides,
              coalesce(sum(r.seats_total - r.seats_available), 0)::int AS passengers
       FROM months
       LEFT JOIN rides r ON r.driver_id = $1 AND r.status = 'active' AND r.departure_at <= now()
                        AND date_trunc('month', r.departure_at AT TIME ZONE $2) = months.m
       GROUP BY months.m ORDER BY months.m`,
      [driver.id, config.appTimezone],
    ),
  ]);
  const rideMap = await getRidesByIds([...new Set(pending.rows.map((row) => row.ride_id))], driver.id);
  return {
    counts: counts.rows[0],
    upcomingRides,
    pendingRequests: pending.rows.map((row) => {
      const ride = rideMap.get(row.ride_id);
      return { ...toBooking(row, ride), ride: ride! };
    }),
    recentRides,
    monthly: monthly.rows,
  };
}

export async function passengerDashboard(passenger: UserRow): Promise<PassengerDashboard> {
  const [counts, upcoming, history] = await Promise.all([
    pool.query<PassengerDashboard['counts']>(
      `SELECT
         count(*) FILTER (WHERE b.status = 'accepted' AND r.status = 'active' AND r.departure_at > now())::int AS upcoming,
         count(*) FILTER (WHERE b.status = 'pending' AND r.status = 'active' AND r.departure_at > now())::int AS pending,
         count(*) FILTER (WHERE b.status = 'accepted' AND r.status = 'active' AND r.departure_at <= now())::int AS completed,
         count(*) FILTER (WHERE b.status IN ('cancelled', 'ride_cancelled'))::int AS cancelled
       FROM bookings b JOIN rides r ON r.id = b.ride_id WHERE b.passenger_id = $1`,
      [passenger.id],
    ),
    listPassengerBookings(passenger, 'upcoming', 10),
    listPassengerBookings(passenger, 'all', 10),
  ]);
  return { counts: counts.rows[0], upcoming, history };
}
