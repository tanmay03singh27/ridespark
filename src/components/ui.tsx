/** Small, reusable UI primitives. Styling comes from the token classes in index.css. */
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link } from 'react-router';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import type { BookingStatus } from '../../shared/types';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'primary',
  size,
  busy,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm'; busy?: boolean }) {
  return (
    <button {...rest} disabled={rest.disabled || busy} aria-busy={busy || undefined} className={`btn btn-${variant} ${size ? 'btn-sm' : ''} ${className}`}>
      {busy && <Loader2 size={15} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function LinkButton({ to, variant = 'primary', size, children, className = '' }: { to: string; variant?: Variant; size?: 'sm'; children: ReactNode; className?: string }) {
  return (
    <Link to={to} className={`btn btn-${variant} ${size ? 'btn-sm' : ''} ${className}`}>
      {children}
    </Link>
  );
}

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode;
}

/** Label + control + hint/error, wired up for screen readers. */
export function Field({ label, error, hint, className = '', children }: FieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error ? <div id={`${id}-error`} className="field-error">{error}</div> : hint ? <div id={`${id}-hint`} className="field-hint">{hint}</div> : null}
    </div>
  );
}

export function TextField({ label, error, hint, className, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  return <Field label={label} error={error} hint={hint} className={className}>{(a11y) => <input {...input} {...a11y} className="input" />}</Field>;
}

export function SelectField({ label, error, hint, className, children, ...select }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; hint?: string }) {
  return (
    <Field label={label} error={error} hint={hint} className={className}>
      {(a11y) => <select {...select} {...a11y} className="input">{children}</select>}
    </Field>
  );
}

export function TextAreaField({ label, error, hint, className, ...area }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string; hint?: string }) {
  return <Field label={label} error={error} hint={hint} className={className}>{(a11y) => <textarea {...area} {...a11y} className="input" />}</Field>;
}

export function Notice({ tone = 'error', children }: { tone?: 'error' | 'success' | 'info'; children: ReactNode }) {
  const styles = {
    error: { background: 'var(--danger-soft)', color: 'var(--danger)' },
    success: { background: 'var(--growth-soft)', color: 'var(--growth)' },
    info: { background: 'var(--bg-raised)', color: 'var(--text-muted)' },
  }[tone];
  const Icon = tone === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className="flex items-start gap-2.5 rounded-xl px-4 py-3 text-[14px] font-semibold" style={styles}>
      <Icon size={17} className="mt-0.5 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

const STATUS: Record<BookingStatus | 'expired' | 'completed', { label: string; tone: string }> = {
  pending: { label: 'Awaiting driver', tone: 'badge-amber' },
  accepted: { label: 'Confirmed', tone: 'badge-green' },
  rejected: { label: 'Declined', tone: 'badge-red' },
  cancelled: { label: 'Cancelled', tone: 'badge-grey' },
  ride_cancelled: { label: 'Ride cancelled', tone: 'badge-red' },
  expired: { label: 'Not answered', tone: 'badge-grey' },
  completed: { label: 'Completed', tone: 'badge-green' },
};

/** Booking status as the passenger experiences it (a past pending request reads as "not answered"). */
export function BookingBadge({ status, isPast = false }: { status: BookingStatus; isPast?: boolean }) {
  const key = isPast && status === 'pending' ? 'expired' : isPast && status === 'accepted' ? 'completed' : status;
  const { label, tone } = STATUS[key];
  return <span className={`badge badge-dot ${tone}`}>{label}</span>;
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
      <div className="min-w-0">
        <h1 className="t-h1">{title}</h1>
        {description && <p className="t-muted mt-2 max-w-[62ch]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, children, action, compact }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={`panel px-6 text-center ${compact ? 'py-7' : 'py-12'}`}>
      {icon && <div className="mx-auto mb-4 grid place-items-center w-12 h-12 rounded-full" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>{icon}</div>}
      <h2 className="t-h3">{title}</h2>
      {children && <p className="t-muted t-small mt-1.5 max-w-[46ch] mx-auto">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="panel px-6 py-10 text-center">
      <AlertCircle className="mx-auto" color="var(--danger)" aria-hidden />
      <p className="mt-3 font-semibold">{message}</p>
      {onRetry && <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function SkeletonRows({ rows = 3, height = 88 }: { rows?: number; height?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ height }} />)}
    </div>
  );
}

export function Stat({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="t-small t-muted font-semibold">{label}</div>
      <div className="num text-[28px] font-extrabold tracking-[-0.03em] leading-tight mt-1">{value}</div>
      {detail && <div className="t-small t-dim mt-0.5">{detail}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: { value: T; label: string; count?: number }[] }) {
  return (
    <div role="tablist" className="flex gap-1 p-1 rounded-full w-fit max-w-full overflow-x-auto" style={{ background: 'var(--bg-raised)' }}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className="px-4 py-1.5 rounded-full text-[13.5px] font-bold whitespace-nowrap"
            style={{ background: active ? 'var(--surface)' : 'transparent', color: active ? 'var(--text)' : 'var(--text-muted)', boxShadow: active ? '0 1px 2px rgba(24,49,42,.12)' : 'none' }}
          >
            {option.label}
            {option.count !== undefined && <span className="num ml-1.5 t-dim">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initialsText = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
  return (
    <div aria-hidden className="grid place-items-center rounded-full font-extrabold shrink-0" style={{ width: size, height: size, fontSize: size * 0.38, background: 'var(--growth-soft)', color: 'var(--growth)' }}>
      {initialsText}
    </div>
  );
}
