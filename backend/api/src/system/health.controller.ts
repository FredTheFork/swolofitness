import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { HealthService, type AppConfig, type HealthReport } from '@swolo/platform';
import type { Response } from 'express';
import { Public } from '../common/http/decorators.js';
import { APP_CONFIG } from '../tokens.js';

function readiness(
  response: Response,
  report: HealthReport,
  includeDependencyErrors: boolean,
) {
  if (report.status !== 'ok') {
    response.status(HttpStatus.SERVICE_UNAVAILABLE);
  }
  return {
    status: report.status,
    checks: report.checks.map(({ error, ...check }) =>
      includeDependencyErrors && error ? { ...check, error } : check,
    ),
  };
}

@Public()
@Controller()
export class HealthController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(HealthService) private readonly health: HealthService,
  ) {}

  @Get('v1/health')
  async publicHealth(): Promise<{ status: 'ok' | 'degraded'; version: string }> {
    const report = await this.health.check();
    return { status: report.status, version: this.config.appVersion };
  }

  @Get('health/live')
  live(): { status: 'ok'; version: string } {
    return { status: 'ok', version: this.config.appVersion };
  }

  @Get('health/ready')
  async ready(@Res({ passthrough: true }) response: Response) {
    // The member port is reachable through the development tunnel and the
    // production API edge; dependency error strings belong on the loopback
    // admin listener, not here.
    return readiness(response, await this.health.check(), false);
  }
}

@Public()
@Controller('health')
export class AdminHealthController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(HealthService) private readonly health: HealthService,
  ) {}

  @Get('live')
  live(): { status: 'ok'; version: string } {
    return { status: 'ok', version: this.config.appVersion };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) response: Response) {
    return readiness(response, await this.health.check(), true);
  }
}
