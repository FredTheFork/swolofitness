import {
  Inject,
  Injectable,
  Logger,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Cache, sha256Hex, type AppConfig } from '@swolo/platform';
import type { Request, Response } from 'express';
import { Errors } from '../app-error.js';
import { RATE_LIMIT_KEY, type RateLimitOptions } from './decorators.js';
import { APP_CONFIG } from '../../tokens.js';

const READ_LIMIT = 600;
const WRITE_LIMIT = 120;

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Cache) private readonly cache: Cache,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.config.rateLimitEnabled) {
      return true;
    }

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const configured = this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const method = request.method.toUpperCase();
    const options: RateLimitOptions =
      configured ??
      ({
        limit: method === 'GET' || method === 'HEAD' ? READ_LIMIT : WRITE_LIMIT,
        windowSeconds: 60,
      } as const);

    const routeKey = `${context.getClass().name}.${context.getHandler().name}`;
    const identity =
      request.principal?.userId ?? `ip:${sha256Hex(request.ip ?? 'unknown')}`;
    const key = `swolo:${this.config.appEnv}:ratelimit:${routeKey}:${identity}`;

    try {
      const { count, ttl } = await this.cache.increment(key, options.windowSeconds);
      const remaining = Math.max(0, options.limit - count);
      response.setHeader('RateLimit-Limit', String(options.limit));
      response.setHeader('RateLimit-Remaining', String(remaining));
      response.setHeader('RateLimit-Reset', String(Math.max(0, ttl)));
      if (count > options.limit) {
        response.setHeader('Retry-After', String(Math.max(1, ttl)));
        throw Errors.rateLimited(Math.max(1, ttl));
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AppError') {
        throw error;
      }
      // The edge also limits, and the service must remain available if Redis is
      // briefly down. Auth routes are additionally slowed by Argon2id cost.
      if (error instanceof Error && error.message.startsWith('Retry after')) {
        throw error;
      }
      if (this.isRateLimitError(error)) {
        throw error;
      }
      this.logger.warn({ route: routeKey }, 'rate limiter unavailable; request allowed');
    }
    return true;
  }

  private isRateLimitError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 'rate_limited'
    );
  }
}
