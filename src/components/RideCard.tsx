import { ArrowRight, Clock, Route, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { RideSummary } from '../../shared/types';
import { formatDateTime, formatDistance, formatPrice, plural, shortPlace } from '../lib/format';

export function RideFacts({ ride }: { ride: RideSummary }) {
  return (
    <ul className="muted flex flex-wrap gap-x-5 gap-y-1.5 text-[13.5px] font-semibold">
      <li className="flex items-center gap-1.5">
        <Clock size={15} aria-hidden /> {formatDateTime(ride.departureTime)}
      </li>
      <li className="flex items-center gap-1.5">
        <Users size={15} aria-hidden /> {plural(ride.seatsAvailable, 'seat')} left of {ride.seatsTotal}
      </li>
      <li className="flex items-center gap-1.5">
        <Route size={15} aria-hidden /> {formatDistance(ride)}
      </li>
    </ul>
  );
}

export function RideCard({
  ride,
  heading: Heading = 'h3',
  badge,
  children,
}: {
  ride: RideSummary;
  /** Use h2 where no section heading sits between the card and the page title. */
  heading?: 'h2' | 'h3';
  badge?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className="panel p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <Heading className="text-[18px] font-extrabold tracking-[-.02em] leading-snug min-w-0">
          <Link to={`/rides/${ride.id}`} className="focus-ring rounded hover:underline [overflow-wrap:anywhere]">
            {shortPlace(ride.origin.label)}
            <ArrowRight size={16} className="inline mx-1.5" aria-label="to" />
            {shortPlace(ride.destination.label)}
          </Link>
        </Heading>
        <div className="text-right shrink-0">
          <div className="font-mono-data text-[18px] font-bold">{formatPrice(ride.price)}</div>
          {ride.price > 0 && <div className="muted text-[12px]">per seat</div>}
        </div>
      </div>
      <p className="muted text-[13.5px] mt-1 mb-3">
        {ride.driver.name}
        {ride.driver.vehicle && `, ${ride.driver.vehicle}`}
      </p>
      <RideFacts ride={ride} />
      {badge && <div className="mt-3">{badge}</div>}
      {children && <div className="mt-4">{children}</div>}
    </article>
  );
}

/** Confirmed seats as a share of the seats offered. */
export function SeatMeter({ ride }: { ride: RideSummary }) {
  const confirmed = ride.seatsTotal - ride.seatsAvailable;
  return (
    <div>
      <div className="muted text-[12.5px] font-semibold mb-1.5">
        {confirmed} of {plural(ride.seatsTotal, 'seat')} confirmed
      </div>
      <div aria-hidden className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--border)' }}>
        <div className="h-full rounded-full" style={{ width: `${(confirmed / ride.seatsTotal) * 100}%`, background: 'var(--growth)' }} />
      </div>
    </div>
  );
}
