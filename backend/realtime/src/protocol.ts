import { randomBytes, randomUUID } from 'node:crypto';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const EVENT_ID_PATTERN = /^evt_[0-9A-HJKMNP-TV-Z]{26}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface ClientEnvelope {
  readonly id: string;
  readonly type: string;
  readonly v: 1;
  readonly ts: string;
  readonly topic?: string;
  readonly seq?: number | null;
  readonly data: Record<string, unknown>;
}

export interface ServerEnvelope {
  readonly id: string;
  readonly type: string;
  readonly v: 1;
  readonly ts: string;
  readonly topic?: string;
  readonly seq?: number | null;
  readonly data: Record<string, unknown>;
}

export function newEventId(): string {
  const bytes = randomBytes(26);
  let value = 'evt_';
  for (const byte of bytes) {
    value += CROCKFORD[byte % CROCKFORD.length];
  }
  return value;
}

export function now(): string {
  return new Date().toISOString();
}

export function readyEnvelope(
  connectionId: string,
  heartbeatIntervalSeconds: number,
): ServerEnvelope {
  return {
    id: newEventId(),
    type: 'ready',
    v: 1,
    ts: now(),
    data: {
      server_time: now(),
      heartbeat_interval_s: heartbeatIntervalSeconds,
      connection_id: connectionId,
    },
  };
}

export function errorEnvelope(
  code: string,
  message: string,
  retryable = false,
): ServerEnvelope {
  return {
    id: newEventId(),
    type: 'error',
    v: 1,
    ts: now(),
    data: { code, message, retryable },
  };
}

export function parseClientEnvelope(raw: string): ClientEnvelope {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new ProtocolError('invalid_json', 'Message must be valid JSON');
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ProtocolError('invalid_envelope', 'Message must be an object');
  }

  const record = value as Record<string, unknown>;
  if (record.v !== 1) {
    throw new ProtocolError('unsupported_version', 'Protocol version must be 1');
  }
  if (typeof record.id !== 'string' || !EVENT_ID_PATTERN.test(record.id)) {
    throw new ProtocolError('invalid_envelope', 'A valid event id is required');
  }
  if (typeof record.type !== 'string' || record.type.length === 0) {
    throw new ProtocolError('invalid_envelope', 'A message type is required');
  }
  if (typeof record.ts !== 'string' || Number.isNaN(Date.parse(record.ts))) {
    throw new ProtocolError('invalid_envelope', 'A valid timestamp is required');
  }
  if (!record.data || typeof record.data !== 'object' || Array.isArray(record.data)) {
    throw new ProtocolError('invalid_envelope', 'Data must be an object');
  }

  return {
    id: record.id,
    type: record.type,
    v: 1,
    ts: record.ts,
    ...(typeof record.topic === 'string' ? { topic: record.topic } : {}),
    ...(typeof record.seq === 'number' || record.seq === null
      ? { seq: record.seq }
      : {}),
    data: record.data as Record<string, unknown>,
  };
}

export interface HelloData {
  readonly deviceId: string;
  readonly appVersion: string;
}

export function parseHello(envelope: ClientEnvelope): HelloData {
  const { device_id: deviceId, app_version: appVersion } = envelope.data;
  if (typeof deviceId !== 'string' || !UUID_PATTERN.test(deviceId)) {
    throw new ProtocolError('invalid_hello', 'device_id must be a UUID');
  }
  if (typeof appVersion !== 'string' || appVersion.length > 64 || appVersion.length === 0) {
    throw new ProtocolError('invalid_hello', 'app_version is required');
  }
  return { deviceId, appVersion };
}

export class ProtocolError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ProtocolError';
  }
}

export function newConnectionId(): string {
  return randomUUID();
}
