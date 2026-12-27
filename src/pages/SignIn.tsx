import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { loginSchema } from '../../shared/schemas';
import type { Me } from '../../shared/types';
import { Button, Field, FormError, Page } from '../components/ui';
import { api } from '../lib/api';
import { useSubmit } from '../lib/form';
import { useSession } from '../lib/session';

export function SignIn() {
  const { user, setUser } = useSession();
  const { state } = useLocation();
  const from = (state as { from?: string } | null)?.from;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, errors, formError, submit } = useSubmit();

  if (user) return <Navigate to={from ?? `/dashboard/${user.role}`} replace />;

  return (
    <Page title="Sign in" intro={from ? 'Please sign in to continue.' : undefined} narrow>
      <form
        noValidate
        className="panel p-6 sm:p-8 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(loginSchema, { email, password }, async (data) => setUser(await api.post<Me>('/auth/login', data)));
        }}
      >
        <Field label="Email" type="email" autoComplete="email" value={email} error={errors.email} onChange={(e) => setEmail(e.target.value)} />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          error={errors.password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <FormError message={formError} />
        <Button type="submit" busy={busy} className="w-full">
          Sign in
        </Button>
        <p className="muted text-[14px] text-center">
          New here?{' '}
          <Link to="/signup" state={state} className="link focus-ring">
            Create an account
          </Link>
        </p>
      </form>
    </Page>
  );
}
