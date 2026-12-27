import type { MyRide } from '../../shared/types';
import { RideCard, SeatMeter } from '../components/RideCard';
import { RideRequests } from '../components/RideRequests';
import { Async, ButtonLink, EmptyState, Page } from '../components/ui';
import { isUpcoming, plural } from '../lib/format';
import { useApi } from '../lib/useApi';

export function MyRides() {
  const rides = useApi<MyRide[]>('/rides/mine');
  return (
    <Page title="My rides" intro="Trips you have offered, and the people asking to join." actions={<ButtonLink to="/rides/new">Offer a ride</ButtonLink>}>
      <Async state={rides}>
        {(list) => {
          if (!list.length) {
            return (
              <EmptyState title="No rides yet" action={<ButtonLink to="/rides/new">Offer your first ride</ButtonLink>}>
                Post a trip you are already making and passengers can ask to join.
              </EmptyState>
            );
          }
          const upcoming = list.filter(isUpcoming);
          const past = list.filter((r) => !isUpcoming(r));
          return (
            <div className="space-y-10">
              <Section title="Upcoming" rides={upcoming} reload={rides.reload} />
              {past.length > 0 && <Section title="Past and cancelled" rides={past} reload={rides.reload} />}
            </div>
          );
        }}
      </Async>
    </Page>
  );
}

function Section({ title, rides, reload }: { title: string; rides: MyRide[]; reload: () => void }) {
  return (
    <section>
      <h2 className="section-heading mb-4">{title}</h2>
      {rides.length === 0 && <p className="muted text-[14px]">Nothing here right now.</p>}
      <ul className="space-y-4">
        {rides.map((ride) => (
          <li key={ride.id}>
            <RideCard ride={ride} badge={ride.status === 'cancelled' && <span className="badge badge-neutral">Cancelled</span>}>
              {ride.status === 'active' && <SeatMeter ride={ride} />}
              <details className="mt-4" open={ride.pendingRequests > 0 && isUpcoming(ride)}>
                <summary className="focus-ring cursor-pointer rounded py-2 text-[14.5px] font-bold">
                  Requests{ride.pendingRequests > 0 && ` (${plural(ride.pendingRequests, 'waiting', 'waiting')})`}
                </summary>
                <RideRequests rideId={ride.id} open={isUpcoming(ride)} onChange={reload} />
              </details>
            </RideCard>
          </li>
        ))}
      </ul>
    </section>
  );
}
