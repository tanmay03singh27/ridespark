import type { Role } from '../../shared/types';
import type { FieldErrors } from '../lib/form';
import { Field, Select } from './ui';

export interface ProfileValues {
  name: string;
  phone: string;
  role: Role;
  vehicle: string;
  plate: string;
}

/** The fields that sign-up and the profile page have in common. */
export function ProfileFields({
  values,
  errors,
  onChange,
}: {
  values: ProfileValues;
  errors: FieldErrors;
  onChange: (change: Partial<ProfileValues>) => void;
}) {
  return (
    <>
      <Field label="Name" autoComplete="name" value={values.name} error={errors.name} onChange={(e) => onChange({ name: e.target.value })} />
      <Field
        label="Phone"
        type="tel"
        autoComplete="tel"
        value={values.phone}
        error={errors.phone}
        hint="Shown only to people you share a confirmed ride with."
        onChange={(e) => onChange({ phone: e.target.value })}
      />
      <Select
        label="I want to"
        value={values.role}
        error={errors.role}
        hint="Drivers can also book seats on other people's rides."
        onChange={(e) => onChange({ role: e.target.value as Role })}
      >
        <option value="passenger">Find rides (passenger)</option>
        <option value="driver">Offer rides (driver)</option>
      </Select>
      {values.role === 'driver' && (
        <>
          <Field
            label="Vehicle"
            placeholder="For example: white Maruti Swift"
            value={values.vehicle}
            error={errors.vehicle}
            onChange={(e) => onChange({ vehicle: e.target.value })}
          />
          <Field
            label="Number plate"
            value={values.plate}
            error={errors.plate}
            hint="Shown only to confirmed passengers."
            onChange={(e) => onChange({ plate: e.target.value })}
          />
        </>
      )}
    </>
  );
}
