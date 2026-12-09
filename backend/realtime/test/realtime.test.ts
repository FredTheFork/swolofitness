import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, describe, it } from 'node:test';
import { createTestConfig } from '@swolo/platform';
import { SignJWT } from 'jose';
import { WebSocket } from 'ws';
import { createRealtimeServer, type RealtimeServer } from '../src/server.js';

const config = createTestConfig();
let server: RealtimeServer;
let port: number;

async function token(overrides: Record<string, unknown> = {}): Promise<string> {
  return new SignJWT({ sid: 'session-1', typ: 'access', ...overrides })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('8f0f7f6e-8a2d-4f37-8ad2-63e8f6df1d0e')
    .setIssuer(config.jwtIssuer)
    .setAudience(config.jwtAudience)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(config.jwtSigningKey));
}

async function connect(authorization?: string, headers: Record<string, string> = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/v1/socket`, {
    headers: {
      ...(authorization ? { authorization } : {}),
      ...headers,
    },
  });
  await once(ws, 'open');
  return ws;
}

async function nextJson(ws: WebSocket): Promise<Record<string, unknown>> {
  const [data] = (await once(ws, 'message')) as [Buffer];
  return JSON.parse(data.toString()) as Record<string, unknown>;
}

before(async () => {
  server = createRealtimeServer({
    config,
    cache: { ping: async () => undefined },
  });
  const listening = await server.start(0, '127.0.0.1');
  port = listening.port;
});

after(async () => {
  await server.stop();
});

describe('realtime gateway', () => {
  it('serves health endpoints', async () => {
    const response = await fetch(`http://127.0.0.1:${String(port)}/health/ready`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  });

  it('rejects an upgrade without a bearer token', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/v1/socket`);
    ws.on('error', () => undefined);
    const [, response] = (await once(ws, 'unexpected-response')) as [
      unknown,
      { statusCode: number },
    ];
    assert.equal(response.statusCode, 401);
    ws.terminate();
  });

  it('rejects a query-string token', async () => {
    const accessToken = await token();
    const ws = new WebSocket(
      `ws://127.0.0.1:${String(port)}/v1/socket?access_token=${accessToken}`,
    );
    ws.on('error', () => undefined);
    const [, response] = (await once(ws, 'unexpected-response')) as [
      unknown,
      { statusCode: number },
    ];
    assert.equal(response.statusCode, 401);
    ws.terminate();
  });

  it('rejects a browser Origin even with a valid token', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/v1/socket`, {
      headers: {
        authorization: `Bearer ${await token()}`,
        origin: 'https://evil.example',
      },
    });
    ws.on('error', () => undefined);
    const [, response] = (await once(ws, 'unexpected-response')) as [
      unknown,
      { statusCode: number },
    ];
    assert.equal(response.statusCode, 403);
    ws.terminate();
  });

  it('rejects an invalid token', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/v1/socket`, {
      headers: { authorization: 'Bearer not-a-token' },
    });
    ws.on('error', () => undefined);
    const [, response] = (await once(ws, 'unexpected-response')) as [
      unknown,
      { statusCode: number },
    ];
    assert.equal(response.statusCode, 401);
    ws.terminate();
  });

  it('completes hello and answers with a contract ready envelope', async () => {
    const ws = await connect(`Bearer ${await token()}`);
    ws.send(
      JSON.stringify({
        id: 'evt_01J0ABCDEFGHJKMNPQRSTVWXYZ',
        type: 'hello',
        v: 1,
        ts: new Date().toISOString(),
        data: {
          device_id: '8f0f7f6e-8a2d-4f37-8ad2-63e8f6df1d0e',
          app_version: '0.1.0',
        },
      }),
    );

    const ready = await nextJson(ws);
    assert.equal(ready.type, 'ready');
    assert.equal(ready.v, 1);
    assert.match(String(ready.id), /^evt_[0-9A-HJKMNP-TV-Z]{26}$/);
    const data = ready.data as Record<string, unknown>;
    assert.equal(data.heartbeat_interval_s, 25);
    assert.equal(typeof data.connection_id, 'string');
    assert.equal(typeof data.server_time, 'string');
    ws.close();
  });

  it('acknowledges a conversation subscription', async () => {
    const ws = await connect(`Bearer ${await token()}`);
    const hello = {
      id: 'evt_01J0ABCDEFGHJKMNPQRSTVWXY0',
      type: 'hello',
      v: 1,
      ts: new Date().toISOString(),
      data: {
        device_id: '8f0f7f6e-8a2d-4f37-8ad2-63e8f6df1d0e',
        app_version: '0.1.0',
      },
    };
    ws.send(JSON.stringify(hello));
    await nextJson(ws);
    ws.send(
      JSON.stringify({
        id: 'evt_01J0ABCDEFGHJKMNPQRSTVWXY1',
        type: 'subscribe',
        v: 1,
        ts: new Date().toISOString(),
        data: { topic: 'user:8f0f7f6e-8a2d-4f37-8ad2-63e8f6df1d0e' },
      }),
    );
    const subscribed = await nextJson(ws);
    assert.equal(subscribed.type, 'subscribed');
    assert.deepEqual(
      (subscribed.data as Record<string, unknown>).topics,
      ['user:8f0f7f6e-8a2d-4f37-8ad2-63e8f6df1d0e'],
    );
    ws.close();
  });

  it('accepts a legacy conversation subscription and acknowledges an event id', async () => {
    const ws = await connect(`Bearer ${await token()}`);
    ws.send(
      JSON.stringify({
        id: 'evt_01J0ABCDEFGHJKMNPQRSTVWXY2',
        type: 'hello',
        v: 1,
        ts: new Date().toISOString(),
        data: {
          device_id: '8f0f7f6e-8a2d-4f37-8ad2-63e8f6df1d0e',
          app_version: '0.1.0',
        },
      }),
    );
    await nextJson(ws);
    ws.send(
      JSON.stringify({
        id: 'evt_01J0ABCDEFGHJKMNPQRSTVWXY3',
        type: 'subscribe',
        v: 1,
        ts: new Date().toISOString(),
        data: {
          conversation_ids: [
            '8f0f7f6e-8a2d-4f37-8ad2-63e8f6df1d0e',
            'conversation:6f0f7f6e-8a2d-4f37-8ad2-63e8f6df1d0e',
          ],
        },
      }),
    );
    const subscribed = await nextJson(ws);
    assert.deepEqual((subscribed.data as Record<string, unknown>).conversation_ids, [
      'conversation:8f0f7f6e-8a2d-4f37-8ad2-63e8f6df1d0e',
      'conversation:6f0f7f6e-8a2d-4f37-8ad2-63e8f6df1d0e',
    ]);
    ws.send(
      JSON.stringify({
        id: 'evt_01J0ABCDEFGHJKMNPQRSTVWXY4',
        type: 'ack',
        v: 1,
        ts: new Date().toISOString(),
        data: { event_id: 'evt_01J0ABCDEFGHJKMNPQRSTVWXY5' },
      }),
    );
    const acknowledged = await nextJson(ws);
    assert.equal(acknowledged.type, 'ack');
    assert.equal(
      (acknowledged.data as Record<string, unknown>).event_id,
      'evt_01J0ABCDEFGHJKMNPQRSTVWXY5',
    );
    ws.close();
  });
});
