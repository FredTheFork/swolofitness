import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { presignAwsUrl, signAwsRequest, type AwsCredentials } from './sigv4.js';

// Reference credentials and dates from the AWS SigV4 documentation. They grant
// nothing and exist only as a known-answer vector.
const credentials: AwsCredentials = {
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
};

describe('presignAwsUrl', () => {
  it('matches the AWS documentation example for an S3 GET', () => {
    const signed = presignAwsUrl({
      method: 'GET',
      url: 'https://examplebucket.s3.amazonaws.com/test.txt',
      region: 'us-east-1',
      service: 's3',
      credentials,
      expiresSeconds: 86_400,
      now: new Date('2013-05-24T00:00:00Z'),
    });
    assert.match(
      signed,
      /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404/,
    );
    assert.match(signed, /X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request/);
    assert.match(signed, /X-Amz-Expires=86400/);
    assert.match(signed, /X-Amz-SignedHeaders=host/);
  });

  it('signs extra headers and keeps keys single-encoded', () => {
    const signed = presignAwsUrl({
      method: 'PUT',
      url: 'https://swolo-media.s3.eu-west-2.amazonaws.com/media/ab%20cd.jpg',
      region: 'eu-west-2',
      service: 's3',
      credentials,
      headers: { 'content-type': 'image/jpeg' },
      expiresSeconds: 900,
      now: new Date('2026-12-10T12:00:00Z'),
    });
    assert.match(signed, /X-Amz-SignedHeaders=content-type%3Bhost/);
    assert.match(signed, /X-Amz-Signature=[0-9a-f]{64}$/);
    assert.match(signed, /\/media\/ab%20cd\.jpg\?/);
  });

  it('includes the session token when credentials are temporary', () => {
    const signed = presignAwsUrl({
      method: 'GET',
      url: 'https://examplebucket.s3.amazonaws.com/test.txt',
      region: 'us-east-1',
      service: 's3',
      credentials: { ...credentials, sessionToken: 'token-value' },
      expiresSeconds: 60,
      now: new Date('2026-01-01T00:00:00Z'),
    });
    assert.match(signed, /X-Amz-Security-Token=token-value/);
  });
});

describe('signAwsRequest', () => {
  it('produces a deterministic Authorization header', () => {
    const headers = signAwsRequest({
      method: 'POST',
      url: 'https://sqs.eu-west-2.amazonaws.com/000000000000/swolo',
      region: 'eu-west-2',
      service: 'sqs',
      credentials,
      headers: { 'content-type': 'application/x-amz-json-1.0' },
      body: JSON.stringify({ QueueUrl: 'x', MessageBody: '{}' }),
      now: new Date('2026-12-10T12:00:00Z'),
    });
    assert.equal(headers['x-amz-date'], '20261210T120000Z');
    assert.match(headers.authorization ?? '', /^AWS4-HMAC-SHA256 Credential=/);
    assert.match(
      headers.authorization ?? '',
      /SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date/,
    );
    assert.equal(headers.host, undefined);
  });
});
