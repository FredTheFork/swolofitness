#!/usr/bin/env node
// Checks that the appetize workflow accepts every common shape of a public
// origin, and still refuses a realtime origin that is not wss.
// Runs without network access: it exercises the shell helpers only.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

const fail = (message) => {
  console.error(`check-appetize-origins: ${message}`);
  process.exit(1);
};

const run = (script, env = {}) =>
  spawnSync('bash', ['-c', script], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });

const call = (fn, input) =>
  spawnSync('bash', ['-c', `. scripts/appetize-origins.sh; ${fn} "$1"`, '_', input], {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
  });

const normalize = (kind, input) => call(`normalize_${kind}_origin`, input);
const requireOrigin = (kind, input) => call(`require_${kind}_origin`, input);

const cases = [
  ['realtime', 'wss://abc-3001.app.github.dev', 'wss://abc-3001.app.github.dev'],
  ['realtime', 'https://abc-3001.app.github.dev', 'wss://abc-3001.app.github.dev'],
  ['realtime', '  "https://abc-3001.app.github.dev/"  ', 'wss://abc-3001.app.github.dev'],
  ['realtime', 'realtime_url=wss://abc-3001.app.github.dev', 'wss://abc-3001.app.github.dev'],
  ['realtime', 'Realtime  wss://abc-3001.app.github.dev', 'wss://abc-3001.app.github.dev'],
  ['realtime', 'WSS://ABC-3001.app.github.dev', 'wss://abc-3001.app.github.dev'],
  ['realtime', 'wss:/abc-3001.app.github.dev', 'wss://abc-3001.app.github.dev'],
  ['realtime', 'abc-3001.app.github.dev', 'wss://abc-3001.app.github.dev'],
  ['realtime', 'wss://abc-3001.app.github.dev/', 'wss://abc-3001.app.github.dev'],
  ['realtime', 'wss://abc-3001.app.github.dev/socket', 'wss://abc-3001.app.github.dev'],
  ['api', 'https://abc-3000.app.github.dev', 'https://abc-3000.app.github.dev'],
  ['api', 'wss://abc-3000.app.github.dev', 'https://abc-3000.app.github.dev'],
  ['api', 'abc-3000.app.github.dev', 'https://abc-3000.app.github.dev'],
  ['api', 'https://abc-3000.app.github.dev/', 'https://abc-3000.app.github.dev'],
  ['api', 'api_base_url=https://abc-3000.app.github.dev', 'https://abc-3000.app.github.dev'],
];

for (const [kind, input, expected] of cases) {
  const result = normalize(kind, input);
  if (result.status !== 0) {
    fail(`normalize_${kind}_origin rejected ${JSON.stringify(input)}: ${result.stderr.trim()}`);
  }
  const actual = result.stdout.trim();
  if (actual !== expected) {
    fail(`normalize_${kind}_origin ${JSON.stringify(input)} gave ${actual}, expected ${expected}`);
  }
}

const required = [
  ['api', 'http://abc-3000.app.github.dev'],
  ['api', 'ftp://abc-3000.app.github.dev'],
  ['api', 'https://'],
  ['realtime', 'ws://abc-3001.app.github.dev'],
  ['realtime', 'http://abc-3001.app.github.dev'],
  ['realtime', 'ftp://abc-3001.app.github.dev'],
  ['realtime', 'wss://'],
  ['realtime', 'realtime_url=wss://'],
];

for (const [kind, input] of required) {
  const result = requireOrigin(kind, input);
  if (result.status === 0) {
    fail(`require_${kind}_origin accepted ${JSON.stringify(input)} as ${result.stdout.trim()}`);
  }
}

const work = mkdtempSync(join(tmpdir(), 'appetize-origins-'));
try {
  const goodOutput = join(work, 'good-output');
  const good = run('./scripts/appetize-origins.sh', {
    API_INPUT: 'https://abc-3000.app.github.dev/',
    REALTIME_INPUT: '  wss://abc-3001.app.github.dev  ',
    GITHUB_OUTPUT: goodOutput,
    GITHUB_STEP_SUMMARY: '',
  });
  if (good.status !== 0) {
    fail(`the script rejected a working pair: ${good.stdout}${good.stderr}`);
  }
  const written = readFileSync(goodOutput, 'utf8');
  if (written !== 'api=https://abc-3000.app.github.dev\nrealtime=wss://abc-3001.app.github.dev\n') {
    fail(`the workflow outputs are wrong:\n${written}`);
  }

  const localOnly = run('./scripts/appetize-origins.sh', {
    API_INPUT: '',
    REALTIME_INPUT: '',
    GITHUB_OUTPUT: join(work, 'local-output'),
    GITHUB_STEP_SUMMARY: '',
  });
  if (localOnly.status !== 0 || !localOnly.stdout.includes('local-only build')) {
    fail(`an empty pair must still build a local-only app: ${localOnly.stdout}${localOnly.stderr}`);
  }

  const missing = run('./scripts/appetize-origins.sh', {
    API_INPUT: 'https://abc-3000.app.github.dev',
    REALTIME_INPUT: '',
    GITHUB_OUTPUT: join(work, 'missing-output'),
    GITHUB_STEP_SUMMARY: '',
  });
  if (missing.status === 0 || !missing.stdout.includes('realtime_url is required')) {
    fail('an API origin without a realtime origin must fail with a clear message');
  }

  const wrong = run('./scripts/appetize-origins.sh', {
    API_INPUT: 'https://abc-3000.app.github.dev',
    REALTIME_INPUT: 'https://abc-3001.app.github.dev',
    GITHUB_OUTPUT: join(work, 'wrong-output'),
    GITHUB_STEP_SUMMARY: '',
  });
  if (wrong.status !== 0) {
    fail(`an https realtime origin must be converted to wss: ${wrong.stdout}${wrong.stderr}`);
  }
  if (!readFileSync(join(work, 'wrong-output'), 'utf8').includes('realtime=wss://abc-3001.app.github.dev')) {
    fail('the https realtime origin was not converted to wss');
  }

  const rejected = run('./scripts/appetize-origins.sh', {
    API_INPUT: 'https://abc-3000.app.github.dev',
    REALTIME_INPUT: 'ws://abc-3001.app.github.dev',
    GITHUB_OUTPUT: join(work, 'rejected-output'),
    GITHUB_STEP_SUMMARY: '',
  });
  if (rejected.status === 0) {
    fail('a cleartext ws realtime origin must be refused');
  }
  if (!rejected.stdout.includes('received "ws://abc-3001.app.github.dev"')) {
    fail(`the rejection must show the value it received: ${rejected.stdout}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log('check-appetize-origins: every accepted shape normalizes, and ws:// is refused');
