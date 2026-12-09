import { existsSync } from 'node:fs';
import path from 'node:path';
import { config as loadDotenv } from 'dotenv';

const REPOSITORY_MARKER = 'pnpm-workspace.yaml';

/**
 * Finds the repository root from a working directory. The API, realtime and
 * worker packages run with different working directories, so relative local
 * paths must not depend on which pnpm filter started the process.
 */
export function findRepositoryRoot(start = process.cwd()): string {
  let current = path.resolve(start);

  for (;;) {
    if (existsSync(path.join(current, REPOSITORY_MARKER))) {
      return current;
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return path.resolve(start);
    }
    current = parent;
  }
}

/**
 * Loads an untracked local env file when present. Production processes receive
 * injected secrets and do not read a file from disk. Values already present in
 * the process environment are never overwritten.
 */
export function loadLocalEnvironment(root = findRepositoryRoot()): string | null {
  const candidates = [
    process.env.SWOLO_ENV_FILE,
    path.join(root, '.env.local'),
    path.join(root, '.env'),
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      loadDotenv({ path: candidate, override: false, quiet: true });
      return candidate;
    }
  }

  return null;
}

export function resolveFromRoot(root: string, value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(root, value);
}
