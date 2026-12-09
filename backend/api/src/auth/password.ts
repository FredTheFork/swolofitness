import { Algorithm, hash, verify } from '@node-rs/argon2';

// OWASP-recommended Argon2id baseline (19 MiB, 2 iterations, 1 lane). The
// parameters are recorded with the hash so a future increase can verify old
// hashes and rehash on successful login.
const OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
} as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password, OPTIONS).catch(() => false);
}

let dummyHash: Promise<string> | undefined;

/**
 * Verifying a dummy hash for an unknown email keeps the login response time
 * close to a wrong-password response, so the endpoint does not enumerate
 * accounts through timing.
 */
export function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword('swolo-timing-equaliser-not-a-password');
  return dummyHash;
}
