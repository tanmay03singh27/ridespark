import { useState } from 'react';
import { Ticket } from 'lucide-react';
import type { Booking } from '../../shared/types';
import { RideCard } from '../components/RideCard';
import { BookingBadge, Button, EmptyState, ErrorState, LinkButton, Notice, PageHeader, SkeletonRows, Tabs } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { formatPrice, plural } from '../lib/format';
import { useApi } from '../lib/useApi';

type Scope = 'upcoming' | 'past' | 'cancelled';

export function BookingFooter({ booking, onCancelled }: { booking: Booking; onCancelled?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ride = booking.ride!;
  const canCancel = (booking.status === 'pending' || booking.status === 'accepted') && !ride.isPast && ride.status === 'active';

  async function cancel() {
    if (!window.confirm(booking.status === 'accepted' ? 'Cancel your confirmed seat? The driver will be notified.' : 'Withdraw this request?')) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/bookings/${booking.id}/cancel`, { method: 'POST' });
      onCancelled?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full flex flex-wrap items-center gap-3">
      <BookingBadge status={booking.status} isPast={ride.isPast} />
      <span className="t-small t-muted flex-1">{plural(booking.seats, 'seat')}, {formatPrice(ride.pricePerSeat * booking.seats)} total</span>
      {canCancel && (
        <Button size="sm" variant="ghost" busy={busy} onClick={() => void cancel()}>{booking.status === 'pending' ? 'Withdraw' : 'Cancel booking'}</Button>
      )}
      {error && <div className="w-full"><Notice>{error}</Notice></div>}
    </div>
  );
}

export function BookingsPage() {
  const [scope, setScope] = useState<Scope>('upcoming');
  const { data, error, loading, reload } = useApi<{ items: Booking[] }>(`/bookings/mine?scope=${scope}`);
  return (
    <div className="page">
      <PageHeader title="My bookings" description="Seats you have requested. A seat is only held once the driver confirms it." actions={<LinkButton to="/rides">Find a ride</LinkButton>} />
      <Tabs value={scope} onChange={setScope} options={[{ value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Previous' }, { value: 'cancelled', label: 'Cancelled' }]} />
      <div className="mt-6">
        {loading ? <SkeletonRows rows={3} height={150} /> : error ? <ErrorState message={error.message} onRetry={reload} /> : !data?.items.length ? (
          <EmptyState icon={<Ticket size={22} />} title={scope === 'upcoming' ? 'No upcoming trips' : scope === 'past' ? 'No previous trips' : 'No cancelled bookings'}
            action={scope === 'upcoming' ? <LinkButton to="/rides">Find a ride</LinkButton> : undefined}>
            {scope === 'upcoming' ? 'Search for a ride and request a seat; it will show up here.' : undefined}
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {data.items.map((booking) => booking.ride && (
              <RideCard key={booking.id} ride={booking.ride} footer={<BookingFooter booking={booking} onCancelled={reload} />} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
