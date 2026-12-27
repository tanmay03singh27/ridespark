import type { Insights } from '../../../shared/types.ts';
import type { Db } from '../lib/db.ts';

const TOP = 8;

/** Totals across the whole platform. Cancelled rides are left out. No query touches a user's identity. */
export async function getInsights(db: Db, tz: string): Promise<Insights> {
  const [totals, routes, unmet, hours] = await Promise.all([
    db.query<Insights['totals']>(
      `SELECT (SELECT count(*)::int FROM rides WHERE status = 'active') AS rides,
              count(*)::int AS searches,
              count(*) FILTER (WHERE result_count = 0)::int AS "searchesWithNoRide"
       FROM search_events`,
    ),
    // Places are grouped on a fixed grid of about 1 km, so neighbours across a grid line count separately.
    db.query<Insights['busiestRoutes'][number]>(
      `SELECT split_part(min(origin_label), ',', 1) AS origin, split_part(min(dest_label), ',', 1) AS destination,
              count(*)::int AS rides, sum(seats_total - seats_available)::int AS "seatsConfirmed"
       FROM rides WHERE status = 'active'
       GROUP BY round(origin_lat::numeric, 2), round(origin_lng::numeric, 2),
                round(dest_lat::numeric, 2), round(dest_lng::numeric, 2)
       ORDER BY rides DESC, "seatsConfirmed" DESC, origin, destination LIMIT ${TOP}`,
    ),
    db.query<Insights['unmetSearches'][number]>(
      `SELECT origin_lat::float8 AS "originLat", origin_lng::float8 AS "originLng",
              dest_lat::float8 AS "destLat", dest_lng::float8 AS "destLng", count(*)::int AS searches
       FROM search_events WHERE result_count = 0
       GROUP BY origin_lat, origin_lng, dest_lat, dest_lng
       ORDER BY searches DESC, max(created_at) DESC LIMIT ${TOP}`,
    ),
    db.query<Insights['departuresByHour'][number]>(
      `SELECT hour, count(r.id)::int AS rides
       FROM generate_series(0, 23) AS hour
       LEFT JOIN rides r ON r.status = 'active' AND extract(hour FROM r.departure_time AT TIME ZONE $1) = hour
       GROUP BY hour ORDER BY hour`,
      [tz],
    ),
  ]);
  return {
    totals: totals.rows[0],
    busiestRoutes: routes.rows,
    unmetSearches: unmet.rows,
    departuresByHour: hours.rows,
  };
}
