import { createHmac, timingSafeEqual } from 'node:crypto';

export const CONSOLE_COOKIE = 'swolo_console';
export const CONSOLE_SESSION_SECONDS = 30 * 60;

function mac(key: string, payload: string): string {
  return createHmac('sha256', key).update(payload).digest('hex');
}

function safeEqualHex(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The console runs on the admin listener, which a browser reaches by
 * navigation and cannot attach a bearer header to. The cookie therefore binds
 * an existing staff_session id to an HMAC signed with the staff signing key.
 * It is HttpOnly and SameSite=Strict, and it cannot outlive the session row.
 */
export function signConsoleSession(
  key: string,
  sessionId: string,
  expiresAtSeconds: number,
): string {
  const payload = `v1.${sessionId}.${String(expiresAtSeconds)}`;
  return `${payload}.${mac(key, `console:${payload}`)}`;
}

export function verifyConsoleSession(key: string, value: string | undefined): string | null {
  if (!value) return null;
  const parts = value.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  const [, sessionId, expiresRaw, signature] = parts as [string, string, string, string];
  const payload = `v1.${sessionId}.${expiresRaw}`;
  if (!safeEqualHex(signature, mac(key, `console:${payload}`))) return null;
  const expires = Number(expiresRaw);
  if (!Number.isSafeInteger(expires) || expires <= Math.floor(Date.now() / 1000)) return null;
  return sessionId;
}

export function consoleCsrfToken(key: string, sessionId: string): string {
  return mac(key, `csrf:${sessionId}`);
}

export function verifyConsoleCsrf(
  key: string,
  sessionId: string,
  provided: string | undefined,
): boolean {
  if (!provided) return false;
  return safeEqualHex(provided, consoleCsrfToken(key, sessionId));
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

export function consoleCookieHeader(value: string, maxAgeSeconds: number, secure: boolean): string {
  return [
    `${CONSOLE_COOKIE}=${encodeURIComponent(value)}`,
    'Path=/console',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${String(maxAgeSeconds)}`,
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

export function clearConsoleCookieHeader(secure: boolean): string {
  return [
    `${CONSOLE_COOKIE}=`,
    'Path=/console',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0',
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

/** A browser form POST must be same-origin. A missing header is allowed for curl/tests. */
export function sameOriginPost(secFetchSite: string | undefined): boolean {
  return secFetchSite === undefined || secFetchSite === 'same-origin' || secFetchSite === 'none';
}
