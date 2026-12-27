import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { rideSchema } from '../../shared/schemas';
import type { Place, RideDetails } from '../../shared/types';
import { PlacePicker } from '../components/PlacePicker';
import { Async, Button, ButtonLink, EmptyState, Field, FormError, Page, TextArea } from '../components/ui';
import { api } from '../lib/api';
import { useSubmit } from '../lib/form';
import { fromDateTimeInput, isUpcoming, toDateTimeInput } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

export function OfferRide() {
  const { user } = useSession();
  return (
    <Page title="Offer a ride" intro="Post a trip you are making anyway. You approve every passenger yourself." narrow>
      {user?.role === 'driver' ? (
        <RideForm />
      ) : (
        <EmptyState title="Only drivers can offer rides" action={<ButtonLink to="/profile">Update your profile</ButtonLink>}>
          Add your vehicle and number plate to your profile to become a driver.
        </EmptyState>
      )}
    </Page>
  );
}

export function EditRide() {
  const { id } = useParams();
  const ride = useApi<RideDetails>(`/rides/${id}`);
  return (
    <Page title="Edit ride" narrow>
      <Async state={ride}>
        {(data) =>
          data.isOwner && isUpcoming(data) ? (
            <RideForm ride={data} />
          ) : (
            <EmptyState title="This ride cannot be edited" action={<ButtonLink to={`/rides/${data.id}`}>View the ride</ButtonLink>}>
              Only its driver can change a ride, and only before it departs.
            </EmptyState>
          )
        }
      </Async>
    </Page>
  );
}

function RideForm({ ride }: { ride?: RideDetails }) {
  const navigate = useNavigate();
  const { busy, errors, formError, submit } = useSubmit();
  const [origin, setOrigin] = useState<Place | null>(ride?.origin ?? null);
  const [destination, setDestination] = useState<Place | null>(ride?.destination ?? null);
  const [departure, setDeparture] = useState(ride ? toDateTimeInput(new Date(ride.departureTime)) : '');
  const [seats, setSeats] = useState(String(ride?.seatsTotal ?? 3));
  const [price, setPrice] = useState(ride ? String(ride.price) : '');
  const [notes, setNotes] = useState(ride?.notes ?? '');
  const confirmed = ride ? ride.seatsTotal - ride.seatsAvailable : 0;

  const number = (text: string) => (text.trim() === '' ? undefined : Number(text));

  return (
    <form
      noValidate
      className="panel p-6 sm:p-8 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const value = {
          origin: origin ?? undefined,
          destination: destination ?? undefined,
          departureTime: fromDateTimeInput(departure),
          seatsTotal: number(seats),
          price: number(price),
          notes,
        };
        void submit(rideSchema, value, async (data) => {
          const saved = ride ? await api.put<RideDetails>(`/rides/${ride.id}`, data) : await api.post<RideDetails>('/rides', data);
          await navigate(`/rides/${saved.id}`);
        });
      }}
    >
      <PlacePicker
        label="Start"
        value={origin}
        onChange={setOrigin}
        error={errors.origin}
        hint="Everyone can see this. Pick a nearby landmark rather than your home address."
      />
      <PlacePicker label="Destination" value={destination} onChange={setDestination} error={errors.destination} />
      {destination && errors.destination && <p className="error-text text-[13px] font-semibold">{errors.destination}</p>}
      <Field
        label="Departure"
        type="datetime-local"
        min={toDateTimeInput(new Date())}
        value={departure}
        error={errors.departureTime}
        onChange={(e) => setDeparture(e.target.value)}
      />
      <div className="grid sm:grid-cols-2 gap-5">
        <Field
          label="Seats offered"
          type="number"
          inputMode="numeric"
          min={Math.max(1, confirmed)}
          max={8}
          value={seats}
          error={errors.seatsTotal}
          hint={confirmed > 0 ? `${confirmed} already confirmed` : undefined}
          onChange={(e) => setSeats(e.target.value)}
        />
        <Field
          label="Price per seat (₹)"
          type="number"
          inputMode="numeric"
          min={0}
          max={10000}
          value={price}
          error={errors.price}
          disabled={ride?.priceLocked}
          hint={ride?.priceLocked ? 'Locked since the first confirmation' : 'Enter 0 for a free ride'}
          onChange={(e) => setPrice(e.target.value)}
        />
      </div>
      <TextArea
        label="Notes (optional)"
        maxLength={500}
        value={notes}
        error={errors.notes}
        placeholder="Pick-up point, luggage space, music"
        onChange={(e) => setNotes(e.target.value)}
      />
      <FormError message={formError} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy}>
          {ride ? 'Save changes' : 'Post ride'}
        </Button>
        {ride && (
          <ButtonLink variant="secondary" to={`/rides/${ride.id}`}>
            Back
          </ButtonLink>
        )}
      </div>
    </form>
  );
}
