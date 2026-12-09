import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Cache, type AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../tokens.js';
import { DeletionService } from './deletion.service.js';

const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
const LOCK_TTL_SECONDS = 14 * 60;

/**
 * Completes confirmed deletions whose grace period has elapsed. The Redis lock
 * makes the sweep safe across replicas; if a process dies the TTL releases it.
 */
@Injectable()
export class DeletionScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DeletionScheduler.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Cache) private readonly cache: Cache,
    private readonly deletion: DeletionService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.nodeEnv === 'test') return;
    void this.sweep();
    this.timer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private async sweep(): Promise<void> {
    const key = `swolo:${this.config.appEnv}:deletion:sweep`;
    try {
      const acquired = await this.cache.setIfAbsent(key, '1', LOCK_TTL_SECONDS);
      if (!acquired) return;
      try {
        const count = await this.deletion.sweepDue();
        if (count > 0) this.logger.log({ count }, 'scheduled account deletions completed');
      } finally {
        await this.cache.delete(key);
      }
    } catch (error) {
      this.logger.error(
        { err: error instanceof Error ? error.message : 'unknown' },
        'scheduled account deletion sweep failed',
      );
    }
  }
}
