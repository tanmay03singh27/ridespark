import type { SearchQuery } from '../../../shared/schemas.ts';
import type { SearchResult } from '../../../shared/types.ts';
import type { Db } from '../lib/db.ts';
import { RIDE_COLUMNS, toRideSummary } from './rides.ts';

// Fixed strings chosen by a validated key, never built from user input.
const ORDER_BY = {
  time: 'r.departure_time, r.id',
  price: 'r.price, r.departure_time, r.id',
  seats: 'r.seats_available DESC, r.departure_time, r.id',
} as const;

// A little less than the true length of a degree of latitude, so the band is never too narrow.
const KM_PER_DEGREE = 111;

export async function searchRides(db: Db, q: SearchQuery): Promise<SearchResult> {
  const values: unknown[] = [];
  const param = (value: unknown) => `$${values.push(value)}`;
  const where = ["r.status = 'active'", 'r.departure_time > now()', `r.seats_available >= ${param(q.seats)}`];

  function near(column: 'origin' | 'dest', lat: number, lng: number, radiusKm: number) {
    const latParam = `${param(lat)}::float8`;
    // The latitude band is cheap and can use an index. The exact distance then removes the corners.
    const band = `${param(radiusKm / KM_PER_DEGREE)}::float8`;
    where.push(`r.${column}_lat BETWEEN ${latParam} - ${band} AND ${latParam} + ${band}`);
    where.push(
      `distance_km(r.${column}_lat, r.${column}_lng, ${latParam}, ${param(lng)}::float8) <= ${param(radiusKm)}::float8`,
    );
  }
  if (q.originLat !== undefined && q.originLng !== undefined) near('origin', q.originLat, q.originLng, q.originRadiusKm);
  if (q.destLat !== undefined && q.destLng !== undefined) near('dest', q.destLat, q.destLng, q.destRadiusKm);

  if (q.date !== undefined) {
    const day = `${param(q.date)}::date`;
    const tz = param(q.tz);
    where.push(`r.departure_time >= (${day}::timestamp AT TIME ZONE ${tz})`);
    where.push(`r.departure_time < ((${day} + 1)::timestamp AT TIME ZONE ${tz})`);
  }
  if (q.maxPrice !== undefined) where.push(`r.price <= ${param(q.maxPrice)}`);

  const from = `FROM rides r JOIN users d ON d.id = r.driver_id WHERE ${where.join(' AND ')}`;
  const count = await db.query<{ total: number }>(`SELECT count(*)::int AS total ${from}`, values);
  const total = count.rows[0].total;
  const limit = param(q.pageSize);
  const offset = param((q.page - 1) * q.pageSize);
  const { rows } = await db.query(
    `SELECT ${RIDE_COLUMNS} ${from} ORDER BY ${ORDER_BY[q.sort]} LIMIT ${limit} OFFSET ${offset}`,
    values,
  );

  // Log each new search for a place once: not page turns, and not plain browsing.
  if (q.page === 1 && (q.originLat !== undefined || q.destLat !== undefined)) {
    await db.query(
      `INSERT INTO search_events (origin_lat, origin_lng, dest_lat, dest_lng, result_count)
       VALUES ($1, $2, $3, $4, $5)`,
      [q.originLat ?? null, q.originLng ?? null, q.destLat ?? null, q.destLng ?? null, total],
    );
  }
  return { rides: rows.map(toRideSummary), total, page: q.page, pageSize: q.pageSize };
}
