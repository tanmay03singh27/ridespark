import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, Polyline, TileLayer } from 'react-leaflet';
import type { Place, RouteInfo } from '../../shared/types';
import { shortPlace } from '../lib/format';
import { useApi } from '../lib/useApi';

const pin = (letter: string, kind: 'start' | 'end') =>
  L.divIcon({ html: letter, className: `map-pin map-pin-${kind}`, iconSize: [28, 28] });
const START = pin('A', 'start');
const END = pin('B', 'end');

/** The default export lets pages load Leaflet only when a map is shown. */
export default function RouteMap({ origin, destination }: { origin: Place; destination: Place }) {
  const query = new URLSearchParams({
    originLat: String(origin.lat),
    originLng: String(origin.lng),
    destLat: String(destination.lat),
    destLng: String(destination.lng),
  });
  const route = useApi<RouteInfo>(`/geo/route?${query}`);
  const ends: [number, number][] = [
    [origin.lat, origin.lng],
    [destination.lat, destination.lng],
  ];

  return (
    <figure>
      <MapContainer
        // A new place needs a new view: the bounds are only read when the map is created.
        key={query.toString()}
        bounds={L.latLngBounds(ends)}
        boundsOptions={{ padding: [40, 40] }}
        scrollWheelZoom={false}
        className="map"
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        {/* The keys matter: Leaflet would otherwise keep the dashes when the line turns into a road. */}
        {route.data ? (
          <Polyline key="road" positions={route.data.path} pathOptions={{ color: '#197552', weight: 5 }} />
        ) : (
          <Polyline key="straight" positions={ends} pathOptions={{ color: '#607169', weight: 3, dashArray: '6 8' }} />
        )}
        <Marker position={ends[0]} icon={START} alt={`Start: ${shortPlace(origin.label)}`} />
        <Marker position={ends[1]} icon={END} alt={`Destination: ${shortPlace(destination.label)}`} />
      </MapContainer>
      <figcaption className="muted text-[12.5px] mt-2">
        A is the start, B is the destination.
        {Boolean(route.error) && ' The road route is not available right now, so the dashed line is straight.'}
      </figcaption>
    </figure>
  );
}
