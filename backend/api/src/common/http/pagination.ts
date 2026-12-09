import { Errors } from '../app-error.js';

export interface PageMeta {
  readonly next_cursor: string | null;
  readonly has_more: boolean;
  readonly limit: number;
}

export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;

/**
 * Opaque keyset cursor. It encodes the last row's sort key and id only; it is
 * not a security token and carries no data the caller cannot already see.
 */
export function encodeCursor(values: readonly (string | number | null)[]): string {
  return Buffer.from(JSON.stringify({ v: 1, k: values }), 'utf8').toString('base64url');
}

export function decodeCursor(
  cursor: string | undefined,
  expectedLength: number,
): (string | number | null)[] | null {
  if (!cursor) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('v' in parsed) ||
      (parsed as { v: unknown }).v !== 1 ||
      !('k' in parsed) ||
      !Array.isArray((parsed as { k: unknown }).k)
    ) {
      throw new Error('shape');
    }
    const key = (parsed as { k: unknown[] }).k;
    if (key.length !== expectedLength) throw new Error('length');
    for (const part of key) {
      if (part !== null && typeof part !== 'string' && typeof part !== 'number') {
        throw new Error('type');
      }
    }
    return key as (string | number | null)[];
  } catch {
    throw Errors.validation([
      { field: 'cursor', code: 'invalid_value', message: 'must be a cursor returned by this endpoint' },
    ]);
  }
}

export function clampLimit(value: number | undefined, maximum = MAX_PAGE_LIMIT): number {
  if (value === undefined) return DEFAULT_PAGE_LIMIT;
  return Math.min(maximum, Math.max(1, Math.trunc(value)));
}

export function page<T>(
  rows: readonly T[],
  limit: number,
  cursorOf: (row: T) => string,
): { data: T[]; page: PageMeta } {
  const hasMore = rows.length > limit;
  const visible = hasMore ? rows.slice(0, limit) : [...rows];
  const last = visible.at(-1);
  return {
    data: visible,
    page: {
      next_cursor: hasMore && last ? cursorOf(last) : null,
      has_more: hasMore,
      limit,
    },
  };
}
