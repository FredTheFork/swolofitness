import { loadAwsSecretsIntoEnv, loadConfig } from '@swolo/platform';
import { createRealtimeServer } from './server.js';

async function main(): Promise<void> {
  await loadAwsSecretsIntoEnv();
  const config = loadConfig();
  const server = createRealtimeServer({ config });

  const shutdown = async (signal: string) => {
    process.stdout.write(`realtime received ${signal}; shutting down\n`);
    await server.stop();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  await server.start();
}

main().catch((error: unknown) => {
  process.stderr.write(
    `SWOLO realtime failed to start: ${
      error instanceof Error ? error.message : 'unknown error'
    }\n`,
  );
  process.exitCode = 1;
});
