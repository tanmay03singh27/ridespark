import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import type { ApiErrorBody } from '../../../shared/types.ts';

/** An error whose message is safe to show to the user. Everything else becomes a plain 500. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const unauthorized = (message = 'Please sign in') => new ApiError(401, 'unauthorized', message);
export const forbidden = (message: string) => new ApiError(403, 'forbidden', message);
export const notFound = (what: string) => new ApiError(404, 'not_found', `${what} not found`);
export const conflict = (code: string, message: string) => new ApiError(409, code, message);

function body(code: string, message: string, fields?: Record<string, string>): ApiErrorBody {
  return { error: { code, message, ...(fields && { fields }) } };
}

export const apiNotFound: RequestHandler = (_req, res) => {
  res.status(404).json(body('not_found', 'No such endpoint'));
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof ApiError) {
    return void res.status(error.status).json(body(error.code, error.message));
  }
  if (error instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of error.issues) fields[issue.path.join('.') || 'form'] ??= issue.message;
    return void res.status(400).json(body('invalid_input', 'Please check the highlighted fields', fields));
  }
  // Errors raised by Express itself: malformed JSON, body too large, bad URL encoding.
  const status = (error as { status?: unknown }).status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return void res.status(status).json(body('bad_request', 'The request could not be read'));
  }

  console.error(error);
  res.status(500).json(body('internal_error', 'Something went wrong on our side. Please try again.'));
};
