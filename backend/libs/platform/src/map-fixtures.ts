import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

export class MapFixtureUnavailableError extends Error {
  constructor(message = 'Map fixture not available') {
    super(message);
    this.name = 'MapFixtureUnavailableError';
  }
}

/**
 * Reads the seeded local MapLibre style. This is the only map-fixture file
 * access in the backend, and it is confined to the platform layer.
 */
export async function readMapFixtureStyle(rootDirectory: string): Promise<Buffer> {
  const root = path.resolve(rootDirectory);
  const candidate = path.join(root, 'style.json');

  try {
    const [resolvedRoot, resolvedFile] = await Promise.all([
      realpath(root),
      realpath(candidate),
    ]);
    if (
      resolvedFile !== path.join(resolvedRoot, 'style.json') ||
      !resolvedFile.startsWith(`${resolvedRoot}${path.sep}`)
    ) {
      throw new MapFixtureUnavailableError();
    }
    return await readFile(resolvedFile);
  } catch (error) {
    if (error instanceof MapFixtureUnavailableError) {
      throw error;
    }
    throw new MapFixtureUnavailableError(
      'Map fixture not available; run ./scripts/dev-seed',
    );
  }
}
