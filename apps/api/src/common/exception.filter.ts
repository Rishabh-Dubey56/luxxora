import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { Prisma } from '@luxora/database';
import type { ApiError } from '@luxora/shared-types';
import type { Logger } from 'pino';
import { AppError } from './errors.js';
import type { Request, Response } from './http.js';

const CODES: Record<number, string> = { 400: 'BAD_REQUEST', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 413: 'TOO_LARGE', 429: 'RATE_LIMITED' };

/** Turns every failure into the ApiError shape. Unexpected ones are logged in full and reported vaguely. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    if (res.headersSent) return res.end();
    const requestId = String((req as { id?: string | number }).id ?? '');
    const body = this.toBody(error);
    if (body.statusCode >= 500) this.logger.error({ err: error, requestId, url: req.originalUrl }, 'request failed');
    if (error instanceof AppError && error.retryAfter) res.setHeader('Retry-After', String(error.retryAfter));
    res.status(body.statusCode).json({ ...body, requestId });
  }

  private toBody(error: unknown): ApiError {
    if (error instanceof AppError) return { statusCode: error.getStatus(), code: error.code, message: error.message, fields: error.fields };
    if (error instanceof HttpException) {
      const statusCode = error.getStatus();
      return { statusCode, code: CODES[statusCode] ?? 'ERROR', message: statusCode >= 500 ? 'Something went wrong. Please try again.' : error.message };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') return { statusCode: 409, code: 'ALREADY_EXISTS', message: 'That value is already in use' };
      if (error.code === 'P2025') return { statusCode: 404, code: 'NOT_FOUND', message: 'Not found' };
      if (error.code === 'P2003') return { statusCode: 409, code: 'IN_USE', message: 'This is still linked to other records' };
    }
    const status = (error as { status?: unknown; type?: unknown } | null)?.status;
    if (status === 413) return { statusCode: 413, code: 'TOO_LARGE', message: 'That upload is too large' };
    if (status === 400) return { statusCode: 400, code: 'BAD_REQUEST', message: 'The request could not be read' };
    return { statusCode: 500, code: 'INTERNAL', message: 'Something went wrong. Please try again.' };
  }
}
