import type { AwsCredentials } from './sigv4.js';

interface MetadataCredentials {
  readonly AccessKeyId?: unknown;
  readonly SecretAccessKey?: unknown;
  readonly Token?: unknown;
  readonly Expiration?: unknown;
}

interface CachedCredentials {
  readonly credentials: AwsCredentials;
  readonly expiresAt: number;
}

const REFRESH_WINDOW_MS = 5 * 60_000;
const METADATA_TIMEOUT_MS = 2_000;

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(METADATA_TIMEOUT_MS) });
}

function parseMetadata(value: MetadataCredentials): CachedCredentials {
  const accessKeyId = typeof value.AccessKeyId === 'string' ? value.AccessKeyId : '';
  const secretAccessKey =
    typeof value.SecretAccessKey === 'string' ? value.SecretAccessKey : '';
  if (!accessKeyId || !secretAccessKey) {
    throw new Error('AWS metadata returned incomplete credentials');
  }
  const expiresAt =
    typeof value.Expiration === 'string' ? Date.parse(value.Expiration) : Date.now() + 15 * 60_000;
  return {
    credentials: {
      accessKeyId,
      secretAccessKey,
      ...(typeof value.Token === 'string' ? { sessionToken: value.Token } : {}),
    },
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + 15 * 60_000,
  };
}

async function containerCredentials(): Promise<CachedCredentials | null> {
  const relative = process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI;
  const full = process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI;
  if (!relative && !full) return null;
  const url = relative ? `http://169.254.170.2${relative}` : (full as string);
  const headers: Record<string, string> = {};
  if (process.env.AWS_CONTAINER_AUTHORIZATION_TOKEN) {
    headers.authorization = process.env.AWS_CONTAINER_AUTHORIZATION_TOKEN;
  }
  const response = await fetchWithTimeout(url, { headers });
  if (!response.ok) throw new Error(`AWS container credentials returned ${String(response.status)}`);
  return parseMetadata((await response.json()) as MetadataCredentials);
}

async function instanceCredentials(): Promise<CachedCredentials> {
  const tokenResponse = await fetchWithTimeout(
    'http://169.254.169.254/latest/api/token',
    {
      method: 'PUT',
      headers: { 'x-aws-ec2-metadata-token-ttl-seconds': '21600' },
    },
  );
  if (!tokenResponse.ok) throw new Error('AWS instance metadata token request failed');
  const token = await tokenResponse.text();
  const headers = { 'x-aws-ec2-metadata-token': token };
  const roleResponse = await fetchWithTimeout(
    'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
    { headers },
  );
  if (!roleResponse.ok) throw new Error('AWS instance metadata role request failed');
  const role = (await roleResponse.text()).trim().split('\n')[0];
  if (!role) throw new Error('AWS instance metadata returned no role');
  const credentialsResponse = await fetchWithTimeout(
    `http://169.254.169.254/latest/meta-data/iam/security-credentials/${encodeURIComponent(role)}`,
    { headers },
  );
  if (!credentialsResponse.ok) throw new Error('AWS instance metadata credentials request failed');
  return parseMetadata((await credentialsResponse.json()) as MetadataCredentials);
}

/**
 * Credentials for AWS adapters. Static keys are used when supplied; otherwise
 * the ECS task role or EC2 instance profile is used. The value is cached and
 * refreshed in the background, so a presigned URL can be generated without an
 * await in a request path.
 */
export class AwsCredentialProvider {
  private cached: CachedCredentials | null = null;
  private refreshing: Promise<CachedCredentials> | null = null;

  constructor(private readonly staticCredentials?: AwsCredentials) {}

  peek(): AwsCredentials {
    if (this.staticCredentials) return this.staticCredentials;
    if (!this.cached) {
      throw new Error('AWS credentials have not been loaded');
    }
    return this.cached.credentials;
  }

  async get(): Promise<AwsCredentials> {
    if (this.staticCredentials) return this.staticCredentials;
    if (this.cached && this.cached.expiresAt - Date.now() > REFRESH_WINDOW_MS) {
      return this.cached.credentials;
    }
    return (await this.refresh()).credentials;
  }

  private refresh(): Promise<CachedCredentials> {
    this.refreshing ??= (async () => {
      const fromContainer = await containerCredentials();
      const loaded = fromContainer ?? (await instanceCredentials());
      this.cached = loaded;
      return loaded;
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  /** Keeps a presigning path from signing with an almost-expired key. */
  ensureFresh(): void {
    if (this.staticCredentials || !this.cached) return;
    if (this.cached.expiresAt - Date.now() < REFRESH_WINDOW_MS && !this.refreshing) {
      void this.refresh().catch(() => undefined);
    }
  }
}
