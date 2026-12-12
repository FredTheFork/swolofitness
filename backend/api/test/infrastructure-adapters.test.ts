import { createTestConfig, LocalStore, S3Store } from '@swolo/platform';
import { SqsJobQueue } from '../src/common/jobs/sqs-job-queue.js';

function s3Config() {
  return createTestConfig({
    STORAGE_DRIVER: 's3',
    S3_BUCKET: 'swolo-test-media',
    S3_REGION: 'eu-west-2',
    S3_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
    S3_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
  });
}

describe('storage adapter selection', () => {
  it('marks the local adapter as local', () => {
    const config = createTestConfig();
    const store = new LocalStore(
      { media: config.localMediaRoot, exports: config.localExportRoot },
      config.jwtSigningKey,
    );
    expect(store.isLocal).toBe(true);
  });

  it('presigns an upload with the caller content type', () => {
    const store = new S3Store(s3Config());
    expect(store.isLocal).toBe(false);
    const upload = store.presignPut('media', 'abc123.jpg', 'image/jpeg', 900);
    expect(upload.url).toContain('swolo-test-media.s3.eu-west-2.amazonaws.com/media/abc123.jpg');
    expect(upload.url).toContain('X-Amz-Signature=');
    expect(upload.url).toContain('X-Amz-SignedHeaders=content-type%3Bhost');
    expect(upload.headers).toEqual({ 'content-type': 'image/jpeg' });
  });

  it('presigns a download that only signs the host', () => {
    const store = new S3Store(s3Config());
    const url = store.presignGet('exports', 'export-1.json', 900);
    expect(url).toContain('/exports/export-1.json?');
    expect(url).toContain('X-Amz-SignedHeaders=host');
    expect(url).toContain('X-Amz-Expires=900');
  });

  it('rejects a configuration without a bucket', () => {
    expect(() => new S3Store(createTestConfig())).toThrow(/S3_BUCKET and S3_REGION/);
  });
});

describe('queue adapter selection', () => {
  it('refuses to build an SQS producer without a queue', () => {
    expect(() => new SqsJobQueue(createTestConfig())).toThrow(
      /SQS_QUEUE_URL and SQS_REGION/,
    );
  });
});
