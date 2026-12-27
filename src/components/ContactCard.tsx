import type { DriverContact } from '../../shared/types';

export function ContactCard({ contact }: { contact: DriverContact }) {
  return (
    <dl className="rounded-2xl px-4 py-3 flex flex-wrap gap-x-8 gap-y-2 text-[14px]" style={{ background: 'var(--growth-soft)' }}>
      <div>
        <dt className="text-[12px] font-bold">Driver's phone</dt>
        <dd>
          <a className="link focus-ring" href={`tel:${contact.phone.replace(/[^+\d]/g, '')}`}>
            {contact.phone}
          </a>
        </dd>
      </div>
      <div>
        <dt className="text-[12px] font-bold">Number plate</dt>
        <dd className="font-mono-data font-bold">{contact.plate}</dd>
      </div>
    </dl>
  );
}
