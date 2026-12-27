import { lazy, Suspense, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { bookingSchema } from '../../shared/schemas';
import type { RideDetails } from '../../shared/types';
import { ContactCard } from '../components/ContactCard';
import { RideFacts } from '../components/RideCard';
import { RideRequests } from '../components/RideRequests';
import { Async, Button, ButtonLink, ConfirmButton, FormError, Loading, Page, Select, StatusBadge, TextArea } from '../components/ui';
import { api } from '../lib/api';
import { useSubmit } from '../lib/form';
import { formatPrice, isUpcoming, plural, shortPlace } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

const RouteMap = lazy(() => import('../components/RouteMap'));

export function RideDetailsPage() {
  const { id } = useParams();
  const ride = useApi<RideDetails>(`/rides/${id}`);
  const title = ride.data ? `${shortPlace(ride.data.origin.label)} to ${shortPlace(ride.data.destination.label)}` : 'Ride details';
  return (
    <Page title={title}>
      <Async state={ride}>{(data) => <Details ride={data} reload={ride.reload} />}</Async>
    </Page>
  );
}

function Details({ ride, reload }: { ride: RideDetails; reload: () => void }) {
  const open = isUpcoming(ride);
  return (
    <div className="grid lg:grid-cols-[1.4fr_1fr] gap-6 items-start">
      <div className="space-y-6 min-w-0">
        {!open && (
          <p className="error-box rounded-xl px-4 py-3 text-[14px] font-semibold">
            {ride.status === 'cancelled' ? 'This ride was cancelled by the driver.' : 'This ride has already departed.'}
          </p>
        )}
        <Suspense fallback={<Loading label="Loading map" />}>
          <RouteMap origin={ride.origin} destination={ride.destination} />
        </Suspense>
        <section className="panel p-5 sm:p-6" aria-label="Trip">
          <dl className="space-y-3 text-[14.5px] mb-4 [overflow-wrap:anywhere]">
            <div>
              <dt className="muted text-[12.5px] font-bold">From</dt>
              <dd className="font-semibold">{ride.origin.label}</dd>
            </div>
            <div>
              <dt className="muted text-[12.5px] font-bold">To</dt>
              <dd className="font-semibold">{ride.destination.label}</dd>
            </div>
            <div>
              <dt className="muted text-[12.5px] font-bold">Driver</dt>
              <dd className="font-semibold">
                {ride.driver.name}
                {ride.driver.vehicle && `, ${ride.driver.vehicle}`}
              </dd>
            </div>
            {ride.notes && (
              <div>
                <dt className="muted text-[12.5px] font-bold">Notes</dt>
                <dd className="whitespace-pre-line">{ride.notes}</dd>
              </div>
            )}
          </dl>
          <RideFacts ride={ride} />
        </section>
      </div>
      <aside className="panel p-5 sm:p-6 min-w-0">
        <div className="flex items-baseline gap-2 mb-5">
          <span className="font-mono-data text-[28px] font-bold">{formatPrice(ride.price)}</span>
          {ride.price > 0 && <span className="muted text-[14px]">per seat, paid to the driver</span>}
        </div>
        {ride.isOwner ? <OwnerPanel ride={ride} open={open} reload={reload} /> : <PassengerPanel ride={ride} open={open} reload={reload} />}
      </aside>
    </div>
  );
}

function OwnerPanel({ ride, open, reload }: { ride: RideDetails; open: boolean; reload: () => void }) {
  return (
    <>
      {open && (
        <div className="flex flex-wrap gap-2 mb-6">
          <ButtonLink variant="secondary" to={`/rides/${ride.id}/edit`}>
            Edit ride
          </ButtonLink>
          <ConfirmButton
            label="Cancel ride"
            title="Cancel this ride?"
            body="Every pending and confirmed passenger will be told. You cannot undo this."
            confirmLabel="Cancel ride"
            onConfirm={async () => {
              await api.post(`/rides/${ride.id}/cancel`);
              reload();
            }}
          />
        </div>
      )}
      <h2 className="section-heading mb-2">Requests</h2>
      <RideRequests rideId={ride.id} open={open} onChange={reload} />
    </>
  );
}

function PassengerPanel({ ride, open, reload }: { ride: RideDetails; open: boolean; reload: () => void }) {
  const { user } = useSession();
  const { pathname } = useLocation();
  const booking = ride.myBooking;
  const active = booking?.status === 'pending' || booking?.status === 'accepted';

  return (
    <div className="space-y-5">
      {booking && (
        <div>
          <h2 className="section-heading mb-2">Your request</h2>
          <p className="flex flex-wrap items-center gap-2 text-[14.5px] font-semibold">
            {plural(booking.seats, 'seat')} <StatusBadge status={booking.status} />
          </p>
        </div>
      )}
      {ride.driverContact && <ContactCard contact={ride.driverContact} />}
      {booking && active && open && (
        <ConfirmButton
          label="Cancel my booking"
          title="Cancel your booking?"
          body={booking.status === 'accepted' ? 'Your seats go back to the driver.' : 'Your request will be withdrawn.'}
          confirmLabel="Cancel booking"
          onConfirm={async () => {
            await api.post(`/bookings/${booking.id}/cancel`);
            reload();
          }}
        />
      )}
      {open && !active && ride.seatsAvailable === 0 && <p className="text-[15px] font-bold">This ride is full.</p>}
      {open &&
        !active &&
        ride.seatsAvailable > 0 &&
        (user ? (
          <RequestForm ride={ride} onSent={reload} />
        ) : (
          <div>
            <p className="muted text-[14px] mb-4">Sign in to ask the driver for a seat.</p>
            <ButtonLink to="/signin" state={{ from: pathname }}>
              Sign in to request
            </ButtonLink>
          </div>
        ))}
    </div>
  );
}

function RequestForm({ ride, onSent }: { ride: RideDetails; onSent: () => void }) {
  const [seats, setSeats] = useState(1);
  const [message, setMessage] = useState('');
  const { busy, errors, formError, submit } = useSubmit();
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(bookingSchema, { seats, message }, async (data) => {
          await api.post(`/rides/${ride.id}/bookings`, data);
          onSent();
        });
      }}
    >
      <h2 className="section-heading">Request seats</h2>
      <Select label="Seats" value={seats} error={errors.seats} onChange={(e) => setSeats(Number(e.target.value))}>
        {Array.from({ length: ride.seatsAvailable }, (_, i) => (
          <option key={i + 1}>{i + 1}</option>
        ))}
      </Select>
      <TextArea
        label="Message to the driver (optional)"
        maxLength={300}
        value={message}
        error={errors.message}
        onChange={(e) => setMessage(e.target.value)}
      />
      {ride.price > 0 && (
        <p className="text-[14px] font-semibold">
          Total if confirmed: <span className="font-mono-data">{formatPrice(ride.price * seats)}</span>
        </p>
      )}
      <FormError message={formError} />
      <Button type="submit" busy={busy} className="w-full">
        Send request
      </Button>
      <p className="muted text-[12.5px]">Your seat is held only once the driver accepts.</p>
    </form>
  );
}
