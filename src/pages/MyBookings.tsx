import type { MyBooking } from '../../shared/types';
import { ContactCard } from '../components/ContactCard';
import { RideCard } from '../components/RideCard';
import { Async, ButtonLink, ConfirmButton, EmptyState, Page, StatusBadge } from '../components/ui';
import { api } from '../lib/api';
import { isUpcoming, plural } from '../lib/format';
import { useApi } from '../lib/useApi';

export function MyBookings() {
  const bookings = useApi<MyBooking[]>('/bookings/mine');
  return (
    <Page title="My bookings" intro="Seats you have asked for, newest first." actions={<ButtonLink to="/rides">Find a ride</ButtonLink>}>
      <Async state={bookings}>
        {(list) =>
          list.length ? (
            <ul className="space-y-4">
              {list.map((booking) => (
                <li key={booking.id}>
                  <BookingCard heading="h2" booking={booking} reload={bookings.reload} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No bookings yet" action={<ButtonLink to="/rides">Find a ride</ButtonLink>}>
              When you request a seat, you can follow it here.
            </EmptyState>
          )
        }
      </Async>
    </Page>
  );
}

export function BookingCard({ booking, heading, reload }: { booking: MyBooking; heading?: 'h2' | 'h3'; reload: () => void }) {
  const active = booking.status === 'pending' || booking.status === 'accepted';
  const upcoming = isUpcoming(booking.ride);
  const badge = (
    <span className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">
      {plural(booking.seats, 'seat')} requested
      {booking.status === 'pending' && !upcoming ? <span className="badge badge-neutral">Not answered in time</span> : <StatusBadge status={booking.status} />}
    </span>
  );
  return (
    <RideCard heading={heading} ride={booking.ride} badge={badge}>
      <div className="space-y-4">
        {booking.driverContact && <ContactCard contact={booking.driverContact} />}
        {active && upcoming && (
          <ConfirmButton
            label="Cancel booking"
            title="Cancel your booking?"
            body={booking.status === 'accepted' ? 'Your seats go back to the driver.' : 'Your request will be withdrawn.'}
            confirmLabel="Cancel booking"
            onConfirm={async () => {
              await api.post(`/bookings/${booking.id}/cancel`);
              reload();
            }}
          />
        )}
      </div>
    </RideCard>
  );
}
