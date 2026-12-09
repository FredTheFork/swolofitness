import { Redis } from 'ioredis';

export interface CacheOptions {
  readonly url: string;
  readonly connectionName: string;
}

/**
 * Bounded reconnect backoff. Returning `null` here would permanently stop the
 * client after the first disconnect, leaving a restarted Redis unreachable
 * until the whole process is restarted.
 */
export function redisRetryDelay(attempt: number): number {
  return Math.min(attempt * 200, 2_000);
}

export function createRedisClient(options: CacheOptions): Redis {
  return new Redis(options.url, {
    lazyConnect: true,
    enableReadyCheck: true,
    connectTimeout: 3_000,
    maxRetriesPerRequest: 1,
    // Redis may restart underneath a long-lived API process. Reconnect with
    // bounded backoff so readiness recovers without restarting the API; a
    // command still fails fast (maxRetriesPerRequest) while disconnected.
    retryStrategy: redisRetryDelay,
    connectionName: options.connectionName,
  });
}

/**
 * Redis is never the system of record (ADR-005). This wrapper owns connection
 * lifecycle and health only; feature code uses a cache port from its module.
 */
export class Cache {
  readonly #client: Redis;

  constructor(options: CacheOptions, client: Redis = createRedisClient(options)) {
    this.#client = client;
    this.#client.on('error', () => {
      // Errors are reported by ping() and by the owning process logger.
    });
  }

  async ping(): Promise<void> {
    // ioredis reconnects on its own while the status is `connecting` or
    // `reconnecting`. `wait` (lazy, never connected) and `end` (stopped, e.g.
    // after `disconnect()`) need an explicit connect; the retry strategy above
    // keeps the background reconnection alive between pings.
    if (this.#client.status === 'wait' || this.#client.status === 'end') {
      await this.#client.connect();
    }
    const response = await this.#client.ping();
    if (response !== 'PONG') {
      throw new Error('Redis did not answer PONG');
    }
  }

  async get(key: string): Promise<string | null> {
    return this.#client.get(key);
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.#client.set(key, value, 'EX', Math.max(1, Math.ceil(ttlSeconds)));
  }

  async setIfAbsent(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.#client.set(
      key,
      value,
      'EX',
      Math.max(1, Math.ceil(ttlSeconds)),
      'NX',
    );
    return result === 'OK';
  }

  async delete(key: string): Promise<void> {
    await this.#client.del(key);
  }

  /**
   * Fixed-window counter used by the API rate limiter. The TTL is set only on
   * the first increment, so the window does not slide on every request.
   */
  async increment(key: string, windowSeconds: number): Promise<{ count: number; ttl: number }> {
    const results = await this.#client
      .multi()
      .incr(key)
      .ttl(key)
      .exec();
    const count = Number(results?.[0]?.[1] ?? 0);
    let ttl = Number(results?.[1]?.[1] ?? -1);
    if (ttl < 0) {
      await this.#client.expire(key, Math.max(1, Math.ceil(windowSeconds)));
      ttl = Math.max(1, Math.ceil(windowSeconds));
    }
    return { count, ttl };
  }

  async close(): Promise<void> {
    if (this.#client.status !== 'end') {
      await this.#client.quit().catch(() => this.#client.disconnect());
    }
  }
}
