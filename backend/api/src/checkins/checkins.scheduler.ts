import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Cache, type AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../tokens.js';
import { CheckInsService } from './checkins.service.js';

const SWEEP_INTERVAL_MS = 60_000;
const LOCK_TTL_SECONDS = 55;

/**
 * Expires check-ins and active-status rows even when nobody opens the app.
 * Reads also close expired rows so a stale row is never shown; this scheduler
 * keeps discovery feeds, routine signals and the member's history honest in
 * the background. A Redis lock makes it safe with more than one API replica.
 */
@Injectable()
export class CheckInsScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CheckInsScheduler.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Cache) private readonly cache: Cache,
    private readonly checkins: CheckInsService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.nodeEnv === 'test') return;
    this.timer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  private async sweep(): Promise<void> {
    const key = `swolo:${this.config.appEnv}:checkin:expiry-sweep`;
    try {
      if (!(await this.cache.setIfAbsent(key, '1', LOCK_TTL_SECONDS))) return;
      try {
        const count = await this.checkins.sweepExpired();
        if (count > 0) this.logger.log({ count }, 'expired check-ins closed');
      } finally {
        await this.cache.delete(key);
      }
    } catch (error) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : 'unknown' },
        'check-in expiry sweep failed',
      );
    }
  }
}
