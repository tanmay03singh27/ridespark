/**
 * Community insights: the original RideSpark idea ("which routes have potential,
 * when does the community move, where is demand unmet") now computed from real
 * platform activity instead of a synthetic dataset. Aggregates only; no
 * individual's data is exposed.
 */
import type { Insights } from '../../../shared/types.ts';
import { config } from '../config.ts';
import { pool } from '../db/pool.ts';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export async function communityInsights(): Promise<Insights> {
  const tz = config.appTimezone;
  const [totals, corridors, unmet, hours, weekdays] = await Promise.all([
    pool.query<Insights['totals']>(
      `SELECT
         (SELECT count(*)::int FROM rides WHERE status = 'active' AND departure_at > now()) AS "activeUpcomingRides",
         (SELECT coalesce(sum(seats_total), 0)::int FROM rides WHERE status = 'active') AS "seatsOffered",
         (SELECT coalesce(sum(seats_total - seats_available), 0)::int FROM rides WHERE status = 'active') AS "seatsBooked",
         (SELECT count(*)::int FROM bookings) AS "bookingRequests",
         (SELECT CASE WHEN count(*) FILTER (WHERE status IN ('accepted', 'rejected')) = 0 THEN NULL
                      ELSE round(100.0 * count(*) FILTER (WHERE status = 'accepted')
                                 / count(*) FILTER (WHERE status IN ('accepted', 'rejected')))::int END
            FROM bookings WHERE decided_at IS NOT NULL) AS "acceptanceRate",
         (SELECT count(*)::int FROM search_events WHERE created_at > now() - interval '30 days') AS "searches30d",
         (SELECT count(*)::int FROM search_events WHERE created_at > now() - interval '30 days' AND result_count = 0) AS "searchesWithNoResults30d"`,
    ),
    // Corridors are grouped by the first part of each place label (e.g. the locality).
    pool.query<Insights['corridors'][number]>(
      `SELECT split_part(r.origin_label, ',', 1) AS origin,
              split_part(r.dest_label, ',', 1) AS destination,
              count(*)::int AS rides,
              sum(r.seats_total)::int AS "seatsOffered",
              coalesce(sum(bk.requested), 0)::int AS "seatsRequested",
              coalesce(sum(bk.accepted), 0)::int AS "seatsBooked"
       FROM rides r
       -- Per-ride booking totals, so each ride contributes exactly one row.
       LEFT JOIN LATERAL (
         SELECT sum(b.seats) AS requested, sum(b.seats) FILTER (WHERE b.status = 'accepted') AS accepted
         FROM bookings b WHERE b.ride_id = r.id
       ) bk ON true
       WHERE r.status = 'active'
       GROUP BY 1, 2
       ORDER BY "seatsRequested" DESC, rides DESC
       LIMIT 8`,
    ),
    pool.query<Insights['unmetSearches'][number]>(
      `SELECT split_part(origin_label, ',', 1) AS origin,
              split_part(dest_label, ',', 1) AS destination,
              count(*)::int AS searches
       FROM search_events
       WHERE result_count = 0 AND created_at > now() - interval '30 days'
         AND origin_label IS NOT NULL AND dest_label IS NOT NULL
       GROUP BY 1, 2 ORDER BY searches DESC LIMIT 6`,
    ),
    pool.query<{ hour: number; rides: number }>(
      `SELECT h AS hour, count(r.id)::int AS rides
       FROM generate_series(0, 23) AS h
       LEFT JOIN rides r ON r.status = 'active' AND extract(hour FROM r.departure_at AT TIME ZONE $1)::int = h
       GROUP BY h ORDER BY h`,
      [tz],
    ),
    pool.query<{ dow: number; rides: number }>(
      `SELECT d AS dow, count(r.id)::int AS rides
       FROM generate_series(1, 7) AS d
       LEFT JOIN rides r ON r.status = 'active' AND extract(isodow FROM r.departure_at AT TIME ZONE $1)::int = d
       GROUP BY d ORDER BY d`,
      [tz],
    ),
  ]);
  return {
    totals: totals.rows[0],
    corridors: corridors.rows,
    unmetSearches: unmet.rows,
    departureHours: hours.rows,
    weekdays: weekdays.rows.map((row) => ({ day: WEEKDAYS[row.dow - 1], rides: row.rides })),
  };
}
