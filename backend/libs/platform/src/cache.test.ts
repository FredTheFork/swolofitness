import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Redis } from 'ioredis';
import { Cache, createRedisClient, redisRetryDelay } from './cache.js';

describe('redisRetryDelay', () => {
  it('always returns a delay so a restarted Redis is reconnected', () => {
    for (const attempt of [1, 2, 5, 50, 1_000]) {
      const delay = redisRetryDelay(attempt);
      assert.equal(typeof delay, 'number');
      assert.ok(delay > 0, `attempt ${String(attempt)} must schedule a retry`);
    }
  });

  it('caps the backoff so recovery stays fast', () => {
    assert.equal(redisRetryDelay(1), 200);
    assert.equal(redisRetryDelay(10), 2_000);
    assert.equal(redisRetryDelay(1_000), 2_000);
  });
});

/** A minimal client double: only the members Cache touches. */
function fakeRedis(
  options: { status?: string; ping?: () => Promise<string> } = {},
): { client: Redis; events: string[] } {
  const events: string[] = [];
  const client = {
    status: options.status ?? 'ready',
    on: () => undefined,
    connect: async () => {
      events.push('connect');
      client.status = 'ready';
    },
    ping: options.ping ?? (async () => {
      events.push('ping');
      return 'PONG';
    }),
  };
  return { client: client as unknown as Redis, events };
}

describe('Redis reconnect configuration', () => {
  it('gives the real client the bounded strategy instead of stopping at null', () => {
    const client = createRedisClient({
      url: 'redis://127.0.0.1:6399',
      connectionName: 'swolo-test',
    });
    try {
      assert.equal(client.options.retryStrategy, redisRetryDelay);
      assert.equal(client.options.lazyConnect, true);
      assert.equal(client.options.maxRetriesPerRequest, 1);
    } finally {
      client.disconnect();
    }
  });

  it('connects from `end` before pinging, so a dropped client recovers', async () => {
    const { client, events } = fakeRedis({ status: 'end' });
    const cache = new Cache({ url: 'redis://unused:6399', connectionName: 'test' }, client);
    await cache.ping();
    assert.deepEqual(events, ['connect', 'ping']);
  });

  it('connects from `wait` before pinging', async () => {
    const { client, events } = fakeRedis({ status: 'wait' });
    const cache = new Cache({ url: 'redis://unused:6399', connectionName: 'test' }, client);
    await cache.ping();
    assert.deepEqual(events, ['connect', 'ping']);
  });

  it('does not reconnect a ready client', async () => {
    const { client, events } = fakeRedis({ status: 'ready' });
    const cache = new Cache({ url: 'redis://unused:6399', connectionName: 'test' }, client);
    await cache.ping();
    assert.deepEqual(events, ['ping']);
  });

  it('surfaces a non-PONG reply as a failure', async () => {
    const { client } = fakeRedis({ ping: async () => 'LOADING' });
    const cache = new Cache({ url: 'redis://unused:6399', connectionName: 'test' }, client);
    await assert.rejects(cache.ping(), /did not answer PONG/);
  });
});
