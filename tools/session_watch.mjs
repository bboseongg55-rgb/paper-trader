// Is the stock session alive? GitHub sometimes drops scheduled runs: on 2026-12-21 none of the eight hourly starts came
// until 16:37, so no stop was checked and no 15:50 decision was made all day (PTC opened under its stop and was kept).
// The coin job runs around the clock and starts its own successor, so it watches the session: while the New York market
// is open and no price sample has come for LATE minutes, it starts the trade workflow itself (tools/crypto_loop.mjs).
import { EARLY_CLOSE, etParts, isTradingDay } from './nyse.mjs';

export const LATE = 20, AGAIN = 25;      // minutes without a sample before a start, and between two starts
const min = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
// o: {now: Date, snaps: today's samples [{t: 'HH:MM'}], done: today's closing row is saved, sentAt: ms of the last start}
// Returns null (nothing to do) or the reason to start the session now
export function sessionLate(o) {
  const { date, hm } = etParts(o.now), m = min(hm), open = min('09:35'), end = min(EARLY_CLOSE.has(date) ? '13:35' : '16:35');
  if (!isTradingDay(date) || o.done || m < open + LATE || m > end) return null;
  if (o.sentAt && o.now.getTime() - o.sentAt < AGAIN * 60e3) return null;
  const last = (o.snaps || []).reduce((a, s) => (s && s.t > a ? s.t : a), ''), age = m - (last ? Math.max(min(last), open) : open);
  return age >= LATE ? `${date} ${hm}: ${last ? `last sample ${last}` : 'no sample today'}, ${age} minutes ago` : null;
}
