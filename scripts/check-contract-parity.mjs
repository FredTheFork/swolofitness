#!/usr/bin/env node
/**
 * Route parity check.
 *
 * The OpenAPI contract is the published API. This script enumerates every JSON
 * API route a Nest controller registers and fails when an operation is missing
 * from contracts/openapi/swolo.v1.yaml. Local-storage routes and the
 * server-rendered staff console are not JSON API operations and are excluded.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API_ROOT = path.join(ROOT, 'backend/api/src');
const OPENAPI_PATH = path.join(ROOT, 'contracts/openapi/swolo.v1.yaml');
const METHODS = ['Get', 'Post', 'Put', 'Patch', 'Delete', 'Head', 'Options', 'All'];

async function controllerFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await controllerFiles(full)));
    else if (entry.name.endsWith('.controller.ts')) files.push(full);
  }
  return files;
}

function normalise(route) {
  const withSlash = route.startsWith('/') ? route : `/${route}`;
  return withSlash
    .replace(/\/+/g, '/')
    .replace(/\/$/, '')
    .replace(/:([A-Za-z0-9_]+)(?:\([^)]*\))?/g, '{$1}');
}

function routesFromSource(source, file) {
  if (file.includes(`${path.sep}moderation-admin${path.sep}console${path.sep}`)) return [];
  const controller = /@Controller\(\s*(?:'([^']*)'|"([^"]*)")?\s*\)/.exec(source);
  if (!controller) return [];
  const prefix = controller[1] ?? controller[2] ?? '';
  const routes = [];
  const pattern = new RegExp(`@(${METHODS.join('|')})\\(\\s*(?:'([^']*)'|"([^"]*)")?`, 'g');
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const method = match[1].toUpperCase();
    const suffix = match[2] ?? match[3] ?? '';
    const route = normalise(`${prefix}/${suffix}`);
    if (route.includes('_local')) continue;
    routes.push({ method: method === 'ALL' ? 'GET' : method, path: route, file });
  }
  return routes;
}

const files = await controllerFiles(API_ROOT);
const implemented = new Map();
for (const file of files) {
  const source = await readFile(file, 'utf8');
  for (const route of routesFromSource(source, file)) {
    implemented.set(`${route.method} ${route.path}`, route);
  }
}

const openapi = parse(await readFile(OPENAPI_PATH, 'utf8'));
const documented = new Set();
for (const [route, item] of Object.entries(openapi.paths ?? {})) {
  for (const [method] of Object.entries(item ?? {})) {
    if (['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(method)) {
      documented.add(`${method.toUpperCase()} ${normalise(route)}`);
    }
  }
}

const missing = [...implemented.keys()].filter((key) => !documented.has(key)).sort();
const extra = [...documented].filter((key) => !implemented.has(key)).sort();

if (extra.length > 0) {
  console.warn(`warning: ${String(extra.length)} documented operation(s) have no controller route:`);
  for (const route of extra) console.warn(`  - ${route}`);
}

if (missing.length > 0) {
  console.error(
    `contract parity failed: ${String(missing.length)} implemented route(s) are absent from the OpenAPI contract:`,
  );
  for (const route of missing) {
    const source = implemented.get(route);
    console.error(`  - ${route}  (${path.relative(ROOT, source.file)})`);
  }
  process.exitCode = 1;
} else {
  console.log(
    `contract parity passed: ${String(implemented.size)} implemented routes, ${String(documented.size)} documented operations`,
  );
}
