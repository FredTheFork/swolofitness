import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { loadConfig, type LoadConfigOptions } from './env.js';

const baseSource: NodeJS.ProcessEnv = {
  APP_ENV: 'local',
  DATABASE_URL: 'postgresql://swolo:test@127.0.0.1:5432/swolo',
  REDIS_URL: 'redis://127.0.0.1:6379',
  JWT_SIGNING_KEY: 'member-key-0123456789-abcdefghijklmnop',
  STAFF_JWT_SIGNING_KEY: 'staff-key-0123456789-abcdefghijklmnopq',
  REFRESH_TOKEN_PEPPER: 'pepper-0123456789-abcdefghijklmnopq',
};

function parse(overrides: NodeJS.ProcessEnv = {}, options: LoadConfigOptions = {}) {
  return loadConfig({
    source: { ...baseSource, ...overrides },
    repositoryRoot: process.cwd(),
    loadEnvFile: false,
    ...options,
  });
}

describe('loadConfig', () => {
  it('resolves local paths and public client fields', () => {
    const config = parse();
    assert.equal(config.appEnv, 'local');
    assert.equal(config.isProduction, false);
    assert.equal(config.apiBind, '127.0.0.1');
    assert.equal(config.adminBind, '127.0.0.1');
    assert.equal(config.mapStyleUrl, '/v1/map/style.json');
    assert.equal(config.localMapFixtures, `${process.cwd()}/.local/map-fixtures`);
    assert.deepEqual(config.supportedLocales, ['en']);
    assert.deepEqual(config.capabilities, {});
  });

  it('rejects a non-loopback admin listener outside production', () => {
    assert.throws(
      () => parse({ ADMIN_BIND: '0.0.0.0' }),
      /staff listener must bind to loopback/,
    );
  });

  it('rejects equal member and staff signing keys', () => {
    assert.throws(
      () =>
        parse({
          STAFF_JWT_SIGNING_KEY: 'member-key-0123456789-abcdefghijklmnop',
        }),
      /must differ from the member signing key/,
    );
  });

  it('rejects malformed capability JSON', () => {
    assert.throws(() => parse({ CAPABILITIES: 'not-json' }), /valid JSON/);
  });

  it('does not require a .env.local file when file loading is disabled', () => {
    assert.equal(parse({}, { loadEnvFile: false }).appEnv, 'local');
  });

  it('never loads a local env file into a production configuration', async () => {
    const repositoryRoot = await mkdtemp(path.join(tmpdir(), 'swolo-prod-config-'));
    const production: NodeJS.ProcessEnv = {
      APP_ENV: 'production',
      APP_ORIGIN: 'https://api.swolo.example',
      API_BIND: '0.0.0.0',
      ADMIN_BIND: '0.0.0.0',
      REALTIME_BIND: '0.0.0.0',
      REALTIME_URL: 'wss://realtime.swolo.example',
      DATABASE_URL: 'postgresql://swolo:secret@db.internal:5432/swolo',
      REDIS_URL: 'redis://cache.internal:6379',
      JWT_SIGNING_KEY: 'member-key-0123456789-abcdefghijklmnop',
      STAFF_JWT_SIGNING_KEY: 'staff-key-0123456789-abcdefghijklmnopq',
      REFRESH_TOKEN_PEPPER: 'pepper-0123456789-abcdefghijklmnopq',
      CACHE_DRIVER: 'elasticache',
      STORAGE_DRIVER: 's3',
      S3_BUCKET: 'swolo-production-media',
      S3_REGION: 'eu-west-2',
      QUEUE_DRIVER: 'sqs',
      SQS_QUEUE_URL: 'https://sqs.eu-west-2.amazonaws.com/000000000000/swolo',
      SQS_REGION: 'eu-west-2',
      EMAIL_DRIVER: 'ses',
      SES_REGION: 'eu-west-2',
      AWS_SECRETS_MANAGER_SECRET_ID: 'swolo/production',
      PAYMENT_DRIVER: 'stripe',
      STRIPE_SECRET_KEY: 'sk_test_phase13',
      STRIPE_WEBHOOK_SECRET: 'whsec_phase13',
      STORE_BILLING_DRIVER: 'store',
      APPLE_IAP_SHARED_SECRET: 'apple-shared-secret-phase13',
      APPLE_IAP_KEY_ID: 'APPLEKEYID01',
      APPLE_IAP_ISSUER_ID: '00000000-0000-0000-0000-000000000001',
      APPLE_IAP_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\ntest-key-material\n-----END PRIVATE KEY-----',
      APPLE_BUNDLE_ID: 'com.swolo.app',
      GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: '{"type":"service_account"}',
      GOOGLE_PLAY_PACKAGE_NAME: 'com.swolo.app',
      PUSH_DRIVER: 'apns',
      PLACES_DRIVER: 'licensed',
      MODERATION_DRIVER: 'licensed',
      MODERATION_API_URL: 'https://moderation.example/check',
      MODERATION_API_KEY: 'moderation-key-phase13',
      ATTESTATION_DRIVER: 'platform',
      SECRETS_DRIVER: 'aws-secrets-manager',
      MAP_STYLE_URL: 'https://tiles.swolo.example/style.json',
    };

    try {
      await writeFile(path.join(repositoryRoot, '.env.local'), 'APP_VERSION=from-dev-file\n');
      const config = loadConfig({ source: production, repositoryRoot });
      assert.equal(config.appVersion, '0.1.0');
    } finally {
      await rm(repositoryRoot, { recursive: true, force: true });
    }
  });

  it('accepts a production configuration with production adapters', () => {
    const config = parse({
      APP_ENV: 'production',
      APP_ORIGIN: 'https://api.swolo.example',
      API_BIND: '0.0.0.0',
      ADMIN_BIND: '0.0.0.0',
      REALTIME_BIND: '0.0.0.0',
      REALTIME_URL: 'wss://realtime.swolo.example',
      CACHE_DRIVER: 'elasticache',
      STORAGE_DRIVER: 's3',
      S3_BUCKET: 'swolo-production-media',
      S3_REGION: 'eu-west-2',
      QUEUE_DRIVER: 'sqs',
      SQS_QUEUE_URL: 'https://sqs.eu-west-2.amazonaws.com/000000000000/swolo',
      SQS_REGION: 'eu-west-2',
      EMAIL_DRIVER: 'ses',
      SES_REGION: 'eu-west-2',
      AWS_SECRETS_MANAGER_SECRET_ID: 'swolo/production',
      PAYMENT_DRIVER: 'stripe',
      STRIPE_SECRET_KEY: 'sk_test_phase13',
      STRIPE_WEBHOOK_SECRET: 'whsec_phase13',
      STORE_BILLING_DRIVER: 'store',
      APPLE_IAP_SHARED_SECRET: 'apple-shared-secret-phase13',
      APPLE_IAP_KEY_ID: 'APPLEKEYID01',
      APPLE_IAP_ISSUER_ID: '00000000-0000-0000-0000-000000000001',
      APPLE_IAP_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\ntest-key-material\n-----END PRIVATE KEY-----',
      APPLE_BUNDLE_ID: 'com.swolo.app',
      GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: '{"type":"service_account"}',
      GOOGLE_PLAY_PACKAGE_NAME: 'com.swolo.app',
      PUSH_DRIVER: 'apns',
      PLACES_DRIVER: 'licensed',
      MODERATION_DRIVER: 'licensed',
      MODERATION_API_URL: 'https://moderation.example/check',
      MODERATION_API_KEY: 'moderation-key-phase13',
      ATTESTATION_DRIVER: 'platform',
      SECRETS_DRIVER: 'aws-secrets-manager',
      MAP_STYLE_URL: 'https://tiles.swolo.example/style.json',
    });
    assert.equal(config.isProduction, true);
    assert.equal(config.adminBind, '0.0.0.0');
  });

  it('rejects local binds and cleartext localhost realtime in production', () => {
    assert.throws(
      () => parse({
        APP_ENV: 'production',
        APP_ORIGIN: 'https://api.swolo.example',
        ADMIN_BIND: '0.0.0.0',
        CACHE_DRIVER: 'elasticache',
        STORAGE_DRIVER: 's3',
        QUEUE_DRIVER: 'sqs',
        EMAIL_DRIVER: 'ses',
        PAYMENT_DRIVER: 'stripe',
        STORE_BILLING_DRIVER: 'store',
        PUSH_DRIVER: 'apns',
        PLACES_DRIVER: 'licensed',
        MODERATION_DRIVER: 'licensed',
        ATTESTATION_DRIVER: 'platform',
        SECRETS_DRIVER: 'aws-secrets-manager',
        MAP_STYLE_URL: 'https://tiles.swolo.example/style.json',
        API_BIND: '127.0.0.1',
        REALTIME_BIND: '127.0.0.1',
        REALTIME_URL: 'ws://localhost:3001',
      }),
      /production binds the API task interface|production requires a non-local wss/,
    );
  });

  for (const [key, value] of [
    ['STORAGE_DRIVER', 'local'],
    ['PAYMENT_DRIVER', 'fake'],
    ['SECRETS_DRIVER', 'env'],
    ['ATTESTATION_DRIVER', 'test'],
  ] as const) {
    it(`refuses local driver ${key}=${value} in production`, () => {
      const production: NodeJS.ProcessEnv = {
        APP_ENV: 'production',
        APP_ORIGIN: 'https://api.swolo.example',
        API_BIND: '0.0.0.0',
        ADMIN_BIND: '0.0.0.0',
        REALTIME_BIND: '0.0.0.0',
        REALTIME_URL: 'wss://realtime.swolo.example',
        CACHE_DRIVER: 'elasticache',
        STORAGE_DRIVER: 's3',
        S3_BUCKET: 'swolo-production-media',
        S3_REGION: 'eu-west-2',
        QUEUE_DRIVER: 'sqs',
        SQS_QUEUE_URL: 'https://sqs.eu-west-2.amazonaws.com/000000000000/swolo',
        SQS_REGION: 'eu-west-2',
        EMAIL_DRIVER: 'ses',
        SES_REGION: 'eu-west-2',
        AWS_SECRETS_MANAGER_SECRET_ID: 'swolo/production',
        PAYMENT_DRIVER: 'stripe',
        STORE_BILLING_DRIVER: 'store',
        APPLE_IAP_KEY_ID: 'APPLEKEYID01',
        APPLE_IAP_ISSUER_ID: '00000000-0000-0000-0000-000000000001',
        APPLE_IAP_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\ntest-key-material\n-----END PRIVATE KEY-----',
        APPLE_BUNDLE_ID: 'com.swolo.app',
        GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: '{"type":"service_account"}',
        GOOGLE_PLAY_PACKAGE_NAME: 'com.swolo.app',
        PUSH_DRIVER: 'apns',
        PLACES_DRIVER: 'licensed',
        MODERATION_DRIVER: 'licensed',
        MODERATION_API_URL: 'https://moderation.example/check',
        MODERATION_API_KEY: 'moderation-key-phase13',
        ATTESTATION_DRIVER: 'platform',
        SECRETS_DRIVER: 'aws-secrets-manager',
        MAP_STYLE_URL: 'https://tiles.swolo.example/style.json',
        [key]: value,
      };

      assert.throws(() => parse(production), /forbidden in production/);
    });
  }
});
