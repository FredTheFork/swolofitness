import { createHash, createHmac } from 'node:crypto';

/**
 * AWS Signature Version 4, implemented on node:crypto only. The platform runs
 * without the AWS SDK so a local checkout stays installable offline and every
 * signed byte is visible in review.
 */

export interface AwsCredentials {
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly sessionToken?: string;
}

export interface AwsSignOptions {
  readonly method: string;
  /** Absolute URL. Its path is used as the canonical URI, so callers must
   *  percent-encode object keys before building it. */
  readonly url: string;
  readonly region: string;
  readonly service: string;
  readonly credentials: AwsCredentials;
  readonly headers?: Record<string, string>;
  readonly body?: Buffer | string;
  readonly now?: Date;
}

export interface AwsPresignOptions extends Omit<AwsSignOptions, 'body'> {
  readonly expiresSeconds: number;
  readonly payloadHash?: string;
}

const ALGORITHM = 'AWS4-HMAC-SHA256';
const UNSIGNED_PAYLOAD = 'UNSIGNED-PAYLOAD';

/** RFC 3986 encoding, as SigV4 requires (encodeURIComponent is close but not exact). */
export function awsUriEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function encodeKeyPath(key: string): string {
  return key.split('/').map((part) => awsUriEncode(part)).join('/');
}

export function sha256Hex(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex');
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}

function amzDate(now: Date): { timestamp: string; date: string } {
  const timestamp = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { timestamp, date: timestamp.slice(0, 8) };
}

function signingKey(
  credentials: AwsCredentials,
  date: string,
  region: string,
  service: string,
): Buffer {
  return hmac(
    hmac(hmac(hmac(`AWS4${credentials.secretAccessKey}`, date), region), service),
    'aws4_request',
  );
}

function canonicalQuery(entries: readonly [string, string][]): string {
  return entries
    .map(([key, value]) => [awsUriEncode(key), awsUriEncode(value)] as const)
    .sort(([aKey, aValue], [bKey, bValue]) =>
      aKey === bKey ? aValue.localeCompare(bValue) : aKey.localeCompare(bKey),
    )
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
}

function canonicalHeaders(
  headers: Readonly<Record<string, string>>,
): { block: string; signed: string } {
  const names = Object.keys(headers)
    .map((name) => name.toLowerCase())
    .sort();
  const block = names
    .map((name) => `${name}:${String(headers[name]).trim().replace(/\s+/g, ' ')}\n`)
    .join('');
  return { block, signed: names.join(';') };
}

function signatureFor(
  credentials: AwsCredentials,
  timestamp: string,
  date: string,
  region: string,
  service: string,
  canonicalRequest: string,
): string {
  const scope = `${date}/${region}/${service}/aws4_request`;
  const stringToSign = [ALGORITHM, timestamp, scope, sha256Hex(canonicalRequest)].join('\n');
  return hmac(signingKey(credentials, date, region, service), stringToSign).toString('hex');
}

/**
 * Query-string authentication ("presigning"). The URL is returned with the
 * signature appended and is valid for `expiresSeconds` (S3 maximum 604800).
 */
export function presignAwsUrl(options: AwsPresignOptions): string {
  const url = new URL(options.url);
  const now = options.now ?? new Date();
  const { timestamp, date } = amzDate(now);
  const scope = `${date}/${options.region}/${options.service}/aws4_request`;

  const extraHeaders: Record<string, string> = {};
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    extraHeaders[name.toLowerCase()] = value;
  }
  const headers: Record<string, string> = { host: url.host, ...extraHeaders };
  const canonical = canonicalHeaders(headers);

  const queryEntries: [string, string][] = [
    ['X-Amz-Algorithm', ALGORITHM],
    ['X-Amz-Credential', `${options.credentials.accessKeyId}/${scope}`],
    ['X-Amz-Date', timestamp],
    ['X-Amz-Expires', String(Math.max(1, Math.floor(options.expiresSeconds)))],
    ['X-Amz-SignedHeaders', canonical.signed],
  ];
  if (options.credentials.sessionToken) {
    queryEntries.push(['X-Amz-Security-Token', options.credentials.sessionToken]);
  }
  const query = canonicalQuery(queryEntries);

  const canonicalRequest = [
    options.method.toUpperCase(),
    url.pathname || '/',
    query,
    canonical.block,
    canonical.signed,
    options.payloadHash ?? UNSIGNED_PAYLOAD,
  ].join('\n');

  const signature = signatureFor(
    options.credentials,
    timestamp,
    date,
    options.region,
    options.service,
    canonicalRequest,
  );
  return `${url.origin}${url.pathname}?${query}&X-Amz-Signature=${signature}`;
}

/**
 * Header authentication for service APIs (SQS, SES, Secrets Manager, S3
 * object operations). Returns the headers to send, without `host` — fetch sets
 * that from the URL.
 */
export function signAwsRequest(options: AwsSignOptions): Record<string, string> {
  const url = new URL(options.url);
  const now = options.now ?? new Date();
  const { timestamp, date } = amzDate(now);
  const payloadHash = sha256Hex(options.body ?? '');
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    headers[name.toLowerCase()] = value;
  }
  headers.host = url.host;
  headers['x-amz-date'] = timestamp;
  headers['x-amz-content-sha256'] = payloadHash;
  if (options.credentials.sessionToken) {
    headers['x-amz-security-token'] = options.credentials.sessionToken;
  }
  const canonical = canonicalHeaders(headers);
  const canonicalRequest = [
    options.method.toUpperCase(),
    url.pathname || '/',
    url.search ? url.search.slice(1) : '',
    canonical.block,
    canonical.signed,
    payloadHash,
  ].join('\n');
  const signature = signatureFor(
    options.credentials,
    timestamp,
    date,
    options.region,
    options.service,
    canonicalRequest,
  );
  const sendable: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (name !== 'host') sendable[name] = value;
  }
  return {
    ...sendable,
    authorization: `${ALGORITHM} Credential=${options.credentials.accessKeyId}/${date}/${options.region}/${options.service}/aws4_request, SignedHeaders=${canonical.signed}, Signature=${signature}`,
  };
}
