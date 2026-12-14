/**
 * Community insights: the original RideSpark "launch intelligence" questions,
 * answered from real platform activity. Which corridors carry demand, where
 * people search but find nothing, and when the community travels.
 */
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { LineChart } from 'lucide-react';
import type { Insights } from '../../shared/types';
import { EmptyState, ErrorState, PageHeader, SkeletonRows, Stat } from '../components/ui';
import { plural } from '../lib/format';
import { useApi } from '../lib/useApi';

const axis = { tickLine: false, axisLine: false, tick: { fill: 'var(--text-dim)', fontSize: 12 } } as const;
const tooltip = { cursor: { fill: 'var(--bg-raised)' }, contentStyle: { borderRadius: 10, border: '1px solid var(--border)', fontSize: 13 } };

export function InsightsPage() {
  const { data, error, loading, reload } = useApi<Insights>('/insights');
  return (
    <div className="page">
      <PageHeader title="Community insights" description="Where people travel together and where demand isn’t met yet. Aggregated from rides, bookings and anonymous searches on RideSpark." />
      {loading ? <SkeletonRows rows={3} height={160} /> : error ? <ErrorState message={error.message} onRetry={reload} /> : data && <InsightsView data={data} />}
    </div>
  );
}

function InsightsView({ data }: { data: Insights }) {
  const t = data.totals;
  const hasRides = data.corridors.length > 0;
  const hours = data.departureHours.filter((h) => h.hour >= 5 && h.hour <= 23).map((h) => ({ ...h, label: `${h.hour % 12 || 12}${h.hour < 12 ? 'a' : 'p'}` }));
  const maxSeats = Math.max(1, ...data.corridors.map((c) => Math.max(c.seatsOffered, c.seatsRequested)));

  if (!hasRides && t.searches30d === 0) {
    return <EmptyState icon={<LineChart size={22} />} title="Not enough activity yet">Insights appear once rides are offered and searched for.</EmptyState>;
  }

  return (
    <div className="space-y-8">
      <section className="panel p-5 sm:p-6 grid grid-cols-2 md:grid-cols-4 gap-6" aria-label="Totals">
        <Stat label="Upcoming rides" value={t.activeUpcomingRides} />
        <Stat label="Seats booked" value={`${t.seatsBooked}/${t.seatsOffered}`} detail="of all seats offered" />
        <Stat label="Requests accepted" value={t.acceptanceRate === null ? '—' : `${t.acceptanceRate}%`} detail={`of ${plural(t.bookingRequests, 'request')}`} />
        <Stat label="Searches, last 30 days" value={t.searches30d} detail={t.searches30d ? `${t.searchesWithNoResults30d} found nothing` : undefined} />
      </section>

      <section className="panel p-5 sm:p-6">
        <h2 className="t-h3">Busiest corridors</h2>
        <p className="t-small t-muted mt-1">Seats offered by drivers compared with seats requested by passengers, grouped by start and destination area.</p>
        {!hasRides ? <p className="t-small t-dim mt-4">No rides yet.</p> : (
          <div className="mt-5 space-y-5">
            <div className="flex gap-5 t-small t-muted">
              <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-sm" style={{ background: '#197552' }} />Seats offered</span>
              <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-sm" style={{ background: '#e87932' }} />Seats requested</span>
            </div>
            {data.corridors.map((c) => (
              <div key={`${c.origin}-${c.destination}`} className="grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-x-6 gap-y-2 items-center">
                <div className="min-w-0">
                  <div className="font-bold truncate">{c.origin} to {c.destination}</div>
                  <div className="t-small t-dim">{plural(c.rides, 'ride')}, {c.seatsBooked} seats booked</div>
                </div>
                <div className="space-y-1.5" aria-label={`${c.seatsOffered} seats offered, ${c.seatsRequested} requested`}>
                  <div className="flex items-center gap-2"><div className="h-2.5 rounded-full" style={{ width: `${(c.seatsOffered / maxSeats) * 100}%`, background: '#197552', minWidth: 4 }} /><span className="num t-small">{c.seatsOffered}</span></div>
                  <div className="flex items-center gap-2"><div className="h-2.5 rounded-full" style={{ width: `${(c.seatsRequested / maxSeats) * 100}%`, background: '#e87932', minWidth: c.seatsRequested ? 4 : 0 }} /><span className="num t-small">{c.seatsRequested}</span></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="panel p-5 sm:p-6">
          <h2 className="t-h3">When rides leave</h2>
          <p className="t-small t-muted mt-1">Rides by hour of departure.</p>
          <div className="h-56 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hours}>
                <CartesianGrid vertical={false} stroke="var(--border-soft)" />
                <XAxis dataKey="label" {...axis} interval={1} />
                <YAxis allowDecimals={false} width={28} {...axis} />
                <Tooltip {...tooltip} labelFormatter={(label) => `Departing ${label}m`} />
                <Bar dataKey="rides" name="Rides" fill="#197552" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="panel p-5 sm:p-6">
          <h2 className="t-h3">Busiest days</h2>
          <p className="t-small t-muted mt-1">Rides by day of the week.</p>
          <div className="h-56 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.weekdays}>
                <CartesianGrid vertical={false} stroke="var(--border-soft)" />
                <XAxis dataKey="day" {...axis} />
                <YAxis allowDecimals={false} width={28} {...axis} />
                <Tooltip {...tooltip} />
                <Bar dataKey="rides" name="Rides" fill="#197552" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="panel p-5 sm:p-6">
        <h2 className="t-h3">Searches with no matching ride</h2>
        <p className="t-small t-muted mt-1">Routes passengers looked for in the last 30 days where nothing was available. These are good routes for drivers to offer.</p>
        {data.unmetSearches.length === 0 ? <p className="t-small t-dim mt-4">No unmet searches in the last 30 days.</p> : (
          <ul className="mt-3 divided">
            {data.unmetSearches.map((s) => (
              <li key={`${s.origin}-${s.destination}`} className="py-3 flex items-center justify-between gap-4">
                <span className="font-semibold">{s.origin} to {s.destination}</span>
                <span className="num t-small t-muted">{plural(s.searches, 'search', 'searches')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
