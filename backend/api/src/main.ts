import { bootstrap } from './bootstrap.js';

bootstrap().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : 'unknown bootstrap failure';
  process.stderr.write(`SWOLO api failed to start: ${message}\n`);
  process.exitCode = 1;
});
