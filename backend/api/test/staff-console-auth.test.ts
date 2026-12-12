import {
  consoleCookieHeader,
  consoleCsrfToken,
  readCookie,
  signConsoleSession,
  verifyConsoleCsrf,
  verifyConsoleSession,
} from '../src/moderation-admin/console/console-auth.js';

const KEY = 'staff-console-test-key-0123456789abcdef';
const SESSION = '018f0000-0000-7000-8000-000000000002';

describe('staff console session cookie', () => {
  const future = Math.floor(Date.now() / 1000) + 1_800;

  it('accepts a cookie it signed', () => {
    const value = signConsoleSession(KEY, SESSION, future);
    expect(verifyConsoleSession(KEY, value)).toBe(SESSION);
  });

  it('rejects a tampered session id, a tampered expiry and another key', () => {
    const value = signConsoleSession(KEY, SESSION, future);
    const parts = value.split('.');
    expect(verifyConsoleSession(KEY, ['v1', 'another-session', parts[2], parts[3]].join('.'))).toBeNull();
    expect(verifyConsoleSession(KEY, ['v1', parts[1], String(future + 60), parts[3]].join('.'))).toBeNull();
    expect(verifyConsoleSession(`${KEY}x`, value)).toBeNull();
    expect(verifyConsoleSession(KEY, undefined)).toBeNull();
  });

  it('rejects an expired cookie', () => {
    const past = Math.floor(Date.now() / 1000) - 1;
    expect(verifyConsoleSession(KEY, signConsoleSession(KEY, SESSION, past))).toBeNull();
  });

  it('emits HttpOnly, SameSite=Strict and Secure in production', () => {
    const header = consoleCookieHeader('value', 1_800, true);
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Strict');
    expect(header).toContain('Secure');
    expect(header).toContain('Path=/console');
  });

  it('binds the CSRF token to the session', () => {
    const token = consoleCsrfToken(KEY, SESSION);
    expect(verifyConsoleCsrf(KEY, SESSION, token)).toBe(true);
    expect(verifyConsoleCsrf(KEY, SESSION, consoleCsrfToken(KEY, 'other'))).toBe(false);
    expect(verifyConsoleCsrf(KEY, SESSION, undefined)).toBe(false);
  });

  it('reads a named cookie out of a long header', () => {
    expect(readCookie('a=1; swolo_console=abc%2Edef; b=2', 'swolo_console')).toBe('abc.def');
    expect(readCookie(undefined, 'swolo_console')).toBeUndefined();
  });
});
