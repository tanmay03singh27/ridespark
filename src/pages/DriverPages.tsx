import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ArrowLeft, CarFront, Inbox, Phone } from 'lucide-react';
import type { Booking, Ride } from '../../shared/types';
import { RideCard } from '../components/RideCard';
import { RideItinerary } from '../components/RideItinerary';
import { Avatar, BookingBadge, Button, EmptyState, ErrorState, LinkButton, Notice, PageHeader, SkeletonRows, Tabs } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { formatDay, formatPrice, plural, timeAgo } from '../lib/format';
import { useApi } from '../lib/useApi';

type Scope = 'upcoming' | 'past' | 'cancelled';

export function MyRidesPage() {
  const [scope, setScope] = useState<Scope>('upcoming');
  const { data, error, loading, reload } = useApi<{ items: Ride[] }>(`/rides/mine?scope=${scope}`);

  return (
    <div className="page">
      <PageHeader title="My rides" description="Rides you have offered. Open one to answer requests or make changes." actions={<LinkButton to="/rides/new">Offer a ride</LinkButton>} />
      <Tabs value={scope} onChange={setScope} options={[{ value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }, { value: 'cancelled', label: 'Cancelled' }]} />
      <div className="mt-6">
        {loading ? <SkeletonRows rows={3} height={150} /> : error ? <ErrorState message={error.message} onRetry={reload} /> : !data?.items.length ? (
          <EmptyState icon={<CarFront size={22} />} title={scope === 'upcoming' ? 'No upcoming rides' : scope === 'past' ? 'No past rides yet' : 'No cancelled rides'}
            action={scope === 'upcoming' ? <LinkButton to="/rides/new">Offer a ride</LinkButton> : undefined}>
            {scope === 'upcoming' ? 'Post a trip you are already making and passengers can request seats.' : undefined}
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {data.items.map((ride) => (
              <RideCard key={ride.id} ride={ride} to={`/driver/rides/${ride.id}`} footer={<RideFooter ride={ride} />} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function RideFooter({ ride }: { ride: Ride }) {
  const counts = ride.bookingCounts ?? { pending: 0, accepted: 0 };
  return (
    <div className="flex flex-wrap items-center gap-3 t-small w-full">
      {ride.status === 'cancelled' ? <span className="badge badge-red">Cancelled</span> : (
        <>
          {counts.pending > 0 && <span className="badge badge-dot badge-amber">{plural(counts.pending, 'request')} waiting</span>}
          <span className="t-muted">{counts.accepted} of {ride.seatsTotal} seats confirmed</span>
        </>
      )}
    </div>
  );
}

export function ManageRidePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const savedState = (location.state as { saved?: 'created' | 'updated' } | null)?.saved;
  const rideQuery = useApi<{ ride: Ride }>(`/rides/${id}`);
  const bookingsQuery = useApi<{ items: Booking[] }>(`/rides/${id}/bookings`);
  const [busyId, setBusyId] = useState<number | 'ride' | null>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(
    savedState ? { tone: 'success', text: savedState === 'created' ? 'Ride published. Passengers can find it now.' : 'Changes saved.' } : null,
  );

  if (rideQuery.loading || bookingsQuery.loading) return <div className="page"><SkeletonRows rows={3} /></div>;
  const loadError = rideQuery.error ?? bookingsQuery.error;
  if (loadError) return <div className="page page-narrow"><ErrorState message={loadError.status === 404 ? 'Ride not found, or it is not one of yours.' : loadError.message} /></div>;
  const ride = rideQuery.data!.ride;
  const bookings = bookingsQuery.data!.items;
  const editable = ride.status === 'active' && !ride.isPast;
  const pending = bookings.filter((b) => b.status === 'pending');
  const accepted = bookings.filter((b) => b.status === 'accepted');
  const other = bookings.filter((b) => b.status !== 'pending' && b.status !== 'accepted');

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
      rideQuery.reload();
      bookingsQuery.reload();
    }
  }

  async function cancelRide() {
    const affected = pending.length + accepted.length;
    if (!window.confirm(`Cancel this ride?${affected ? ` ${plural(affected, 'passenger')} will be notified.` : ''}`)) return;
    setBusyId('ride');
    try {
      await api(`/rides/${ride.id}/cancel`, { method: 'POST' });
      setMessage({ tone: 'success', text: 'Ride cancelled. Passengers have been notified.' });
      rideQuery.reload();
      bookingsQuery.reload();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not cancel the ride' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page">
      <Link to="/driver/rides" className="inline-flex items-center gap-1.5 t-small font-semibold t-muted hover:text-[var(--text)] mb-5">
        <ArrowLeft size={15} aria-hidden /> My rides
      </Link>
      <PageHeader
        title={formatDay(ride.departureAt, true)}
        actions={editable ? (
          <>
            <Button variant="secondary" onClick={() => navigate(`/rides/${ride.id}/edit`)}>Edit ride</Button>
            <Button variant="danger" busy={busyId === 'ride'} onClick={() => void cancelRide()}>Cancel ride</Button>
          </>
        ) : undefined}
      />
      {message && <div className="mb-6"><Notice tone={message.tone}>{message.text}</Notice></div>}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        <div className="space-y-6 min-w-0">
          <section aria-labelledby="pending-title">
            <h2 id="pending-title" className="t-h2 mb-3">Requests {pending.length > 0 && <span className="num t-dim">{pending.length}</span>}</h2>
            {pending.length === 0 ? (
              <EmptyState icon={<Inbox size={22} />} title="No requests waiting">{editable ? 'New requests will appear here and you will get a notification.' : undefined}</EmptyState>
            ) : (
              <ul className="panel divided">
                {pending.map((booking) => {
                  const tooMany = booking.seats > ride.seatsAvailable;
                  return (
                    <li key={booking.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <Avatar name={booking.passenger.fullName} />
                        <div className="min-w-0">
                          <div className="font-bold">{booking.passenger.fullName} <span className="t-muted font-semibold">wants {plural(booking.seats, 'seat')}</span></div>
                          {booking.message && <p className="t-small mt-1">“{booking.message}”</p>}
                          <div className="t-small t-dim mt-1">Requested {timeAgo(booking.createdAt)}{tooMany ? `, only ${ride.seatsAvailable} left` : ''}</div>
                        </div>
                      </div>
                      {editable && (
                        <div className="flex gap-2 shrink-0">
                          <Button size="sm" variant="secondary" busy={busyId === booking.id} onClick={() => void act(booking, 'reject')}>Decline</Button>
                          <Button size="sm" busy={busyId === booking.id} disabled={tooMany} onClick={() => void act(booking, 'accept')}>Accept</Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="passengers-title">
            <h2 id="passengers-title" className="t-h2 mb-3">Confirmed passengers</h2>
            {accepted.length === 0 ? (
              <p className="t-muted">Nobody confirmed yet.</p>
            ) : (
              <ul className="panel divided">
                {accepted.map((booking) => (
                  <li key={booking.id} className="p-4 sm:p-5 flex items-center gap-3">
                    <Avatar name={booking.passenger.fullName} />
                    <div className="flex-1 min-w-0">
                      <div className="font-bold">{booking.passenger.fullName}</div>
                      <div className="t-small t-muted">{plural(booking.seats, 'seat')}, {formatPrice(ride.pricePerSeat * booking.seats)}</div>
                    </div>
                    {booking.passenger.phone ? (
                      <a href={`tel:${booking.passenger.phone}`} className="btn btn-secondary btn-sm"><Phone size={14} aria-hidden /> <span className="hidden sm:inline">{booking.passenger.phone}</span></a>
                    ) : <span className="t-small t-dim">No phone</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {other.length > 0 && (
            <section aria-labelledby="history-title">
              <h2 id="history-title" className="t-h3 mb-3">Earlier requests</h2>
              <ul className="panel divided">
                {other.map((booking) => (
                  <li key={booking.id} className="px-5 py-3 flex items-center justify-between gap-3 t-small">
                    <span className="font-semibold">{booking.passenger.fullName}, {plural(booking.seats, 'seat')}</span>
                    <BookingBadge status={booking.status} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="panel p-5 lg:sticky lg:top-6">
          {ride.status === 'cancelled' && <div className="mb-4"><span className="badge badge-red">Cancelled</span></div>}
          {ride.status === 'active' && ride.isPast && <div className="mb-4"><span className="badge badge-grey">Departed</span></div>}
          <RideItinerary ride={ride} showDetail />
          <dl className="grid grid-cols-2 gap-y-3 mt-6 pt-5 border-t t-small" style={{ borderColor: 'var(--border-soft)' }}>
            <dt className="t-muted">Seats free</dt><dd className="num font-bold text-right">{ride.seatsAvailable} of {ride.seatsTotal}</dd>
            <dt className="t-muted">Price per seat</dt><dd className="num font-bold text-right">{formatPrice(ride.pricePerSeat)}</dd>
            <dt className="t-muted">Vehicle</dt><dd className="font-bold text-right">{ride.vehicleModel}</dd>
          </dl>
          <LinkButton to={`/rides/${ride.id}`} variant="ghost" size="sm" className="w-full mt-5">See what passengers see</LinkButton>
        </aside>
      </div>
    </div>
  );
}
