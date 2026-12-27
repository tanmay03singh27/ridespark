import { useMemo, useState } from 'react';
import type { Community } from '../types';
import { ArrowRight, Car, ChevronDown, Network, Search, UserCheck, Users } from 'lucide-react';
import { Card, ScoreDial, Pill } from '../components/Common';

export function CommunityRadar({ communities, selectedId, onSelect }: { communities: Community[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'score' | 'demand' | 'size'>('score');
  const filtered = useMemo(() => communities.filter((community) => community.name.toLowerCase().includes(query.toLowerCase())).sort((a, b) => sort === 'demand' ? b.potentialPassengers - a.potentialPassengers : sort === 'size' ? b.members - a.members : b.activationScore - a.activationScore), [communities, query, sort]);
  const selected = communities.find((community) => community.id === selectedId) ?? filtered[0];

  return (
    <main className="page-shell page-pad space-y-10">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div><div className="eyebrow">Community discovery</div><h2 className="page-title mt-4">Find the communities worth activating.</h2><p className="page-copy mt-5">Identify where FellaRide has the strongest potential to build an active ride network.</p></div>
        {selected && <button onClick={() => onSelect(selected.id)} className="focus-ring orange-button inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full text-[13px] font-extrabold shrink-0">View Community Intelligence <ArrowRight size={16} /></button>}
      </section>

      <section className="soft-section p-3 flex flex-col md:flex-row gap-3">
        <div className="flex items-center gap-3 px-4 py-2 flex-1"><Search size={17} color="var(--text-dim)" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search communities" className="bg-transparent outline-none text-[14px] w-full" /></div>
        <label className="flex items-center gap-3 px-4 py-2 rounded-xl" style={{ background: 'var(--surface)' }}><span className="text-[11px] font-extrabold uppercase tracking-[.12em]" style={{ color: 'var(--text-dim)' }}>Sort by</span><select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} className="bg-transparent outline-none text-[13px] font-bold"><option value="score">Activation potential</option><option value="demand">Passenger demand</option><option value="size">Community size</option></select><ChevronDown size={14} color="var(--text-dim)" /></label>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filtered.map((community, index) => {
          const isSelected = community.id === selectedId;
          const isTop = index === 0 && !query;
          return <button key={community.id} onClick={() => onSelect(community.id)} className="text-left focus-ring"><Card className={`lift h-full ${isTop ? 'ring-2' : ''}`}>
            <div className="flex items-start justify-between gap-4"><div><div className="flex items-center gap-2"><Pill color={isTop ? 'var(--spark)' : 'var(--text-dim)'} bg={isTop ? 'var(--spark-soft)' : 'var(--bg-raised)'}>{isTop ? 'TOP OPPORTUNITY' : `0${index + 1}`}</Pill>{isSelected && <Pill color="var(--growth)" bg="var(--growth-soft)">selected</Pill>}</div><h3 className="text-[20px] font-extrabold tracking-[-.04em] mt-4">{community.name}</h3><div className="text-[12px] mt-1" style={{ color: 'var(--text-dim)' }}>{community.region} corridor</div></div><ScoreDial score={community.activationScore} size={72} color={isTop ? 'var(--spark)' : 'var(--growth)'} /></div>
            <div className="grid grid-cols-2 gap-3 mt-7"><MiniStat icon={Car} label="Driver signals" value={community.potentialDrivers.toLocaleString()} /><MiniStat icon={UserCheck} label="Passenger demand" value={community.potentialPassengers.toLocaleString()} /><MiniStat icon={Network} label="Route opportunity" value={`${community.routeOverlap}%`} /><MiniStat icon={Users} label="Members" value={community.members.toLocaleString()} /></div>
            <div className="mt-6 pt-5 border-t" style={{ borderColor: 'var(--border-soft)' }}><div className="text-[11px] font-extrabold uppercase tracking-[.12em]" style={{ color: 'var(--growth)' }}>Recommendation</div><p className="text-[13px] leading-relaxed mt-2">{community.activationScore >= 85 ? 'Strong route overlap makes this community a strong candidate for early activation.' : 'Worth exploring once higher-potential communities have a launch plan.'}</p></div>
          </Card></button>;
        })}
      </section>
    </main>
  );
}

function MiniStat({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return <div className="flex items-center gap-2"><Icon size={15} color="var(--growth)" /><div><div className="text-[14px] font-bold font-mono-data">{value}</div><div className="text-[10px] mt-0.5" style={{ color: 'var(--text-dim)' }}>{label}</div></div></div>;
}