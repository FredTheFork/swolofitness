#!/usr/bin/env node
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];

function fail(message) {
  failures.push(message);
}

async function exists(relative) {
  try {
    await stat(path.join(ROOT, relative));
    return true;
  } catch {
    return false;
  }
}

async function walk(relative, { extensions = null } = {}) {
  const absolute = path.join(ROOT, relative);
  let entries;
  try {
    entries = await readdir(absolute, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    const child = path.join(relative, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', 'coverage', 'build', '.gradle', '.git'].includes(entry.name)) {
        continue;
      }
      files.push(...(await walk(child, { extensions })));
    } else if (!extensions || extensions.some((extension) => entry.name.endsWith(extension))) {
      files.push(child);
    }
  }
  return files;
}

for (const required of [
  'apps/ios/Swolo.xcworkspace/contents.xcworkspacedata',
  'apps/ios/SwoloApp/SwoloApp.xcodeproj/project.pbxproj',
  'apps/android/settings.gradle.kts',
  'apps/android/gradlew',
  'backend/api/src/main.ts',
  'backend/realtime/src/main.ts',
  'backend/workers/src/main.ts',
  'backend/db/migrations/0001_extensions.sql',
  'contracts/openapi/swolo.v1.yaml',
  'contracts/websocket/events.schema.json',
  'docker-compose.yml',
  'docs/PHASE_PROGRESS.md',
]) {
  if (!(await exists(required))) fail(`required Phase 2 artifact is missing: ${required}`);
}

const backendFiles = await walk('backend', { extensions: ['.ts'] });
for (const file of backendFiles) {
  const source = await readFile(path.join(ROOT, file), 'utf8');
  if (
    /from\s+['"](@aws-sdk|stripe|nodemailer|firebase-admin)/.test(source) &&
    !file.includes('/adapters/')
  ) {
    fail(`${file} imports a production provider SDK outside an adapter`);
  }
  if (/console\.log\s*\(/.test(source)) {
    fail(`${file} uses console.log; use injected structured logging`);
  }
  if (!file.includes('backend/libs/platform/src/') && !file.includes('/test/')) {
    if (/from\s+['"](node:)?fs(\/promises)?['"]/.test(source)) {
      fail(`${file} accesses the filesystem outside the platform layer`);
    }
    if (/\bprocess\.env\b/.test(source)) {
      fail(`${file} reads process.env outside the configuration boundary`);
    }
  }
}

const swiftFiles = await walk('apps/ios', { extensions: ['.swift'] });
for (const file of swiftFiles) {
  const source = await readFile(path.join(ROOT, file), 'utf8');
  if (/\b(WKWebView|SFSafariViewController)\b/.test(source)) {
    fail(`${file} introduces a web-view product surface`);
  }
  if (/\b(import React|import Flutter|ReactNative)\b/.test(source)) {
    fail(`${file} introduces a non-native UI framework`);
  }
}

const kotlinFiles = await walk('apps/android', { extensions: ['.kt', '.kts'] });
for (const file of kotlinFiles) {
  const source = await readFile(path.join(ROOT, file), 'utf8');
  if (/\b(WebView|FlutterFragment|ReactRootView)\b/.test(source)) {
    fail(`${file} introduces a web-view or cross-platform product surface`);
  }
}

for (const packageFile of await walk('apps/ios/Packages', { extensions: ['Package.swift'] })) {
  if (!packageFile.includes('/Feature')) continue;
  const source = await readFile(path.join(ROOT, packageFile), 'utf8');
  if (/\.package\(\s*(path|url):\s*"[^"]*Feature/.test(source)) {
    fail(`${packageFile} makes one feature depend on another feature`);
  }
}

for (const buildFile of await walk('apps/android/feature', { extensions: ['.kts'] })) {
  const source = await readFile(path.join(ROOT, buildFile), 'utf8');
  if (/project\(\s*":feature:/.test(source)) {
    fail(`${buildFile} makes one feature module depend on another feature module`);
  }
}

for (const required of [
  'docs/PRODUCT_SPECIFICATION.md',
  'docs/SYSTEM_ARCHITECTURE.md',
  'docs/DATABASE_SCHEMA.md',
  'docs/API_SPECIFICATION.md',
  'docs/SECURITY.md',
  'docs/PRIVACY.md',
  'docs/TESTING.md',
  'docs/DEPLOYMENT.md',
  'docs/DECISIONS.md',
  'docs/KNOWN_ISSUES.md',
  'docs/PHASE_PROGRESS.md',
  'docs/MASTER_BRIEF_TRACEABILITY.md',
  'apps/support-web/README.md',
  'infrastructure/terraform/README.md',
]) {
  if (!(await exists(required))) fail(`required documentation is missing: ${required}`);
}

if (failures.length) {
  console.error('architecture check failed:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    `architecture valid: ${backendFiles.length} backend files, ${swiftFiles.length} Swift files, ${kotlinFiles.length} Kotlin files`,
  );
}
