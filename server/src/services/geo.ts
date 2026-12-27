import { z } from 'zod';
import type { Place, RouteInfo } from '../../../shared/types.ts';
import type { Config } from '../lib/config.ts';
import { ApiError } from '../lib/errors.ts';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const MAX_WAITING = 10;

const nominatimResponse = z.array(
  z.object({ display_name: z.string(), lat: z.coerce.number(), lon: z.coerce.number() }),
);
const osrmResponse = z.object({
  code: z.string(),
  routes: z
    .array(
      z.object({
        distance: z.number(),
        duration: z.number(),
        geometry: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()])) }),
      }),
    )
    .default([]),
});

interface Coordinates {
  lat: number;
  lng: number;
}

export interface Geo {
  search(query: string): Promise<Place[]>;
  /** Throws an ApiError when there is no route or the service is down. */
  route(from: Coordinates, to: Coordinates): Promise<RouteInfo>;
}

const unavailable = () =>
  new ApiError(503, 'map_service_unavailable', 'The map service is not responding. Please try again shortly.');

/** Remembers recent answers, and lets identical requests that overlap share one upstream call. */
function createCache<T>() {
  const entries = new Map<string, { value: Promise<T>; expires: number }>();
  return (key: string, load: () => Promise<T>): Promise<T> => {
    const hit = entries.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    const value = load();
    entries.delete(key);
    entries.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
    if (entries.size > CACHE_MAX) entries.delete(entries.keys().next().value!);
    // Failures are not worth remembering.
    value.catch(() => {
      if (entries.get(key)?.value === value) entries.delete(key);
    });
    return value;
  };
}

/** Runs tasks one after another, starting them at least `intervalMs` apart. */
function createQueue(intervalMs: number) {
  let tail: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  let lastStart = 0;
  return <T>(task: () => Promise<T>): Promise<T> => {
    if (waiting >= MAX_WAITING) return Promise.reject(unavailable());
    waiting += 1;
    const result = tail.then(async () => {
      const wait = lastStart + intervalMs - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      waiting -= 1;
      lastStart = Date.now();
      return task();
    });
    tail = result.catch(() => {});
    return result;
  };
}

export function createGeo(config: Config['geo'], fetchFn: typeof fetch = fetch): Geo {
  const nominatimQueue = createQueue(config.minIntervalMs);
  const osrmQueue = createQueue(config.minIntervalMs);
  const cachedSearch = createCache<Place[]>();
  const cachedRoute = createCache<RouteInfo>();

  async function getJson(url: string): Promise<{ status: number; body: unknown }> {
    try {
      const response = await fetchFn(url, {
        headers: { 'User-Agent': config.userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(config.timeoutMs),
      });
      return { status: response.status, body: await response.json() };
    } catch (error) {
      console.warn('Map service request failed:', error instanceof Error ? error.message : error);
      throw unavailable();
    }
  }

  return {
    search(query) {
      return cachedSearch(query.trim().toLowerCase().replace(/\s+/g, ' '), () =>
        nominatimQueue(async () => {
          const params = new URLSearchParams({ q: query, format: 'jsonv2', limit: '5' });
          const { status, body } = await getJson(`${config.nominatimUrl}/search?${params}`);
          const parsed = nominatimResponse.safeParse(body);
          if (status !== 200 || !parsed.success) throw unavailable();
          return parsed.data.map((p) => ({ label: p.display_name.slice(0, 200), lat: p.lat, lng: p.lon }));
        }),
      );
    },

    route(from, to) {
      const point = (c: Coordinates) => `${c.lng.toFixed(5)},${c.lat.toFixed(5)}`;
      const pair = `${point(from)};${point(to)}`;
      return cachedRoute(pair, () =>
        osrmQueue(async () => {
          const { body } = await getJson(
            `${config.osrmUrl}/route/v1/driving/${pair}?overview=simplified&geometries=geojson`,
          );
          const parsed = osrmResponse.safeParse(body);
          if (!parsed.success) throw unavailable();
          if (parsed.data.code === 'NoRoute' || parsed.data.code === 'NoSegment') {
            throw new ApiError(404, 'no_route', 'There is no road route between these places');
          }
          const route = parsed.data.routes[0];
          if (parsed.data.code !== 'Ok' || !route) throw unavailable();
          return {
            distanceKm: Math.round(route.distance / 100) / 10,
            durationMin: Math.round(route.duration / 60),
            path: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
          };
        }),
      );
    },
  };
}
