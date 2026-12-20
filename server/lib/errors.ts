import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export class ApiError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, message: string, code = 'API_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function mapDatabaseError(err: { code?: string; message?: string } | null | undefined, fallbackMessage: string): ApiError {
  if (!err) {
    return new ApiError(500, fallbackMessage, 'DATABASE_ERROR');
  }
  switch (err.code) {
    case '23505':
      return new ApiError(409, 'A record with this unique value already exists.', 'CONFLICT');
    case '23503':
      return new ApiError(400, 'Referenced record was not found or is still in use.', 'FOREIGN_KEY_ERROR');
    case '23514':
      return new ApiError(400, 'One or more values failed validation constraints.', 'CHECK_VIOLATION');
    case '42501':
      return new ApiError(403, 'You do not have permission to perform this action.', 'FORBIDDEN');
    case 'PGRST116':
      return new ApiError(404, 'Requested record was not found.', 'NOT_FOUND');
    case 'P0001': {
      const msg = (err.message || '').toLowerCase();
      if (msg.includes('workspace_exists') || msg.includes('already exists for this account')) {
        return new ApiError(409, 'Your account already belongs to a company workspace.', 'WORKSPACE_EXISTS');
      }
      if (msg.includes('verify your email')) {
        return new ApiError(403, 'Please verify your email address before creating a company workspace.', 'EMAIL_NOT_VERIFIED');
      }
      if (msg.includes('authentication required')) {
        return new ApiError(401, 'Authentication required. Please sign in again.', 'UNAUTHORIZED');
      }
      if (msg.includes('valid company name')) {
        return new ApiError(400, 'Please enter a valid company name (at least 2 characters).', 'VALIDATION_ERROR');
      }
      if (msg.includes('valid company email')) {
        return new ApiError(400, 'Please enter a valid company email address.', 'VALIDATION_ERROR');
      }
      if (msg.includes('valid owner full name')) {
        return new ApiError(400, 'Please enter a valid owner full name (at least 2 characters).', 'VALIDATION_ERROR');
      }
      console.error('[PEOPLORA DB Error]', err.code, err.message || fallbackMessage);
      return new ApiError(400, fallbackMessage, 'DATABASE_ERROR');
    }
    default:
      console.error('[PEOPLORA DB Error]', err.code || 'UNKNOWN', err.message || fallbackMessage);
      return new ApiError(400, fallbackMessage, 'DATABASE_ERROR');
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }

  if (err instanceof ZodError) {
    const first = err.issues[0];
    const message = first ? `${first.path.join('.') || 'Input'}: ${first.message}` : 'Invalid request payload.';
    res.status(400).json({ error: message, code: 'VALIDATION_ERROR' });
    return;
  }

  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400 &&
    'body' in err
  ) {
    res.status(400).json({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' });
    return;
  }

  const message = err instanceof Error ? err.message : 'An unexpected server error occurred.';
  console.error('[PEOPLORA API Error]', message);
  res.status(500).json({ error: 'Unable to complete the request right now. Please try again.', code: 'INTERNAL_ERROR' });
}
