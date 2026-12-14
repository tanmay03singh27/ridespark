import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { CarFront, UserRound } from 'lucide-react';
import { fieldErrors, loginSchema, registerSchema } from '../../shared/schemas';
import type { Role } from '../../shared/types';
import { useAuth } from '../auth/AuthContext';
import { Button, Notice, TextField } from '../components/ui';
import { ApiError } from '../lib/api';

function AuthFrame({ title, intro, children, footer }: { title: string; intro: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="page" style={{ maxWidth: 480 }}>
      <div className="panel p-6 sm:p-8 mt-4 sm:mt-10">
        <h1 className="t-h1">{title}</h1>
        <p className="t-muted mt-2">{intro}</p>
        <div className="mt-7">{children}</div>
      </div>
      <p className="text-center t-small t-muted mt-5">{footer}</p>
    </div>
  );
}

export function LoginPage() {
  const { user, login } = useAuth();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/dashboard';
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Signing in swaps the whole page layout (visitor -> app shell), which remounts
  // this page. So the redirect after a successful sign-in happens here, in one
  // place, rather than in submit().
  if (user) return <Navigate to={from} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = loginSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      await login(form); // the redirect above takes over once `user` is set
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not sign in');
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Sign in" intro="Welcome back. Pick up where you left off." footer={<>New to RideSpark? <Link to="/register" className="font-bold underline">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {formError && <Notice>{formError}</Notice>}
        <TextField label="Email" type="email" autoComplete="email" value={form.email} error={errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <TextField label="Password" type="password" autoComplete="current-password" value={form.password} error={errors.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <Button type="submit" busy={busy} className="w-full mt-2">Sign in</Button>
      </form>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const { user, register } = useAuth();
  const [form, setForm] = useState({ fullName: '', email: '', password: '', phone: '', role: 'passenger' as Role });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // New drivers go straight to offering a ride, new passengers to finding one.
  if (user) return <Navigate to={user.role === 'driver' ? '/rides/new' : '/rides'} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = registerSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      await register(form); // the redirect above takes over once `user` is set
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      else setFormError(err instanceof ApiError ? err.message : 'Could not create your account');
      setBusy(false);
    }
  }

  const roles: { value: Role; title: string; body: string; icon: typeof CarFront }[] = [
    { value: 'passenger', title: 'I need rides', body: 'Find rides and request seats', icon: UserRound },
    { value: 'driver', title: 'I drive', body: 'Offer empty seats on your trips', icon: CarFront },
  ];

  return (
    <AuthFrame title="Create your account" intro="Share the trips you already make." footer={<>Already have an account? <Link to="/login" className="font-bold underline">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {formError && <Notice>{formError}</Notice>}
        <fieldset>
          <legend className="field-label">How will you use RideSpark?</legend>
          <div className="grid grid-cols-2 gap-3">
            {roles.map((role) => {
              const selected = form.role === role.value;
              return (
                <label key={role.value} className="cursor-pointer rounded-[14px] border p-4 transition-colors" style={{ borderColor: selected ? 'var(--growth)' : 'var(--border)', background: selected ? 'var(--growth-soft)' : 'var(--surface)' }}>
                  <input type="radio" name="role" value={role.value} checked={selected} onChange={() => setForm({ ...form, role: role.value })} className="sr-only" />
                  <role.icon size={20} color={selected ? 'var(--growth)' : 'var(--text-muted)'} aria-hidden />
                  <div className="font-bold mt-2">{role.title}</div>
                  <div className="t-small t-muted">{role.body}</div>
                </label>
              );
            })}
          </div>
          <p className="field-hint">You can switch later in your profile.</p>
        </fieldset>
        <TextField label="Full name" autoComplete="name" value={form.fullName} error={errors.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
        <TextField label="Email" type="email" autoComplete="email" value={form.email} error={errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <TextField label="Phone (optional)" type="tel" autoComplete="tel" value={form.phone} error={errors.phone} hint="Shared only with people you ride with, once a booking is confirmed." onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <TextField label="Password" type="password" autoComplete="new-password" value={form.password} error={errors.password} hint="At least 8 characters, with a letter and a number." onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <Button type="submit" busy={busy} className="w-full mt-2">Create account</Button>
      </form>
    </AuthFrame>
  );
}
