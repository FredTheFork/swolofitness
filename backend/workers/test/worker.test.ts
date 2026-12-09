import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_TTL_SECONDS,
  heartbeatKey,
  DOMAIN_QUEUE,
  SYSTEM_QUEUE,
} from '../src/worker.js';
import { createTestConfig } from '@swolo/platform';

describe('worker runtime constants', () => {
  it('uses an environment-scoped heartbeat key', () => {
    const config = createTestConfig();
    assert.equal(heartbeatKey(config), 'swolo:local:worker:heartbeat');
    assert.equal(SYSTEM_QUEUE, 'system');
    assert.equal(DOMAIN_QUEUE, 'swolo');
    assert.ok(HEARTBEAT_TTL_SECONDS > HEARTBEAT_INTERVAL_MS / 1000);
  });
});
