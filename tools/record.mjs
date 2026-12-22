// Putting the daily record right before the checks use it (found 2026-12-22 while testing the disparity split; every
// earlier backtest had these errors in it):
//   - days the exchange was closed looked like sessions (127 of them): a few foreign-line prints made a day, and the index
//     value on it was made up from those few (2021-03-06, a Saturday: −20%)
//   - a delisted company's ticker given to another one later carries that one's prices (JEC, WRK, DRE, EP ...): the wrong
//     company trades a small fraction of what a member of the S&P 500 does
//   - splits CNBC never adjusted for (CL 2013, EOG 2014, RJF 2021 ...) read as crashes
// With them out, the equal-weight return of the list matches the S&P 500 Equal Weight index year by year.
const SP = [2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 1.5, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 7, 1 / 8, 1 / 10, 1 / 12, 1 / 15, 1 / 20, 1 / 25, 2 / 3];
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const nearest = (r) => SP.reduce((b, x) => (Math.abs(Math.log(r / x)) < Math.abs(Math.log(r / b)) ? x : b), SP[0]);
export const median = (a) => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : NaN; };

// for each day the median of the numbers among the n entries before it (NaN with fewer than `min`)
export function rollMedian(v, n, min) {
  const out = new Float64Array(v.length).fill(NaN), w = [];
  const at = (x) => { let lo = 0, hi = w.length; while (lo < hi) { const m = (lo + hi) >> 1; if (w[m] < x) lo = m + 1; else hi = m; } return lo; };
  for (let t = 0; t < v.length; t++) {
    const k = w.length; if (k >= min) out[t] = k % 2 ? w[k >> 1] : (w[(k >> 1) - 1] + w[k >> 1]) / 2;
    if (isNum(v[t])) w.splice(at(v[t]), 0, v[t]);
    if (t >= n && isNum(v[t - n])) w.splice(at(v[t - n]), 1);
  }
  return out;
}
// days that are not sessions: under 60% of the usual number of names (the median of the 20 days either side) has a price
export function falseDays(dates, count) {
  return new Set(dates.filter((_, t) => count[t] < 0.6 * median(count.slice(Math.max(0, t - 20), t + 21))));
}
// c closes, v traded volume, ix the index's log return, all by day (null or NaN where there is none). A move of 28% or
// more on under three times the usual volume, on a day the index moved under 3%, is not news: within 5% of a split ratio
// the prices before it are put on the new scale, and a larger one (over 45%) is taken out as a break in the series
export function repairSplits(c, v, ix) {
  const out = c.slice(), fixes = [];
  let p = -1;
  for (let t = 0; t < out.length; t++) {
    if (!(out[t] > 0)) continue;
    const y = p >= 0 ? out[t] / out[p] : 1;
    if (Math.abs(Math.log(y)) > Math.log(1.28) && !(Math.abs(ix[t]) >= 0.03) && isNum(v[t])) {
      const w = v.slice(Math.max(0, t - 60), t).filter(isNum), n = nearest(y), f = Math.abs(y / n - 1) < 0.05 ? n : Math.abs(Math.log(y)) > Math.log(1.45) ? y : null;
      if (w.length >= 20 && v[t] < 3 * median(w) && f != null) { for (let j = 0; j < t; j++) if (out[j] > 0) out[j] *= f; fixes.push({ t, ratio: y, factor: f }); }
    }
    p = t;
  }
  return { c: out, fixes };
}
// 1 on the days a name may not be bought: its usual traded value (60-day median, $ million; v in thousands of shares) is
// under 15, or there is no volume to tell by and the book itself does not hold the name today (`known`)
export function thinDays(c, v, known) {
  const m = rollMedian(c.map((x, t) => (x > 0 && isNum(v[t]) ? (x * v[t]) / 1000 : 0)), 60, 40);
  return Uint8Array.from(m, (x) => (x > 0 ? x < 15 : !known) ? 1 : 0);
}
// a split seen on the day itself: the source's previous close is already on the new scale, the book's last close is not.
// Returns the factor for the earlier prices (0.1 for a 10:1 split), or null
export function splitRatio(last, prev) {
  if (!(last > 0) || !(prev > 0)) return null;
  const r = prev / last, n = nearest(r);
  return Math.abs(Math.log(r)) > Math.log(1.4) && Math.abs(r / n - 1) < 0.02 ? n : null;
}
