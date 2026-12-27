import { describe, expect, it } from 'vitest';
import { dayRange, zoneOffset } from '../src/lib/time.ts';

const range = (date: string, tz: string) => {
  const { start, end } = dayRange(date, tz);
  return [start.toISOString(), end.toISOString()];
};

describe('dayRange', () => {
  it('gives the same day for the old and new names of a zone', () => {
    const expected = ['2026-12-26T18:30:00.000Z', '2026-12-27T18:30:00.000Z'];
    expect(range('2026-12-27', 'Asia/Kolkata')).toEqual(expected);
    expect(range('2026-12-27', 'Asia/Calcutta')).toEqual(expected);
  });

  it('makes days 23 or 25 hours long when the clocks change', () => {
    expect(range('2026-03-08', 'America/New_York')).toEqual(['2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z']);
    expect(range('2026-11-01', 'America/New_York')).toEqual(['2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z']);
  });

  it('starts at 01:00 when midnight is skipped', () => {
    // Cairo moved from 00:00 to 01:00 on 26 April 2024.
    expect(range('2024-04-26', 'Africa/Cairo')).toEqual(['2024-04-25T22:00:00.000Z', '2024-04-26T21:00:00.000Z']);
  });

  it('starts at the first midnight when there are two', () => {
    // Havana went from 01:00 back to 00:00 on 3 November 2024.
    expect(range('2024-11-03', 'America/Havana')).toEqual(['2024-11-03T04:00:00.000Z', '2024-11-04T05:00:00.000Z']);
  });

  it('has no gap or overlap between days, in any zone', () => {
    const dates = Array.from({ length: 366 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));
    for (const tz of ['Asia/Kolkata', 'America/Santiago', 'Australia/Lord_Howe', 'Pacific/Chatham', 'Pacific/Kiritimati']) {
      const days = dates.map((date) => dayRange(date, tz));
      for (let i = 1; i < days.length; i += 1) expect(days[i].start).toEqual(days[i - 1].end);
    }
  });
});

it('knows offsets either side of UTC', () => {
  const january = Date.UTC(2026, 0, 1);
  expect(zoneOffset('UTC')(january)).toBe(0);
  expect(zoneOffset('Asia/Kathmandu')(january)).toBe(345 * 60_000);
  expect(zoneOffset('America/St_Johns')(january)).toBe(-210 * 60_000);
});
