import {
  addDays,
  expandAvailability,
  isoWeekday,
  localTimeToUtc,
  overlapMinutes,
  totalMinutes,
  zonedHour,
} from '../src/matching/time.js';

describe('availability time conversion', () => {
  it('converts summer and winter local wall time in a DST zone', () => {
    expect(localTimeToUtc('2026-07-01', '18:00', 'Europe/London')).toBe(
      Date.UTC(2026, 6, 1, 17, 0),
    );
    expect(localTimeToUtc('2026-01-14', '18:00', 'Europe/London')).toBe(
      Date.UTC(2026, 0, 14, 18, 0),
    );
  });

  it('keeps a spring-forward window one hour long instead of double-counting it', () => {
    const windows = expandAvailability(
      [
        {
          weekday: 7,
          start: '01:00',
          end: '04:00',
          timezone: 'America/New_York',
        },
      ],
      '2026-03-08',
      1,
    );
    expect(windows).toHaveLength(1);
    expect(totalMinutes(windows)).toBe(120);
  });

  it('keeps every hour of a fall-back window', () => {
    const windows = expandAvailability(
      [
        {
          weekday: 7,
          start: '01:00',
          end: '04:00',
          timezone: 'America/New_York',
        },
      ],
      '2026-11-01',
      1,
    );
    expect(windows).toHaveLength(1);
    expect(totalMinutes(windows)).toBe(240);
  });

  it('compares two members in different zones on one absolute timeline', () => {
    const london = expandAvailability(
      [
        {
          weekday: 3,
          start: '18:00',
          end: '20:00',
          timezone: 'Europe/London',
        },
      ],
      '2026-07-01',
      1,
    );
    const newYork = expandAvailability(
      [
        {
          weekday: 3,
          start: '13:00',
          end: '15:00',
          timezone: 'America/New_York',
        },
      ],
      '2026-07-01',
      1,
    );
    expect(overlapMinutes(london, newYork)).toBe(120);
  });

  it('merges adjacent and overlapping windows', () => {
    const merged = expandAvailability(
      [
        { weekday: 1, start: '18:00', end: '19:00', timezone: 'UTC' },
        { weekday: 1, start: '19:00', end: '20:00', timezone: 'UTC' },
        { weekday: 1, start: '19:30', end: '21:00', timezone: 'UTC' },
      ],
      '2026-07-06',
      1,
    );
    expect(merged).toHaveLength(1);
    expect(totalMinutes(merged)).toBe(180);
  });

  it('respects temporary valid-from and valid-to changes', () => {
    const windows = [
      {
        weekday: 1,
        start: '07:00',
        end: '09:00',
        timezone: 'UTC',
        validFrom: '2026-07-06',
        validTo: '2026-07-06',
      },
    ];
    expect(expandAvailability(windows, '2026-07-06', 7)).toHaveLength(1);
    expect(expandAvailability(windows, '2026-07-13', 7)).toHaveLength(0);
  });
});

describe('calendar helpers', () => {
  it('labels ISO weekdays and advances dates across month boundaries', () => {
    expect(isoWeekday('2026-07-06')).toBe(1);
    expect(isoWeekday('2026-07-12')).toBe(7);
    expect(addDays('2026-07-31', 1)).toBe('2026-08-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('derives the local hour used for routine buckets', () => {
    const instant = Date.UTC(2026, 6, 1, 17, 30);
    expect(zonedHour(instant, 'Europe/London')).toBe(18);
    expect(zonedHour(instant, 'America/New_York')).toBe(13);
  });

  it('rejects malformed dates and times', () => {
    expect(() => localTimeToUtc('not-a-date', '18:00', 'UTC')).toThrow();
    expect(() => isoWeekday('bad')).toThrow();
  });
});
