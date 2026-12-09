#!/usr/bin/env node
/**
 * Boots the real API process (not a Nest testing module) and checks the
 * surfaces that depend on decorator metadata and package resolution. The
 * database and Redis endpoints are deliberately unreachable: liveness, config
 * and the local map fixture must still work, while readiness must fail cleanly.
 *
 *   node scripts/smoke-api.mjs          # tsx source path used by dev-up
 *   node scripts/smoke-api.mjs --built  # dist/main.js used by production
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const built = process.argv.includes('--built');
const timeoutMs = 15_000;

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('could not allocate a TCP port'));
        return;
      }
      server.close(() => resolve(address.port));
    });
  });
}

async function waitFor(url, child) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`process exited before ${url} became ready (${child.exitCode})`);
    }
    try {
      const response = await fetch(url);
      if (response.status < 500) return response;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`timed out waiting for ${url}`);
}

const apiPort = await freePort();
const adminPort = await freePort();
const realtimePort = await freePort();
const temp = await mkdtemp(path.join(os.tmpdir(), 'swolo-smoke-'));
const fixtures = path.join(temp, 'map-fixtures');
const envFile = path.join(temp, 'empty.env');
await mkdir(fixtures, { recursive: true });
await writeFile(
  path.join(fixtures, 'style.json'),
  JSON.stringify({ version: 8, sources: {}, layers: [], metadata: { 'swolo:fixture': true } }),
);
await writeFile(envFile, '# deliberately empty; process environment supplies the values\n');

const env = {
  ...process.env,
  APP_ENV: 'local',
  APP_ORIGIN: 'http://127.0.0.1',
  APP_VERSION: '0.1.0',
  LOG_LEVEL: 'silent',
  SWOLO_ENV_FILE: envFile,
  API_BIND: '127.0.0.1',
  API_PORT: String(apiPort),
  ADMIN_BIND: '127.0.0.1',
  ADMIN_PORT: String(adminPort),
  REALTIME_BIND: '127.0.0.1',
  REALTIME_PORT: String(realtimePort),
  REALTIME_URL: `ws://127.0.0.1:${String(realtimePort)}`,
  DATABASE_URL: 'postgresql://swolo:test@127.0.0.1:1/swolo',
  REDIS_URL: 'redis://127.0.0.1:1',
  JWT_SIGNING_KEY: 'smoke-member-key-012345678901234567890123456789',
  STAFF_JWT_SIGNING_KEY: 'smoke-staff-key-0123456789012345678901234567890',
  REFRESH_TOKEN_PEPPER: 'smoke-pepper-0123456789012345678901234567890',
  LOCAL_MAP_FIXTURES: fixtures,
};

const command = built
  ? ['node', ['backend/api/dist/main.js']]
  : ['node', ['--import', './ts-source-register.mjs', 'src/main.ts']];

const child = spawn(command[0], command[1], {
  cwd: built ? root : path.join(root, 'backend', 'api'),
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
try {
  const live = await waitFor(`http://127.0.0.1:${String(apiPort)}/health/live`, child);
  assert.equal(live.status, 200, 'member liveness');

  const health = await fetch(`http://127.0.0.1:${String(apiPort)}/v1/health`);
  assert.equal(health.status, 200, 'public health must answer even when dependencies are down');
  const healthBody = await health.json();
  assert.equal(healthBody.status, 'degraded');

  const ready = await fetch(`http://127.0.0.1:${String(apiPort)}/health/ready`);
  assert.equal(ready.status, 503, 'readiness must fail when dependencies are down');
  const readyBody = await ready.json();
  assert.equal(readyBody.status, 'degraded');
  assert.equal('error' in readyBody.checks[0], false, 'member readiness must not leak dependency errors');

  const adminLive = await fetch(`http://127.0.0.1:${String(adminPort)}/health/live`);
  assert.equal(adminLive.status, 200, 'admin liveness');

  const style = await fetch(`http://127.0.0.1:${String(apiPort)}/v1/map/style.json`);
  assert.equal(style.status, 200, 'map fixture');
  assert.equal((await style.json()).metadata['swolo:fixture'], true);

  const absent = await fetch(`http://127.0.0.1:${String(apiPort)}/v1/admin/reports`);
  assert.equal(absent.status, 404, 'admin route must not be on the member listener');

  const config = await fetch(`http://127.0.0.1:${String(apiPort)}/v1/config`);
  assert.equal(config.status, 200, 'client config');
  const configBody = await config.json();
  assert.equal(
    configBody.map_style_url,
    `http://127.0.0.1:${String(apiPort)}/v1/map/style.json`,
  );

  const androidConfig = await new Promise((resolve, reject) => {
    const request = http.get(
      {
        host: '127.0.0.1',
        port: apiPort,
        path: '/v1/config',
        headers: { Host: '10.0.2.2:3996' },
      },
      (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
          body += chunk;
        });
        response.on('end', () => {
          try {
            resolve({ status: response.statusCode, body: JSON.parse(body) });
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    request.on('error', reject);
  });
  assert.equal(androidConfig.status, 200, 'Android config');
  assert.equal(
    androidConfig.body.realtime_url,
    `ws://10.0.2.2:${String(realtimePort)}`,
    'loopback realtime URL must use the Android emulator host',
  );

  console.log(`smoke ok (${built ? 'built bundle' : 'tsx source'}): ${String(apiPort)}`);
} catch (error) {
  failed = true;
  console.error(error instanceof Error ? error.message : error);
  if (output.trim()) console.error(output.trim());
} finally {
  if (child.exitCode === null) {
    child.kill('SIGTERM');
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve();
      }, 4_000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  await rm(temp, { recursive: true, force: true });
}

if (failed) process.exitCode = 1;
