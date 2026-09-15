import { ArrowRight, CarFront, CheckCircle2, Route, Sparkles, Target, Users } from 'lucide-react';
import type { Community, RouteCluster } from '../types';
import { ScoreDial, StatTile, Pill } from '../components/Common';

export function Dashboard({
  community,
  routes,
  onAnalyze,
  onViewSeeds,
}: {
  community: Community | null;
  routes: RouteCluster[];
  onAnalyze: () => void;
  onViewSeeds: () => void;
}) {
  if (!community) return <div className="page-pad page-copy">Select a community to begin analysis.</div>;

  const predictedRides = Math.max(4, Math.round(routes.reduce((sum, route) => sum + route.demandPassengers, 0) / 170));

  return (
    <main className="page-shell page-pad space-y-12">
      <section className="grid grid-cols-1 xl:grid-cols-[1.2fr_.8fr] gap-8 items-stretch">
        <div className="flex flex-col justify-center">
          <div className="eyebrow flex items-center gap-2"><Sparkles size={14} /> Community intelligence for FellaRide</div>
          <h2 className="page-title mt-5">Turn zero users into a thriving community.</h2>
          <p className="page-copy mt-6">RideSpark helps FellaRide identify where to launch, who to activate first, and how those first connections can grow into a self-sustaining ride network.</p>
          <div className="flex flex-wrap items-center gap-3 mt-8">
            <button onClick={onAnalyze} className="focus-ring orange-button inline-flex items-center gap-2 px-5 py-3.5 rounded-full text-[13px] font-extrabold">Analyze Community <ArrowRight size={16} /></button>
            <button onClick={onViewSeeds} className="focus-ring outline-button inline-flex items-center gap-2 px-5 py-3.5 rounded-full text-[13px] font-bold">View Recommended Seeds</button>
          </div>
        </div>

        <div className="soft-section p-7 md:p-9 relative overflow-hidden flex flex-col justify-between min-h-[320px]">
          <div className="absolute -right-20 -top-20 w-64 h-64 rounded-full" style={{ background: 'var(--growth-soft)' }} />
          <div className="relative flex items-center justify-between gap-4">
            <div><Pill color="var(--growth)" bg="var(--growth-soft)">CURRENT FOCUS</Pill><div className="text-[28px] font-extrabold tracking-[-0.05em] mt-4">{community.name}</div><div className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>{community.region} · synthetic community signal</div></div>
            <ScoreDial score={community.activationScore} size={108} color="var(--growth)" />
          </div>
          <div className="relative mt-8"><div className="text-[11px] font-extrabold uppercase tracking-[.14em]" style={{ color: 'var(--text-dim)' }}>Why this community</div><p className="text-[15px] leading-relaxed mt-3 max-w-md">High activation potential driven by strong passenger demand and route overlap.</p></div>
        </div>
      </section>

      <section>
        <div className="flex items-end justify-between gap-4 mb-5"><div><div className="eyebrow">The opportunity</div><h3 className="section-heading mt-2">A launch plan grounded in real signals.</h3></div><div className="hidden md:flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--growth)' }}><CheckCircle2 size={15} /> Synthetic data · prototype mode</div></div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          <StatTile label="Potential Drivers" value={community.potentialDrivers.toLocaleString()} accent="var(--growth)" />
          <StatTile label="Potential Passengers" value={community.potentialPassengers.toLocaleString()} accent="var(--line)" />
          <StatTile label="Recommended Seeds" value={5} accent="var(--spark)" />
          <StatTile label="Priority Routes" value={Math.min(3, routes.length)} accent="var(--warn)" />
          <StatTile label="Predicted First Rides" value={`${predictedRides}-${predictedRides + 2}`} accent="var(--growth)" />
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-[.8fr_1.2fr] gap-8">
        <div><div className="eyebrow">How RideSpark thinks</div><h3 className="section-heading mt-2">From signals to momentum.</h3><p className="page-copy mt-4 text-[14px]">Every recommendation answers one practical launch question, so the growth team can move from community discovery to first rides with confidence.</p></div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Signal icon={Target} title="Where to launch" value={community.name} />
          <Signal icon={Users} title="Who to activate" value="Drivers, connectors, adopters" />
          <Signal icon={Route} title="Which routes first" value={routes.slice(0, 2).map((route) => route.origin).join(' + ') || 'Synthetic clusters'} />
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t pt-8" style={{ borderColor: 'var(--border)' }}>
        <Posture icon={CarFront} title="Supply anchor" value={`${community.potentialDrivers} driver signals`} color="var(--growth)" />
        <Posture icon={Users} title="Demand pool" value={`${community.potentialPassengers} passenger signals`} color="var(--line)" />
        <Posture icon={Sparkles} title="Next move" value="Start with 5 strategic seeds" color="var(--spark)" />
      </section>
    </main>
  );
}

function Signal({ icon: Icon, title, value }: { icon: React.ElementType; title: string; value: string }) {
  return <div className="rounded-2xl border p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}><Icon size={20} color="var(--spark)" /><div className="text-[11px] font-extrabold uppercase tracking-[.12em] mt-5" style={{ color: 'var(--text-dim)' }}>{title}</div><div className="text-[14px] font-bold mt-2">{value}</div></div>;
}

function Posture({ icon: Icon, title, value, color }: { icon: React.ElementType; title: string; value: string; color: string }) {
  return <div className="flex items-start gap-3"><Icon size={20} color={color} /><div><div className="text-[11px] font-extrabold uppercase tracking-[.12em]" style={{ color: 'var(--text-dim)' }}>{title}</div><div className="text-[14px] font-bold mt-1">{value}</div></div></div>;
}