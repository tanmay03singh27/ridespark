import { Phone } from 'lucide-react';
import { useState } from 'react';
import type { RideRequest } from '../../shared/types';
import { api, errorMessage } from '../lib/api';
import { plural } from '../lib/format';
import { useApi } from '../lib/useApi';
import { Async, Button, FormError, StatusBadge } from './ui';

/** The driver's list of requests for one ride, with accept and decline. */
export function RideRequests({ rideId, open, onChange }: { rideId: string; open: boolean; onChange: () => void }) {
  const requests = useApi<RideRequest[]>(`/rides/${rideId}/bookings`);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(id: string, action: 'accept' | 'reject') {
    setBusyId(id);
    setError(null);
    try {
      await api.post(`/bookings/${id}/${action}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      // Reload after a failure too: it usually means the list on screen is out of date.
      setBusyId(null);
      requests.reload();
      onChange();
    }
  }

  return (
    <div>
      <FormError message={error} />
      <Async state={requests}>
        {(list) =>
          list.length === 0 ? (
            <p className="muted text-[14px] py-3">No requests yet. You will get a notification when someone asks for a seat.</p>
          ) : (
            <ul>
              {list.map((r) => (
                <li key={r.id} className="border-t py-4 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border)' }}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-bold">{r.passenger.name}</span>
                      <span className="muted text-[13.5px]">{plural(r.seats, 'seat')}</span>
                      <StatusBadge status={r.status} forDriver />
                    </div>
                    {r.message && <p className="text-[14px] mt-1 [overflow-wrap:anywhere]">“{r.message}”</p>}
                    {r.passenger.phone && (
                      <a href={`tel:${r.passenger.phone.replace(/[^+\d]/g, '')}`} className="link focus-ring text-[14px] inline-flex items-center gap-1.5 mt-1">
                        <Phone size={14} aria-hidden /> {r.passenger.phone}
                      </a>
                    )}
                  </div>
                  {r.status === 'pending' && open && (
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        disabled={busyId !== null}
                        aria-label={`Decline ${r.passenger.name}`}
                        onClick={() => void answer(r.id, 'reject')}
                      >
                        Decline
                      </Button>
                      <Button
                        busy={busyId === r.id}
                        disabled={busyId !== null}
                        aria-label={`Accept ${r.passenger.name}`}
                        onClick={() => void answer(r.id, 'accept')}
                      >
                        Accept
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Async>
    </div>
  );
}
