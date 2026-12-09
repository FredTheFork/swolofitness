import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { Cache, type AppConfig, type HealthProbe } from '@swolo/platform';
import { Redis } from 'ioredis';
import { pino, type Logger } from 'pino';
import { WebSocket, WebSocketServer } from 'ws';
import {
  AuthenticationError,
  verifyUpgrade,
  type RealtimePrincipal,
} from './auth.js';
import {
  errorEnvelope,
  newConnectionId,
  newEventId,
  parseClientEnvelope,
  parseHello,
  ProtocolError,
  readyEnvelope,
  type ServerEnvelope,
} from './protocol.js';

const SOCKET_PATH = '/v1/socket';
const MAX_CONNECTIONS_PER_USER = 5;
const HELLO_TIMEOUT_MS = 10_000;

interface ConnectionState {
  readonly id: string;
  readonly principal: RealtimePrincipal;
  readonly socket: WebSocket;
  readonly connectedAt: number;
  deviceId: string | null;
  ready: boolean;
  alive: boolean;
  readonly topics: Set<string>;
  helloTimer?: NodeJS.Timeout;
}

export interface RealtimeServerOptions {
  readonly config: AppConfig;
  readonly cache?: HealthProbe;
  readonly logger?: Logger;
}

export interface RealtimeServer {
  start(port?: number, bind?: string): Promise<{ port: number; bind: string }>;
  stop(): Promise<void>;
}

function json(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
  });
  response.end(payload);
}

function rejectUpgrade(socket: Duplex, status: number, message: string): void {
  const body = JSON.stringify({ status, code: 'unauthenticated', detail: message });
  const statusText = status === 401 ? 'Unauthorized' : status === 404 ? 'Not Found' : 'Forbidden';
  socket.write(
    `HTTP/1.1 ${String(status)} ${statusText}\r\n` +
      'Content-Type: application/json\r\n' +
      `Content-Length: ${String(Buffer.byteLength(body))}\r\n` +
      'Cache-Control: no-store\r\n' +
      'Connection: close\r\n\r\n' +
      body,
  );
  socket.destroy();
}

function send(socket: WebSocket, envelope: ServerEnvelope): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(envelope));
  }
}

export function createRealtimeServer(
  options: RealtimeServerOptions,
): RealtimeServer {
  const { config } = options;
  const logger =
    options.logger ??
    pino({
      level: config.logLevel,
      base: {
        service: `${config.otelServiceName}-realtime`,
        environment: config.appEnv,
      },
      redact: {
        paths: ['req.headers.authorization', 'authorization'],
        censor: '[REDACTED]',
      },
    });
  const ownedCache = options.cache
    ? undefined
    : new Cache({ url: config.redisUrl, connectionName: 'swolo-realtime' });
  const cache = options.cache ?? ownedCache;
  if (!cache) {
    throw new Error('Realtime cache probe was not configured');
  }
  const connections = new Map<string, ConnectionState>();
  const byUser = new Map<string, Set<string>>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const subscriber = new Redis(config.redisUrl, {
    maxRetriesPerRequest: null,
    connectionName: 'swolo-realtime-subscriber',
  });
  subscriber.on('error', (error) => {
    logger.warn({ err: error }, 'realtime Redis subscriber error');
  });

  const httpServer = createServer((request, response) => {
    if (request.url === '/health/live') {
      json(response, 200, { status: 'ok', service: 'realtime' });
      return;
    }
    if (request.url === '/health/ready') {
      cache
        .ping()
        .then(() => json(response, 200, { status: 'ok' }))
        .catch(() => json(response, 503, { status: 'degraded' }));
      return;
    }
    json(response, 404, { status: 404, code: 'not_found' });
  });

  function remove(state: ConnectionState): void {
    connections.delete(state.id);
    const userConnections = byUser.get(state.principal.userId);
    userConnections?.delete(state.id);
    if (userConnections?.size === 0) {
      byUser.delete(state.principal.userId);
    }
    if (state.helloTimer) {
      clearTimeout(state.helloTimer);
    }
  }

  function close(state: ConnectionState, code: number, reason: string): void {
    try {
      state.socket.close(code, reason.slice(0, 120));
    } catch {
      state.socket.terminate();
    }
    remove(state);
  }

  async function upgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://realtime.local');
    if (url.pathname !== SOCKET_PATH) {
      rejectUpgrade(socket, 404, 'Not found');
      return;
    }
    if (request.headers.origin) {
      // Native clients have no browser Origin. Rejecting browser upgrades keeps
      // a stolen header-token from becoming a cross-site WebSocket channel.
      rejectUpgrade(socket, 403, 'Browser origins are not accepted');
      return;
    }

    let principal: RealtimePrincipal;
    try {
      principal = await verifyUpgrade(request.headers.authorization, config);
    } catch (error) {
      const message =
        error instanceof AuthenticationError ? error.message : 'Authentication failed';
      rejectUpgrade(socket, 401, message);
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request, principal);
    });
  }

  httpServer.on('upgrade', (request, socket, head) => {
    void upgrade(request, socket, head).catch(() => {
      rejectUpgrade(socket, 500, 'Upgrade failed');
    });
  });

  wss.on(
    'connection',
    (socket: WebSocket, _request: IncomingMessage, principal: RealtimePrincipal) => {
      const id = newConnectionId();
      const state: ConnectionState = {
        id,
        principal,
        socket,
        connectedAt: Date.now(),
        deviceId: null,
        ready: false,
        alive: true,
        topics: new Set<string>(),
      };

      const existing = byUser.get(principal.userId) ?? new Set<string>();
      if (existing.size >= MAX_CONNECTIONS_PER_USER) {
        const oldestId = existing.values().next().value;
        const oldest = oldestId ? connections.get(oldestId) : undefined;
        if (oldest) {
          close(oldest, 4429, 'Too many connections');
        }
      }
      existing.add(id);
      byUser.set(principal.userId, existing);
      connections.set(id, state);

      state.helloTimer = setTimeout(() => {
        close(state, 4408, 'hello timed out');
      }, HELLO_TIMEOUT_MS);
      state.helloTimer.unref();

      logger.info(
        { connectionId: id, userId: principal.userId },
        'realtime connection opened',
      );

      socket.on('pong', () => {
        state.alive = true;
      });

      socket.on('message', (raw) => {
        const text = Buffer.isBuffer(raw)
          ? raw.toString('utf8')
          : raw instanceof ArrayBuffer
            ? Buffer.from(raw).toString('utf8')
            : Buffer.concat(raw).toString('utf8');
        try {
          const envelope = parseClientEnvelope(text);
          if (!state.ready) {
            if (envelope.type !== 'hello') {
              throw new ProtocolError('hello_required', 'Send hello first');
            }
            const hello = parseHello(envelope);
            state.deviceId = hello.deviceId;
            state.ready = true;
            if (state.helloTimer) {
              clearTimeout(state.helloTimer);
            }
            send(socket, readyEnvelope(id, config.heartbeatIntervalSeconds));
            return;
          }

          if (envelope.type === 'hello') {
            throw new ProtocolError('already_ready', 'hello has already been sent');
          }

          if (envelope.type === 'subscribe' || envelope.type === 'unsubscribe') {
            const raw = envelope.data;
            const ids =
              Array.isArray(raw.conversation_ids)
                ? raw.conversation_ids
                : typeof raw.topic === 'string'
                  ? [raw.topic]
                  : null;
            if (!ids || !ids.every((id) => typeof id === 'string')) {
              throw new ProtocolError(
                'invalid_subscription',
                'a topic or conversation_ids array is required',
              );
            }
            const topics = ids.map((id) => {
              if (id === 'all') return 'all';
              if (/^(conversation|user|event|community|post|moment):/.test(id)) return id;
              return `conversation:${id}`;
            });
            for (const topic of topics) {
              if (envelope.type === 'subscribe') state.topics.add(topic);
              else state.topics.delete(topic);
            }
            send(socket, {
              id: newEventId(),
              type: 'subscribed',
              v: 1,
              ts: new Date().toISOString(),
              data: {
                topics: [...state.topics],
                conversation_ids: [...state.topics].filter((topic) =>
                  topic.startsWith('conversation:'),
                ),
              },
            });
            return;
          }

          if (envelope.type === 'ack') {
            const conversationId = envelope.data.conversation_id;
            const eventId = envelope.data.event_id;
            const seq = envelope.data.seq;
            if (
              (typeof conversationId !== 'string' || typeof seq !== 'number') &&
              typeof eventId !== 'string'
            ) {
              throw new ProtocolError(
                'invalid_ack',
                'event_id, or conversation_id and seq, are required',
              );
            }
            // The durable acknowledgement is the HTTP delivered/read endpoint.
            // This envelope confirms the socket received the event without
            // pretending that Redis or the socket is the source of truth.
            send(socket, {
              id: newEventId(),
              type: 'ack',
              v: 1,
              ts: new Date().toISOString(),
              ...(typeof seq === 'number' ? { seq } : {}),
              ...(typeof conversationId === 'string'
                ? { topic: `conversation:${conversationId}` }
                : {}),
              data: {
                ...(typeof conversationId === 'string' ? { conversation_id: conversationId } : {}),
                ...(typeof eventId === 'string' ? { event_id: eventId } : {}),
                ...(typeof seq === 'number' ? { seq } : {}),
              },
            });
            return;
          }

          throw new ProtocolError('unsupported_type', 'Unsupported realtime message type');
        } catch (error) {
          const protocolError =
            error instanceof ProtocolError
              ? error
              : new ProtocolError('invalid_message', 'Message could not be processed');
          send(socket, errorEnvelope(protocolError.code, protocolError.message));
          if (!state.ready) {
            close(state, 4403, protocolError.message);
          }
        }
      });

      socket.on('close', () => {
        logger.info(
          {
            connectionId: id,
            userId: principal.userId,
            durationMs: Date.now() - state.connectedAt,
          },
          'realtime connection closed',
        );
        remove(state);
      });

      socket.on('error', (error) => {
        logger.warn({ connectionId: id, err: error }, 'realtime socket error');
      });
    },
  );

  subscriber.psubscribe(`swolo:realtime:${config.appEnv}:*`).catch((error: unknown) => {
    logger.warn({ err: error }, 'realtime subscription failed');
  });
  subscriber.on('pmessage', (_pattern, channel, raw) => {
    const userId = channel.slice(channel.lastIndexOf(':') + 1);
    const targets = byUser.get(userId);
    if (!targets) return;
    let envelope: ServerEnvelope;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed.type !== 'string' || !parsed.data) return;
      envelope = parsed as unknown as ServerEnvelope;
    } catch {
      return;
    }
    for (const connectionId of targets) {
      const state = connections.get(connectionId);
      if (!state?.ready) continue;
      if (
        state.topics.size > 0 &&
        typeof envelope.topic === 'string' &&
        !state.topics.has(envelope.topic) &&
        !state.topics.has('all')
      ) {
        continue;
      }
      send(state.socket, envelope);
    }
  });

  const heartbeat = setInterval(() => {
    for (const state of connections.values()) {
      if (!state.alive) {
        close(state, 4408, 'heartbeat timeout');
        continue;
      }
      state.alive = false;
      state.socket.ping();
    }
  }, config.heartbeatIntervalSeconds * 1_000);
  heartbeat.unref();

  return {
    start(port = config.realtimePort, bind = config.realtimeBind) {
      return new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, bind, () => {
          httpServer.off('error', reject);
          const address = httpServer.address();
          if (!address || typeof address === 'string') {
            reject(new Error('Realtime listener did not expose a TCP port'));
            return;
          }
          logger.info(
            { bind, port: address.port, path: SOCKET_PATH },
            'SWOLO realtime ready',
          );
          resolve({ port: address.port, bind });
        });
      });
    },
    async stop() {
      clearInterval(heartbeat);
      for (const state of [...connections.values()]) {
        send(state.socket, {
          id: newEventId(),
          type: 'server.shutdown',
          v: 1,
          ts: new Date().toISOString(),
          data: { retry_delay_s: 5 },
        });
        state.socket.close(1001, 'server shutdown');
      }
      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });
      subscriber.disconnect();
      await new Promise<void>((resolve, reject) => {
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
      if (ownedCache) {
        await ownedCache.close();
      }
    },
  };
}
