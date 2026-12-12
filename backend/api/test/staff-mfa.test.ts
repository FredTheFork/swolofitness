import { totp, verifyTotp, base32Decode, base32Encode, generateTotpSecret } from '../src/staff/totp.js';

/**
 * RFC 6238 Appendix B test vectors (SHA-1, the seed is the ASCII string
 * "12345678901234567890"). The standard prints eight digits; the app uses the
 * low six, which are the last six characters of each vector.
 */
const SEED = Buffer.from('12345678901234567890', 'ascii');
const BASE32_SEED = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

const VECTORS: ReadonlyArray<readonly [number, string]> = [
  [59_000, '94287082'],
  [1_111_111_109_000, '07081804'],
  [1_111_111_111_000, '14050471'],
  [1_234_567_890_000, '89005924'],
  [2_000_000_000_000, '69279037'],
  [20_000_000_000_000, '65353130'],
];

describe('TOTP (RFC 6238)', () => {
  it('matches the published SHA-1 vectors', () => {
    for (const [atMs, eightDigit] of VECTORS) {
      expect(totp(SEED, atMs, 8)).toBe(eightDigit);
      expect(totp(SEED, atMs, 6)).toBe(eightDigit.slice(-6));
    }
  });

  it('round-trips the Base32 seed', () => {
    expect(base32Encode(SEED)).toBe(BASE32_SEED);
    expect(base32Decode(BASE32_SEED).equals(SEED)).toBe(true);
  });

  it('accepts one step of clock skew and rejects two', () => {
    const at = 1_700_000_000_000;
    const previous = totp(SEED, at - 30_000);
    const next = totp(SEED, at + 30_000);
    const far = totp(SEED, at + 90_000);
    expect(verifyTotp(SEED, previous, { atMs: at })).not.toBeNull();
    expect(verifyTotp(SEED, next, { atMs: at })).not.toBeNull();
    expect(verifyTotp(SEED, far, { atMs: at })).toBeNull();
  });

  it('rejects a replayed time step', () => {
    const at = 1_700_000_000_000;
    const code = totp(SEED, at);
    const accepted = verifyTotp(SEED, code, { atMs: at });
    expect(accepted).not.toBeNull();
    expect(
      verifyTotp(SEED, code, { atMs: at, lastCounter: accepted!.counter }),
    ).toBeNull();
  });

  it('rejects malformed codes and invalid Base32', () => {
    expect(verifyTotp(SEED, '12345', { atMs: Date.now() })).toBeNull();
    expect(verifyTotp(SEED, 'abcdef', { atMs: Date.now() })).toBeNull();
    expect(() => base32Decode('0189')).toThrow();
  });

  it('generates a 32-character Base32 secret', () => {
    const generated = generateTotpSecret();
    expect(generated.base32).toHaveLength(32);
    expect(base32Decode(generated.base32)).toHaveLength(20);
  });
});
