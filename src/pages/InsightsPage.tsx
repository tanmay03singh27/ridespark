import type { ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Insights } from '../../shared/types';
import { Async, EmptyState, Page } from '../components/ui';
import { StatTile } from '../lab/components/Common';
import { plural, timeZone } from '../lib/format';
import { useApi } from '../lib/useApi';

const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
const point = (lat: number | null, lng: number | null) => (lat === null || lng === null ? 'Anywhere' : `${lat.toFixed(2)}, ${lng.toFixed(2)}`);

export function InsightsPage() {
  const insights = useApi<Insights>(`/insights?${new URLSearchParams({ tz: timeZone() })}`);
  return (
    <Page title="Insights" intro="What is happening on RideSpark, counted live from its own rides and searches. Cancelled rides are left out.">
      <Async state={insights}>
        {(data) =>
          data.totals.rides + data.totals.searches === 0 ? (
            <EmptyState title="Nothing to show yet">Insights appear once people post and search for rides.</EmptyState>
          ) : (
            <Report data={data} />
          )
        }
      </Async>
    </Page>
  );
}

function Report({ data }: { data: Insights }) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <StatTile label="Rides posted" value={data.totals.rides} accent="var(--growth)" />
        <StatTile label="Searches for a place" value={data.totals.searches} />
        <StatTile label="Searches with no ride" value={data.totals.searchesWithNoRide} accent="var(--warn-text)" />
      </div>

      <Card title="Departures by hour" note="When rides leave, in your time zone.">
        <div className="h-64" aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.departuresByHour} margin={{ left: -24, right: 4, top: 8 }} barCategoryGap={2} accessibilityLayer={false}>
              <CartesianGrid stroke="var(--border-soft)" vertical={false} />
              <XAxis dataKey="hour" tickFormatter={hourLabel} interval={5} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} axisLine={{ stroke: 'var(--border)' }} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: 'var(--bg-raised)' }}
                labelFormatter={(hour) => `${hourLabel(Number(hour))} to ${hourLabel((Number(hour) + 1) % 24)}`}
                formatter={(rides) => [plural(Number(rides), 'ride'), null]}
                separator=""
                contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', color: 'var(--text)', fontSize: 13 }}
                itemStyle={{ color: 'var(--text)' }}
              />
              <Bar dataKey="rides" fill="var(--growth)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <details className="mt-3">
          <summary className="focus-ring cursor-pointer rounded text-[14px] font-bold py-1">Show as a table</summary>
          <Table
            caption="Departures by hour"
            head={['Hour', 'Rides']}
            rows={data.departuresByHour.filter((h) => h.rides > 0).map((h) => [hourLabel(h.hour), h.rides])}
          />
        </details>
      </Card>

      <Card title="Busiest routes" note="Starts and ends are grouped into areas of about 1 km.">
        {data.busiestRoutes.length ? (
          <Table
            caption="Busiest routes"
            head={['Route', 'Rides', 'Seats confirmed']}
            rows={data.busiestRoutes.map((r) => [`${r.origin} to ${r.destination}`, r.rides, r.seatsConfirmed])}
          />
        ) : (
          <p className="muted text-[14px]">No rides posted yet.</p>
        )}
      </Card>

      <Card title="Searches with no ride" note="Where people looked and found nothing. Coordinates are rounded to about 1 km, and we do not record who searched.">
        {data.unmetSearches.length ? (
          <Table
            caption="Searches with no ride"
            head={['From', 'To', 'Searches']}
            rows={data.unmetSearches.map((s) => [point(s.originLat, s.originLng), point(s.destLat, s.destLng), s.searches])}
          />
        ) : (
          <p className="muted text-[14px]">Every search so far found at least one ride.</p>
        )}
      </Card>
    </div>
  );
}

function Card({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="section-heading">{title}</h2>
      <p className="muted text-[13.5px] mt-1 mb-4">{note}</p>
      {children}
    </section>
  );
}

function Table({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-[14px]">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="muted text-left text-[12.5px]">
          {head.map((h, i) => (
            <th key={h} scope="col" className={`py-2 pr-3 font-bold ${i > 0 && typeof rows[0]?.[i] === 'number' ? 'text-right' : ''}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.join('|')} className="border-t" style={{ borderColor: 'var(--border)' }}>
            {row.map((cell, i) => (
              <td key={head[i]} className={`py-2.5 pr-3 [overflow-wrap:anywhere] ${typeof cell === 'number' ? 'font-mono-data font-bold text-right' : ''}`}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
