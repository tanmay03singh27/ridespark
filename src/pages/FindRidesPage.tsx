/**
 * Ride discovery. The URL query string is the single source of truth for the
 * filters, so a search can be bookmarked, shared or reloaded.
 */
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { GitCompareArrows, SearchX, X } from 'lucide-react';
import type { Paginated, PlaceDTO, Ride } from '../../shared/types';
import { useAuth } from '../auth/AuthContext';
import { LocationField } from '../components/LocationField';
import { RideCard } from '../components/RideCard';
import { Button, EmptyState, ErrorState, PageHeader, SelectField, SkeletonRows, TextField } from '../components/ui';
import { toQueryString } from '../lib/api';
import { dayRange, formatDay, formatDistance, formatDuration, formatPrice, formatTime, plural, shortPlace } from '../lib/format';
import { useApi } from '../lib/useApi';

type SearchRide = Ride & { match?: { pickupKm: number | null; dropoffKm: number | null } };
const PAGE_SIZE = 10;

function placeFromParams(params: URLSearchParams, prefix: 'from' | 'to'): PlaceDTO | null {
  const lat = Number(params.get(`${prefix}Lat`));
  const lng = Number(params.get(`${prefix}Lng`));
  const label = params.get(prefix);
  return label && params.get(`${prefix}Lat`) && Number.isFinite(lat) && Number.isFinite(lng) ? { label, lat, lng } : null;
}

export function FindRidesPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [compare, setCompare] = useState<SearchRide[]>([]);
  const [showCompare, setShowCompare] = useState(false);

  // Draft form state, applied to the URL on submit.
  const [fromPlace, setFromPlace] = useState<PlaceDTO | null>(() => placeFromParams(params, 'from'));
  const [toPlace, setToPlace] = useState<PlaceDTO | null>(() => placeFromParams(params, 'to'));
  const [fromText, setFromText] = useState(params.get('from') ?? '');
  const [toText, setToText] = useState(params.get('to') ?? '');
  const [date, setDate] = useState(params.get('date') ?? '');
  const [seats, setSeats] = useState(params.get('seats') ?? '1');
  const [maxPrice, setMaxPrice] = useState(params.get('maxPrice') ?? '');
  const [sort, setSort] = useState(params.get('sort') ?? 'departure');
  const [radius, setRadius] = useState(params.get('radius') ?? '5');
  const page = Math.max(0, Number(params.get('page') ?? 0) || 0);

  const apiPath = useMemo(() => {
    const from = placeFromParams(params, 'from');
    const to = placeFromParams(params, 'to');
    const day = params.get('date');
    const range = day ? dayRange(day) : null;
    return `/rides${toQueryString({
      fromLat: from?.lat, fromLng: from?.lng, toLat: to?.lat, toLng: to?.lng,
      fromLabel: from ? undefined : params.get('from'),
      toLabel: to ? undefined : params.get('to'),
      radiusKm: from || to ? params.get('radius') ?? 5 : undefined,
      departAfter: range?.after,
      departBefore: range?.before,
      minSeats: params.get('seats') ?? 1,
      maxPrice: params.get('maxPrice'),
      sort: params.get('sort') ?? 'departure',
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    })}`;
  }, [params, page]);

  const { data, error, loading, reload } = useApi<Paginated<SearchRide>>(apiPath);

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = new URLSearchParams();
    const setPlace = (prefix: 'from' | 'to', place: PlaceDTO | null, text: string) => {
      if (place) {
        next.set(prefix, place.label);
        next.set(`${prefix}Lat`, place.lat.toFixed(5));
        next.set(`${prefix}Lng`, place.lng.toFixed(5));
      } else if (text.trim()) next.set(prefix, text.trim());
    };
    setPlace('from', fromPlace, fromText);
    setPlace('to', toPlace, toText);
    if (date) next.set('date', date);
    if (seats !== '1') next.set('seats', seats);
    if (maxPrice) next.set('maxPrice', maxPrice);
    if (sort !== 'departure') next.set('sort', sort);
    if ((fromPlace || toPlace) && radius !== '5') next.set('radius', radius);
    setParams(next);
  }

  function clearFilters() {
    setFromPlace(null); setToPlace(null); setFromText(''); setToText(''); setDate(''); setSeats('1'); setMaxPrice(''); setSort('departure'); setRadius('5');
    setParams(new URLSearchParams());
  }

  function toggleCompare(ride: SearchRide) {
    setCompare((current) => current.some((r) => r.id === ride.id) ? current.filter((r) => r.id !== ride.id) : current.length >= 3 ? current : [...current, ride]);
  }

  const hasFilters = [...params.keys()].length > 0;
  const total = data?.total ?? 0;

  return (
    <div className="page">
      <PageHeader title={user?.role === 'driver' ? 'Browse rides' : 'Find a ride'} description="Search by where you start, where you are going and when. Results only include rides with free seats that haven't left yet." />

      <form onSubmit={submit} className="panel p-4 sm:p-5" aria-label="Ride filters" noValidate>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <LocationField label="From" value={fromPlace} onChange={setFromPlace} text={fromText} onTextChange={setFromText} placeholder="Starting point" canSearch={Boolean(user)} />
          <LocationField label="To" value={toPlace} onChange={setToPlace} text={toText} onTextChange={setToText} placeholder="Destination" canSearch={Boolean(user)} />
        </div>
        {!user && <p className="field-hint">Matching by name. <Link to="/login" className="underline font-semibold">Sign in</Link> to pick exact places on the map and search nearby.</p>}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mt-4">
          <TextField label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <SelectField label="Seats needed" value={seats} onChange={(e) => setSeats(e.target.value)}>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
          </SelectField>
          <TextField label="Max price (₹)" type="number" inputMode="numeric" min={0} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Any" />
          <SelectField label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="departure">Earliest departure</option>
            <option value="price">Lowest price</option>
            <option value="seats">Most seats free</option>
          </SelectField>
          <SelectField label="Search radius" value={radius} onChange={(e) => setRadius(e.target.value)} disabled={!fromPlace && !toPlace} hint={!fromPlace && !toPlace ? 'Pick a place to use' : undefined}>
            {[2, 5, 10, 15, 25, 50].map((n) => <option key={n} value={n}>{n} km</option>)}
          </SelectField>
        </div>
        <div className="flex flex-wrap gap-2 mt-5">
          <Button type="submit">Search</Button>
          {hasFilters && <Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button>}
        </div>
      </form>

      <section className="mt-8" aria-live="polite" aria-busy={loading}>
        {!loading && data && (
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="t-h3">{total === 0 ? 'No rides found' : plural(total, 'ride') + ' found'}</h2>
            {total > 1 && <span className="t-small t-dim hidden sm:inline">Tick up to 3 rides to compare them</span>}
          </div>
        )}
        {loading ? (
          <SkeletonRows rows={3} height={150} />
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : data && data.items.length === 0 ? (
          <EmptyState icon={<SearchX size={22} />} title="No rides match these filters" action={hasFilters ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : undefined}>
            {hasFilters ? 'Try another day, a wider radius or a higher price limit.' : 'Nobody has offered a ride yet. Check back soon.'}
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {data?.items.map((ride) => {
              const selected = compare.some((r) => r.id === ride.id);
              return (
                <RideCard
                  key={ride.id}
                  ride={ride}
                  footer={
                    <label className="inline-flex items-center gap-2 t-small font-semibold cursor-pointer select-none">
                      <input type="checkbox" checked={selected} disabled={!selected && compare.length >= 3} onChange={() => toggleCompare(ride)} className="w-4 h-4 accent-[var(--growth)]" />
                      Compare
                    </label>
                  }
                />
              );
            })}
          </div>
        )}

        {data && total > PAGE_SIZE && (
          <nav className="flex items-center justify-between mt-6" aria-label="Pagination">
            <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => { const next = new URLSearchParams(params); next.set('page', String(page - 1)); setParams(next); }}>Previous</Button>
            <span className="t-small t-muted num">Page {page + 1} of {Math.ceil(total / PAGE_SIZE)}</span>
            <Button variant="secondary" size="sm" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => { const next = new URLSearchParams(params); next.set('page', String(page + 1)); setParams(next); }}>Next</Button>
          </nav>
        )}
      </section>

      {compare.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 panel shadow-lg px-4 py-3 flex items-center gap-3 w-[min(560px,calc(100vw-32px))]">
          <GitCompareArrows size={18} color="var(--growth)" aria-hidden />
          <span className="font-semibold flex-1 t-small">{plural(compare.length, 'ride')} selected</span>
          <Button size="sm" variant="ghost" onClick={() => setCompare([])}>Clear</Button>
          <Button size="sm" disabled={compare.length < 2} onClick={() => setShowCompare(true)}>Compare</Button>
        </div>
      )}

      {showCompare && <CompareDialog rides={compare} onClose={() => setShowCompare(false)} />}
    </div>
  );
}

function CompareDialog({ rides, onClose }: { rides: SearchRide[]; onClose: () => void }) {
  const cheapest = Math.min(...rides.map((r) => r.pricePerSeat));
  const earliest = Math.min(...rides.map((r) => new Date(r.departureAt).getTime()));
  const rows: { label: string; value: (ride: SearchRide) => React.ReactNode }[] = [
    { label: 'Leaves', value: (r) => <span style={{ fontWeight: new Date(r.departureAt).getTime() === earliest ? 800 : 500 }}>{formatDay(r.departureAt)}, {formatTime(r.departureAt)}</span> },
    { label: 'From', value: (r) => shortPlace(r.origin.label) },
    { label: 'To', value: (r) => shortPlace(r.destination.label) },
    { label: 'Price per seat', value: (r) => <span style={{ fontWeight: r.pricePerSeat === cheapest ? 800 : 500, color: r.pricePerSeat === cheapest ? 'var(--growth)' : undefined }}>{formatPrice(r.pricePerSeat)}</span> },
    { label: 'Seats left', value: (r) => r.seatsAvailable },
    { label: 'Road distance', value: (r) => formatDistance(r.distanceM) ?? 'Unknown' },
    { label: 'Driving time', value: (r) => formatDuration(r.durationS) ?? 'Unknown' },
    { label: 'Starts from your start', value: (r) => (r.match?.pickupKm != null ? (r.match.pickupKm < 1 ? 'Under 1 km' : `${r.match.pickupKm} km`) : 'Not searched by place') },
    { label: 'Driver', value: (r) => `${r.driver.fullName} (${plural(r.driver.ridesOffered, 'ride')} offered)` },
    { label: 'Vehicle', value: (r) => [r.vehicleColor, r.vehicleModel].filter(Boolean).join(' ') },
  ];
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby="compare-title">
      <div className="absolute inset-0" style={{ background: 'rgba(24,49,42,.4)' }} onClick={onClose} />
      <div className="relative panel w-full max-w-[860px] max-h-[90vh] overflow-auto p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 id="compare-title" className="t-h2">Compare rides</h2>
          <button className="btn btn-ghost btn-sm !px-2.5" onClick={onClose} aria-label="Close comparison"><X size={18} /></button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t" style={{ borderColor: 'var(--border-soft)' }}>
                  <th scope="row" className="text-left py-2.5 pr-4 t-muted font-semibold whitespace-nowrap align-top">{row.label}</th>
                  {rides.map((ride) => <td key={ride.id} className="py-2.5 pr-4 align-top num">{row.value(ride)}</td>)}
                </tr>
              ))}
              <tr className="border-t" style={{ borderColor: 'var(--border-soft)' }}>
                <th scope="row" />
                {rides.map((ride) => <td key={ride.id} className="pt-4 pr-4"><Link to={`/rides/${ride.id}`} className="btn btn-primary btn-sm">View ride</Link></td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
