import { describe, expect, it } from 'vitest';
import { formatDistance, formatDuration, formatPrice, fromDateTimeInput, shortPlace, toDateTimeInput } from './format';

describe('format', () => {
  it('round-trips a local date and time', () => {
    const date = new Date(2027, 0, 5, 8, 5);
    expect(toDateTimeInput(date)).toBe('2027-01-05T08:05');
    expect(fromDateTimeInput('2027-01-05T08:05')).toBe(date.toISOString());
    expect(fromDateTimeInput('')).toBe('');
  });

  it('says when the distance is unknown', () => {
    expect(formatDistance({ distanceKm: null, durationMin: null })).toBe('Distance unknown');
    expect(formatDistance({ distanceKm: 18.2, durationMin: 65 })).toBe('18.2 km, about 1 h 5 min');
    expect(formatDuration(120)).toBe('2 h');
  });

  it('shortens places and shows free rides as free', () => {
    expect(shortPlace('Guindy, Chennai, Tamil Nadu')).toBe('Guindy');
    expect(formatPrice(0)).toBe('Free');
    expect(formatPrice(60)).toBe('₹60');
  });
});
