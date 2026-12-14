import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import type { Paginated, Ride } from '../../shared/types';
import { useAuth } from '../auth/AuthContext';
import { RideCard } from '../components/RideCard';
import { Button, LinkButton } from '../components/ui';
import { useApi } from '../lib/useApi';

/** Public landing page. The first thing on it is the thing people come for: a ride search. */
export function HomePage() {
  const { user, checking } = useAuth();
  const navigate = useNavigate();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [date, setDate] = useState('');
  const soon = useApi<Paginated<Ride>>(user ? null : '/rides?limit=3');

  if (!checking && user) return <Navigate to="/dashboard" replace />;

  function submit(event: FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (from.trim()) params.set('from', from.trim());
    if (to.trim()) params.set('to', to.trim());
    if (date) params.set('date', date);
    navigate(`/rides?${params}`);
  }

  const steps = [
    { title: 'A driver posts a trip', body: 'Where they are going, when they leave, how many seats are free and the price per seat.' },
    { title: 'You request a seat', body: 'Search by start, destination and day, compare rides and send a request with a short note.' },
    { title: 'The driver confirms', body: 'Once accepted, the seat is yours and you can see the driver’s phone and number plate.' },
  ];

  return (
    <div>
      <section style={{ background: 'var(--surface)' }} className="border-b border-[var(--border)]">
        <div className="max-w-[1120px] mx-auto px-[clamp(16px,4vw,48px)] pt-14 pb-12 sm:pt-20 sm:pb-16">
          <h1 className="t-display max-w-[16ch]">Where are you going?</h1>
          <p className="t-muted text-[17px] mt-4 max-w-[52ch]">RideSpark matches people heading the same way, so empty seats become shared trips.</p>

          <form onSubmit={submit} className="mt-8 grid grid-cols-1 md:grid-cols-[1fr_1fr_190px_auto] gap-3 items-end" aria-label="Search rides">
            <label className="block">
              <span className="field-label">From</span>
              <input className="input" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="e.g. Koramangala" />
            </label>
            <label className="block">
              <span className="field-label">To</span>
              <input className="input" value={to} onChange={(e) => setTo(e.target.value)} placeholder="e.g. Whitefield" />
            </label>
            <label className="block">
              <span className="field-label">Date</span>
              <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <Button type="submit" className="h-[44px] px-7">Search rides</Button>
          </form>
        </div>
      </section>

      <div className="page">
        <section className="grid grid-cols-1 md:grid-cols-3 gap-x-10 gap-y-8">
          {steps.map((step, index) => (
            <div key={step.title} className="flex gap-4">
              <div className="num grid place-items-center w-8 h-8 rounded-full shrink-0 font-extrabold text-[14px]" style={{ background: index === 0 ? 'var(--spark-soft)' : 'var(--growth-soft)', color: index === 0 ? 'var(--spark-ink)' : 'var(--growth)' }}>
                {index + 1}
              </div>
              <div>
                <h2 className="t-h3">{step.title}</h2>
                <p className="t-muted t-small mt-1">{step.body}</p>
              </div>
            </div>
          ))}
        </section>

        {soon.data && soon.data.items.length > 0 && (
          <section className="mt-14">
            <div className="flex items-end justify-between gap-4 mb-4">
              <h2 className="t-h2">Leaving soon</h2>
              <LinkButton to="/rides" variant="ghost" size="sm">See all rides</LinkButton>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {soon.data.items.map((ride) => <RideCard key={ride.id} ride={ride} />)}
            </div>
          </section>
        )}

        <section className="mt-14 panel p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div>
            <h2 className="t-h2">Driving somewhere anyway?</h2>
            <p className="t-muted mt-1">Offer your empty seats and split the cost of the trip.</p>
          </div>
          <LinkButton to="/register" variant="secondary">Offer a ride</LinkButton>
        </section>
      </div>
    </div>
  );
}
