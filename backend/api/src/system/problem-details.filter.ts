import { randomUUID } from 'node:crypto';
import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError, problemTitle } from '../common/app-error.js';

const BAD_REQUEST = 400;
const PAYLOAD_TOO_LARGE = 413;

const CODE_BY_STATUS: Readonly<Record<number, string>> = {
  400: 'bad_request',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  422: 'unprocessable_entity',
  426: 'upgrade_required',
  429: 'rate_limited',
  503: 'service_unavailable',
};

interface ExpressBodyError {
  readonly status?: unknown;
  readonly statusCode?: unknown;
  readonly type?: unknown;
  readonly message?: unknown;
}

function statusFor(exception: unknown): number {
  if (exception instanceof AppError) {
    return exception.statusCode;
  }
  if (exception instanceof HttpException) {
    return exception.getStatus();
  }
  if (exception && typeof exception === 'object') {
    const error = exception as ExpressBodyError;
    const numericStatus =
      typeof error.status === 'number'
        ? error.status
        : typeof error.statusCode === 'number'
          ? error.statusCode
          : undefined;
    if (numericStatus && numericStatus >= 400 && numericStatus <= 599) {
      return numericStatus;
    }
    if (error.type === 'entity.too.large') {
      return PAYLOAD_TOO_LARGE;
    }
    if (error.type === 'entity.parse.failed') {
      return BAD_REQUEST;
    }
  }
  return HttpStatus.INTERNAL_SERVER_ERROR;
}

function codeFor(exception: unknown, status: number): string {
  if (exception instanceof AppError) {
    return exception.code;
  }
  return CODE_BY_STATUS[status] ?? (status >= 500 ? 'internal_error' : `http_${String(status)}`);
}

function detailFor(exception: unknown, status: number): string {
  if (status >= 500) {
    return 'An unexpected error occurred. Quote the trace id when reporting it.';
  }
  if (exception instanceof AppError) {
    return exception.clientDetail;
  }
  if (status === PAYLOAD_TOO_LARGE) {
    return 'Request body exceeds the 1 MB limit';
  }
  if (status === BAD_REQUEST) {
    return 'Malformed request body';
  }
  return exception instanceof HttpException ? exception.message : 'Request failed';
}

function correlationId(request: Request): string {
  const header = request.header('x-request-id');
  return header && /^[A-Za-z0-9._-]{8,128}$/.test(header) ? header : randomUUID();
}

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const status = statusFor(exception);
    const code = codeFor(exception, status);
    const detail = detailFor(exception, status);
    const traceId = correlationId(request);
    const issues = exception instanceof AppError ? exception.issues : undefined;

    if (status >= 500) {
      // Internal detail stays in the server log; the client receives only the
      // trace id and a generic message.
      this.logger.error(
        exception instanceof Error ? (exception.stack ?? exception.message) : String(exception),
      );
    }

    response.setHeader('x-request-id', traceId);
    response.status(status).type('application/problem+json').json({
      type: 'about:blank',
      title: problemTitle(code, status >= 500 ? 'Internal server error' : detail),
      status,
      code,
      detail,
      instance: request.originalUrl,
      trace_id: traceId,
      ...(issues && issues.length > 0 ? { errors: issues } : {}),
    });
  }
}
