import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayTitle } from './date.ts';
import { addDays, formatDay, parseDay, today } from './day.ts';

// `vitest.config.ts` runs these west of Greenwich on purpose: it is where the
// `new Date('2026-09-15')`-is-UTC-midnight bug shows up as an off-by-one day.
// The day maths is cubeui's; these pin what this app relies on it for.

it('runs west of Greenwich', () => {
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Los_Angeles');
});

describe('today', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the local day, not the UTC one', () => {
    // 05:00 UTC on the 16th is still the evening of the 15th in Los Angeles.
    vi.setSystemTime(new Date('2026-09-16T05:00:00Z'));
    expect(today()).toBe('2026-09-15');
  });

  it('turns the day over at local midnight', () => {
    vi.setSystemTime(new Date(2026, 8, 15, 23, 59, 59));
    expect(today()).toBe('2026-09-15');
    vi.setSystemTime(new Date(2026, 8, 16, 0, 0, 1));
    expect(today()).toBe('2026-09-16');
  });
});

describe('parseDay, for a day from the URL', () => {
  it.each(['2026-09-15', '2024-02-29', '2026-01-01'])('accepts %s', (value) => {
    expect(parseDay(value)).toBe(value);
  });

  it.each(['2026-02-31', '2026-02-30', '2025-02-29', '2026-13-01', '2026-9-15', 'today', '', undefined])(
    'rejects %s',
    (value) => {
      expect(parseDay(value)).toBeUndefined();
    },
  );
});

describe('addDays, for the steps either side', () => {
  it('crosses month, year and leap-day boundaries', () => {
    expect(addDays('2026-09-01', -1)).toBe('2026-08-31');
    expect(addDays('2026-08-31', 1)).toBe('2026-09-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2025-02-28', 1)).toBe('2025-03-01');
  });

  it('is stable across a daylight-saving change', () => {
    // Stepping a day at a time through the US spring-forward, which this zone keeps.
    let day = '2026-03-07';
    const seen = [day];
    for (let i = 0; i < 4; i++) {
      day = addDays(day, 1);
      seen.push(day);
    }
    expect(seen).toEqual(['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10', '2026-03-11']);
  });
});

describe('formatDay, for a day with its year', () => {
  it('writes the day it says, not the evening before', () => {
    // UTC midnight on the 15th is the 14th here; the day must still read the 15th.
    expect(formatDay('2026-09-15', 'long')).toMatch(/15/);
    expect(formatDay('2026-09-15', 'long')).toMatch(/2026/);
    expect(formatDay('2026-09-15', 'long')).not.toMatch(/14/);
  });
});

describe('dayTitle', () => {
  it('names the two days that have names', () => {
    expect(dayTitle('2026-09-15', '2026-09-15')).toBe('Today');
    expect(dayTitle('2026-09-14', '2026-09-15')).toBe('Yesterday');
    expect(dayTitle('2026-03-01', '2026-03-02')).toBe('Yesterday');
  });

  it('spells out anything older as the day it says', () => {
    const title = dayTitle('2026-09-13', '2026-09-15');
    expect(title).toMatch(/13/);
    expect(title).not.toMatch(/12|Today|Yesterday/);
  });

  it('names the day by the today it is given, not the clock', () => {
    // The page holds `useToday()`; the title follows that, so it moves on with it.
    expect(dayTitle('2026-09-15', '2026-09-16')).toBe('Yesterday');
  });
});
