// S&P 500 daily closes for the nightly feed (tools/feed_live.py), written as a CSV file "date,close".
// Replaces github.com/ravelab/l-etf data/index-sp.csv, which stopped being readable in early December 2026.
// Sources, later ones winning: data/seed.json (2024-01 → seed), data/live.json (the closes our own sessions recorded),
// then FRED series SP500 (official closes, free, no key). If FRED cannot be reached the local closes are enough.
// Usage: node tools/spx_csv.mjs <out.csv>
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/spx.csv';
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const spx = new Map();
const put = (d, v, src) => { if (d && Number.isFinite(v) && v > 0) { spx.set(d, v); n[src] = (n[src] || 0) + 1; } };
const n = {};

const seed = readJSON('data/seed.json', null);
if (seed && Array.isArray(seed.dates) && Array.isArray(seed.spx)) seed.dates.forEach((d, i) => put(d, Number(seed.spx[i]), 'seed'));
const live = readJSON('data/live.json', null);
for (const d of (live && live.days) || []) if (d.final && d.spx != null) put(d.date, Number(d.spx), 'live');

for (let k = 1; k <= 2; k++) {   // FRED is sometimes slow from GitHub's runners: two tries of 40 seconds
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 40000);
    const r = await fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?id=SP500&cosd=2024-01-01', { headers: { 'User-Agent': 'paper-trader-nightly' }, signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    for (const line of (await r.text()).trim().split(/\r?\n/).slice(1)) {
      const [d, v] = line.split(',');
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && v && v !== '.') put(d, Number(v), 'fred');
    }
    break;
  } catch (e) { console.log('FRED try ' + k + ' failed (' + e.message + ')' + (k === 2 ? '; using the local closes only' : '')); }
}

const days = [...spx.keys()].filter((d) => d >= '2024-01-02').sort();
if (days.length < 100) { console.log(JSON.stringify({ ok: false, why: 'too few S&P 500 closes', rows: days.length })); process.exit(1); }
fs.writeFileSync(out, 'date,close\n' + days.map((d) => d + ',' + spx.get(d)).join('\n') + '\n');
console.log(JSON.stringify({ ok: true, rows: days.length, first: days[0], last: days[days.length - 1], from: n }));
