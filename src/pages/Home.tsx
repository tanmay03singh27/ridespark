import { CheckCircle2, Search, Send } from 'lucide-react';
import { useEffect } from 'react';
import { ButtonLink } from '../components/ui';
import { useSession } from '../lib/session';

const STEPS = [
  { icon: Search, title: 'Search', body: 'Look for trips that start and end near you. No account needed.' },
  { icon: Send, title: 'Request', body: 'Ask the driver for the seats you need. Nothing is held until they say yes.' },
  { icon: CheckCircle2, title: 'Ride', body: 'Once confirmed, you both see how to reach each other.' },
];

export function Home() {
  const { user } = useSession();
  useEffect(() => {
    document.title = 'RideSpark | Share the trip you are already making';
  }, []);
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-12 sm:py-20">
      <h1 className="page-title">Share the trip you are already making.</h1>
      <p className="page-copy mt-5">
        Drivers post the seats they have free. Passengers going the same way ask for one.

      </p>
      <div className="flex flex-wrap gap-3 mt-8">
        <ButtonLink to="/rides">Find a ride</ButtonLink>
        <ButtonLink variant="secondary" to={user ? (user.role === 'driver' ? '/rides/new' : '/profile') : '/signup?role=driver'}>
          Offer a ride
        </ButtonLink>
      </div>
      <h2 className="section-heading mt-16 sm:mt-24 mb-5">How it works</h2>
      <ol className="grid sm:grid-cols-3 gap-4">
        {STEPS.map(({ icon: Icon, title, body }) => (
          <li key={title} className="panel p-6">
            <Icon size={22} color="var(--spark)" aria-hidden />
            <h3 className="text-[17px] font-extrabold mt-4">{title}</h3>
            <p className="muted text-[14px] leading-relaxed mt-1.5">{body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
