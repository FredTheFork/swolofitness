import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

/**
 * UUIDv7: 48-bit Unix millisecond timestamp, version and variant bits, then
 * random data. Time-ordered identifiers keep B-tree inserts local without
 * exposing a sequence. The database has the same generator for rows created by
 * SQL; the application uses this one so an id is known before insert.
 */
export function uuidv7(now: number = Date.now()): string {
  const bytes = randomBytes(16);
  const timestamp = BigInt(Math.floor(now));
  bytes[0] = Number((timestamp >> 40n) & 0xffn);
  bytes[1] = Number((timestamp >> 32n) & 0xffn);
  bytes[2] = Number((timestamp >> 24n) & 0xffn);
  bytes[3] = Number((timestamp >> 16n) & 0xffn);
  bytes[4] = Number((timestamp >> 8n) & 0xffn);
  bytes[5] = Number(timestamp & 0xffn);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

/** Opaque, URL-safe token with 256 bits of entropy by default. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHmac('sha256', '').update(value).digest('hex');
}

export function hmacHex(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

export function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

export function opaqueTokenId(token: string): string {
  // Tests and logs must never receive the usable token.
  return token.split('.', 1)[0] ?? randomUUID();
}

export interface JwtClaims {
  readonly sub: string;
  readonly sid: string;
  readonly typ: 'access';
  readonly iss: string;
  readonly aud: string;
  readonly iat: number;
  readonly exp: number;
}

export interface SignJwtOptions {
  readonly issuer: string;
  readonly audience: string;
  readonly ttlSeconds: number;
  readonly now?: number;
}

function base64urlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signature(input: string, key: string): string {
  return createHmac('sha256', key).update(input).digest('base64url');
}

/**
 * HS256 JWT. The access token deliberately carries only identity and session
 * references; authorisation is resolved server-side on every request.
 */
export function signAccessToken(
  subject: string,
  sessionId: string,
  key: string,
  options: SignJwtOptions,
): string {
  const issuedAt = Math.floor(options.now ?? Date.now() / 1000);
  const header = base64urlJson({ alg: 'HS256', typ: 'JWT' });
  const payload = base64urlJson({
    sub: subject,
    sid: sessionId,
    typ: 'access',
    iss: options.issuer,
    aud: options.audience,
    iat: issuedAt,
    exp: issuedAt + options.ttlSeconds,
  } satisfies JwtClaims);
  const signingInput = `${header}.${payload}`;
  return `${signingInput}.${signature(signingInput, key)}`;
}

export class JwtError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JwtError';
  }
}

export interface VerifyJwtOptions {
  readonly issuer: string;
  readonly audience: string;
  readonly now?: number;
  readonly clockToleranceSeconds?: number;
}

export function verifyAccessToken(
  token: string,
  key: string,
  options: VerifyJwtOptions,
): JwtClaims {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new JwtError('Malformed token');
  }
  const [headerPart, payloadPart, providedSignature] = parts as [string, string, string];
  const expected = signature(`${headerPart}.${payloadPart}`, key);
  if (!constantTimeEqual(expected, providedSignature)) {
    throw new JwtError('Invalid signature');
  }

  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
  } catch {
    throw new JwtError('Malformed token payload');
  }

  if (
    typeof header !== 'object' ||
    header === null ||
    (header as { alg?: unknown }).alg !== 'HS256'
  ) {
    throw new JwtError('Unsupported token algorithm');
  }
  if (typeof payload !== 'object' || payload === null) {
    throw new JwtError('Malformed token claims');
  }

  const claims = payload as Partial<JwtClaims>;
  if (claims.typ !== 'access') {
    throw new JwtError('Access token required');
  }
  if (typeof claims.sub !== 'string' || typeof claims.sid !== 'string') {
    throw new JwtError('Missing identity claims');
  }
  if (claims.iss !== options.issuer || claims.aud !== options.audience) {
    throw new JwtError('Token issuer or audience mismatch');
  }
  if (typeof claims.iat !== 'number' || typeof claims.exp !== 'number') {
    throw new JwtError('Missing token timestamps');
  }

  const now = Math.floor(options.now ?? Date.now() / 1000);
  const tolerance = options.clockToleranceSeconds ?? 5;
  if (claims.exp + tolerance < now) {
    throw new JwtError('Token expired');
  }
  if (claims.iat - tolerance > now) {
    throw new JwtError('Token issued in the future');
  }

  return claims as JwtClaims;
}

/** Age band derived at read time; dates of birth never leave the database. */
export function ageBand(dateOfBirth: string, today = new Date()): string {
  const dob = new Date(`${dateOfBirth}T00:00:00Z`);
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const month = today.getUTCMonth() - dob.getUTCMonth();
  if (month < 0 || (month === 0 && today.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  if (age < 25) return '18-24';
  if (age < 35) return '25-34';
  if (age < 45) return '35-44';
  if (age < 55) return '45-54';
  return '55+';
}

export function isAdult(dateOfBirth: string, today = new Date()): boolean {
  const dob = new Date(`${dateOfBirth}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) return false;
  const cutoff = new Date(
    Date.UTC(today.getUTCFullYear() - 18, today.getUTCMonth(), today.getUTCDate()),
  );
  return dob <= cutoff;
}
