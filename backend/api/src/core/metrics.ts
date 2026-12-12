import {
  Controller,
  Get,
  Header,
  Inject,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { HealthService, MetricsRegistry } from '@swolo/platform';
import type { Request, Response } from 'express';
import type { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { Public } from '../common/http/decorators.js';

export const metrics = new MetricsRegistry();

metrics.counter('swolo_http_requests_total', 'HTTP requests handled by the member API', [
  'method',
  'route',
  'status',
]);
metrics.histogram(
  'swolo_http_request_duration_seconds',
  'Member API request duration in seconds',
  ['method', 'route'],
  [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
);
metrics.counter('swolo_http_responses_total', 'HTTP responses by status class', ['class']);
metrics.setGauge(
  'swolo_process_up',
  '1 when the API process is serving requests',
  { service: 'api' },
  1,
);

@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const started = process.hrtime.bigint();
    return next.handle().pipe(
      finalize(() => {
        const seconds = Number(process.hrtime.bigint() - started) / 1_000_000_000;
        const matched = (request.route as { path?: string } | undefined)?.path;
        const route = matched ?? 'unmatched';
        const method = request.method;
        metrics.inc('swolo_http_requests_total', {
          method,
          route,
          status: String(response.statusCode),
        });
        metrics.observe('swolo_http_request_duration_seconds', { method, route }, seconds);
        metrics.inc('swolo_http_responses_total', {
          class: `${String(Math.floor(response.statusCode / 100))}xx`,
        });
      }),
    );
  }
}

/**
 * Prometheus scrape endpoint. It is unauthenticated like every other
 * operational probe, so it must be reachable only from the platform's metrics
 * network; the ingress rule denies it publicly.
 */
@Public()
@Controller()
export class MetricsController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async scrape(): Promise<string> {
    const report = await this.health.check();
    for (const check of report.checks) {
      metrics.setGauge(
        'swolo_dependency_up',
        '1 when a required dependency responds to its health probe',
        { dependency: check.name },
        check.status === 'ok' ? 1 : 0,
      );
    }
    metrics.setGauge(
      'swolo_dependency_latency_ms',
      'Dependency health probe latency in milliseconds',
      { dependency: 'database' },
      report.checks.find((check) => check.name === 'database')?.latency_ms ?? 0,
    );
    return metrics.render();
  }
}
