import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Cache, Database, type AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../../tokens.js';

const BATCH_SIZE = 25;
const MAX_ATTEMPTS = 8;
const BASE_DELAY_SECONDS = 5;
const MAX_DELAY_SECONDS = 15 * 60;
const SWEEP_INTERVAL_MS = 5_000;
const LOCK_TTL_SECONDS = 4;

export interface DueOutboxRow {
  readonly id: string;
  readonly aggregate_type: string;
  readonly aggregate_id: string;
  readonly event_type: string;
  readonly payload: Record<string, unknown>;
  readonly attempts: number;
}

export type OutboxOutcome =
  | { readonly kind: 'retry'; readonly delay_seconds: number }
  | { readonly kind: 'dead_letter'; readonly error: string };

/**
 * Exponential backoff with a hard ceiling. The first failure waits five
 * seconds; each later failure doubles the wait, so a brittle dependency is
 * retried for roughly half an hour before the row is dead-lettered.
 */
export function outboxRetryDelaySeconds(attempts: number): number {
  const exponent = Math.max(0, Math.min(20, Math.floor(attempts)));
  return Math.min(MAX_DELAY_SECONDS, BASE_DELAY_SECONDS * 2 ** exponent);
}

/**
 * Decides what happens after one dispatch attempt. A row is dead-lettered once
 * it has exhausted MAX_ATTEMPTS; it is never silently dropped.
 */
export function outboxFailureOutcome(
  attemptsAfterFailure: number,
  error: string,
): OutboxOutcome {
  if (attemptsAfterFailure >= MAX_ATTEMPTS) {
    return { kind: 'dead_letter', error: error.slice(0, 500) };
  }
  return { kind: 'retry', delay_seconds: outboxRetryDelaySeconds(attemptsAfterFailure) };
}

/**
 * The only built-in consumer is the analytics sink. Domain side effects such
 * as email, push and realtime fan-out already happen in the transaction that
 * writes the event, so the outbox exists to make state changes observable
 * outside the process without losing them. A new consumer registers here; an
 * event type with no dedicated consumer is still consumed by analytics.
 */
export class OutboxConsumerRegistry {
  private readonly consumers = new Map<
    string,
    (row: DueOutboxRow, database: Database) => Promise<void>
  >();

  register(
    eventType: string,
    consumer: (row: DueOutboxRow, database: Database) => Promise<void>,
  ): void {
    this.consumers.set(eventType, consumer);
  }

  async consume(row: DueOutboxRow, database: Database): Promise<void> {
    const consumer = this.consumers.get(row.event_type) ?? analyticsConsumer;
    await consumer(row, database);
  }
}

async function analyticsConsumer(row: DueOutboxRow, database: Database): Promise<void> {
  await database.query(
    `INSERT INTO product_event (id, user_id, name, properties, occurred_at)
     VALUES (swolo_uuid_v7(), NULL, $1, $2::jsonb, now())`,
    [
      `outbox.${row.event_type}`.slice(0, 80),
      JSON.stringify({
        aggregate_type: row.aggregate_type,
        aggregate_id: row.aggregate_id,
        event_type: row.event_type,
        outbox_id: row.id,
      }),
    ],
  );
}

/**
 * Drains unpublished outbox rows. A Redis lock makes the sweep single-flight
 * across replicas; SKIP LOCKED makes it safe even if two replicas race for the
 * lock. Failures back off and are dead-lettered, never deleted.
 */
@Injectable()
export class OutboxDispatcher implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OutboxDispatcher.name);
  private readonly registry = new OutboxConsumerRegistry();
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(Cache) private readonly cache: Cache,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.nodeEnv === 'test') return;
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
    if (this.running) return;
    const key = `swolo:${this.config.appEnv}:outbox:dispatch`;
    try {
      const acquired = await this.cache.setIfAbsent(key, '1', LOCK_TTL_SECONDS);
      if (!acquired) return;
      this.running = true;
      try {
        await this.dispatchBatch();
      } finally {
        await this.cache.delete(key);
      }
    } catch (error) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : 'unknown' },
        'outbox dispatch sweep failed',
      );
    } finally {
      this.running = false;
    }
  }

  /** Visible for the targeted test; returns how many rows reached a terminal state. */
  async dispatchBatch(): Promise<number> {
    return this.database.transaction(async (client) => {
      const claimed = await client.query<DueOutboxRow>(
        `SELECT id, aggregate_type, aggregate_id, event_type, payload, attempts
           FROM outbox_event
          WHERE published_at IS NULL
            AND dead_lettered_at IS NULL
            AND available_at <= now()
          ORDER BY available_at, created_at
          LIMIT $1
          FOR UPDATE SKIP LOCKED`,
        [BATCH_SIZE],
      );
      let finished = 0;
      for (const row of claimed.rows) {
        try {
          await this.registry.consume(row, this.database);
          await client.query(
            `UPDATE outbox_event
                SET published_at = now(), attempts = attempts + 1, last_error = NULL
              WHERE id = $1`,
            [row.id],
          );
          finished += 1;
        } catch (error) {
          const attempts = row.attempts + 1;
          const message = error instanceof Error ? error.message : 'unknown consumer error';
          const outcome = outboxFailureOutcome(attempts, message);
          if (outcome.kind === 'dead_letter') {
            await client.query(
              `UPDATE outbox_event
                  SET attempts = $2, last_error = $3, dead_lettered_at = now()
                WHERE id = $1`,
              [row.id, attempts, outcome.error],
            );
            finished += 1;
            this.logger.error({ outboxId: row.id, eventType: row.event_type }, 'outbox event dead-lettered');
          } else {
            await client.query(
              `UPDATE outbox_event
                  SET attempts = $2, last_error = $3,
                      available_at = now() + ($4 || ' seconds')::interval
                WHERE id = $1`,
              [row.id, attempts, message.slice(0, 500), String(outcome.delay_seconds)],
            );
          }
        }
      }
      return finished;
    });
  }
}
