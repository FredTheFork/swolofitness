#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OPENAPI_PATH = path.join(ROOT, 'contracts/openapi/swolo.v1.yaml');
const WS_PATH = path.join(ROOT, 'contracts/websocket/events.schema.json');
const HTTP_METHODS = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);

const fail = (message) => {
  console.error(`contract check failed: ${message}`);
  process.exitCode = 1;
};
const assert = (condition, message) => {
  if (!condition) fail(message);
};

const openapiText = await readFile(OPENAPI_PATH, 'utf8');
const openapi = parse(openapiText);
await SwaggerParser.validate(structuredClone(openapi));

const operations = [];
const operationIds = new Set();
for (const [route, item] of Object.entries(openapi.paths ?? {})) {
  for (const [method, operation] of Object.entries(item ?? {})) {
    if (!HTTP_METHODS.has(method)) continue;
    operations.push(`${method.toUpperCase()} ${route}`);
    if (typeof operation.operationId !== 'string') {
      fail(`${method.toUpperCase()} ${route} has no operationId`);
    } else if (operationIds.has(operation.operationId)) {
      fail(`duplicate operationId ${operation.operationId}`);
    } else {
      operationIds.add(operation.operationId);
    }
  }
}

const pathCount = Object.keys(openapi.paths ?? {}).length;
const schemaCount = Object.keys(openapi.components?.schemas ?? {}).length;

// The contract is the implemented Phase 1-18 surface. Planned future endpoints
// are tracked in the roadmap rather than kept as empty contract placeholders.
assert(pathCount === 293, `expected 293 paths, found ${pathCount}`);
assert(operations.length === 361, `expected 361 operations, found ${operations.length}`);
assert(schemaCount === 103, `expected 103 schemas, found ${schemaCount}`);
assert(!('servers' in openapi), 'the contract must not embed servers');
assert(
  !/\b(localhost|127\.0\.0\.1|staging)\b/.test(openapiText),
  'the contract must not embed local or staging hosts',
);
assert(
  openapi.components?.schemas?.ClientConfig?.properties?.map_style_url,
  'ClientConfig.map_style_url is required',
);
assert(
  openapi.paths?.['/v1/health']?.get?.security?.length === 0,
  '/v1/health must be explicitly public',
);

const wsText = await readFile(WS_PATH, 'utf8');
const wsSchema = JSON.parse(wsText);
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const validate = ajv.compile(wsSchema);

const ready = {
  id: 'evt_01J0ABCDEFGHJKMNPQRSTVWXYZ',
  type: 'ready',
  v: 1,
  ts: '2026-12-06T18:04:11.212Z',
  data: {
    server_time: '2026-12-06T18:04:11.212Z',
    heartbeat_interval_s: 25,
    connection_id: '0f0b0f0b-0f0b-4f0b-8f0b-0f0b0f0b0f0b',
  },
};
const hello = {
  id: 'evt_01J0ABCDEFGHJKMNPQRSTVWXY0',
  type: 'hello',
  v: 1,
  ts: '2026-12-06T18:04:10.000Z',
  data: {
    device_id: '0f0b0f0b-0f0b-4f0b-8f0b-0f0b0f0b0f0b',
    app_version: '0.1.0',
  },
};
for (const [label, event] of [
  ['server ready', ready],
  ['client hello', hello],
]) {
  if (!validate(event)) {
    fail(`${label} failed schema validation: ${ajv.errorsText(validate.errors)}`);
  }
}
assert(
  !/\b(localhost|127\.0\.0\.1)\b/.test(wsText),
  'the WebSocket schema must not embed local hosts',
);
assert(wsSchema.$defs?.ServerEnvelope, 'ServerEnvelope definition is required');
assert(wsSchema.$defs?.ClientEnvelope, 'ClientEnvelope definition is required');

if (!process.exitCode) {
  console.log(
    `contracts valid: ${pathCount} paths, ${operations.length} operations, ${schemaCount} schemas, WebSocket protocol v1`,
  );
}

// A valid document is not a complete one. Every controller route must have an
// operation, so run the route parity gate as part of the same check.
await import('./check-contract-parity.mjs');
