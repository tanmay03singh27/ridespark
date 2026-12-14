import { Link } from 'react-router';
import type { ReactNode } from 'react';
import type { Ride } from '../../shared/types';
import { formatDay, formatDistance, formatDuration, formatPrice, plural } from '../lib/format';
import { RideItinerary } from './RideItinerary';
import { Avatar } from './ui';

type SearchRide = Ride & { match?: { pickupKm: number | null; dropoffKm: number | null } };

/** One ride in a list: timetable on the left, price and seats on the right. */
export function RideCard({ ride, footer, showDay = true, to }: { ride: SearchRide; footer?: ReactNode; showDay?: boolean; to?: string }) {
  const distance = formatDistance(ride.distanceM);
  const duration = formatDuration(ride.durationS);
  const full = ride.seatsAvailable === 0;
  return (
    <article className="panel overflow-hidden">
      <Link to={to ?? `/rides/${ride.id}`} className="block px-5 py-4 hover:bg-[var(--surface-hover)] transition-colors">
        {showDay && <div className="t-small font-bold t-muted mb-3">{formatDay(ride.departureAt)}</div>}
        <div className="flex gap-4 justify-between">
          <div className="min-w-0 flex-1"><RideItinerary ride={ride} /></div>
          <div className="text-right shrink-0">
            <div className="num text-[20px] font-extrabold tracking-[-0.02em]">{formatPrice(ride.pricePerSeat)}</div>
            <div className="t-small t-dim">per seat</div>
            <div className="t-small font-bold mt-2" style={{ color: full ? 'var(--danger)' : 'var(--growth)' }}>
              {full ? 'Full' : `${plural(ride.seatsAvailable, 'seat')} left`}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4 t-small t-muted">
          <span className="inline-flex items-center gap-2 font-semibold text-[var(--text)]">
            <Avatar name={ride.driver.fullName} size={24} />
            {ride.driver.fullName}
          </span>
          <span>{ride.vehicleModel}</span>
          {distance && <span>{distance}{duration ? `, about ${duration}` : ''}</span>}
          {ride.match?.pickupKm !== undefined && ride.match.pickupKm !== null && (
            <span>Starts {ride.match.pickupKm < 1 ? 'under 1 km' : `${ride.match.pickupKm} km`} from your start</span>
          )}
        </div>
      </Link>
      {footer && <div className="px-5 py-3 border-t flex flex-wrap items-center gap-3" style={{ borderColor: 'var(--border-soft)' }}>{footer}</div>}
    </article>
  );
}
