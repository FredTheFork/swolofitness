#!/usr/bin/env node
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IGNORED_DIRECTORIES = new Set([
  '.git',
  '.local',
  'node_modules',
  'build',
  'dist',
  'coverage',
  '.gradle',
  '.swiftpm',
]);
const LINK_PATTERN = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

async function markdownFiles(relative = '') {
  const absolute = path.join(ROOT, relative);
  const entries = await readdir(absolute, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRECTORIES.has(entry.name)) continue;
      files.push(...(await markdownFiles(path.join(relative, entry.name))));
    } else if (entry.name.endsWith('.md')) {
      files.push(path.join(relative, entry.name));
    }
  }
  return files;
}

function withoutCode(markdown) {
  let fenced = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (/^\s*```/.test(line)) {
        fenced = !fenced;
        return '';
      }
      return fenced ? '' : line.replace(/`[^`]*`/g, '');
    })
    .join('\n');
}

const files = await markdownFiles();
const missing = [];
let checked = 0;

for (const file of files) {
  const source = withoutCode(await readFile(path.join(ROOT, file), 'utf8'));
  for (const match of source.matchAll(LINK_PATTERN)) {
    const rawTarget = match[1];
    if (!rawTarget) continue;
    if (/^(https?:|mailto:|tel:|data:)/i.test(rawTarget)) continue;
    if (rawTarget.startsWith('#') || rawTarget.startsWith('{{')) continue;

    const withoutFragment = rawTarget.split('#')[0]?.split('?')[0];
    if (!withoutFragment) continue;
    const decoded = decodeURIComponent(withoutFragment);
    const target = decoded.startsWith('/')
      ? path.join(ROOT, decoded)
      : path.resolve(path.dirname(path.join(ROOT, file)), decoded);
    checked += 1;

    const relativeTarget = path.relative(ROOT, target);
    if (relativeTarget.startsWith('..') || path.isAbsolute(relativeTarget)) {
      missing.push(`${file} -> ${rawTarget} (outside repository)`);
      continue;
    }
    try {
      await stat(target);
    } catch {
      missing.push(`${file} -> ${rawTarget}`);
    }
  }
}

if (missing.length) {
  console.error(`documentation links failed: ${missing.length} broken of ${checked}`);
  for (const entry of missing) console.error(`  - ${entry}`);
  process.exitCode = 1;
} else {
  console.log(`documentation links valid: ${checked} relative links across ${files.length} files`);
}
