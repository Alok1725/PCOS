// Local-calendar date helpers.
//
// `new Date().toISOString().split('T')[0]` gives the UTC date, which is the
// wrong day for anyone east or west of UTC around midnight (in India, entries
// made between 00:00 and 05:30 used to land on the previous day). Everything in
// the client that means "the user's calendar day" goes through these instead.

const pad = (n) => String(n).padStart(2, '0');

/** YYYY-MM-DD for the given Date in the browser's local time zone. */
export function toLocalDateStr(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today's local date as YYYY-MM-DD. */
export function todayStr() {
  return toLocalDateStr(new Date());
}

/** Local date `days` days from today (negative for the past) as YYYY-MM-DD. */
export function daysFromTodayStr(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toLocalDateStr(d);
}

/**
 * Parse a YYYY-MM-DD string as local midnight. `new Date('2026-01-05')` is UTC
 * midnight, which shows as the 4th in time zones behind UTC.
 */
export function parseLocalDate(str) {
  if (!str) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (!m) {
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Whole calendar days from date string `from` to `to` (default: today). */
export function daysBetween(from, to = todayStr()) {
  const a = parseLocalDate(from);
  const b = parseLocalDate(to);
  if (!a || !b) return null;
  return Math.round((b - a) / 86400000);
}
