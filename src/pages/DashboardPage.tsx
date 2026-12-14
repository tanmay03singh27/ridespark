/**
 * Role-specific dashboards. Every number comes from /api/dashboard/*, which
 * counts real rides and bookings; nothing here is estimated or projected.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CarFront, Ticket } from 'lucide-react';
import type { Booking, DriverDashboard, PassengerDashboard } from '../../shared/types';
import { useAuth } from '../auth/AuthContext';
import { RideCard } from '../components/RideCard';
import { Avatar, Button, EmptyState, ErrorState, LinkButton, Notice, PageHeader, SkeletonRows, Stat } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { firstName, formatDay, formatTime, plural, shortPlace } from '../lib/format';
import { useApi } from '../lib/useApi';
import { BookingFooter } from './BookingsPage';

export function DashboardPage() {
  const { user } = useAuth();
  return user?.role === 'driver' ? <DriverDashboardView name={user.fullName} /> : <PassengerDashboardView name={user?.fullName ?? ''} />;
}

function DriverDashboardView({ name }: { name: string }) {
  const { data, error, loading, reload } = useApi<DriverDashboard>('/dashboard/driver');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  async function act(booking: Booking, action: 'accept' | 'reject') {
    setBusyId(booking.id);
    setMessage(null);
    try {
      await api(`/bookings/${booking.id}/${action}`, { method: 'POST' });
      setMessage({ tone: 'success', text: action === 'accept' ? `${booking.passenger.fullName} is confirmed.` : `Request from ${booking.passenger.fullName} declined.` });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof ApiError ? err.message : 'Something went wrong' });
    } finally {
      setBusyId(null);
      reload();
    }
  }

  return (
    <div className="page">
      <PageHeader title={`Hello, ${firstName(name)}`} actions={<LinkButton to="/rides/new">Offer a ride</LinkButton>} />
      {loading ? <SkeletonRows rows={3} height={120} /> : error ? <ErrorState message={error.message} onRetry={reload} /> : data && (
        <div className="space-y-10">
          <section className="panel p-5 sm:p-6 grid grid-cols-2 md:grid-cols-4 gap-6" aria-label="Summary">
            <Stat label="Upcoming rides" value={data.counts.upcomingRides} />
            <Stat label="Requests waiting" value={<span style={{ color: data.counts.pendingRequests ? 'var(--spark-ink)' : undefined }}>{data.counts.pendingRequests}</span>} />
            <Stat label="Seats filled" value={`${data.counts.seatsFilledUpcoming}/${data.counts.seatsOfferedUpcoming}`} detail="on upcoming rides" />
            <Stat label="Rides completed" value={data.counts.pastRides} detail={data.counts.cancelledRides ? `${data.counts.cancelledRides} cancelled` : undefined} />
          </section>

          {message && <Notice tone={message.tone}>{message.text}</Notice>}

          <section>
            <h2 className="t-h2 mb-3">Requests to answer</h2>
            {data.pendingRequests.length === 0 ? (
              <EmptyState compact title="You're all caught up">New seat requests on your upcoming rides will appear here.</EmptyState>
            ) : (
              <ul className="panel divided">
                {data.pendingRequests.map((booking) => (
                  <li key={booking.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <Avatar name={booking.passenger.fullName} />
                      <div className="min-w-0">
                        <div className="font-bold">{booking.passenger.fullName} <span className="t-muted font-semibold">wants {plural(booking.seats, 'seat')}</span></div>
                        <Link to={`/driver/rides/${booking.ride.id}`} className="t-small t-muted hover:underline">
                          {shortPlace(booking.ride.origin.label)} to {shortPlace(booking.ride.destination.label)}, {formatDay(booking.ride.departureAt)} at {formatTime(booking.ride.departureAt)}
                        </Link>
                        {booking.message && <p className="t-small mt-1">“{booking.message}”</p>}
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <Button size="sm" variant="secondary" busy={busyId === booking.id} onClick={() => void act(booking, 'reject')}>Decline</Button>
                      <Button size="sm" busy={busyId === booking.id} disabled={booking.seats > booking.ride.seatsAvailable} onClick={() => void act(booking, 'accept')}>Accept</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <div className="flex items-end justify-between mb-3">
              <h2 className="t-h2">Next rides</h2>
              {data.counts.upcomingRides > data.upcomingRides.length && <LinkButton to="/driver/rides" variant="ghost" size="sm">All rides</LinkButton>}
            </div>
            {data.upcomingRides.length === 0 ? (
              <EmptyState icon={<CarFront size={22} />} title="No upcoming rides" action={<LinkButton to="/rides/new">Offer a ride</LinkButton>} />
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {data.upcomingRides.map((ride) => (
                  <RideCard key={ride.id} ride={ride} to={`/driver/rides/${ride.id}`}
                    footer={<span className="t-small t-muted">{ride.seatsTotal - ride.seatsAvailable} of {ride.seatsTotal} seats confirmed{ride.bookingCounts?.pending ? `, ${plural(ride.bookingCounts.pending, 'request')} waiting` : ''}</span>} />
                ))}
              </div>
            )}
          </section>

          <section className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6">
            <div className="panel p-5 sm:p-6">
              <h2 className="t-h3">Completed rides, last 6 months</h2>
              <p className="t-small t-muted mt-1">Rides that departed, and the passenger seats you filled.</p>
              {data.monthly.every((m) => m.rides === 0) ? (
                <p className="t-small t-dim mt-8 mb-4">Your completed rides will be charted here.</p>
              ) : (
                <div className="h-56 mt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.monthly} barGap={4}>
                      <CartesianGrid vertical={false} stroke="var(--border-soft)" />
                      <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: 'var(--text-dim)', fontSize: 12 }} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} tick={{ fill: 'var(--text-dim)', fontSize: 12 }} />
                      <Tooltip cursor={{ fill: 'var(--bg-raised)' }} contentStyle={{ borderRadius: 10, border: '1px solid var(--border)', fontSize: 13 }} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="rides" name="Rides" fill="#197552" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="passengers" name="Passenger seats" fill="#e87932" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
            <div className="panel p-5 sm:p-6">
              <h2 className="t-h3">Recent rides</h2>
              {data.recentRides.length === 0 ? <p className="t-small t-dim mt-3">Nothing here yet.</p> : (
                <ul className="mt-3 divided">
                  {data.recentRides.map((ride) => (
                    <li key={ride.id} className="py-3">
                      <Link to={`/driver/rides/${ride.id}`} className="flex items-center justify-between gap-3 hover:underline">
                        <span className="font-semibold truncate">{shortPlace(ride.origin.label)} to {shortPlace(ride.destination.label)}</span>
                        <span className="t-small t-muted shrink-0">{formatDay(ride.departureAt)}, {plural(ride.seatsTotal - ride.seatsAvailable, 'passenger')}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function PassengerDashboardView({ name }: { name: string }) {
  const { data, error, loading, reload } = useApi<PassengerDashboard>('/dashboard/passenger');
  return (
    <div className="page">
      <PageHeader title={`Hello, ${firstName(name)}`} actions={<LinkButton to="/rides">Find a ride</LinkButton>} />
      {loading ? <SkeletonRows rows={3} height={120} /> : error ? <ErrorState message={error.message} onRetry={reload} /> : data && (
        <div className="space-y-10">
          <section className="panel p-5 sm:p-6 grid grid-cols-2 md:grid-cols-4 gap-6" aria-label="Summary">
            <Stat label="Confirmed trips" value={data.counts.upcoming} detail="coming up" />
            <Stat label="Awaiting driver" value={<span style={{ color: data.counts.pending ? 'var(--spark-ink)' : undefined }}>{data.counts.pending}</span>} />
            <Stat label="Trips taken" value={data.counts.completed} />
            <Stat label="Cancelled" value={data.counts.cancelled} />
          </section>

          <section>
            <h2 className="t-h2 mb-3">Upcoming</h2>
            {data.upcoming.length === 0 ? (
              <EmptyState icon={<Ticket size={22} />} title="No upcoming trips" action={<LinkButton to="/rides">Find a ride</LinkButton>}>Requests you send and seats you book will show up here.</EmptyState>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {data.upcoming.map((booking) => booking.ride && <RideCard key={booking.id} ride={booking.ride} footer={<BookingFooter booking={booking} onCancelled={reload} />} />)}
              </div>
            )}
          </section>

          <section>
            <div className="flex items-end justify-between mb-3">
              <h2 className="t-h2">Recent activity</h2>
              <LinkButton to="/bookings" variant="ghost" size="sm">All bookings</LinkButton>
            </div>
            {data.history.length === 0 ? <p className="t-muted">No bookings yet.</p> : (
              <ul className="panel divided">
                {data.history.map((booking) => booking.ride && (
                  <li key={booking.id}>
                    <Link to={`/rides/${booking.ride.id}`} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 hover:bg-[var(--surface-hover)]">
                      <span className="font-semibold">{shortPlace(booking.ride.origin.label)} to {shortPlace(booking.ride.destination.label)}</span>
                      <span className="t-small t-muted">{formatDay(booking.ride.departureAt)}, {formatTime(booking.ride.departureAt)}: <HistoryStatus booking={booking} /></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function HistoryStatus({ booking }: { booking: Booking }) {
  const past = booking.ride?.isPast;
  const label = {
    pending: past ? 'not answered' : 'awaiting driver',
    accepted: past ? 'completed' : 'confirmed',
    rejected: 'declined',
    cancelled: 'you cancelled',
    ride_cancelled: 'driver cancelled',
  }[booking.status];
  return <span className="font-semibold">{label}</span>;
}
