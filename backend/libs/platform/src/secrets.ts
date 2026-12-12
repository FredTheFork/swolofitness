import { AwsCredentialProvider } from './aws/credentials.js';
import { awsErrorMessage, awsJsonRequest } from './aws/http.js';

export interface SecretsLoaderOptions {
  readonly secretId: string;
  readonly region: string;
  readonly credentials?: AwsCredentialProvider;
}

export interface LoadedSecrets {
  readonly values: Record<string, string>;
  readonly versionId?: string;
}

/**
 * Reads one JSON secret from AWS Secrets Manager. Never logs a key or a value.
 */
export async function readAwsSecret(options: SecretsLoaderOptions): Promise<LoadedSecrets> {
  const credentials =
    options.credentials ??
    new AwsCredentialProvider(
      process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
        ? {
            accessKeyId: process.env.AWS_ACCESS_KEY_ID,
            secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
            ...(process.env.AWS_SESSION_TOKEN
              ? { sessionToken: process.env.AWS_SESSION_TOKEN }
              : {}),
          }
        : undefined,
    );
  const response = await awsJsonRequest({
    url: `https://secretsmanager.${options.region}.amazonaws.com/`,
    region: options.region,
    service: 'secretsmanager',
    credentials: await credentials.get(),
    target: 'secretsmanager.GetSecretValue',
    body: { SecretId: options.secretId },
  });
  if (response.status !== 200) {
    throw new Error(`Secrets Manager rejected the request: ${awsErrorMessage(response)}`);
  }
  const body = response.body as Record<string, unknown>;
  if (typeof body.SecretString !== 'string') {
    throw new Error('The configured secret has no SecretString value');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body.SecretString) as unknown;
  } catch {
    throw new Error('The configured secret is not a JSON object');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('The configured secret is not a JSON object');
  }
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value === 'string') values[key] = value;
    else if (typeof value === 'number' || typeof value === 'boolean') {
      values[key] = String(value);
    }
  }
  return {
    values,
    ...(typeof body.VersionId === 'string' ? { versionId: body.VersionId } : {}),
  };
}

/**
 * Loads the production secret bundle into `process.env` before configuration is
 * parsed. Values already present in the process environment win, so an
 * operator can rotate or override one value without editing the secret.
 * Fails closed: a missing or malformed secret stops the process.
 */
export async function loadAwsSecretsIntoEnv(): Promise<void> {
  if (process.env.SECRETS_DRIVER !== 'aws-secrets-manager') return;
  const secretId = process.env.AWS_SECRETS_MANAGER_SECRET_ID;
  if (!secretId) {
    throw new Error(
      'SECRETS_DRIVER=aws-secrets-manager requires AWS_SECRETS_MANAGER_SECRET_ID',
    );
  }
  const region =
    process.env.AWS_REGION ??
    process.env.S3_REGION ??
    process.env.SQS_REGION ??
    process.env.SES_REGION;
  if (!region) {
    throw new Error(
      'SECRETS_DRIVER=aws-secrets-manager requires AWS_REGION (or a service region)',
    );
  }
  const secret = await readAwsSecret({ secretId, region });
  for (const [key, value] of Object.entries(secret.values)) {
    // An explicit environment value is an intentional override.
    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = value;
    }
  }
  process.env.SWOLO_SECRETS_LOADED = 'true';
}
