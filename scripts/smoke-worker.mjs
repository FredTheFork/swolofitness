#!/usr/bin/env node
/**
 * Starts the built worker with an unreachable Redis and proves that its startup
 * failure path closes every client and exits non-zero. A process that prints an
 * error but stays alive would leave `dev-up` and container health checks
 * wedged, so this is a process-level check rather than a unit test.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const temp = await mkdtemp(path.join(os.tmpdir(), 'swolo-worker-smoke-'));
const envFile = path.join(temp, 'empty.env');
await writeFile(envFile, '# deliberately empty; process environment supplies the values\n');

const env = {
  ...process.env,
  APP_ENV: 'local',
  APP_ORIGIN: 'http://127.0.0.1',
  APP_VERSION: '0.1.0',
  LOG_LEVEL: 'silent',
  SWOLO_ENV_FILE: envFile,
  DATABASE_URL: 'postgresql://swolo:test@127.0.0.1:1/swolo',
  REDIS_URL: 'redis://127.0.0.1:1',
  JWT_SIGNING_KEY: 'smoke-member-key-012345678901234567890123456789',
  STAFF_JWT_SIGNING_KEY: 'smoke-staff-key-0123456789012345678901234567890',
  REFRESH_TOKEN_PEPPER: 'smoke-pepper-0123456789012345678901234567890',
};

const child = spawn('node', ['backend/workers/dist/main.js'], {
  cwd: root,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
child.stdout.on('data', (chunk) => {
  output += chunk.toString();
});
child.stderr.on('data', (chunk) => {
  output += chunk.toString();
});

let failed = false;
const exited = new Promise((resolve) => {
  const timer = setTimeout(() => {
    if (child.exitCode === null) child.kill('SIGKILL');
    resolve('timeout');
  }, 10_000);
  child.once('exit', (code, signal) => {
    clearTimeout(timer);
    resolve({ code, signal });
  });
});

const result = await exited;
if (result === 'timeout') {
  failed = true;
  console.error('worker startup did not exit within 10s after Redis failure');
} else if (result.code === 0) {
  failed = true;
  console.error('worker startup unexpectedly exited successfully');
} else if (!output.includes('SWOLO worker failed to start')) {
  failed = true;
  console.error('worker failed without the expected startup diagnostic');
  if (output.trim()) console.error(output.trim());
} else {
  console.log('smoke ok (worker failure path exits non-zero)');
}

if (child.exitCode === null) child.kill('SIGKILL');
await rm(temp, { recursive: true, force: true });
if (failed) process.exitCode = 1;
