import { HttpException, HttpStatus } from '@nestjs/common';

/** The one error shape the API returns. `code` is stable for clients; `message` is safe to show. */
export class AppError extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
    readonly retryAfter?: number,
  ) {
    super(message, status);
  }
}

export const badRequest = (code: string, message: string, fields?: Record<string, string>) => new AppError(400, code, message, fields);
export const unauthorized = (code = 'UNAUTHENTICATED', message = 'Sign in to continue', fields?: Record<string, string>) => new AppError(401, code, message, fields);
export const forbidden = (code = 'FORBIDDEN', message = 'You do not have access to this') => new AppError(403, code, message);
export const notFound = (what = 'Page') => new AppError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (code: string, message: string, fields?: Record<string, string>) => new AppError(409, code, message, fields);
export const tooMany = (retryAfter: number, message = 'Too many attempts. Wait a little and try again.') =>
  new AppError(429, 'RATE_LIMITED', message, undefined, retryAfter);
export const unavailable = (code: string, message: string) => new AppError(503, code, message);
