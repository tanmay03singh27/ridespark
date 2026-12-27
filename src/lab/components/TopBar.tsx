import { ChevronDown, FlaskConical, CheckCircle2 } from 'lucide-react';
import type { Community } from '../types';
import { useState } from 'react';

export function TopBar({
  title,
  community,
  communities,
  onSelectCommunity,
}: {
  title: string;
  community: Community | null;
  communities: Community[];
  onSelectCommunity: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <header
      className="flex items-center justify-between px-6 md:px-10 py-4 border-b shrink-0"
      style={{ borderColor: 'var(--border)', background: 'rgba(255,255,255,.82)' }}
    >
      <div>
        <h1 className="text-[13px] font-extrabold uppercase tracking-[0.12em]" style={{ color: 'var(--text-dim)' }}>{title}</h1>
        {community && (
          <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--text-dim)' }}>
            Current community: <span className="font-semibold" style={{ color: 'var(--text)' }}>{community.name}</span>
          </p>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div
          className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-full text-[11px] font-semibold"
          style={{ background: 'var(--growth-soft)', color: 'var(--growth)' }}
        >
          <FlaskConical size={12} />
          Synthetic demo data
        </div>
        <div className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-full text-[11px] font-semibold" style={{ background: 'var(--growth-soft)', color: 'var(--growth)' }}><CheckCircle2 size={12} /> Online</div>

        <div className="relative">
          <button
            onClick={() => setOpen((o) => !o)}
            className="focus-ring flex items-center gap-2 px-3.5 py-2 rounded-full border text-[12px] font-bold"
            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
          >
            {community ? community.name : 'Select community'}
            <ChevronDown size={14} color="var(--text-dim)" />
          </button>
          {open && (
            <div
              className="absolute right-0 mt-1 w-64 max-h-72 overflow-y-auto rounded-md border z-20"
              style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
            >
              {communities.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    onSelectCommunity(c.id);
                    setOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 text-[13px] flex items-center justify-between hover:opacity-80"
                  style={{ color: c.id === community?.id ? 'var(--spark)' : 'var(--text)' }}
                >
                  <span>{c.name}</span>
                  <span className="font-mono-data text-[11px]" style={{ color: 'var(--text-dim)' }}>{c.activationScore}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
