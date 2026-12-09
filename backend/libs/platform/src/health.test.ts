import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HealthService } from './health.js';

describe('HealthService', () => {
  it('reports ok when both dependencies answer', async () => {
    const service = new HealthService({
      database: { ping: async () => undefined },
      redis: { ping: async () => undefined },
    });
    const report = await service.check();
    assert.equal(report.status, 'ok');
    assert.deepEqual(
      report.checks.map((check) => [check.name, check.status]),
      [
        ['database', 'ok'],
        ['redis', 'ok'],
      ],
    );
  });

  it('reports degraded and the failure for a dependency', async () => {
    const service = new HealthService({
      database: { ping: async () => undefined },
      redis: {
        ping: async () => {
          throw new Error('connection refused');
        },
      },
    });
    const report = await service.check();
    assert.equal(report.status, 'degraded');
    assert.equal(report.checks[1]?.status, 'degraded');
    assert.equal(report.checks[1]?.error, 'connection refused');
  });

  it('times out a dependency that never answers', async () => {
    const service = new HealthService(
      {
        database: { ping: () => new Promise<void>(() => undefined) },
        redis: { ping: async () => undefined },
      },
      10,
    );
    const report = await service.check();
    assert.equal(report.status, 'degraded');
    assert.match(report.checks[0]?.error ?? '', /timed out/);
  });
});
