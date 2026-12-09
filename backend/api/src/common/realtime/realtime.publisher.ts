import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../../tokens.js';

export interface RealtimeEvent {
  readonly type: string;
  readonly topic: string;
  readonly seq?: number | null;
  readonly data: Record<string, unknown>;
}

/**
 * Best-effort realtime fan-out. Persisted state is authoritative; a client that
 * was offline recovers from the HTTP cursor, so a missed publish is not a lost
 * message. Redis Pub/Sub is deliberately not used as the system of record.
 */
@Injectable()
export class RealtimePublisher implements OnApplicationShutdown {
  private client: Redis | undefined;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private connection(): Redis {
    this.client ??= new Redis(this.config.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
      connectionName: 'swolo-api-realtime',
    });
    return this.client;
  }

  async publish(userIds: readonly string[], event: RealtimeEvent): Promise<void> {
    const unique = [...new Set(userIds)];
    if (unique.length === 0) return;
    const envelope = {
      id: `evt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`,
      v: 1,
      ts: new Date().toISOString(),
      ...event,
    };
    const redis = this.connection();
    if (redis.status === 'wait' || redis.status === 'end') {
      await redis.connect().catch(() => undefined);
    }
    await Promise.all(
      unique.map((userId) =>
        redis
          .publish(
            `swolo:realtime:${this.config.appEnv}:${userId}`,
            JSON.stringify(envelope),
          )
          .catch(() => 0),
      ),
    );
  }

  onApplicationShutdown(): void {
    this.client?.disconnect();
    this.client = undefined;
  }
}
