import { AlertTriangle, Loader2 } from 'lucide-react';
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { BookingStatus } from '../../shared/types';
import { errorMessage } from '../lib/api';

const VARIANTS = {
  primary: 'green-button',
  secondary: 'outline-button',
  danger: 'danger-button',
} as const;
type Variant = keyof typeof VARIANTS;

const buttonClass = (variant: Variant) =>
  `focus-ring ${VARIANTS[variant]} inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-11 rounded-full button-text disabled:opacity-60 disabled:cursor-not-allowed`;

export function Button({
  variant = 'primary',
  busy = false,
  children,
  className = '',
  ...props
}: ComponentProps<'button'> & { variant?: Variant; busy?: boolean }) {
  return (
    <button type="button" {...props} disabled={props.disabled || busy} className={`${buttonClass(variant)} ${className}`}>
      {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = 'primary',
  className = '',
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link {...props} className={`${buttonClass(variant)} ${className}`} />;
}

type FieldProps = {
  label: string;
  error?: string;
  hint?: ReactNode;
};

/** Label, control, hint and error, wired together for screen readers. */
function FieldFrame({
  id,
  label,
  error,
  hint,
  children,
}: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-bold mb-1.5">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="muted text-[12.5px] mt-1.5">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="error-text text-[13px] font-semibold mt-1.5">
          {error}
        </p>
      )}
    </div>
  );
}

const describedBy = (id: string, { error, hint }: Partial<FieldProps>) =>
  [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;

export function Field({ label, error, hint, ...props }: FieldProps & ComponentProps<'input'>) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} error={error} hint={hint}>
      <input
        {...props}
        id={id}
        className="input focus-ring"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { error, hint })}
      />
    </FieldFrame>
  );
}

export function TextArea({ label, error, hint, ...props }: FieldProps & ComponentProps<'textarea'>) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} error={error} hint={hint}>
      <textarea
        rows={3}
        {...props}
        id={id}
        className="input focus-ring"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { error, hint })}
      />
    </FieldFrame>
  );
}

export function Select({ label, error, hint, ...props }: FieldProps & ComponentProps<'select'>) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} error={error} hint={hint}>
      <select
        {...props}
        id={id}
        className="input focus-ring"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { error, hint })}
      />
    </FieldFrame>
  );
}

export function FormError({ message }: { message: string | null }) {
  return (
    <div role="alert">
      {message && (
        <p className="error-box flex items-start gap-2 rounded-xl px-4 py-3 text-[14px] font-semibold">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" aria-hidden />
          {message}
        </p>
      )}
    </div>
  );
}

export function Page({
  title,
  intro,
  actions,
  children,
  narrow = false,
}: {
  title: string;
  intro?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  narrow?: boolean;
}) {
  useEffect(() => {
    document.title = `${title} | RideSpark`;
  }, [title]);
  return (
    <div className={`mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 ${narrow ? 'max-w-xl' : 'max-w-5xl'}`}>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-[28px] sm:text-[36px] font-extrabold tracking-[-.04em] leading-tight">{title}</h1>
          {intro && <p className="muted text-[15px] leading-relaxed mt-2 max-w-2xl">{intro}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

/** The lab's StatTile with darker labels: small grey text there is below the readable contrast level. */
export function Stat({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <div className="rounded-2xl border px-4 py-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
      <div className="muted text-[12.5px] font-semibold">{label}</div>
      <div className="font-mono-data text-[24px] font-bold mt-1" style={{ color }}>
        {value}
      </div>
      {sub && <div className="muted text-[12px] mt-0.5">{sub}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="muted flex items-center justify-center gap-3 py-16 text-[14px] font-semibold">
      <Loader2 size={20} className="animate-spin" aria-hidden />
      {label}…
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="panel text-center py-12 px-6">
      <AlertTriangle size={26} color="var(--danger-text)" className="mx-auto" aria-hidden />
      <p className="text-[16px] font-bold mt-3">{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry} className="mt-5">
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="panel text-center py-12 px-6">
      <p className="text-[18px] font-extrabold tracking-[-.02em]">{title}</p>
      {children && <p className="muted text-[14px] leading-relaxed mt-2 max-w-md mx-auto">{children}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/** Shows a request in one of its three states: loading, failed, or loaded. */
export function Async<T>({
  state,
  children,
}: {
  state: { data?: T; error?: unknown; loading: boolean; reload: () => void };
  children: (data: T) => ReactNode;
}) {
  if (state.error) return <ErrorState error={state.error} onRetry={state.reload} />;
  if (state.loading || state.data === undefined) return <Loading />;
  return children(state.data);
}

const STATUS: Record<BookingStatus, { label: string; className: string }> = {
  pending: { label: 'Waiting for driver', className: 'badge-warn' },
  accepted: { label: 'Confirmed', className: 'badge-good' },
  rejected: { label: 'Declined', className: 'badge-neutral' },
  cancelled: { label: 'Cancelled', className: 'badge-neutral' },
};

export function StatusBadge({ status, forDriver = false }: { status: BookingStatus; forDriver?: boolean }) {
  const label = forDriver && status === 'pending' ? 'Waiting for you' : STATUS[status].label;
  return <span className={`badge ${STATUS[status].className}`}>{label}</span>;
}

/** A button that asks first. The native dialog handles focus trapping and the Escape key. */
export function ConfirmButton({
  label,
  title,
  body,
  confirmLabel,
  onConfirm,
}: {
  label: string;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      dialog.current?.close();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => dialog.current?.showModal()}>
        {label}
      </Button>
      <dialog ref={dialog} aria-labelledby={titleId} className="dialog" onClose={() => setError(null)}>
        <h2 id={titleId} className="text-[20px] font-extrabold tracking-[-.02em]">
          {title}
        </h2>
        <p className="muted text-[14px] leading-relaxed mt-2 mb-5">{body}</p>
        <FormError message={error} />
        <div className="flex flex-wrap justify-end gap-2 mt-5">
          <Button variant="secondary" onClick={() => dialog.current?.close()}>
            Keep it
          </Button>
          <Button variant="danger" busy={busy} onClick={() => void confirm()}>
            {confirmLabel}
          </Button>
        </div>
      </dialog>
    </>
  );
}
