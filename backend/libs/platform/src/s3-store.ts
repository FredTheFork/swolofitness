import type { AppConfig } from './config/env.js';
import { LocalStore, type LocalStoreArea } from './local-store.js';
import { AwsCredentialProvider } from './aws/credentials.js';
import { encodeKeyPath, presignAwsUrl, signAwsRequest } from './aws/sigv4.js';

export interface PresignedUpload {
  readonly url: string;
  readonly headers: Record<string, string>;
}

/**
 * S3-compatible object storage. Selected by STORAGE_DRIVER=s3. It signs with
 * SigV4 directly, so no AWS SDK is installed and the signatures are testable.
 *
 * Downloads and uploads never pass through the API: the API hands a client a
 * short-lived presigned URL. A local token route (`/_local/...`) remains the
 * local adapter's job.
 */
export class S3Store extends LocalStore {
  override readonly isLocal: boolean = false;
  private readonly bucket: string;
  private readonly region: string;
  private readonly credentials: AwsCredentialProvider;

  constructor(private readonly config: AppConfig) {
    // The local roots are unused: every LocalStore method is overridden below.
    super({ media: '', exports: '' }, config.jwtSigningKey);
    if (!config.s3Bucket || !config.s3Region) {
      throw new Error('STORAGE_DRIVER=s3 requires S3_BUCKET and S3_REGION');
    }
    this.bucket = config.s3Bucket;
    this.region = config.s3Region;
    this.credentials = new AwsCredentialProvider(
      config.s3AccessKeyId && config.s3SecretAccessKey
        ? {
            accessKeyId: config.s3AccessKeyId,
            secretAccessKey: config.s3SecretAccessKey,
          }
        : undefined,
    );
  }

  /** Loads credentials before the first request so presigning can be synchronous. */
  async init(): Promise<void> {
    await this.credentials.get();
  }

  private key(area: LocalStoreArea, key: string): string {
    if (!key || key.split('/').some((part) => part.length === 0 || part === '..')) {
      throw new Error('Invalid storage key');
    }
    return `${area}/${key}`;
  }

  private objectUrl(fullKey: string): string {
    const path = encodeKeyPath(fullKey);
    if (this.config.s3Endpoint) {
      return `${this.config.s3Endpoint.replace(/\/+$/, '')}/${this.bucket}/${path}`;
    }
    return `https://${this.bucket}.s3.${this.region}.amazonaws.com/${path}`;
  }

  private get ttlSeconds(): number {
    return this.config.s3SignedUrlTtlSeconds;
  }

  presignPut(
    area: LocalStoreArea,
    key: string,
    contentType: string,
    ttlSeconds = 900,
  ): PresignedUpload {
    this.credentials.ensureFresh();
    const url = presignAwsUrl({
      method: 'PUT',
      url: this.objectUrl(this.key(area, key)),
      region: this.region,
      service: 's3',
      credentials: this.credentials.peek(),
      headers: { 'content-type': contentType },
      expiresSeconds: ttlSeconds,
    });
    return { url, headers: { 'content-type': contentType } };
  }

  presignGet(area: LocalStoreArea, key: string, ttlSeconds = this.ttlSeconds): string {
    this.credentials.ensureFresh();
    return presignAwsUrl({
      method: 'GET',
      url: this.objectUrl(this.key(area, key)),
      region: this.region,
      service: 's3',
      credentials: this.credentials.peek(),
      expiresSeconds: ttlSeconds,
    });
  }

  override async write(area: LocalStoreArea, key: string, data: Buffer): Promise<void> {
    const url = this.objectUrl(this.key(area, key));
    const headers = signAwsRequest({
      method: 'PUT',
      url,
      region: this.region,
      service: 's3',
      credentials: await this.credentials.get(),
      headers: {
        'content-type': 'application/octet-stream',
        ...(this.config.s3KmsKeyId
          ? {
              'x-amz-server-side-encryption': 'aws:kms',
              'x-amz-server-side-encryption-aws-kms-key-id': this.config.s3KmsKeyId,
            }
          : { 'x-amz-server-side-encryption': 'AES256' }),
      },
      body: data,
    });
    const response = await fetch(url, { method: 'PUT', headers, body: data });
    if (!response.ok) {
      throw new Error(`S3 PUT failed with ${String(response.status)}`);
    }
  }

  override async read(area: LocalStoreArea, key: string): Promise<Buffer> {
    const url = this.objectUrl(this.key(area, key));
    const headers = signAwsRequest({
      method: 'GET',
      url,
      region: this.region,
      service: 's3',
      credentials: await this.credentials.get(),
    });
    const response = await fetch(url, { method: 'GET', headers });
    if (!response.ok) {
      throw new Error(`S3 GET failed with ${String(response.status)}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }

  override async delete(area: LocalStoreArea, key: string): Promise<void> {
    const url = this.objectUrl(this.key(area, key));
    const headers = signAwsRequest({
      method: 'DELETE',
      url,
      region: this.region,
      service: 's3',
      credentials: await this.credentials.get(),
    });
    const response = await fetch(url, { method: 'DELETE', headers });
    if (!response.ok && response.status !== 404) {
      throw new Error(`S3 DELETE failed with ${String(response.status)}`);
    }
  }

  async head(area: LocalStoreArea, key: string): Promise<{ contentLength: number } | null> {
    const url = this.objectUrl(this.key(area, key));
    const headers = signAwsRequest({
      method: 'HEAD',
      url,
      region: this.region,
      service: 's3',
      credentials: await this.credentials.get(),
    });
    const response = await fetch(url, { method: 'HEAD', headers });
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`S3 HEAD failed with ${String(response.status)}`);
    }
    return { contentLength: Number(response.headers.get('content-length') ?? '0') };
  }
}
