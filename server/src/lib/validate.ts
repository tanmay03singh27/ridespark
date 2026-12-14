import type { z } from 'zod';
import { fieldErrors } from '../../../shared/schemas.ts';
import { badRequest } from './errors.ts';

/** Parses `data` with `schema`, or throws a 400 with per-field messages. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const fields = fieldErrors(result.error);
    throw badRequest(fields._form ?? 'Please correct the highlighted fields', fields);
  }
  return result.data;
}

/** Parses a positive integer route param such as `:id`, or throws 404. */
export function idParam(value: unknown): number {
  const id = typeof value === 'string' && /^\d{1,15}$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(id) || id <= 0) throw badRequest('Invalid id');
  return id;
}
