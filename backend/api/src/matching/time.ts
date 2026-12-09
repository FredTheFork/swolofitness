export interface AvailabilityWindowInput {
  readonly weekday: number; // ISO-8601: 1 = Monday … 7 = Sunday
  readonly start: string; // HH:MM local
  readonly end: string; // HH:MM local
  readonly timezone: string;
  readonly validFrom?: string | null;
  readonly validTo?: string | null;
}

export interface UtcInterval {
  readonly startMs: number;
  readonly endMs: number;
}

const MINUTE_MS = 60_000;

function parts(utcMs: number, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const values = formatter.formatToParts(new Date(utcMs));
  const read = (type: string): number => {
    const value = values.find((part) => part.type === type)?.value;
    return value ? Number(value) : 0;
  };
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
  };
}

/** Offset in milliseconds between the zone's wall clock and UTC at an instant. */
export function timeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const local = parts(utcMs, timeZone);
  const wallMs = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
  );
  // Intl reports whole minutes; drop sub-minute noise so the guess converges.
  const truncated = Math.floor(utcMs / MINUTE_MS) * MINUTE_MS;
  return wallMs - truncated;
}

/**
 * Converts a wall-clock date and time in a named zone to a UTC instant.
 *
 * The offset is resolved iteratively because the offset itself depends on the
 * instant being computed. Three passes cover the largest real-world transitions
 * and converge to the post-transition offset for a nonexistent local time, which
 * is why a spring-forward window yields the correct one-hour interval rather
 * than a two-hour one.
 */
export function localTimeToUtc(dateISO: string, time: string, timeZone: string): number {
  const [year, month, day] = dateISO.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  if (
    !year ||
    !month ||
    !day ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute)
  ) {
    throw new Error(`Invalid local date or time: ${dateISO} ${time}`);
  }
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wall;
  for (let pass = 0; pass < 3; pass += 1) {
    const next = wall - timeZoneOffsetMs(guess, timeZone);
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

export function isoWeekday(dateISO: string): number {
  const [year, month, day] = dateISO.split('-').map(Number);
  if (!year || !month || !day) throw new Error(`Invalid ISO date: ${dateISO}`);
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return ((utcDay + 6) % 7) + 1;
}

export function addDays(dateISO: string, days: number): string {
  const [year, month, day] = dateISO.split('-').map(Number);
  if (!year || !month || !day) throw new Error(`Invalid ISO date: ${dateISO}`);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Expands recurring local windows into absolute UTC intervals for a date range.
 * Windows are interpreted in their own zone, so two members in different zones
 * are compared on the same absolute timeline.
 */
export function isRealDate(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Rejects values such as 2026-02-30T18:00:00Z that Date would normalise. */
export function isRealInstant(value: string): boolean {
  const parsed = new Date(value);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().replace(/\.000Z$/, 'Z') === value.replace(/\.000Z$/, 'Z')
  );
}

export function expandAvailability(
  windows: readonly AvailabilityWindowInput[],
  fromDate: string,
  days: number,
): UtcInterval[] {
  const intervals: UtcInterval[] = [];
  for (let index = 0; index < days; index += 1) {
    const date = addDays(fromDate, index);
    const weekday = isoWeekday(date);
    for (const window of windows) {
      if (window.weekday !== weekday) continue;
      if (window.validFrom && date < window.validFrom) continue;
      if (window.validTo && date > window.validTo) continue;
      let startMs: number;
      let endMs: number;
      try {
        startMs = localTimeToUtc(date, window.start, window.timezone);
        endMs = localTimeToUtc(date, window.end, window.timezone);
      } catch {
        continue;
      }
      if (endMs > startMs) intervals.push({ startMs, endMs });
    }
  }
  return mergeIntervals(intervals);
}

export function mergeIntervals(intervals: readonly UtcInterval[]): UtcInterval[] {
  const sorted = [...intervals].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const merged: UtcInterval[] = [];
  for (const interval of sorted) {
    const last = merged.at(-1);
    if (!last || interval.startMs > last.endMs) {
      merged.push({ ...interval });
    } else if (interval.endMs > last.endMs) {
      merged[merged.length - 1] = { startMs: last.startMs, endMs: interval.endMs };
    }
  }
  return merged;
}

export function overlapMinutes(a: readonly UtcInterval[], b: readonly UtcInterval[]): number {
  let total = 0;
  for (const left of a) {
    for (const right of b) {
      const start = Math.max(left.startMs, right.startMs);
      const end = Math.min(left.endMs, right.endMs);
      if (end > start) total += end - start;
    }
  }
  return total / MINUTE_MS;
}

export function totalMinutes(intervals: readonly UtcInterval[]): number {
  return intervals.reduce((sum, interval) => sum + (interval.endMs - interval.startMs), 0) / MINUTE_MS;
}

const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export function weekdayName(weekday: number): string {
  return WEEKDAY_NAMES[weekday - 1] ?? 'day';
}

/** The local hour of an instant in a zone, used for routine time buckets. */
export function zonedHour(utcMs: number, timeZone: string): number {
  return parts(utcMs, timeZone).hour;
}
