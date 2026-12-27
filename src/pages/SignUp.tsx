import { useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { registerSchema } from '../../shared/schemas';
import type { Me } from '../../shared/types';
import { ProfileFields, type ProfileValues } from '../components/ProfileFields';
import { Button, Field, FormError, Page } from '../components/ui';
import { api } from '../lib/api';
import { useSubmit } from '../lib/form';
import { useSession } from '../lib/session';

export function SignUp() {
  const { user, setUser } = useSession();
  const { state } = useLocation();
  const [params] = useSearchParams();
  const [profile, setProfile] = useState<ProfileValues>({
    name: '',
    phone: '',
    role: params.get('role') === 'driver' ? 'driver' : 'passenger',
    vehicle: '',
    plate: '',
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, errors, formError, submit } = useSubmit();

  if (user) {
    const from = (state as { from?: string } | null)?.from;
    return <Navigate to={from ?? (user.role === 'driver' ? '/rides/new' : '/rides')} replace />;
  }

  return (
    <Page title="Create your account" narrow>
      <form
        noValidate
        className="panel p-6 sm:p-8 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          // Vehicle details typed before switching back to passenger are not sent.
          const vehicle = profile.role === 'driver' ? {} : { vehicle: '', plate: '' };
          void submit(registerSchema, { ...profile, ...vehicle, email, password }, async (data) =>
            setUser(await api.post<Me>('/auth/register', data)),
          );
        }}
      >
        <Field label="Email" type="email" autoComplete="email" value={email} error={errors.email} onChange={(e) => setEmail(e.target.value)} />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          value={password}
          error={errors.password}
          hint="At least 10 characters."
          onChange={(e) => setPassword(e.target.value)}
        />
        <ProfileFields values={profile} errors={errors} onChange={(change) => setProfile({ ...profile, ...change })} />
        <FormError message={formError} />
        <Button type="submit" busy={busy} className="w-full">
          Create account
        </Button>
        <p className="muted text-[14px] text-center">
          Already have an account?{' '}
          <Link to="/signin" state={state} className="link focus-ring">
            Sign in
          </Link>
        </p>
      </form>
    </Page>
  );
}
