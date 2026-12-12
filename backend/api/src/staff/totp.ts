import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/**
 * RFC 6238 TOTP and RFC 4226 HOTP, implemented directly on node:crypto so the
 * security-critical path has no third-party dependency. SHA-1 is fixed by the
 * TOTP standard used by authenticator apps; it is a keyed MAC here, not a
 * collision-sensitive hash.
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
export const TOTP_WINDOW_STEPS = 1;

export function base32Encode(bytes: Buffer): string {
  let output = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(buffer << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const normalised = input.toUpperCase().replace(/[\s=]/g, '');
  if (!/^[A-Z2-7]*$/.test(normalised)) {
    throw new Error('Invalid Base32 secret');
  }
  let buffer = 0;
  let bits = 0;
  const bytes: number[] = [];
  for (const character of normalised) {
    buffer = (buffer << 5) | BASE32_ALPHABET.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function hotp(secret: Buffer, counter: number, digits = TOTP_DIGITS): string {
  if (!Number.isSafeInteger(counter) || counter < 0) {
    throw new Error('HOTP counter must be a non-negative integer');
  }
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', secret).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

export function totp(secret: Buffer, atMs: number, digits = TOTP_DIGITS): string {
  return hotp(secret, Math.floor(atMs / 1000 / TOTP_STEP_SECONDS), digits);
}

export interface TotpVerification {
  readonly counter: number;
}

/**
 * Verifies a code inside `window` steps of the current time and rejects any
 * counter at or below `lastCounter`. That single rule replaces both the clock
 * skew window and replay protection.
 */
export function verifyTotp(
  secret: Buffer,
  code: string,
  options: {
    readonly atMs: number;
    readonly lastCounter?: number | null;
    readonly window?: number;
    readonly digits?: number;
  },
): TotpVerification | null {
  const digits = options.digits ?? TOTP_DIGITS;
  const window = options.window ?? TOTP_WINDOW_STEPS;
  const normalised = code.replace(/\s/g, '');
  if (!new RegExp(`^[0-9]{${String(digits)}}$`).test(normalised)) return null;
  const current = Math.floor(options.atMs / 1000 / TOTP_STEP_SECONDS);
  for (let delta = -window; delta <= window; delta += 1) {
    const counter = current + delta;
    if (counter < 0) continue;
    if (options.lastCounter !== null && options.lastCounter !== undefined && counter <= options.lastCounter) {
      continue;
    }
    const expected = Buffer.from(hotp(secret, counter, digits));
    const provided = Buffer.from(normalised);
    if (expected.length === provided.length && timingSafeEqual(expected, provided)) {
      return { counter };
    }
  }
  return null;
}

export function generateTotpSecret(): { readonly secret: Buffer; readonly base32: string } {
  const secret = randomBytes(20);
  return { secret, base32: base32Encode(secret) };
}

export function otpauthUri(input: {
  readonly secret: string;
  readonly account: string;
  readonly issuer: string;
}): string {
  const label = encodeURIComponent(`${input.issuer}:${input.account}`);
  const params = new URLSearchParams({
    secret: input.secret,
    issuer: input.issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/**
 * Recovery codes are shown once and stored only as keyed hashes. The dash and
 * case are cosmetic: input is normalised before hashing.
 */
export function normaliseRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z2-7]/g, '');
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const bytes = randomBytes(8);
    let body = '';
    for (let position = 0; position < 8; position += 1) {
      body += RECOVERY_ALPHABET[bytes[position]! % RECOVERY_ALPHABET.length];
    }
    codes.push(`${body.slice(0, 4)}-${body.slice(4)}`);
  }
  return codes;
}

export function recoveryCodeHash(key: string, staffId: string, code: string): string {
  return createHmac('sha256', key)
    .update(`recovery:${staffId}:${normaliseRecoveryCode(code)}`)
    .digest('hex');
}

export function deriveMfaKey(staffSigningKey: string): Buffer {
  return Buffer.from(
    hkdfSync('sha256', staffSigningKey, 'swolo-staff-mfa-v1', 'totp-secret-encryption', 32),
  );
}

/** AES-256-GCM envelope. The staff signing key is the only key material. */
export function encryptSecret(key: Buffer, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function decryptSecret(key: Buffer, envelope: string): string {
  const [version, ivPart, tagPart, cipherPart] = envelope.split('.');
  if (version !== 'v1' || !ivPart || !tagPart || !cipherPart) {
    throw new Error('Malformed MFA secret envelope');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(cipherPart, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
