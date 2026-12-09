#!/usr/bin/env node
/**
 * Bounded local load measurement. This is evidence of observed latency and
 * error rate at the concurrency you choose, not a capacity guarantee.
 *
 *   LOAD_BASE_URL=http://127.0.0.1:3005 \
 *   LOAD_EMAIL=loadtest@example.com LOAD_PASSWORD='...' \
 *   LOAD_USERS=25 LOAD_SECONDS=20 node scripts/load-test.mjs
 */
const base = (process.env.LOAD_BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const users = Number(process.env.LOAD_USERS ?? 25);
const seconds = Number(process.env.LOAD_SECONDS ?? 15);
const email = process.env.LOAD_EMAIL;
const password = process.env.LOAD_PASSWORD;

if (!Number.isInteger(users) || users < 1 || users > 500) {
  console.error('LOAD_USERS must be an integer between 1 and 500');
  process.exit(1);
}
if (!Number.isInteger(seconds) || seconds < 1 || seconds > 300) {
  console.error('LOAD_SECONDS must be an integer between 1 and 300');
  process.exit(1);
}

async function login() {
  if (!email || !password) return null;
  const response = await fetch(`${base}/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      device: {
        installation_id: `load-test-${Date.now()}`,
        platform: 'android',
        app_version: '0.1.0',
        locale: 'en-GB',
        timezone: 'UTC',
      },
    }),
  });
  if (!response.ok) throw new Error(`login failed: ${response.status}`);
  const body = await response.json();
  return { access: body.access_token, refresh: body.refresh_token };
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

const auth = await login();
const scenarios = [
  { name: 'GET /v1/health', method: 'GET', path: '/v1/health', auth: false },
  { name: 'GET /v1/me', method: 'GET', path: '/v1/me', auth: true },
  {
    name: 'GET /v1/search',
    method: 'GET',
    path: '/v1/search?q=run&types=people,clubs,events&limit=20',
    auth: true,
  },
  { name: 'GET /v1/notifications', method: 'GET', path: '/v1/notifications?limit=20', auth: true },
  {
    name: 'GET /v1/discover',
    method: 'GET',
    path: '/v1/discover',
    auth: true,
  },
];

const results = [];
for (const scenario of scenarios) {
  if (scenario.auth && !auth) continue;
  const latencies = [];
  let errors = 0;
  let status = 0;
  const deadline = Date.now() + seconds * 1000;
  const workers = Array.from({ length: users }, async () => {
    while (Date.now() < deadline) {
      const started = performance.now();
      try {
        const headers = scenario.auth ? { authorization: `Bearer ${auth.access}` } : {};
        const response = await fetch(base + scenario.path, { method: scenario.method, headers });
        status = response.status;
        await response.arrayBuffer();
        if (!response.ok) errors += 1;
      } catch {
        errors += 1;
      } finally {
        latencies.push(performance.now() - started);
      }
    }
  });
  await Promise.all(workers);
  results.push({
    scenario: scenario.name,
    requests: latencies.length,
    errors,
    status,
    p50_ms: Math.round(percentile(latencies, 50)),
    p95_ms: Math.round(percentile(latencies, 95)),
    p99_ms: Math.round(percentile(latencies, 99)),
    max_ms: Math.round(Math.max(...latencies, 0)),
  });
}

console.log(JSON.stringify({ base, users, seconds, results }, null, 2));
const failed = results.filter((row) => row.errors > 0 || (row.status !== 200 && row.status !== 204));
if (failed.length > 0) process.exitCode = 1;
