import {
  Inject,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Database, sha256Hex } from '@swolo/platform';
import type { Request, Response } from 'express';
import { catchError, mergeMap, Observable, of, throwError } from 'rxjs';
import { Errors } from '../app-error.js';
import { IDEMPOTENT_KEY } from './decorators.js';

interface IdempotencyRow {
  id: string;
  request_hash: string;
  response_status: number;
  response_body: unknown;
  expires_at: Date;
}

const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    @Inject(Database) private readonly database: Database,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const required = this.reflector.getAllAndOverride<boolean>(IDEMPOTENT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const key = request.header('idempotency-key');

    if (!key) {
      if (required) {
        throw Errors.validation([
          { field: 'Idempotency-Key', code: 'required', message: 'header is required' },
        ]);
      }
      return next.handle();
    }
    if (!KEY_PATTERN.test(key)) {
      throw Errors.validation([
        {
          field: 'Idempotency-Key',
          code: 'invalid_value',
          message: 'must be 8–128 URL-safe characters',
        },
      ]);
    }

    const principalId = request.principal?.userId ?? null;
    const principalType = principalId ? 'member' : 'anonymous';
    const requestHash = sha256Hex(
      `${request.method}:${request.originalUrl}:${JSON.stringify(request.body ?? null)}`,
    );

    const reservation = await this.database.query<{ id: string }>(
      `INSERT INTO idempotency_record
         (principal_type, principal_id, key, request_hash, response_status, response_body, expires_at)
       VALUES ($1, $2, $3, $4, 102, NULL, now() + interval '24 hours')
       ON CONFLICT (principal_type, principal_id, key) DO NOTHING
       RETURNING id`,
      [principalType, principalId, key, requestHash],
    );

    if (reservation.rows.length === 0) {
      const existing = await this.database.query<IdempotencyRow>(
        `SELECT id, request_hash, response_status, response_body, expires_at
           FROM idempotency_record
          WHERE principal_type = $1
            AND principal_id IS NOT DISTINCT FROM $2
            AND key = $3`,
        [principalType, principalId, key],
      );
      const row = existing.rows[0];
      if (!row) {
        throw Errors.conflict('conflict', 'The idempotency record disappeared; retry the request');
      }
      if (row.request_hash !== requestHash) {
        throw Errors.idempotencyConflict();
      }
      if (row.expires_at <= new Date()) {
        await this.database.query('DELETE FROM idempotency_record WHERE id = $1', [row.id]);
        throw Errors.conflict('conflict', 'The idempotency record expired; retry the request');
      }
      if (row.response_status === 102) {
        throw Errors.conflict('conflict', 'An identical request is still being processed');
      }
      response.status(row.response_status);
      response.setHeader('Idempotent-Replay', 'true');
      return of(row.response_body);
    }

    const recordId = reservation.rows[0]?.id;
    return next.handle().pipe(
      mergeMap(async (body: unknown) => {
        if (recordId) {
          await this.database.query(
            `UPDATE idempotency_record
                SET response_status = $2, response_body = $3
              WHERE id = $1`,
            [recordId, response.statusCode, body === undefined ? null : JSON.stringify(body)],
          );
        }
        return body;
      }),
      catchError((error: unknown) => {
        if (recordId) {
          void this.database
            .query('DELETE FROM idempotency_record WHERE id = $1 AND response_status = 102', [
              recordId,
            ])
            .catch(() => undefined);
        }
        return throwError(() => error);
      }),
    );
  }
}
