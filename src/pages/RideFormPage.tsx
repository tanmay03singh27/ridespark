/**
 * Offer a ride (/rides/new) and edit a ride (/rides/:id/edit).
 * Validation uses the same zod schema as the API; the API re-checks everything.
 * When editing, only changed fields are sent, so passengers are only notified
 * about real changes.
 */
import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { fieldErrors, rideCreateSchema } from '../../shared/schemas';
import type { GeoRoute, PlaceDTO, Ride, User } from '../../shared/types';
import { useAuth } from '../auth/AuthContext';
import { LocationField } from '../components/LocationField';
import { Button, ErrorState, Notice, PageHeader, SelectField, SkeletonRows, TextAreaField, TextField } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { formatDistance, formatDuration, toLocalInput } from '../lib/format';
import { useApi } from '../lib/useApi';

const RouteMap = lazy(() => import('../components/RouteMap'));

interface FormState {
  origin: PlaceDTO | null;
  destination: PlaceDTO | null;
  departureAt: string; // datetime-local value
  seatsTotal: string;
  pricePerSeat: string;
  vehicleModel: string;
  vehicleColor: string;
  vehiclePlate: string;
  pickupNotes: string;
  notes: string;
}

function toPayload(form: FormState) {
  return {
    origin: form.origin,
    destination: form.destination,
    departureAt: form.departureAt ? new Date(form.departureAt).toISOString() : '',
    seatsTotal: Number(form.seatsTotal),
    pricePerSeat: form.pricePerSeat === '' ? NaN : Number(form.pricePerSeat),
    vehicleModel: form.vehicleModel,
    vehicleColor: form.vehicleColor || null,
    vehiclePlate: form.vehiclePlate || null,
    pickupNotes: form.pickupNotes || null,
    notes: form.notes || null,
  };
}

export function RideFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const existing = useApi<{ ride: Ride }>(editing ? `/rides/${id}` : null);

  if (editing && existing.loading) return <div className="page page-narrow"><SkeletonRows rows={3} /></div>;
  if (editing && existing.error) return <div className="page page-narrow"><ErrorState message={existing.error.message} /></div>;
  if (editing && existing.data) {
    const ride = existing.data.ride;
    if (ride.status === 'cancelled' || ride.isPast) {
      return <div className="page page-narrow"><ErrorState message={ride.status === 'cancelled' ? 'This ride was cancelled and can’t be edited.' : 'This ride has already left and can’t be edited.'} /></div>;
    }
    return <RideForm ride={ride} />;
  }
  return <RideForm />;
}

function RideForm({ ride }: { ride?: Ride }) {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const initial: FormState = ride
    ? {
        origin: ride.origin,
        destination: ride.destination,
        departureAt: toLocalInput(ride.departureAt),
        seatsTotal: String(ride.seatsTotal),
        pricePerSeat: String(ride.pricePerSeat),
        vehicleModel: ride.vehicleModel,
        vehicleColor: ride.vehicleColor ?? '',
        vehiclePlate: ride.vehiclePlate ?? '',
        pickupNotes: ride.pickupNotes ?? '',
        notes: ride.notes ?? '',
      }
    : {
        origin: null,
        destination: null,
        departureAt: '',
        seatsTotal: '3',
        pricePerSeat: '',
        vehicleModel: user?.vehicleModel ?? '',
        vehicleColor: user?.vehicleColor ?? '',
        vehiclePlate: user?.vehiclePlate ?? '',
        pickupNotes: '',
        notes: '',
      };
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [minDeparture] = useState(() => toLocalInput(new Date(Date.now() + 5 * 60_000).toISOString()));
  const [rememberVehicle, setRememberVehicle] = useState(!user?.vehicleModel);
  // Road-route preview, stored with the endpoints it was computed for.
  const [routeResult, setRouteResult] = useState<{ key: string; ok: boolean; data: GeoRoute | null } | null>(null);
  const booked = ride ? ride.seatsTotal - ride.seatsAvailable : 0;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    // Editing a field clears its error; the rest stay until the next submit.
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  // Route preview whenever both ends are known.
  const { origin, destination } = form;
  const routeKey = origin && destination ? `${origin.lat},${origin.lng};${destination.lat},${destination.lng}` : null;
  useEffect(() => {
    if (!origin || !destination || !routeKey) return;
    const controller = new AbortController();
    api<{ route: GeoRoute | null }>('/geo/route', {
      query: { fromLat: origin.lat, fromLng: origin.lng, toLat: destination.lat, toLng: destination.lng },
      signal: controller.signal,
    })
      .then((res) => setRouteResult({ key: routeKey, ok: Boolean(res.route), data: res.route }))
      .catch((err) => { if ((err as Error).name !== 'AbortError') setRouteResult({ key: routeKey, ok: false, data: null }); });
    return () => controller.abort();
  }, [origin, destination, routeKey]);
  const route = !routeKey
    ? { status: 'idle' as const, data: null }
    : routeResult?.key !== routeKey
      ? { status: 'loading' as const, data: null }
      : { status: routeResult.ok ? ('ok' as const) : ('failed' as const), data: routeResult.data };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const payload = toPayload(form);
    const parsed = rideCreateSchema.safeParse(payload);
    const nextErrors = parsed.success ? {} : fieldErrors(parsed.error);
    if (!form.origin) nextErrors.origin = 'Choose where the ride starts';
    if (!form.destination) nextErrors.destination = 'Choose the destination';
    if (payload.departureAt && new Date(payload.departureAt).getTime() <= Date.now()) nextErrors.departureAt = 'Departure must be in the future';
    if (ride && Number(form.seatsTotal) < booked) nextErrors.seatsTotal = `${booked} seats are already booked`;
    // Collapse nested keys like "origin.label" onto their field.
    for (const key of Object.keys(nextErrors)) {
      const root = key.split('.')[0];
      if (root !== key && !nextErrors[root]) nextErrors[root] = nextErrors[key];
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setBusy(true);
    try {
      let saved: Ride;
      if (ride) {
        const before = toPayload(initial) as Record<string, unknown>;
        const changes = Object.fromEntries(
          Object.entries(payload).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key])),
        );
        if (!Object.keys(changes).length) {
          navigate(`/driver/rides/${ride.id}`);
          return;
        }
        saved = (await api<{ ride: Ride }>(`/rides/${ride.id}`, { method: 'PATCH', body: changes })).ride;
      } else {
        saved = (await api<{ ride: Ride }>('/rides', { body: payload })).ride;
        if (rememberVehicle) {
          const res = await api<{ user: User }>('/users/me', { method: 'PATCH', body: { vehicleModel: form.vehicleModel, vehicleColor: form.vehicleColor || null, vehiclePlate: form.vehiclePlate || null } });
          setUser(res.user);
        }
      }
      navigate(`/driver/rides/${saved.id}`, { state: { saved: ride ? 'updated' : 'created' } });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      setFormError(err instanceof ApiError ? err.message : 'Could not save the ride');
    } finally {
      setBusy(false);
    }
  }


  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <PageHeader
        title={ride ? 'Edit ride' : 'Offer a ride'}
        description={ride ? (booked ? 'Passengers with requests or bookings are notified if you change the time or places.' : undefined) : 'Post a trip you are already making. Passengers send requests, and you choose who to accept.'}
      />
      <form onSubmit={submit} noValidate className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        <div className="space-y-6 min-w-0">
          {formError && <Notice>{formError}</Notice>}
          <section className="panel p-5 sm:p-6 space-y-4">
            <h2 className="t-h3">Route</h2>
            <LocationField label="Starting point" value={form.origin} onChange={(place) => set('origin', place)} error={errors.origin} placeholder="Search a place, e.g. Koramangala, Bengaluru" />
            <LocationField label="Destination" value={form.destination} onChange={(place) => set('destination', place)} error={errors.destination} placeholder="Search a place, e.g. Whitefield, Bengaluru" />
            <TextField label="Pickup details (optional)" value={form.pickupNotes} error={errors.pickupNotes} maxLength={200} placeholder="e.g. Outside the metro station, exit B" onChange={(e) => set('pickupNotes', e.target.value)} />
          </section>

          <section className="panel p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <h2 className="t-h3 sm:col-span-3">Time, seats and price</h2>
            <TextField label="Departure" type="datetime-local" min={minDeparture} value={form.departureAt} error={errors.departureAt} onChange={(e) => set('departureAt', e.target.value)} />
            <SelectField label="Seats offered" value={form.seatsTotal} error={errors.seatsTotal} hint={booked ? `${booked} already booked` : undefined} onChange={(e) => set('seatsTotal', e.target.value)}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n} disabled={n < booked}>{n}</option>)}
            </SelectField>
            <TextField label="Price per seat (₹)" type="number" inputMode="numeric" min={0} step={1} value={form.pricePerSeat} error={errors.pricePerSeat}
              disabled={booked > 0} hint={booked > 0 ? 'Locked after passengers are confirmed' : 'Enter 0 to offer it free'} onChange={(e) => set('pricePerSeat', e.target.value)} />
          </section>

          <section className="panel p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <h2 className="t-h3 sm:col-span-3">Vehicle</h2>
            <TextField label="Make and model" value={form.vehicleModel} error={errors.vehicleModel} placeholder="e.g. Maruti Swift" onChange={(e) => set('vehicleModel', e.target.value)} />
            <TextField label="Colour (optional)" value={form.vehicleColor} error={errors.vehicleColor} onChange={(e) => set('vehicleColor', e.target.value)} />
            <TextField label="Number plate (optional)" value={form.vehiclePlate} error={errors.vehiclePlate} hint="Only shown to confirmed passengers" onChange={(e) => set('vehiclePlate', e.target.value)} />
            {!ride && (
              <label className="sm:col-span-3 inline-flex items-center gap-2 t-small font-semibold cursor-pointer">
                <input type="checkbox" checked={rememberVehicle} onChange={(e) => setRememberVehicle(e.target.checked)} className="w-4 h-4 accent-[var(--growth)]" />
                Save this vehicle to my profile for next time
              </label>
            )}
          </section>

          <section className="panel p-5 sm:p-6">
            <TextAreaField label="Notes for passengers (optional)" maxLength={500} value={form.notes} error={errors.notes} placeholder="Luggage space, music, stops on the way…" onChange={(e) => set('notes', e.target.value)} />
          </section>
        </div>

        <aside className="lg:sticky lg:top-6 space-y-4">
          <div className="panel p-2">
            {form.origin || form.destination ? (
              <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>
                <RouteMap origin={form.origin} destination={form.destination} route={route.data?.coordinates ?? null} height={260} />
              </Suspense>
            ) : (
              <div className="grid place-items-center text-center t-small t-muted px-6" style={{ height: 260 }}>Choose a start and destination to see the route.</div>
            )}
            <div className="px-3 py-3 t-small" aria-live="polite">
              {route.status === 'loading' && <span className="t-muted">Calculating road route…</span>}
              {route.status === 'ok' && route.data && (
                <span><strong className="num">{formatDistance(route.data.distanceM)}</strong> by road, about <strong className="num">{formatDuration(route.data.durationS)}</strong></span>
              )}
              {route.status === 'failed' && <span className="t-muted">Road route unavailable right now. You can still publish; the distance will show as unknown.</span>}
            </div>
          </div>
          <Button type="submit" busy={busy} className="w-full">{ride ? 'Save changes' : 'Publish ride'}</Button>
          {ride && <Button type="button" variant="ghost" className="w-full" onClick={() => navigate(`/driver/rides/${ride.id}`)}>Discard changes</Button>}
        </aside>
      </form>
    </div>
  );
}
