import path from 'node:path';
import { z } from 'zod';
import { findRepositoryRoot, loadLocalEnvironment, resolveFromRoot } from '../paths.js';

export const APP_ENVIRONMENTS = ['local', 'closed-test', 'production'] as const;
export type AppEnvironment = (typeof APP_ENVIRONMENTS)[number];

const booleanString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const optionalString = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().optional(),
);

const csvList = (defaultValue: string) =>
  z
    .string()
    .default(defaultValue)
    .transform((value) =>
      value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean),
    );

const port = z.coerce.number().int().min(1024).max(65_535);

const httpOrigin = z
  .string()
  .url()
  .refine(
    (value) => value.startsWith('http://') || value.startsWith('https://'),
    'must be an http(s) origin',
  )
  .refine((value) => !value.endsWith('/'), 'must not end with a slash');

const wsUrl = z
  .string()
  .url()
  .refine(
    (value) => value.startsWith('ws://') || value.startsWith('wss://'),
    'must be a ws(s) URL',
  );

const postgresUrl = z
  .string()
  .url()
  .refine(
    (value) => value.startsWith('postgres://') || value.startsWith('postgresql://'),
    'must be a PostgreSQL URL',
  );

const redisUrl = z
  .string()
  .url()
  .refine(
    (value) => value.startsWith('redis://') || value.startsWith('rediss://'),
    'must be a Redis URL',
  );

function isLocalHostname(value: string): boolean {
  const hostname = new URL(value).hostname.toLowerCase();
  const host = hostname.replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('127.') ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.endsWith('.test') ||
    host.endsWith('.invalid') ||
    host.endsWith('.trycloudflare.com')
  );
}

const jsonBooleanRecord = z
  .string()
  .default('{}')
  .transform((value, context) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      context.addIssue({ code: 'custom', message: 'must be valid JSON' });
      return z.NEVER;
    }

    const result = z.record(z.string(), z.boolean()).safeParse(parsed);
    if (!result.success) {
      context.addIssue({
        code: 'custom',
        message: 'must be a JSON object of string keys and boolean values',
      });
      return z.NEVER;
    }
    return result.data;
  });

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_ENV: z.enum(APP_ENVIRONMENTS).default('local'),
    APP_ORIGIN: httpOrigin.default('http://localhost:3000'),
    APP_VERSION: z.string().min(1).default('0.1.0'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    API_BIND: z.string().min(1).default('127.0.0.1'),
    API_PORT: port.default(3000),
    ADMIN_BIND: z.string().min(1).default('127.0.0.1'),
    ADMIN_PORT: port.default(3002),

    REALTIME_BIND: z.string().min(1).default('127.0.0.1'),
    REALTIME_PORT: port.default(3001),
    REALTIME_URL: wsUrl.default('ws://localhost:3001'),
    HEARTBEAT_INTERVAL_S: z.coerce.number().int().min(10).max(60).default(25),

    DATABASE_URL: postgresUrl,
    REDIS_URL: redisUrl,

    JWT_SIGNING_KEY: z.string().min(32),
    STAFF_JWT_SIGNING_KEY: z.string().min(32),
    REFRESH_TOKEN_PEPPER: z.string().min(32),
    JWT_ISSUER: z.string().min(1).default('swolo'),
    JWT_AUDIENCE: z.string().min(1).default('swolo-member'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),

    // Native social sign-in. Empty until the owner supplies provider client ids;
    // the endpoints then answer 503 provider_not_configured (never a fake login).
    APPLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_ID: optionalString,

    TERMS_VERSION: z.string().min(1).default('2026-12-07'),
    PRIVACY_VERSION: z.string().min(1).default('2026-12-07'),
    TERMS_URL: optionalString,
    PRIVACY_URL: optionalString,
    COMMUNITY_GUIDELINES_URL: optionalString,
    SUPPORT_URL: optionalString,
    ACCOUNT_DELETION_URL: optionalString,
    SUPPORT_EMAIL: z.string().email().default('support@swolo.invalid'),
    EMAIL_FROM: z.string().min(3).default('SWOLO <no-reply@swolo.example>'),
    EXPORT_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    DELETION_GRACE_DAYS: z.coerce.number().int().min(0).max(90).default(30),
    DELETION_REQUEST_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    RATE_LIMIT_ENABLED: booleanString.default(true),

    CACHE_DRIVER: z.enum(['redis', 'elasticache']).default('redis'),
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    LOCAL_MEDIA_ROOT: z.string().min(1).default('.local/media'),
    LOCAL_EXPORT_ROOT: z.string().min(1).default('.local/exports'),
    LOCAL_MAP_FIXTURES: z.string().min(1).default('.local/map-fixtures'),
    S3_BUCKET: optionalString,
    S3_REGION: optionalString,
    S3_ENDPOINT: optionalString,
    S3_ACCESS_KEY_ID: optionalString,
    S3_SECRET_ACCESS_KEY: optionalString,
    S3_PUBLIC_BASE_URL: optionalString,
    S3_KMS_KEY_ID: optionalString,
    S3_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
    QUEUE_DRIVER: z.enum(['bullmq', 'sqs']).default('bullmq'),
    SQS_QUEUE_URL: optionalString,
    SQS_REGION: optionalString,
    SQS_ENDPOINT: optionalString,
    SES_REGION: optionalString,
    SES_CONFIGURATION_SET: optionalString,
    AWS_SECRETS_MANAGER_SECRET_ID: optionalString,
    EMAIL_DRIVER: z.enum(['mailpit', 'ses']).default('mailpit'),
    SMTP_HOST: z.string().min(1).default('127.0.0.1'),
    SMTP_PORT: port.default(1025),
    SMTP_USER: optionalString,
    SMTP_PASSWORD: optionalString,
    PAYMENT_DRIVER: z.enum(['fake', 'stripe']).default('fake'),
    STORE_BILLING_DRIVER: z.enum(['fake', 'store']).default('fake'),
    STRIPE_SECRET_KEY: optionalString,
    STRIPE_WEBHOOK_SECRET: optionalString,
    STRIPE_CONNECT_RETURN_URL: optionalString,
    PLATFORM_COMMISSION_BASIS_POINTS: z.coerce.number().int().min(0).max(5000).default(1500),
    APPLE_IAP_SHARED_SECRET: optionalString,
    APPLE_IAP_KEY_ID: optionalString,
    APPLE_IAP_ISSUER_ID: optionalString,
    APPLE_IAP_PRIVATE_KEY: optionalString,
    APPLE_BUNDLE_ID: optionalString,
    APPLE_IAP_ENVIRONMENT: z.enum(['sandbox', 'production']).default('sandbox'),
    APPLE_ALLOW_SANDBOX_IN_PRODUCTION: booleanString.default(false),
    GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: optionalString,
    GOOGLE_PLAY_PACKAGE_NAME: optionalString,
    GOOGLE_PLAY_RTDN_TOKEN: optionalString,
    GOOGLE_PUBSUB_VERIFICATION_TOKEN: optionalString,
    PUSH_DRIVER: z.enum(['log', 'apns', 'fcm']).default('log'),
    PLACES_DRIVER: z.enum(['fixture', 'licensed']).default('fixture'),
    // A licensed places key is required only when PLACES_DRIVER=licensed. It is
    // never logged and never returned to a client.
    PLACES_API_KEY: optionalString,
    MODERATION_DRIVER: z.enum(['local', 'licensed']).default('local'),
    MODERATION_API_URL: optionalString,
    MODERATION_API_KEY: optionalString,
    ATTESTATION_DRIVER: z.enum(['test', 'platform']).default('test'),
    CRASH_REPORTING_DRIVER: z.enum(['noop', 'sentry']).default('noop'),
    SECRETS_DRIVER: z.enum(['env', 'aws-secrets-manager']).default('env'),

    MAP_STYLE_URL: z.string().min(1).default('/v1/map/style.json'),
    AUTH_ALLOW_STAFF_MFA_BYPASS: booleanString.default(false),

    MIN_IOS_VERSION: z.string().min(1).default('0.1.0'),
    MIN_ANDROID_VERSION: z.string().min(1).default('0.1.0'),
    SUPPORTED_LOCALES: csvList('en'),
    CAPABILITIES: jsonBooleanRecord,

    OTEL_EXPORTER_OTLP_ENDPOINT: optionalString,
    OTEL_SERVICE_NAME: z.string().min(1).default('swolo-api'),
  })
  .superRefine((env, context) => {
    if (env.JWT_SIGNING_KEY === env.STAFF_JWT_SIGNING_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['STAFF_JWT_SIGNING_KEY'],
        message: 'must differ from the member signing key',
      });
    }

    if (env.APP_ENV !== 'production') {
      if (env.ADMIN_BIND !== '127.0.0.1' && env.ADMIN_BIND !== '::1') {
        context.addIssue({
          code: 'custom',
          path: ['ADMIN_BIND'],
          message: 'the staff listener must bind to loopback outside production',
        });
      }
      return;
    }

    if (env.APP_ORIGIN.startsWith('http://')) {
      context.addIssue({
        code: 'custom',
        path: ['APP_ORIGIN'],
        message: 'production requires HTTPS',
      });
    }
    if (isLocalHostname(env.APP_ORIGIN)) {
      context.addIssue({
        code: 'custom',
        path: ['APP_ORIGIN'],
        message: 'production cannot use a local or tunnel hostname',
      });
    }
    if (env.API_BIND !== '0.0.0.0') {
      context.addIssue({
        code: 'custom',
        path: ['API_BIND'],
        message: 'production binds the API task interface to 0.0.0.0',
      });
    }
    if (env.REALTIME_BIND !== '0.0.0.0') {
      context.addIssue({
        code: 'custom',
        path: ['REALTIME_BIND'],
        message: 'production binds the realtime task interface to 0.0.0.0',
      });
    }
    if (!env.REALTIME_URL.startsWith('wss://') || isLocalHostname(env.REALTIME_URL)) {
      context.addIssue({
        code: 'custom',
        path: ['REALTIME_URL'],
        message: 'production requires a non-local wss:// realtime URL',
      });
    }
    if (env.MAP_STYLE_URL.startsWith('https://') && isLocalHostname(env.MAP_STYLE_URL)) {
      context.addIssue({
        code: 'custom',
        path: ['MAP_STYLE_URL'],
        message: 'production cannot use a local or tunnel map style URL',
      });
    }
    if (env.ADMIN_BIND !== '0.0.0.0') {
      context.addIssue({
        code: 'custom',
        path: ['ADMIN_BIND'],
        message: 'production binds the admin task interface to 0.0.0.0 behind the ALB security group',
      });
    }
    if (!env.MAP_STYLE_URL.startsWith('https://')) {
      context.addIssue({
        code: 'custom',
        path: ['MAP_STYLE_URL'],
        message: 'production requires an absolute HTTPS style URL',
      });
    }
    if (env.AUTH_ALLOW_STAFF_MFA_BYPASS) {
      context.addIssue({
        code: 'custom',
        path: ['AUTH_ALLOW_STAFF_MFA_BYPASS'],
        message: 'staff MFA bypass is forbidden in production',
      });
    }
    if (env.PAYMENT_DRIVER === 'stripe' && !env.STRIPE_SECRET_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['STRIPE_SECRET_KEY'],
        message: 'is required when PAYMENT_DRIVER=stripe',
      });
    }
    if (env.PAYMENT_DRIVER === 'stripe' && !env.STRIPE_WEBHOOK_SECRET) {
      context.addIssue({
        code: 'custom',
        path: ['STRIPE_WEBHOOK_SECRET'],
        message: 'is required when PAYMENT_DRIVER=stripe',
      });
    }
    if (env.STORAGE_DRIVER === 's3') {
      for (const key of ['S3_BUCKET', 'S3_REGION'] as const) {
        if (!env[key]) {
          context.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when STORAGE_DRIVER=s3',
          });
        }
      }
    }
    if (env.QUEUE_DRIVER === 'sqs') {
      for (const key of ['SQS_QUEUE_URL', 'SQS_REGION'] as const) {
        if (!env[key]) {
          context.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when QUEUE_DRIVER=sqs',
          });
        }
      }
    }
    if (env.EMAIL_DRIVER === 'ses' && !env.SES_REGION) {
      context.addIssue({
        code: 'custom',
        path: ['SES_REGION'],
        message: 'is required when EMAIL_DRIVER=ses',
      });
    }
    if (env.SECRETS_DRIVER === 'aws-secrets-manager' && !env.AWS_SECRETS_MANAGER_SECRET_ID) {
      context.addIssue({
        code: 'custom',
        path: ['AWS_SECRETS_MANAGER_SECRET_ID'],
        message: 'is required when SECRETS_DRIVER=aws-secrets-manager',
      });
    }
    if (env.MODERATION_DRIVER === 'licensed') {
      for (const key of ['MODERATION_API_URL', 'MODERATION_API_KEY'] as const) {
        if (!env[key]) {
          context.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when MODERATION_DRIVER=licensed',
          });
        }
      }
    }
    if (env.STORE_BILLING_DRIVER === 'store') {
      for (const key of [
        'APPLE_IAP_KEY_ID',
        'APPLE_IAP_ISSUER_ID',
        'APPLE_IAP_PRIVATE_KEY',
        'APPLE_BUNDLE_ID',
        'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON',
        'GOOGLE_PLAY_PACKAGE_NAME',
      ] as const) {
        if (!env[key]) {
          context.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when STORE_BILLING_DRIVER=store',
          });
        }
      }
    }

    const localDrivers: Array<[keyof typeof env, string]> = [
      ['CACHE_DRIVER', 'redis'],
      ['STORAGE_DRIVER', 'local'],
      ['QUEUE_DRIVER', 'bullmq'],
      ['EMAIL_DRIVER', 'mailpit'],
      ['PAYMENT_DRIVER', 'fake'],
      ['STORE_BILLING_DRIVER', 'fake'],
      ['PUSH_DRIVER', 'log'],
      ['PLACES_DRIVER', 'fixture'],
      ['MODERATION_DRIVER', 'local'],
      ['ATTESTATION_DRIVER', 'test'],
      ['SECRETS_DRIVER', 'env'],
    ];

    for (const [key, localValue] of localDrivers) {
      if (env[key] === localValue) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: `local adapter "${localValue}" is forbidden in production`,
        });
      }
    }
  });

export type ParsedEnvironment = z.infer<typeof envSchema>;

/**
 * The staff bootstrap password is only read by the one-off CLI. It is kept out
 * of AppConfig so the running API cannot accidentally expose or log it.
 */
export function readStaffBootstrapPassword(): string | undefined {
  const value = process.env.STAFF_PASSWORD?.trim();
  return value ? value : undefined;
}

export interface AppConfig {
  readonly nodeEnv: ParsedEnvironment['NODE_ENV'];
  readonly appEnv: AppEnvironment;
  readonly isProduction: boolean;
  readonly appOrigin: string;
  readonly appVersion: string;
  readonly logLevel: ParsedEnvironment['LOG_LEVEL'];

  readonly apiBind: string;
  readonly apiPort: number;
  readonly adminBind: string;
  readonly adminPort: number;

  readonly realtimeBind: string;
  readonly realtimePort: number;
  readonly realtimeUrl: string;
  readonly heartbeatIntervalSeconds: number;

  readonly databaseUrl: string;
  readonly redisUrl: string;

  readonly jwtSigningKey: string;
  readonly staffJwtSigningKey: string;
  readonly refreshTokenPepper: string;
  readonly jwtIssuer: string;
  readonly jwtAudience: string;
  readonly accessTokenTtlSeconds: number;
  readonly refreshTokenTtlDays: number;
  readonly appleClientId?: string;
  readonly googleClientId?: string;
  readonly termsVersion: string;
  readonly privacyVersion: string;
  readonly termsUrl?: string;
  readonly privacyUrl?: string;
  readonly communityGuidelinesUrl?: string;
  readonly supportUrl?: string;
  readonly accountDeletionUrl?: string;
  readonly supportEmail: string;
  readonly emailFrom: string;
  readonly exportTtlDays: number;
  readonly deletionGraceDays: number;
  readonly deletionRequestTtlHours: number;
  readonly rateLimitEnabled: boolean;

  readonly cacheDriver: ParsedEnvironment['CACHE_DRIVER'];
  readonly storageDriver: ParsedEnvironment['STORAGE_DRIVER'];
  readonly localMediaRoot: string;
  readonly localExportRoot: string;
  readonly localMapFixtures: string;
  readonly mapStyleUrl: string;
  readonly s3Bucket?: string;
  readonly s3Region?: string;
  readonly s3Endpoint?: string;
  readonly s3AccessKeyId?: string;
  readonly s3SecretAccessKey?: string;
  readonly s3PublicBaseUrl?: string;
  readonly s3KmsKeyId?: string;
  readonly s3SignedUrlTtlSeconds: number;
  readonly queueDriver: ParsedEnvironment['QUEUE_DRIVER'];
  readonly sqsQueueUrl?: string;
  readonly sqsRegion?: string;
  readonly sqsEndpoint?: string;
  readonly emailDriver: ParsedEnvironment['EMAIL_DRIVER'];
  readonly sesRegion?: string;
  readonly sesConfigurationSet?: string;
  readonly awsSecretsManagerSecretId?: string;
  readonly smtpHost: string;
  readonly smtpPort: number;
  readonly smtpUser?: string;
  readonly smtpPassword?: string;
  readonly paymentDriver: ParsedEnvironment['PAYMENT_DRIVER'];
  readonly storeBillingDriver: ParsedEnvironment['STORE_BILLING_DRIVER'];
  readonly stripeSecretKey?: string;
  readonly stripeWebhookSecret?: string;
  readonly stripeConnectReturnUrl?: string;
  readonly platformCommissionBasisPoints: number;
  readonly appleIapSharedSecret?: string;
  readonly appleIapKeyId?: string;
  readonly appleIapIssuerId?: string;
  readonly appleIapPrivateKey?: string;
  readonly appleBundleId?: string;
  readonly appleIapEnvironment: ParsedEnvironment['APPLE_IAP_ENVIRONMENT'];
  readonly appleAllowSandboxInProduction: boolean;
  readonly googlePlayServiceAccountJson?: string;
  readonly googlePlayPackageName?: string;
  readonly googlePlayRtdnToken?: string;
  readonly googlePubsubVerificationToken?: string;
  readonly pushDriver: ParsedEnvironment['PUSH_DRIVER'];
  readonly placesDriver: ParsedEnvironment['PLACES_DRIVER'];
  readonly placesApiKey?: string;
  readonly moderationDriver: ParsedEnvironment['MODERATION_DRIVER'];
  readonly moderationApiUrl?: string;
  readonly moderationApiKey?: string;
  readonly attestationDriver: ParsedEnvironment['ATTESTATION_DRIVER'];
  readonly crashReportingDriver: ParsedEnvironment['CRASH_REPORTING_DRIVER'];
  readonly secretsDriver: ParsedEnvironment['SECRETS_DRIVER'];

  readonly authAllowStaffMfaBypass: boolean;
  readonly minIosVersion: string;
  readonly minAndroidVersion: string;
  readonly supportedLocales: string[];
  readonly capabilities: Record<string, boolean>;

  readonly otelExporterEndpoint?: string;
  readonly otelServiceName: string;
  readonly repositoryRoot: string;
}

export interface LoadConfigOptions {
  readonly source?: NodeJS.ProcessEnv;
  readonly repositoryRoot?: string;
  readonly loadEnvFile?: boolean;
}

function toAppConfig(env: ParsedEnvironment, repositoryRoot: string): AppConfig {
  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    appEnv: env.APP_ENV,
    isProduction: env.APP_ENV === 'production',
    appOrigin: env.APP_ORIGIN,
    appVersion: env.APP_VERSION,
    logLevel: env.LOG_LEVEL,

    apiBind: env.API_BIND,
    apiPort: env.API_PORT,
    adminBind: env.ADMIN_BIND,
    adminPort: env.ADMIN_PORT,

    realtimeBind: env.REALTIME_BIND,
    realtimePort: env.REALTIME_PORT,
    realtimeUrl: env.REALTIME_URL,
    heartbeatIntervalSeconds: env.HEARTBEAT_INTERVAL_S,

    databaseUrl: env.DATABASE_URL,
    redisUrl: env.REDIS_URL,

    jwtSigningKey: env.JWT_SIGNING_KEY,
    staffJwtSigningKey: env.STAFF_JWT_SIGNING_KEY,
    refreshTokenPepper: env.REFRESH_TOKEN_PEPPER,
    jwtIssuer: env.JWT_ISSUER,
    jwtAudience: env.JWT_AUDIENCE,
    accessTokenTtlSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
    ...(env.APPLE_CLIENT_ID ? { appleClientId: env.APPLE_CLIENT_ID } : {}),
    ...(env.GOOGLE_CLIENT_ID ? { googleClientId: env.GOOGLE_CLIENT_ID } : {}),
    termsVersion: env.TERMS_VERSION,
    privacyVersion: env.PRIVACY_VERSION,
    ...(env.TERMS_URL ? { termsUrl: env.TERMS_URL } : {}),
    ...(env.PRIVACY_URL ? { privacyUrl: env.PRIVACY_URL } : {}),
    ...(env.COMMUNITY_GUIDELINES_URL
      ? { communityGuidelinesUrl: env.COMMUNITY_GUIDELINES_URL }
      : {}),
    ...(env.SUPPORT_URL ? { supportUrl: env.SUPPORT_URL } : {}),
    ...(env.ACCOUNT_DELETION_URL
      ? { accountDeletionUrl: env.ACCOUNT_DELETION_URL }
      : {}),
    supportEmail: env.SUPPORT_EMAIL,
    emailFrom: env.EMAIL_FROM,
    exportTtlDays: env.EXPORT_TTL_DAYS,
    deletionGraceDays: env.DELETION_GRACE_DAYS,
    deletionRequestTtlHours: env.DELETION_REQUEST_TTL_HOURS,
    rateLimitEnabled: env.RATE_LIMIT_ENABLED,

    cacheDriver: env.CACHE_DRIVER,
    storageDriver: env.STORAGE_DRIVER,
    localMediaRoot: resolveFromRoot(repositoryRoot, env.LOCAL_MEDIA_ROOT),
    localExportRoot: resolveFromRoot(repositoryRoot, env.LOCAL_EXPORT_ROOT),
    localMapFixtures: resolveFromRoot(repositoryRoot, env.LOCAL_MAP_FIXTURES),
    mapStyleUrl: env.MAP_STYLE_URL,
    ...(env.S3_BUCKET ? { s3Bucket: env.S3_BUCKET } : {}),
    ...(env.S3_REGION ? { s3Region: env.S3_REGION } : {}),
    ...(env.S3_ENDPOINT ? { s3Endpoint: env.S3_ENDPOINT } : {}),
    ...(env.S3_ACCESS_KEY_ID ? { s3AccessKeyId: env.S3_ACCESS_KEY_ID } : {}),
    ...(env.S3_SECRET_ACCESS_KEY ? { s3SecretAccessKey: env.S3_SECRET_ACCESS_KEY } : {}),
    ...(env.S3_PUBLIC_BASE_URL ? { s3PublicBaseUrl: env.S3_PUBLIC_BASE_URL } : {}),
    ...(env.S3_KMS_KEY_ID ? { s3KmsKeyId: env.S3_KMS_KEY_ID } : {}),
    s3SignedUrlTtlSeconds: env.S3_SIGNED_URL_TTL_SECONDS,
    queueDriver: env.QUEUE_DRIVER,
    ...(env.SQS_QUEUE_URL ? { sqsQueueUrl: env.SQS_QUEUE_URL } : {}),
    ...(env.SQS_REGION ? { sqsRegion: env.SQS_REGION } : {}),
    ...(env.SQS_ENDPOINT ? { sqsEndpoint: env.SQS_ENDPOINT } : {}),
    emailDriver: env.EMAIL_DRIVER,
    ...(env.SES_REGION ? { sesRegion: env.SES_REGION } : {}),
    ...(env.SES_CONFIGURATION_SET
      ? { sesConfigurationSet: env.SES_CONFIGURATION_SET }
      : {}),
    ...(env.AWS_SECRETS_MANAGER_SECRET_ID
      ? { awsSecretsManagerSecretId: env.AWS_SECRETS_MANAGER_SECRET_ID }
      : {}),
    smtpHost: env.SMTP_HOST,
    smtpPort: env.SMTP_PORT,
    ...(env.SMTP_USER ? { smtpUser: env.SMTP_USER } : {}),
    ...(env.SMTP_PASSWORD ? { smtpPassword: env.SMTP_PASSWORD } : {}),
    paymentDriver: env.PAYMENT_DRIVER,
    storeBillingDriver: env.STORE_BILLING_DRIVER,
    ...(env.STRIPE_SECRET_KEY ? { stripeSecretKey: env.STRIPE_SECRET_KEY } : {}),
    ...(env.STRIPE_WEBHOOK_SECRET ? { stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET } : {}),
    ...(env.STRIPE_CONNECT_RETURN_URL
      ? { stripeConnectReturnUrl: env.STRIPE_CONNECT_RETURN_URL }
      : {}),
    platformCommissionBasisPoints: env.PLATFORM_COMMISSION_BASIS_POINTS,
    ...(env.APPLE_IAP_SHARED_SECRET
      ? { appleIapSharedSecret: env.APPLE_IAP_SHARED_SECRET }
      : {}),
    ...(env.APPLE_IAP_KEY_ID ? { appleIapKeyId: env.APPLE_IAP_KEY_ID } : {}),
    ...(env.APPLE_IAP_ISSUER_ID ? { appleIapIssuerId: env.APPLE_IAP_ISSUER_ID } : {}),
    ...(env.APPLE_IAP_PRIVATE_KEY ? { appleIapPrivateKey: env.APPLE_IAP_PRIVATE_KEY } : {}),
    ...(env.APPLE_BUNDLE_ID ? { appleBundleId: env.APPLE_BUNDLE_ID } : {}),
    appleIapEnvironment: env.APPLE_IAP_ENVIRONMENT,
    appleAllowSandboxInProduction: env.APPLE_ALLOW_SANDBOX_IN_PRODUCTION,
    ...(env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON
      ? { googlePlayServiceAccountJson: env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON }
      : {}),
    ...(env.GOOGLE_PLAY_PACKAGE_NAME
      ? { googlePlayPackageName: env.GOOGLE_PLAY_PACKAGE_NAME }
      : {}),
    ...(env.GOOGLE_PLAY_RTDN_TOKEN ? { googlePlayRtdnToken: env.GOOGLE_PLAY_RTDN_TOKEN } : {}),
    ...(env.GOOGLE_PUBSUB_VERIFICATION_TOKEN
      ? { googlePubsubVerificationToken: env.GOOGLE_PUBSUB_VERIFICATION_TOKEN }
      : {}),
    pushDriver: env.PUSH_DRIVER,
    placesDriver: env.PLACES_DRIVER,
    ...(env.PLACES_API_KEY ? { placesApiKey: env.PLACES_API_KEY } : {}),
    moderationDriver: env.MODERATION_DRIVER,
    ...(env.MODERATION_API_URL ? { moderationApiUrl: env.MODERATION_API_URL } : {}),
    ...(env.MODERATION_API_KEY ? { moderationApiKey: env.MODERATION_API_KEY } : {}),
    attestationDriver: env.ATTESTATION_DRIVER,
    crashReportingDriver: env.CRASH_REPORTING_DRIVER,
    secretsDriver: env.SECRETS_DRIVER,

    authAllowStaffMfaBypass: env.AUTH_ALLOW_STAFF_MFA_BYPASS,
    minIosVersion: env.MIN_IOS_VERSION,
    minAndroidVersion: env.MIN_ANDROID_VERSION,
    supportedLocales: env.SUPPORTED_LOCALES,
    capabilities: env.CAPABILITIES,

    ...(env.OTEL_EXPORTER_OTLP_ENDPOINT
      ? { otelExporterEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT }
      : {}),
    otelServiceName: env.OTEL_SERVICE_NAME,
    repositoryRoot,
  });
}

/**
 * Parses and validates configuration. A malformed or production-unsafe
 * configuration fails before any listener is bound.
 */
export function loadConfig(options: LoadConfigOptions = {}): AppConfig {
  const repositoryRoot = options.repositoryRoot ?? findRepositoryRoot();
  const requestedEnvironment = options.source?.APP_ENV ?? process.env.APP_ENV;
  // Production receives injected values. It must never fill a missing secret
  // from a developer file left on disk, even when that file is gitignored.
  if (options.loadEnvFile !== false && requestedEnvironment !== 'production') {
    loadLocalEnvironment(repositoryRoot);
  }

  const result = envSchema.safeParse(options.source ?? process.env);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration — ${details}`);
  }

  return toAppConfig(result.data, repositoryRoot);
}

/** Test-only helper. Never used by a process bootstrap. */
export function createTestConfig(overrides: Partial<Record<string, string>> = {}): AppConfig {
  const source: NodeJS.ProcessEnv = {
    APP_ENV: 'local',
    APP_ORIGIN: 'http://localhost:3000',
    DATABASE_URL: 'postgresql://swolo:test@127.0.0.1:5432/swolo_test',
    REDIS_URL: 'redis://127.0.0.1:6379',
    JWT_SIGNING_KEY: 'test-member-key-0123456789-abcdefghijkl',
    STAFF_JWT_SIGNING_KEY: 'test-staff-key-0123456789-abcdefghijklm',
    REFRESH_TOKEN_PEPPER: 'test-refresh-pepper-0123456789-abcdef',
    LOG_LEVEL: 'silent',
    ...overrides,
  };
  return loadConfig({
    source,
    repositoryRoot: path.resolve(process.cwd()),
    loadEnvFile: false,
  });
}
