import type { Insights } from '../../../shared/types.ts';
import type { Db } from '../lib/db.ts';
import { zoneOffset } from '../lib/time.ts';

const TOP = 8;

/** Adds up departures by the hour on the clock in the viewer's time zone. */
function countByHour(slots: { slot: Date; rides: number }[], tz: string): Insights['departuresByHour'] {
  const offsetAt = zoneOffset(tz);
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, rides: 0 }));
  for (const { slot, rides } of slots) {
    hours[new Date(slot.getTime() + offsetAt(slot)).getUTCHours()].rides += rides;
  }
  return hours;
}

/** Totals across the whole platform. Cancelled rides are left out. No query touches a user's identity. */
export async function getInsights(db: Db, tz: string): Promise<Insights> {
  const [totals, routes, unmet, departures] = await Promise.all([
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
    // Quarter hours, because some time zones are 30 or 45 minutes off the hour.
    db.query<{ slot: Date; rides: number }>(
      `SELECT date_bin('15 minutes', departure_time, 'epoch') AS slot, count(*)::int AS rides
       FROM rides WHERE status = 'active' GROUP BY slot`,
    ),
  ]);
  return {
    totals: totals.rows[0],
    busiestRoutes: routes.rows,
    unmetSearches: unmet.rows,
    departuresByHour: countByHour(departures.rows, tz),
  };
}
