import {
  LayoutDashboard, Radar, BarChart3, Users, Waypoints, Activity, ClipboardList, Plug, TrendingUp, Zap,
} from 'lucide-react';

export type PageKey =
  | 'dashboard'
  | 'radar'
  | 'analysis'
  | 'seed'
  | 'graph'
  | 'simulator'
  | 'plan'
  | 'growth'
  | 'integration';

const NAV_ITEMS: { key: PageKey; label: string; icon: React.ElementType }[] = [
  { key: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { key: 'radar', label: 'Communities', icon: Radar },
  { key: 'analysis', label: 'Community Intelligence', icon: BarChart3 },
  { key: 'seed', label: 'People', icon: Users },
  { key: 'graph', label: 'Network', icon: Waypoints },
  { key: 'simulator', label: 'Simulation', icon: Activity },
  { key: 'plan', label: 'Activation', icon: ClipboardList },
  { key: 'growth', label: 'Growth', icon: TrendingUp },
  { key: 'integration', label: 'Integration', icon: Plug },
];

export function Sidebar({ active, onNavigate }: { active: PageKey; onNavigate: (p: PageKey) => void }) {
  return (
    <aside className="flex w-64 shrink-0 flex-col h-full border-r" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
      <div className="px-6 pt-7 pb-8">
        <div className="flex items-center gap-3">
          <div className="grid place-items-center w-10 h-10 shrink-0 rounded-2xl" style={{ background: 'var(--spark-soft)' }}>
            <Zap size={26} color="var(--spark)" strokeWidth={2.6} />
          </div>
          <div>
            <div className="text-[22px] font-extrabold tracking-[-0.06em] leading-none">RideSpark</div>
            <div className="text-[11px] mt-1.5 font-semibold" style={{ color: 'var(--text-dim)' }}>for FellaRide</div>
          </div>
        </div>
      </div>

      <nav className="flex-1 px-4 py-2 space-y-1">
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
          const isActive = active === key;
          return (
            <button
              key={key}
              onClick={() => onNavigate(key)}
              className="focus-ring w-full flex items-center gap-3 px-3 py-3 rounded-xl text-[13px] font-semibold text-left transition-colors"
              style={{
                background: isActive ? 'var(--growth-soft)' : 'transparent',
                color: isActive ? 'var(--text)' : 'var(--text-muted)',
                borderLeft: isActive ? '3px solid var(--growth)' : '3px solid transparent',
              }}
            >
              <Icon size={16} strokeWidth={2} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-6 py-5 text-[11px] leading-relaxed" style={{ color: 'var(--text-dim)', borderTop: '1px solid var(--border-soft)' }}>
        Intelligence layer only — no rides, chat, or payments live here.
      </div>
    </aside>
  );
}
