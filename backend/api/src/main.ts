import { loadAwsSecretsIntoEnv } from '@swolo/platform';
import { bootstrap } from './bootstrap.js';

async function main(): Promise<void> {
  // Production configuration is assembled from the secret manager before any
  // module reads process.env. A failed read stops the process.
  await loadAwsSecretsIntoEnv();
  await bootstrap();
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : 'unknown bootstrap failure';
  process.stderr.write(`SWOLO api failed to start: ${message}\n`);
  process.exitCode = 1;
});
