const DAY_MS = 86_400_000;

/**
 * Time zones are worked out here, not in SQL: browsers still report old names such as Asia/Calcutta,
 * and many PostgreSQL servers are built without them.
 *
 * Returns a function giving a zone's offset from UTC, in milliseconds, at a given moment.
 */
export function zoneOffset(timeZone: string): (at: Date | number) => number {
  const format = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' });
  return (at) => {
    const name = format.formatToParts(at).find((part) => part.type === 'timeZoneName')!.value;
    // "GMT", "GMT+05:30" or, for some dates long ago, "GMT+05:53:28".
    const match = /^GMT(?:([+-])(\d\d):(\d\d)(?::(\d\d))?)?$/.exec(name);
    if (!match) throw new Error(`Unexpected offset "${name}" for ${timeZone}`);
    const [, sign, hours, minutes, seconds] = match;
    if (!sign) return 0;
    const size = (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds ?? 0)) * 1000;
    return sign === '-' ? -size : size;
  };
}

/** The moments a calendar day (YYYY-MM-DD) starts and ends in a time zone. The end is not included. */
export function dayRange(date: string, timeZone: string): { start: Date; end: Date } {
  const offsetAt = zoneOffset(timeZone);
  const startOfDay = (utcMidnight: number) => {
    // The clocks may change during this day, so try the offset from before it, then the one after.
    const before = utcMidnight - offsetAt(utcMidnight - DAY_MS);
    const after = utcMidnight - offsetAt(utcMidnight + DAY_MS);
    const isMidnight = (at: number) => at + offsetAt(at) === utcMidnight;
    if (isMidnight(before)) return before;
    if (isMidnight(after)) return after;
    // Clocks went forward at midnight, so 00:00 never happened. The old offset gives the first moment after it.
    return before;
  };
  const utcMidnight = Date.parse(`${date}T00:00:00Z`);
  return { start: new Date(startOfDay(utcMidnight)), end: new Date(startOfDay(utcMidnight + DAY_MS)) };
}
