import type { DriverDashboard, PassengerDashboard } from '../../../shared/types.ts';
import type { Db } from '../lib/db.ts';
import { listNextTrips } from './bookings.ts';
import { listMyRides } from './rides.ts';

const NEXT = 5;

export async function driverDashboard(db: Db, driverId: string): Promise<DriverDashboard> {
  const [totals, nextRides] = await Promise.all([
    db.query<Omit<DriverDashboard, 'nextRides'>>(
      `WITH mine AS (
         SELECT *, departure_time > now() AS upcoming FROM rides WHERE driver_id = $1 AND status = 'active'
       )
       SELECT count(*) FILTER (WHERE upcoming)::int AS "upcomingRides",
              coalesce(sum(seats_total) FILTER (WHERE upcoming), 0)::int AS "seatsOffered",
              coalesce(sum(seats_total - seats_available) FILTER (WHERE upcoming), 0)::int AS "seatsConfirmed",
              (SELECT count(*)::int FROM bookings b JOIN mine m ON m.id = b.ride_id
               WHERE b.status = 'pending' AND m.upcoming) AS "pendingRequests",
              coalesce(sum(price * (seats_total - seats_available)), 0)::int AS "agreedTotal"
       FROM mine`,
      [driverId],
    ),
    listMyRides(db, driverId, { upcoming: true, limit: NEXT }),
  ]);
  return { ...totals.rows[0], nextRides };
}

export async function passengerDashboard(db: Db, passengerId: string): Promise<PassengerDashboard> {
  const [totals, nextTrips] = await Promise.all([
    db.query<Omit<PassengerDashboard, 'nextTrips'>>(
      `WITH mine AS (
         SELECT b.status, b.seats, r.price, r.distance_km, r.departure_time > now() AS upcoming
         FROM bookings b JOIN rides r ON r.id = b.ride_id WHERE b.passenger_id = $1
       )
       SELECT count(*) FILTER (WHERE status = 'accepted' AND upcoming)::int AS "upcomingTrips",
              count(*) FILTER (WHERE status = 'pending' AND upcoming)::int AS "pendingRequests",
              count(*) FILTER (WHERE status = 'accepted' AND NOT upcoming)::int AS "completedTrips",
              coalesce(sum(price * seats) FILTER (WHERE status = 'accepted'), 0)::int AS "agreedTotal",
              coalesce(sum(distance_km) FILTER (WHERE status = 'accepted' AND NOT upcoming), 0)::float8 AS "distanceKm",
              count(*) FILTER (WHERE status = 'accepted' AND NOT upcoming AND distance_km IS NULL)::int
                AS "tripsWithUnknownDistance"
       FROM mine`,
      [passengerId],
    ),
    listNextTrips(db, passengerId, NEXT),
  ]);
  return { ...totals.rows[0], nextTrips };
}
