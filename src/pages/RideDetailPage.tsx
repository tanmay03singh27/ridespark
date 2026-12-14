import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { ArrowLeft, Car, Phone } from 'lucide-react';
import type { Booking, Ride } from '../../shared/types';
import { useAuth } from '../auth/AuthContext';
import { RideItinerary } from '../components/RideItinerary';
import { Avatar, BookingBadge, Button, ErrorState, LinkButton, Notice, SelectField, SkeletonRows, TextAreaField } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { formatDate, formatDay, formatDistance, formatDuration, formatPrice, plural } from '../lib/format';
import { useApi } from '../lib/useApi';

const RouteMap = lazy(() => import('../components/RouteMap'));

export function RideDetailPage() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi<{ ride: Ride }>(`/rides/${id}`);

  if (loading) return <div className="page"><SkeletonRows rows={2} height={220} /></div>;
  if (error) return <div className="page page-narrow"><ErrorState message={error.status === 404 ? 'This ride does not exist.' : error.message} onRetry={error.status === 404 ? undefined : reload} /></div>;
  if (!data) return null;
  const ride = data.ride;
  const distance = formatDistance(ride.distanceM);
  const duration = formatDuration(ride.durationS);

  return (
    <div className="page">
      <Link to="/rides" className="inline-flex items-center gap-1.5 t-small font-semibold t-muted hover:text-[var(--text)] mb-5">
        <ArrowLeft size={15} aria-hidden /> All rides
      </Link>

      {/* One column on phones (summary, booking, map, details); two columns from lg up. */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
          <section className="panel p-5 sm:p-7 min-w-0 lg:col-start-1">
            <div className="flex flex-wrap items-center gap-3 mb-5">
              <h1 className="t-h1">{formatDay(ride.departureAt, true)}</h1>
              {ride.status === 'cancelled' && <span className="badge badge-red">Cancelled</span>}
              {ride.status === 'active' && ride.isPast && <span className="badge badge-grey">Departed</span>}
            </div>
            <RideItinerary ride={ride} size="lg" showDetail />
            <p className="t-small t-muted mt-5">
              {distance ? `${distance} by road, about ${duration}. Arrival time is an estimate.` : 'Road distance unavailable for this ride.'}
            </p>
          </section>

        <aside className="lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 lg:row-span-3">
          <BookingPanel ride={ride} onChange={reload} />
        </aside>

          <section className="panel p-2 min-w-0 lg:col-start-1">
            <Suspense fallback={<div className="skeleton" style={{ height: 320 }} />}>
              <RouteMap origin={ride.origin} destination={ride.destination} route={ride.routeCoordinates} />
            </Suspense>
          </section>

          <section className="panel divided min-w-0 lg:col-start-1">
            <div className="p-5 sm:p-6 flex items-center gap-4">
              <Avatar name={ride.driver.fullName} size={44} />
              <div className="min-w-0 flex-1">
                <div className="font-bold">{ride.driver.fullName}</div>
                <div className="t-small t-muted">Member since {formatDate(ride.driver.memberSince)}, {plural(ride.driver.ridesOffered, 'ride')} offered</div>
              </div>
              {ride.driver.phone && (
                <a href={`tel:${ride.driver.phone}`} className="btn btn-secondary btn-sm"><Phone size={14} aria-hidden /> {ride.driver.phone}</a>
              )}
            </div>
            <div className="p-5 sm:p-6 flex items-start gap-4">
              <Car size={20} className="mt-0.5 shrink-0" color="var(--text-muted)" aria-hidden />
              <div>
                <div className="font-bold">{[ride.vehicleColor, ride.vehicleModel].filter(Boolean).join(' ')}</div>
                <div className="t-small t-muted">
                  {ride.vehiclePlate ? `Number plate ${ride.vehiclePlate}` : 'The number plate is shared once your booking is confirmed.'}
                </div>
              </div>
            </div>
            {ride.notes && (
              <div className="p-5 sm:p-6">
                <h2 className="t-small font-bold t-muted mb-1">Notes from the driver</h2>
                <p className="whitespace-pre-line">{ride.notes}</p>
              </div>
            )}
          </section>
      </div>
    </div>
  );
}

function BookingPanel({ ride, onChange }: { ride: Ride; onChange: () => void }) {
  const { user } = useAuth();
  const location = useLocation();
  const [seats, setSeats] = useState('1');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const isOwner = user?.id === ride.driver.id;
  const booking = ride.myBooking;
  const live = booking && (booking.status === 'pending' || booking.status === 'accepted');
  const bookable = ride.status === 'active' && !ride.isPast;

  async function request(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api<{ booking: Booking }>(`/rides/${ride.id}/bookings`, { body: { seats: Number(seats), message: message || null } });
      setDone('Request sent. The driver will confirm or decline it, and you will get a notification either way.');
      setMessage('');
      onChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the request');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!booking || !window.confirm(booking.status === 'accepted' ? 'Cancel your confirmed seat? The driver will be notified.' : 'Withdraw your request?')) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/bookings/${booking.id}/cancel`, { method: 'POST' });
      setDone(booking.status === 'accepted' ? 'Booking cancelled. Your seat has been released.' : 'Request withdrawn.');
      onChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <span className="num text-[30px] font-extrabold tracking-[-0.03em]">{formatPrice(ride.pricePerSeat)}</span>
          <span className="t-muted t-small ml-1.5">per seat</span>
        </div>
        <span className="t-small font-bold" style={{ color: ride.seatsAvailable ? 'var(--growth)' : 'var(--danger)' }}>
          {ride.seatsAvailable ? `${ride.seatsAvailable} of ${ride.seatsTotal} seats free` : 'Full'}
        </span>
      </div>

      <div className="mt-5 space-y-4">
        {error && <Notice>{error}</Notice>}
        {done && <Notice tone="success">{done}</Notice>}

        {isOwner ? (
          <>
            <p className="t-muted t-small">This is your ride.{ride.bookingCounts ? ` ${plural(ride.bookingCounts.pending, 'request')} waiting, ${plural(ride.bookingCounts.accepted, 'seat')} confirmed.` : ''}</p>
            <LinkButton to={`/driver/rides/${ride.id}`} className="w-full">Manage ride and requests</LinkButton>
          </>
        ) : !bookable ? (
          <Notice tone="info">{ride.status === 'cancelled' ? 'The driver cancelled this ride.' : 'This ride has already left.'}</Notice>
        ) : !user ? (
          <LinkButton to="/login" className="w-full">Sign in to request a seat</LinkButton>
        ) : user.role === 'driver' ? (
          <Notice tone="info">Driver accounts can’t book seats. Switch to a passenger account in your <Link to="/profile" className="underline">profile</Link> to book.</Notice>
        ) : live && booking ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold">Your {plural(booking.seats, 'seat')}</span>
              <BookingBadge status={booking.status} />
            </div>
            <p className="t-small t-muted">
              {booking.status === 'pending' ? 'Waiting for the driver to respond. Seats are only held once the driver confirms.' : 'Your seat is confirmed. The driver’s phone and number plate are shown on this page.'}
            </p>
            <Button variant="danger" className="w-full" busy={busy} onClick={() => void cancel()}>
              {booking.status === 'pending' ? 'Withdraw request' : 'Cancel booking'}
            </Button>
          </>
        ) : booking?.status === 'rejected' ? (
          <Notice tone="info">The driver declined your request for this ride.</Notice>
        ) : ride.seatsAvailable === 0 ? (
          <Notice tone="info">This ride is full.</Notice>
        ) : (
          <form onSubmit={request} className="space-y-4">
            <SelectField label="Seats" value={seats} onChange={(e) => setSeats(e.target.value)}>
              {Array.from({ length: ride.seatsAvailable }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </SelectField>
            <TextAreaField label="Message to the driver (optional)" maxLength={300} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Where you’d like to be picked up, luggage, etc." />
            <div className="flex items-center justify-between t-small">
              <span className="t-muted">Total</span>
              <span className="num font-extrabold text-[16px]">{formatPrice(ride.pricePerSeat * Number(seats))}</span>
            </div>
            <Button type="submit" busy={busy} className="w-full">Request {plural(Number(seats), 'seat')}</Button>
            <p className="t-small t-dim">Payment is arranged directly with the driver.</p>
          </form>
        )}
        {location.state && (location.state as { created?: boolean }).created && isOwner && <Notice tone="success">Ride published. Passengers can now find it.</Notice>}
      </div>
    </div>
  );
}
