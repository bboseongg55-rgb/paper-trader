// The New York Stock Exchange calendar for any year, from the exchange's standing rules (unscheduled closures, such as a
// national day of mourning, are not known in advance), and the New York clock. Used by tools/collect.mjs and by the
// session watch in tools/crypto_loop.mjs.
// full holidays and 1 PM early closes of a year
export function nyseCal(y) {
  const iso = (m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  const wd = (m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const nth = (m, w, n) => { let d = 1 + ((w - wd(m, 1) + 7) % 7) + (n - 1) * 7; return iso(m, d); };
  const last = (m, w) => { const dim = new Date(Date.UTC(y, m, 0)).getUTCDate(); return iso(m, dim - ((wd(m, dim) - w + 7) % 7)); };
  const obs = (m, d) => (wd(m, d) === 6 ? iso(m, d - 1) : wd(m, d) === 0 ? iso(m, d + 1) : iso(m, d));
  // Easter (anonymous Gregorian algorithm), Good Friday two days before
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d0 = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d0 - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m0 = Math.floor((a + 11 * h + 22 * l) / 451);
  const em = Math.floor((h + l - 7 * m0 + 114) / 31), ed = ((h + l - 7 * m0 + 114) % 31) + 1;
  const hol = [wd(1, 1) === 6 ? null : obs(1, 1), nth(1, 1, 3), nth(2, 1, 3), new Date(Date.UTC(y, em - 1, ed - 2)).toISOString().slice(0, 10), last(5, 1), obs(6, 19), obs(7, 4), nth(9, 1, 1), nth(11, 4, 4), obs(12, 25)].filter(Boolean);
  const tg = nth(11, 4, 4), early = [new Date(Date.parse(tg + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)];
  if (wd(7, 4) >= 2 && wd(7, 4) <= 5) early.push(iso(7, 3));
  if (wd(12, 24) >= 1 && wd(12, 24) <= 4) early.push(iso(12, 24));
  return { hol, early };
}
export const HOLIDAYS = { has: (date) => nyseCal(+date.slice(0, 4)).hol.includes(date) };
export const EARLY_CLOSE = { has: (date) => nyseCal(+date.slice(0, 4)).early.includes(date) };
// the New York date and time of a moment
export function etParts(d = new Date()) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}
export const isTradingDay = (date) => { const wd = new Date(date + 'T12:00:00Z').getUTCDay(); return wd >= 1 && wd <= 5 && !HOLIDAYS.has(date); };
