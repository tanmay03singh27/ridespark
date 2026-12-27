import { useState } from 'react';
import type { z } from 'zod';
import { ApiError, errorMessage } from './api';

export type FieldErrors = Record<string, string>;

/** Runs the same schema the server uses, and returns the first message for each field. */
export function validate<S extends z.ZodType>(
  schema: S,
  value: unknown,
): { data: z.output<S>; errors?: undefined } | { data?: undefined; errors: FieldErrors } {
  const result = schema.safeParse(value);
  if (result.success) return { data: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    errors[issue.path.join('.')] ??= issue.message;
    // Problems inside a nested value (origin.lat) also show on the field itself (origin).
    if (issue.path.length > 1) errors[String(issue.path[0])] ??= 'Choose a place from the results';
  }
  return { errors };
}

/** Moves focus to the first field with a message, so keyboard and screen reader users land on it. */
function focusFirstError() {
  requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

/** Shared submit flow: validate, send, and place any error next to its field or above the button. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit<S extends z.ZodType>(schema: S, value: unknown, send: (data: z.output<S>) => Promise<void>) {
    if (busy) return;
    setFormError(null);
    const checked = validate(schema, value);
    if (checked.errors) {
      setErrors(checked.errors);
      focusFirstError();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await send(checked.data);
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fields).length) {
        setErrors(error.fields);
        focusFirstError();
      }
      setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return { busy, errors, formError, submit };
}
