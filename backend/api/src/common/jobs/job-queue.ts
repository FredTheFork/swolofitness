import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../../tokens.js';

export const JOB_QUEUE = Symbol('JOB_QUEUE');
export const DOMAIN_QUEUE = 'swolo';

export interface DomainJob {
  readonly name: string;
  readonly payload: Record<string, unknown>;
}

export interface JobQueue {
  enqueue(name: string, payload: Record<string, unknown>): Promise<void>;
  close(): Promise<void>;
}

/**
 * BullMQ producer. The connection is opened lazily so a unit test (or a
 * degraded API that only serves reads) never blocks startup on Redis.
 */
@Injectable()
export class BullJobQueue implements JobQueue, OnApplicationShutdown {
  private readonly logger = new Logger(BullJobQueue.name);
  private queue: Queue | undefined;
  private connection: Redis | undefined;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private client(): Queue {
    if (!this.queue) {
      this.connection = new Redis(this.config.redisUrl, {
        maxRetriesPerRequest: null,
        connectionName: 'swolo-api-jobs',
      });
      this.connection.on('error', (error) => {
        this.logger.warn({ err: error.message }, 'job queue Redis error');
      });
      this.queue = new Queue(DOMAIN_QUEUE, {
        connection: this.connection,
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 2_000 },
          removeOnComplete: 1_000,
          removeOnFail: 5_000,
        },
      });
    }
    return this.queue;
  }

  async enqueue(name: string, payload: Record<string, unknown>): Promise<void> {
    await this.client().add(name, payload);
  }

  async close(): Promise<void> {
    await this.queue?.close();
    this.queue = undefined;
    this.connection?.disconnect();
    this.connection = undefined;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.close();
  }
}
