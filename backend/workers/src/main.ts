import { loadAwsSecretsIntoEnv, loadConfig } from '@swolo/platform';
import { createWorkerRuntime } from './worker.js';

async function main(): Promise<void> {
  await loadAwsSecretsIntoEnv();
  const config = loadConfig();
  const runtime = createWorkerRuntime(config);

  const shutdown = async (signal: string) => {
    process.stdout.write(`worker received ${signal}; shutting down\n`);
    await runtime.stop();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  await runtime.start();
}

main().catch((error: unknown) => {
  process.stderr.write(
    `SWOLO worker failed to start: ${
      error instanceof Error ? error.message : 'unknown error'
    }\n`,
  );
  process.exitCode = 1;
});
