import type { ReactNode } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-[22px] border p-6 ${className}`}
      style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
    >
      {children}
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] mb-4" style={{ color: 'var(--text-dim)' }}>
      {children}
    </div>
  );
}

export function StatTile({
  label,
  value,
  accent = 'var(--text)',
  sub,
}: {
  label: string;
  value: string | number;
  accent?: string;
  sub?: string;
}) {
  return (
    <div className="rounded-2xl border px-4 py-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
      <div className="text-[11.5px]" style={{ color: 'var(--text-dim)' }}>{label}</div>
      <div className="font-mono-data text-[24px] font-bold mt-1" style={{ color: accent }}>{value}</div>
      {sub && <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-dim)' }}>{sub}</div>}
    </div>
  );
}

export function ScoreDial({ score, size = 56, color = 'var(--spark)' }: { score: number; size?: number; color?: string }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.min(100, Math.max(0, score)) / 100) * c;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--border)" strokeWidth={4} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={4}
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center font-mono-data text-[13px] font-semibold">
        {score}
      </div>
    </div>
  );
}

export function Pill({ children, color = 'var(--text-muted)', bg = 'var(--bg-raised)' }: { children: ReactNode; color?: string; bg?: string }) {
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono-data"
      style={{ color, background: bg }}
    >
      {children}
    </span>
  );
}
