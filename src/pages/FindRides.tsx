import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { Place, SearchResult } from '../../shared/types';
import { PlacePicker } from '../components/PlacePicker';
import { RideCard } from '../components/RideCard';
import { Async, Button, EmptyState, Field, Page, Select } from '../components/ui';
import { plural, timeZone, toDateInput } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

const PAGE_SIZE = 10;

/** The search lives in the address bar, so it survives a reload and can be shared. */
function readPlace(params: URLSearchParams, key: 'origin' | 'dest'): Place | null {
  const label = params.get(`${key}Label`);
  const lat = params.get(`${key}Lat`);
  const lng = params.get(`${key}Lng`);
  return label && lat && lng ? { label, lat: Number(lat), lng: Number(lng) } : null;
}

function readForm(params: URLSearchParams) {
  return {
    origin: readPlace(params, 'origin'),
    dest: readPlace(params, 'dest'),
    originRadiusKm: params.get('originRadiusKm') ?? '10',
    destRadiusKm: params.get('destRadiusKm') ?? '10',
    date: params.get('date') ?? '',
    maxPrice: params.get('maxPrice') ?? '',
    seats: params.get('seats') ?? '1',
  };
}

function toParams(form: ReturnType<typeof readForm>, sort: string) {
  const next = new URLSearchParams();
  for (const key of ['origin', 'dest'] as const) {
    const place = form[key];
    if (!place) continue;
    next.set(`${key}Label`, place.label);
    next.set(`${key}Lat`, String(place.lat));
    next.set(`${key}Lng`, String(place.lng));
    next.set(`${key}RadiusKm`, form[`${key}RadiusKm`]);
  }
  if (form.date) next.set('date', form.date);
  if (form.maxPrice) next.set('maxPrice', form.maxPrice);
  if (form.seats !== '1') next.set('seats', form.seats);
  if (sort !== 'time') next.set('sort', sort);
  return next;
}

export function FindRides() {
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  const [form, setForm] = useState(() => readForm(params));
  const [formKey, setFormKey] = useState(0);
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const sort = params.get('sort') ?? 'time';
  const page = Number(params.get('page') ?? 1);

  const query = new URLSearchParams(params);
  query.delete('originLabel');
  query.delete('destLabel');
  query.set('tz', timeZone());
  query.set('pageSize', String(PAGE_SIZE));
  const results = useApi<SearchResult>(`/rides/search?${query}`);

  const change = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };
  const clear = () => {
    setForm(readForm(new URLSearchParams()));
    setFormKey((k) => k + 1);
    setParams({});
  };

  const radius = (label: string, key: 'originRadiusKm' | 'destRadiusKm') => (
    <Select label={label} value={form[key]} onChange={(e) => set({ [key]: e.target.value })}>
      {['2', '5', '10', '20', '50'].map((km) => (
        <option key={km} value={km}>
          {km} km
        </option>
      ))}
    </Select>
  );

  return (
    <Page title="Find a ride" intro="Search by where you start, where you are going, or both.">
      <form
        key={formKey}
        className="panel p-5 sm:p-6 mb-8"
        aria-label="Search rides"
        onSubmit={(e) => {
          e.preventDefault();
          const next = toParams(form, sort);
          // The same search again means "check for new rides".
          if (next.toString() === params.toString()) results.reload();
          else setParams(next);
        }}
      >
        <div className="grid md:grid-cols-2 gap-x-6 gap-y-5">
          <PlacePicker label="From" value={form.origin} onChange={(origin) => set({ origin })} />
          <PlacePicker label="To" value={form.dest} onChange={(dest) => set({ dest })} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mt-5">
          {radius('Distance from start', 'originRadiusKm')}
          {radius('Distance from end', 'destRadiusKm')}
          <Field label="Date" type="date" min={toDateInput(new Date())} value={form.date} onChange={(e) => set({ date: e.target.value })} />
          <Field
            label="Max price (₹)"
            type="number"
            inputMode="numeric"
            min={0}
            max={10000}
            step={1}
            value={form.maxPrice}
            onChange={(e) => set({ maxPrice: e.target.value })}
          />
          <Select label="Seats needed" value={form.seats} onChange={(e) => set({ seats: e.target.value })}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Select>
        </div>
        <div className="flex flex-wrap gap-2 mt-6">
          <Button type="submit">Search rides</Button>
          {params.size > 0 && (
            <Button variant="secondary" onClick={clear}>
              Clear
            </Button>
          )}
        </div>
      </form>

      <Async state={results}>
        {(data) => {
          const pages = Math.ceil(data.total / PAGE_SIZE);
          if (data.total === 0) {
            return (
              <EmptyState title="No rides match yet">
                {params.size > 0
                  ? 'Try a wider distance, another date or a higher price.'
                  : 'Nobody has posted an upcoming trip yet.'}
              </EmptyState>
            );
          }
          return (
            <section aria-label="Results">
              <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
                <p role="status" className="text-[15px] font-bold">
                  {plural(data.total, 'ride')} found
                </p>
                <div className="w-44">
                  <Select label="Sort by" value={sort} onChange={(e) => change('sort', e.target.value)}>
                    <option value="time">Earliest first</option>
                    <option value="price">Lowest price</option>
                    <option value="seats">Most seats left</option>
                  </Select>
                </div>
              </div>
              <ul className="space-y-4">
                {data.rides.map((ride) => (
                  <li key={ride.id}>
                    <RideCard heading="h2" ride={ride} badge={ride.driver.id === user?.id && <span className="badge badge-neutral">Your ride</span>} />
                  </li>
                ))}
              </ul>
              {pages > 1 && (
                <nav aria-label="Pages" className="flex items-center justify-center gap-4 mt-8">
                  <Button variant="secondary" disabled={page <= 1} onClick={() => change('page', String(page - 1))}>
                    Previous
                  </Button>
                  <span className="text-[14px] font-semibold">
                    Page {page} of {pages}
                  </span>
                  <Button variant="secondary" disabled={page >= pages} onClick={() => change('page', String(page + 1))}>
                    Next
                  </Button>
                </nav>
              )}
            </section>
          );
        }}
      </Async>
    </Page>
  );
}
