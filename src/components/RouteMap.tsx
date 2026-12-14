/**
 * Leaflet map with OpenStreetMap tiles. Draws the start (orange) and end (green)
 * points, and the road route from OSRM when we have it. When the route is
 * unknown we show only the two points: we never draw a made-up line.
 *
 * Loaded lazily (React.lazy) so Leaflet stays out of the main bundle.
 */
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { PlaceDTO } from '../../shared/types';

function dot(color: string) {
  return L.divIcon({
    className: '',
    html: `<span style="display:block;width:18px;height:18px;border-radius:50%;background:#fff;border:5px solid ${color};box-shadow:0 1px 4px rgba(0,0,0,.25)"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export default function RouteMap({ origin, destination, route, height = 320 }: { origin: PlaceDTO | null; destination: PlaceDTO | null; route: [number, number][] | null; height?: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { scrollWheelZoom: false, attributionControl: true }).setView([20.59, 78.96], 4);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const points: L.LatLngExpression[] = [];
    if (route?.length) {
      const latLngs = route.map(([lng, lat]) => [lat, lng] as L.LatLngTuple);
      L.polyline(latLngs, { color: '#197552', weight: 5, opacity: 0.85 }).addTo(layer);
      points.push(...latLngs);
    }
    if (origin) {
      L.marker([origin.lat, origin.lng], { icon: dot('#e87932'), title: origin.label }).addTo(layer);
      points.push([origin.lat, origin.lng]);
    }
    if (destination) {
      L.marker([destination.lat, destination.lng], { icon: dot('#197552'), title: destination.label }).addTo(layer);
      points.push([destination.lat, destination.lng]);
    }
    if (points.length === 1) map.setView(points[0], 13);
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [32, 32] });
  }, [origin, destination, route]);

  return <div ref={containerRef} style={{ height, background: 'var(--bg-raised)', isolation: 'isolate', zIndex: 0 }} className="w-full rounded-[14px] overflow-hidden" role="img" aria-label="Map of the route" />;
}
