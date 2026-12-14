import { useState, type FormEvent } from 'react';
import { fieldErrors, passwordChangeSchema, profileUpdateSchema } from '../../shared/schemas';
import type { Role, User } from '../../shared/types';
import { useAuth } from '../auth/AuthContext';
import { Button, Notice, PageHeader, SelectField, TextAreaField, TextField } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { formatDate } from '../lib/format';

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({
    fullName: user?.fullName ?? '',
    phone: user?.phone ?? '',
    bio: user?.bio ?? '',
    role: (user?.role ?? 'passenger') as Role,
    vehicleModel: user?.vehicleModel ?? '',
    vehicleColor: user?.vehicleColor ?? '',
    vehiclePlate: user?.vehiclePlate ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!user) return null;
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function save(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    const parsed = profileUpdateSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const res = await api<{ user: User }>('/users/me', { method: 'PATCH', body: form });
      setUser(res.user);
      setMessage({ tone: 'success', text: user && res.user.role !== user.role ? `Saved. You now have a ${res.user.role} account.` : 'Profile saved.' });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      setMessage({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not save your profile' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page page-narrow">
      <PageHeader title="Profile" description={`${user.email}. Member since ${formatDate(user.createdAt)}.`} />
      <form onSubmit={save} className="panel p-5 sm:p-7 space-y-5" noValidate>
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <TextField label="Full name" value={form.fullName} error={errors.fullName} onChange={(e) => set('fullName', e.target.value)} />
          <TextField label="Phone" type="tel" value={form.phone} error={errors.phone} hint="Shown only to people you have a confirmed ride with" onChange={(e) => set('phone', e.target.value)} />
        </div>
        <TextAreaField label="About you (optional)" maxLength={280} value={form.bio} error={errors.bio} onChange={(e) => set('bio', e.target.value)} placeholder="e.g. Commute to Whitefield on weekdays, leave around 8:30" />
        <SelectField label="Account type" value={form.role} error={errors.role} onChange={(e) => set('role', e.target.value)}
          hint="Drivers offer rides; passengers book seats. You can switch when you have no upcoming rides or bookings.">
          <option value="passenger">Passenger</option>
          <option value="driver">Driver</option>
        </SelectField>
        {form.role === 'driver' && (
          <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <legend className="t-h3 mb-3">Default vehicle</legend>
            <TextField label="Make and model" value={form.vehicleModel} error={errors.vehicleModel} onChange={(e) => set('vehicleModel', e.target.value)} />
            <TextField label="Colour" value={form.vehicleColor} error={errors.vehicleColor} onChange={(e) => set('vehicleColor', e.target.value)} />
            <TextField label="Number plate" value={form.vehiclePlate} error={errors.vehiclePlate} onChange={(e) => set('vehiclePlate', e.target.value)} />
          </fieldset>
        )}
        <Button type="submit" busy={busy}>Save profile</Button>
      </form>
      <PasswordForm />
    </div>
  );
}

function PasswordForm() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    const parsed = passwordChangeSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await api('/users/me/password', { body: form });
      setForm({ currentPassword: '', newPassword: '' });
      setMessage({ tone: 'success', text: 'Password changed. Other devices have been signed out.' });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      else setMessage({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not change password' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel p-5 sm:p-7 space-y-4 mt-6" noValidate>
      <h2 className="t-h3">Change password</h2>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <TextField label="Current password" type="password" autoComplete="current-password" value={form.currentPassword} error={errors.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} />
        <TextField label="New password" type="password" autoComplete="new-password" value={form.newPassword} error={errors.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} />
      </div>
      <Button type="submit" variant="secondary" busy={busy}>Change password</Button>
    </form>
  );
}
