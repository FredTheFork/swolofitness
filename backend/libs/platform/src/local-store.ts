import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHmac, timingSafeEqual } from 'node:crypto';

export type LocalStoreArea = 'media' | 'exports';

function safeSegment(value: string): string {
  if (!/^[A-Za-z0-9._-]+$/.test(value)) {
    throw new Error('Unsafe storage segment');
  }
  return value;
}

/**
 * Local filesystem storage adapter. It is the zero-cost substitute for S3 and
 * is never selected in production (configuration refuses it). Access is only
 * through short-lived signed tokens; a storage key is never trusted from a
 * client.
 */
export class LocalStore {
  readonly isLocal: boolean = true;

  constructor(
    private readonly roots: Readonly<Record<LocalStoreArea, string>>,
    private readonly signingKey: string,
    private readonly now: () => number = Date.now,
  ) {}

  private absolute(area: LocalStoreArea, key: string): string {
    const parts = key.split('/');
    if (parts.length === 0 || parts.some((part) => part.length === 0)) {
      throw new Error('Invalid storage key');
    }
    const safe = parts.map(safeSegment).join(path.sep);
    const root = path.resolve(this.roots[area]);
    const target = path.resolve(root, safe);
    if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
      throw new Error('Storage key escapes its root');
    }
    return target;
  }

  async write(area: LocalStoreArea, key: string, data: Buffer): Promise<void> {
    const target = this.absolute(area, key);
    await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await writeFile(target, data, { mode: 0o600 });
  }

  async read(area: LocalStoreArea, key: string): Promise<Buffer> {
    return readFile(this.absolute(area, key));
  }

  async delete(area: LocalStoreArea, key: string): Promise<void> {
    await rm(this.absolute(area, key), { force: true });
  }

  /**
   * Signs `<area>.<reference>.<expiry>`; the signature covers the area so a
   * media token can never be replayed against an export.
   */
  sign(area: LocalStoreArea, reference: string, ttlSeconds: number): string {
    const expires = Math.floor(this.now() / 1000) + Math.max(1, ttlSeconds);
    const payload = `${area}.${reference}.${String(expires)}`;
    const signature = createHmac('sha256', this.signingKey)
      .update(payload)
      .digest('base64url');
    return Buffer.from(`${payload}.${signature}`).toString('base64url');
  }

  verify(area: LocalStoreArea, token: string): { reference: string; expiresAt: Date } {
    let decoded: string;
    try {
      decoded = Buffer.from(token, 'base64url').toString('utf8');
    } catch {
      throw new Error('Malformed storage token');
    }
    const parts = decoded.split('.');
    if (parts.length !== 4) {
      throw new Error('Malformed storage token');
    }
    const [tokenArea, reference, expiresRaw, provided] = parts as [
      string,
      string,
      string,
      string,
    ];
    if (tokenArea !== area) {
      throw new Error('Storage token is for another area');
    }
    const expected = createHmac('sha256', this.signingKey)
      .update(`${tokenArea}.${reference}.${expiresRaw}`)
      .digest('base64url');
    const left = Buffer.from(expected);
    const right = Buffer.from(provided);
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new Error('Invalid storage signature');
    }
    const expires = Number(expiresRaw);
    if (!Number.isFinite(expires) || expires < Math.floor(this.now() / 1000)) {
      throw new Error('Storage token has expired');
    }
    return { reference, expiresAt: new Date(expires * 1000) };
  }
}
