/**
 * Location search and routing via free OpenStreetMap services:
 *   - Nominatim for geocoding (text -> coordinates) and reverse geocoding
 *   - OSRM for road routes (distance, duration, route line)
 *
 * Calls go through the server rather than the browser so that we can send the
 * identifying User-Agent Nominatim's usage policy requires, throttle to 1 request
 * per second, cache results, and swap providers via env vars without a frontend change.
 *
 * The provider is an interface so tests can inject a deterministic stand-in.
 */
import type { GeoPlace, GeoRoute } from '../../../shared/types.ts';
import { config } from '../config.ts';
import { HttpError } from '../lib/errors.ts';

export interface GeoProvider {
  search(query: string): Promise<GeoPlace[]>;
  reverse(lat: number, lng: number): Promise<GeoPlace | null>;
  route(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<GeoRoute | null>;
}

export const geoUnavailable = () => new HttpError(502, 'geo_unavailable', 'The location service is unavailable right now. Please try again shortly.');

class TtlCache<V> {
  private readonly store = new Map<string, { value: V; expires: number }>();
  private readonly ttlMs: number;
  private readonly max: number;
  constructor(ttlMs: number, max: number) {
    this.ttlMs = ttlMs;
    this.max = max;
  }
  get(key: string): V | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expires < Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return hit.value;
  }
  set(key: string, value: V) {
    if (this.store.size >= this.max) this.store.delete(this.store.keys().next().value as string);
    this.store.set(key, { value, expires: Date.now() + this.ttlMs });
  }
}

/** Shortens Nominatim's very long display names to the first few address parts. */
export function shortLabel(displayName: string, parts = 3): string {
  return displayName
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, parts)
    .join(', ');
}

interface NominatimPlace {
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
}

interface OsrmResponse {
  code: string;
  routes?: { distance: number; duration: number; geometry: { type: string; coordinates: [number, number][] } }[];
}

export function parseNominatim(place: NominatimPlace): GeoPlace {
  return { label: shortLabel(place.display_name), lat: Number(place.lat), lng: Number(place.lon), type: place.type };
}

export function parseOsrm(body: OsrmResponse): GeoRoute | null {
  const route = body.code === 'Ok' ? body.routes?.[0] : undefined;
  if (!route || route.geometry?.type !== 'LineString') return null;
  return { distanceM: Math.round(route.distance), durationS: Math.round(route.duration), coordinates: route.geometry.coordinates };
}

export class OsmGeoProvider implements GeoProvider {
  private readonly cache = new TtlCache<unknown>(24 * 60 * 60 * 1000, 1000);
  private nominatimQueue: Promise<void> = Promise.resolve();

  private get userAgent() {
    return `RideSpark/1.0 (carpooling demo${config.geo.contactEmail ? `; ${config.geo.contactEmail}` : ''})`;
  }

  private async getJson<T>(url: string): Promise<T> {
    const cached = this.cache.get(url);
    if (cached !== undefined) return cached as T;
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { 'User-Agent': this.userAgent, Accept: 'application/json', 'Accept-Language': 'en' },
        signal: AbortSignal.timeout(config.geo.timeoutMs),
      });
    } catch {
      throw geoUnavailable();
    }
    if (!response.ok) throw geoUnavailable();
    const body = (await response.json()) as T;
    this.cache.set(url, body);
    return body;
  }

  /** Nominatim allows at most one request per second; serialise and space out calls. */
  private throttledNominatim<T>(url: string): Promise<T> {
    const cached = this.cache.get(url);
    if (cached !== undefined) return Promise.resolve(cached as T);
    const run = this.nominatimQueue.then(() => this.getJson<T>(url));
    this.nominatimQueue = run.then(
      () => new Promise((resolve) => setTimeout(resolve, 1000)),
      () => new Promise((resolve) => setTimeout(resolve, 1000)),
    );
    return run;
  }

  async search(query: string): Promise<GeoPlace[]> {
    const params = new URLSearchParams({ q: query, format: 'jsonv2', limit: '6' });
    if (config.geo.countryCodes) params.set('countrycodes', config.geo.countryCodes);
    const places = await this.throttledNominatim<NominatimPlace[]>(`${config.geo.nominatimUrl}/search?${params}`);
    return places.map(parseNominatim);
  }

  async reverse(lat: number, lng: number): Promise<GeoPlace | null> {
    const params = new URLSearchParams({ lat: lat.toFixed(6), lon: lng.toFixed(6), format: 'jsonv2', zoom: '16' });
    const place = await this.throttledNominatim<NominatimPlace & { error?: string }>(`${config.geo.nominatimUrl}/reverse?${params}`);
    return place && !place.error ? parseNominatim(place) : null;
  }

  async route(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<GeoRoute | null> {
    const coords = `${from.lng.toFixed(6)},${from.lat.toFixed(6)};${to.lng.toFixed(6)},${to.lat.toFixed(6)}`;
    const body = await this.getJson<OsrmResponse>(`${config.geo.osrmUrl}/route/v1/driving/${coords}?overview=simplified&geometries=geojson`);
    return parseOsrm(body);
  }
}
