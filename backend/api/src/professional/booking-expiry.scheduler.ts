import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Cache, type AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../tokens.js';
import { ProfessionalService } from './professional.service.js';

const SWEEP_INTERVAL_MS = 60_000;
const LOCK_TTL_SECONDS = 55;

/** The payment window applied to a new paid booking. */
export const PAYMENT_HOLD_MINUTES = 30;

/**
 * The rule the sweep applies, kept pure so it can be tested without a
 * database. Only a booking still waiting for payment can expire.
 */
export function isPaymentHoldExpired(
  status: string,
  paymentDueAt: Date | string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (status !== 'pending_payment') return false;
  if (!paymentDueAt) return false;
  const due = paymentDueAt instanceof Date ? paymentDueAt : new Date(paymentDueAt);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() <= now.getTime();
}

/**
 * Releases unpaid booking holds. The Redis lock keeps the sweep safe when the
 * API runs on more than one replica; a dead process releases it by TTL.
 */
@Injectable()
export class BookingExpiryScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(BookingExpiryScheduler.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Cache) private readonly cache: Cache,
    private readonly professional: ProfessionalService,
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
    const key = `swolo:${this.config.appEnv}:booking:payment-hold-sweep`;
    try {
      if (!(await this.cache.setIfAbsent(key, '1', LOCK_TTL_SECONDS))) return;
      try {
        const count = await this.professional.sweepExpiredPaymentHolds();
        if (count > 0) this.logger.log({ count }, 'unpaid booking holds released');
      } finally {
        await this.cache.delete(key);
      }
    } catch (error) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : 'unknown' },
        'booking payment-hold sweep failed',
      );
    }
  }
}
