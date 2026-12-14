import type { Ride } from '../../shared/types';
import { arrivalIso, formatTime, restOfPlace, shortPlace } from '../lib/format';

/**
 * The timetable view of a ride: departure time, a route line from origin to
 * destination, and the estimated arrival when the road duration is known.
 */
export function RideItinerary({ ride, size = 'md', showDetail = false }: { ride: Ride; size?: 'md' | 'lg'; showDetail?: boolean }) {
  const arrival = arrivalIso(ride.departureAt, ride.durationS);
  const timeClass = size === 'lg' ? 'text-[22px]' : 'text-[17px]';
  const placeClass = size === 'lg' ? 'text-[18px]' : 'text-[15.5px]';
  return (
    <div className="itinerary">
      <div className={`time ${timeClass}`}>{formatTime(ride.departureAt)}</div>
      <div className="rail">
        <div className="stop origin" />
        <div className="line" />
      </div>
      <div className="min-w-0">
        <div className={`place ${placeClass} break-words`}>{shortPlace(ride.origin.label)}</div>
        {showDetail && <div className="t-small t-dim truncate">{restOfPlace(ride.origin.label)}</div>}
        {showDetail && ride.pickupNotes && <div className="t-small t-muted mt-1">Pickup: {ride.pickupNotes}</div>}
      </div>

      <div className="gap" />
      <div className="rail"><div className="line" style={{ top: 0 }} /></div>
      <div className="gap" />

      {/* Arrival is only shown when the routing service gave us a driving time. */}
      <div className={`time ${timeClass}`}>{arrival ? formatTime(arrival) : ''}</div>
      <div className="rail"><div className="stop" /></div>
      <div className="min-w-0">
        <div className={`place ${placeClass} break-words`}>{shortPlace(ride.destination.label)}</div>
        {showDetail && <div className="t-small t-dim truncate">{restOfPlace(ride.destination.label)}</div>}
      </div>
    </div>
  );
}
