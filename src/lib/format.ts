import type { RideSummary } from '../../shared/types';

const dateTime = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export const formatMoney = (amount: number) => rupees.format(amount);
export const formatPrice = (price: number) => (price === 0 ? 'Free' : formatMoney(price));

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Map results are full addresses. The first part is enough in lists. */
export const shortPlace = (label: string) => label.split(',')[0];

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
}

export function formatDistance(ride: Pick<RideSummary, 'distanceKm' | 'durationMin'>): string {
  if (ride.distanceKm === null) return 'Distance unknown';
  const time = ride.durationMin === null ? '' : `, about ${formatDuration(ride.durationMin)}`;
  return `${ride.distanceKm} km${time}`;
}

export const isUpcoming = (ride: Pick<RideSummary, 'status' | 'departureTime'>) =>
  ride.status === 'active' && Date.parse(ride.departureTime) > Date.now();

const pad = (n: number) => String(n).padStart(2, '0');

/** Value for <input type="date">, in the viewer's own time zone. */
export const toDateInput = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Value for <input type="datetime-local">, in the viewer's own time zone. */
export const toDateTimeInput = (date: Date) => `${toDateInput(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** Reads a datetime-local value as the viewer's own time. Blank or partial input gives ''. */
export function fromDateTimeInput(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
