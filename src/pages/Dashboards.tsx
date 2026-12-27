import { NavLink } from 'react-router';
import type { DriverDashboard as DriverData, PassengerDashboard as PassengerData } from '../../shared/types';
import { RideCard, SeatMeter } from '../components/RideCard';
import { Async, ButtonLink, EmptyState, Page } from '../components/ui';
import { StatTile } from '../lab/components/Common';
import { formatMoney, plural } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';
import { BookingCard } from './MyBookings';

/** Drivers can book seats too, so they get both views. */
function Tabs() {
  const { user } = useSession();
  if (user?.role !== 'driver') return null;
  const tab = ({ isActive }: { isActive: boolean }) =>
    `focus-ring rounded-full px-4 py-2.5 text-[14px] font-bold ${isActive ? 'badge-good' : 'muted hover:underline'}`;
  return (
    <nav aria-label="Dashboards" className="flex gap-1">
      <NavLink to="/dashboard/driver" className={tab}>
        As driver
      </NavLink>
      <NavLink to="/dashboard/passenger" className={tab}>
        As passenger
      </NavLink>
    </nav>
  );
}

const TILES = 'grid grid-cols-2 lg:grid-cols-4 gap-3 mb-10';

export function DriverDashboard() {
  const dashboard = useApi<DriverData>('/dashboards/driver');
  return (
    <Page title="Driver dashboard" actions={<Tabs />}>
      <Async state={dashboard}>
        {(d) => (
          <>
            <div className={TILES}>
              <StatTile label="Upcoming rides" value={d.upcomingRides} accent="var(--growth)" />
              <StatTile label="Seats confirmed" value={`${d.seatsConfirmed} of ${d.seatsOffered}`} sub="on upcoming rides" />
              <StatTile label="Requests waiting" value={d.pendingRequests} accent="var(--warn-text)" />
              <StatTile label="Agreed with passengers" value={formatMoney(d.agreedTotal)} sub="all confirmed seats, past and upcoming" />
            </div>
            <h2 className="section-heading mb-4">Next rides</h2>
            {d.nextRides.length ? (
              <ul className="space-y-4">
                {d.nextRides.map((ride) => (
                  <li key={ride.id}>
                    <RideCard
                      ride={ride}
                      badge={ride.pendingRequests > 0 && <span className="badge badge-warn">{plural(ride.pendingRequests, 'request')} waiting</span>}
                    >
                      <SeatMeter ride={ride} />
                    </RideCard>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nothing coming up" action={<ButtonLink to="/rides/new">Offer a ride</ButtonLink>}>
                Your upcoming rides will appear here.
              </EmptyState>
            )}
          </>
        )}
      </Async>
    </Page>
  );
}

export function PassengerDashboard() {
  const dashboard = useApi<PassengerData>('/dashboards/passenger');
  return (
    <Page title="Passenger dashboard" actions={<Tabs />}>
      <Async state={dashboard}>
        {(d) => (
          <>
            <div className={TILES}>
              <StatTile label="Confirmed trips ahead" value={d.upcomingTrips} accent="var(--growth)" />
              <StatTile label="Requests waiting" value={d.pendingRequests} accent="var(--warn-text)" />
              <StatTile
                label="Trips completed"
                value={d.completedTrips}
                sub={
                  d.completedTrips > 0
                    ? `${d.distanceKm.toFixed(1)} km shared${d.tripsWithUnknownDistance ? `, ${d.tripsWithUnknownDistance} of unknown distance` : ''}`
                    : undefined
                }
              />
              <StatTile label="Agreed with drivers" value={formatMoney(d.agreedTotal)} sub="all confirmed seats, past and upcoming" />
            </div>
            <h2 className="section-heading mb-4">Next trips</h2>
            {d.nextTrips.length ? (
              <ul className="space-y-4">
                {d.nextTrips.map((booking) => (
                  <li key={booking.id}>
                    <BookingCard booking={booking} reload={dashboard.reload} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No confirmed trips ahead" action={<ButtonLink to="/rides">Find a ride</ButtonLink>}>
                Trips appear here as soon as a driver confirms you.
              </EmptyState>
            )}
          </>
        )}
      </Async>
    </Page>
  );
}
