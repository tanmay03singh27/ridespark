import { type ReactNode, useState } from 'react';
import { changePasswordSchema, profileSchema } from '../../shared/schemas';
import type { Me } from '../../shared/types';
import { ProfileFields, type ProfileValues } from '../components/ProfileFields';
import { Button, Field, FormError, Page } from '../components/ui';
import { api } from '../lib/api';
import { useSubmit } from '../lib/form';
import { useSession } from '../lib/session';

const Saved = ({ children }: { children: ReactNode }) => (
  <p role="status" className="text-[14px] font-bold" style={{ color: 'var(--growth)' }}>
    {children}
  </p>
);

export function Profile() {
  const { user } = useSession();
  return (
    <Page title="Profile" intro={user?.email} narrow>
      <div className="space-y-8">
        <DetailsForm user={user!} />
        <PasswordForm />
      </div>
    </Page>
  );
}

function DetailsForm({ user }: { user: Me }) {
  const { setUser } = useSession();
  const [values, setValues] = useState<ProfileValues>({
    name: user.name,
    phone: user.phone,
    role: user.role,
    vehicle: user.vehicle ?? '',
    plate: user.plate ?? '',
  });
  const [saved, setSaved] = useState(false);
  const { busy, errors, formError, submit } = useSubmit();
  return (
    <form
      noValidate
      aria-label="Your details"
      className="panel p-6 sm:p-8 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        void submit(profileSchema, values, async (data) => {
          setUser(await api.put<Me>('/profile', data));
          setSaved(true);
        });
      }}
    >
      <h2 className="section-heading">Your details</h2>
      <ProfileFields
        values={values}
        errors={errors}
        onChange={(change) => {
          setSaved(false);
          setValues({ ...values, ...change });
        }}
      />
      <FormError message={formError} />
      {saved && <Saved>Your details are saved.</Saved>}
      <Button type="submit" busy={busy}>
        Save details
      </Button>
    </form>
  );
}

function PasswordForm() {
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [saved, setSaved] = useState(false);
  const { busy, errors, formError, submit } = useSubmit();
  return (
    <form
      noValidate
      aria-label="Change password"
      className="panel p-6 sm:p-8 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        void submit(changePasswordSchema, { currentPassword, newPassword }, async (data) => {
          await api.post('/auth/change-password', data);
          setCurrent('');
          setNew('');
          setSaved(true);
        });
      }}
    >
      <h2 className="section-heading">Change password</h2>
      <Field
        label="Current password"
        type="password"
        autoComplete="current-password"
        value={currentPassword}
        error={errors.currentPassword}
        onChange={(e) => setCurrent(e.target.value)}
      />
      <Field
        label="New password"
        type="password"
        autoComplete="new-password"
        value={newPassword}
        error={errors.newPassword}
        hint="At least 10 characters. This signs you out on your other devices."
        onChange={(e) => setNew(e.target.value)}
      />
      <FormError message={formError} />
      {saved && <Saved>Your password is changed.</Saved>}
      <Button type="submit" busy={busy}>
        Change password
      </Button>
    </form>
  );
}
