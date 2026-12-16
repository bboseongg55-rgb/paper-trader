// Daily history for the allocator and the futures trend strategy: volatility indexes, Russell 2000, the S&P 500 and
// Nasdaq 100, the dollar, US short and long rates (CNBC daily bars), the high-yield credit spread and the policy rate
// (FRED), and every futures market's front contract (CNBC). Writes data/macro_hist.json. Run by the workflow's nightly
// and macro-hist modes. A series that fails tonight keeps its previous days (marked stale in errors), and every series
// is merged with the previous file (new days win), so one slow host never drops a series the allocator reads.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as S from './sources.mjs';
const require = createRequire(import.meta.url);
const Dv = require('../deriv.js');

const from = '20240101000000', now = new Date();
const to = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}235959`;
const IX = require('../indexes.js');
const CNBC = [...new Set(['.SPX', '.NDX', '.RUT', '.VIX', '.VXN', '.DXY', 'US1M', 'US3M', 'US2Y', 'US10Y', ...Dv.FUT.map((f) => f.cnbc + '.1'), ...IX.LIST.map((x) => x.sym)])];
// the high-yield spread is FRED's alone; the policy rate (kept under its old FRED name) comes from the New York Fed
const FRED = ['BAMLH0A0HYM2', 'DFF'];
const out = { built: now.toISOString(), asOf: null, s: {}, errors: {} };
let prev = null;
try { prev = JSON.parse(fs.readFileSync('data/macro_hist.json', 'utf8')); } catch { /* none yet */ }
const iso = (tt) => `${tt.slice(0, 4)}-${tt.slice(4, 6)}-${tt.slice(6, 8)}`;
for (const sym of CNBC) {
  try {
    const j = JSON.parse(await S.getText(`https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(sym)}/1D/${from}/${to}/adjusted/EST5EDT.json`, { timeout: 20000, tries: 2 }));
    const m = {};
    for (const b of (j.barData && j.barData.priceBars) || []) { const v = parseFloat(b.close); if (Number.isFinite(v) && v > 0 && b.tradeTime) m[iso(String(b.tradeTime))] = v; }
    if (Object.keys(m).length) out.s[sym] = m; else out.errors[sym] = 'no bars';
  } catch (e) { out.errors[sym] = String(e.message || e).slice(0, 160); }
}
// the effective federal funds rate from the New York Fed (keyless, answers from GitHub's runners), every business day
try {
  const j = JSON.parse(await S.getText(`https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json?startDate=2024-01-01&endDate=${now.toISOString().slice(0, 10)}`, { timeout: 20000, tries: 2 }));
  const m = {};
  for (const r of (j && j.refRates) || []) { const x = parseFloat(r.percentRate); if (/^\d{4}-\d{2}-\d{2}$/.test(r.effectiveDate) && Number.isFinite(x)) m[r.effectiveDate] = x; }
  if (Object.keys(m).length) out.s['fred:DFF'] = m; else out.errors['fred:DFF'] = 'no rows (New York Fed)';
} catch (e) { out.errors['fred:DFF'] = 'New York Fed: ' + String(e.message || e).slice(0, 140); }
for (const id of FRED.filter((x) => !out.s['fred:' + x])) {
  try {
    // FRED has stopped answering GitHub's runners (every try timed out since 2026-12-08): one short try a night, so the
    // series comes back by itself if FRED answers again; until then the previous days are kept below
    const t = await S.getText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`, { timeout: 25000, tries: 1 });
    const m = {};
    for (const line of t.trim().split(/\r?\n/).slice(1)) { const [d, v] = line.split(','); const x = parseFloat(v); if (d >= '2024-01-01' && Number.isFinite(x)) m[d] = x; }
    if (Object.keys(m).length) out.s['fred:' + id] = m; else out.errors['fred:' + id] = 'no rows';
  } catch (e) { out.errors['fred:' + id] = String(e.message || e).slice(0, 160); }
}
// tonight's S&P 500 is required (else the old file stays as it is); every other series falls back to the previous file
if (!out.s['.SPX']) { console.log(JSON.stringify({ ok: false, errors: out.errors })); process.exit(1); }
const stale = [];
for (const k of [...CNBC, ...FRED.map((id) => 'fred:' + id)]) {
  const old = prev && prev.s && prev.s[k];
  if (!old || !Object.keys(old).length) continue;
  if (!out.s[k]) { stale.push(k); out.errors[k] = `${out.errors[k] || 'failed'}; stale: kept the previous series (last day ${Object.keys(old).sort().pop()})`; }
  out.s[k] = Object.assign({}, old, out.s[k] || {});
}
const lasts = ['.SPX', '.VIX', 'US2Y'].map((k) => out.s[k] && Object.keys(out.s[k]).sort().pop()).filter(Boolean).sort();
out.asOf = lasts[0] || null;
fs.writeFileSync('data/macro_hist.json', JSON.stringify(out));
console.log(JSON.stringify({ ok: true, asOf: out.asOf, series: Object.keys(out.s).length, stale, errors: out.errors }));
