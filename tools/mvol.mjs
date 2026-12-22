// The whole market's traded volume against its usual level, one number a trading day, for the disparity split (engine.js
// dvAux): each large stock's volume that day over the median of its own last 60 trading days, then the median of the
// stocks. 1 is an ordinary day, 2 twice the usual. data/mvol.json: {v, src, built, d: {day: number}}
//   node tools/mvol.mjs history   from the volume history over the checks' long record (2009 on)
//   node tools/mvol.mjs update    the closed days the file does not have, from CNBC's daily bars (no key). Nothing missing:
//                                 no calls. A day it cannot get stays out, counts as an ordinary day, and is asked for again
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { median, rollMedian } from './record.mjs';
const FILE = 'data/mvol.json', N = 60, MIN = 40, NAMES = 50;
const norm = (s) => String(s).trim().toUpperCase().replace(/[./]/g, '-');

// dates: trading days; vol: {SYM: [volume or null per day]}; ok(sym, t): the stock is on the list that day; want: only these days
export function ratios(dates, vol, ok, want) {
  const rel = Object.keys(vol).map((s) => [s, vol[s], rollMedian(vol[s], N, MIN)]), out = {};
  dates.forEach((d, t) => {
    if (want && !want.has(d)) return;
    const xs = [];
    for (const [s, v, m] of rel) if (v[t] > 0 && m[t] > 0 && ok(s, t)) xs.push(v[t] / m[t]);
    if (xs.length >= NAMES) out[d] = Math.round(median(xs) * 1e4) / 1e4;
  });
  return out;
}
export const mvolOf = (file) => (dates) => dates.map((d) => (file && file.d && file.d[d] > 0 ? file.d[d] : null));
// closed days without a number: after the first day on file, before `today`
export function missingDays(file, closed, today) {
  const have = (file && file.d) || {}, first = Object.keys(have).sort()[0] || '';
  return closed.filter((d) => d > first && d < today && !(have[d] > 0));
}

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function bars(sym, from, to) {
  const url = `https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(sym.replace(/-/g, '.'))}/1D/${from.replace(/-/g, '')}000000/${to.replace(/-/g, '')}235959/adjusted/EST5EDT.json`;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:128.0) Gecko/20100101 Firefox/128.0', Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
      if (r.status === 429) { await sleep(8000 * (i + 1)); continue; }
      if (!r.ok) return null;
      const j = await r.json(), o = {};
      for (const b of (j && j.barData && j.barData.priceBars) || []) { const t = String(b.tradeTime || ''); if (t.length >= 8 && +b.volume > 0) o[`${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`] = +b.volume; }
      return o;
    } catch { await sleep(800 * (i + 1)); }
  }
  return null;
}
async function update() {
  const file = readJSON(FILE, null);
  if (!file) return console.log(JSON.stringify({ ok: false, why: FILE + ' missing: run history first' }));
  const live = readJSON('data/live.json', { days: [] }), seed = readJSON('data/seed.json', { dates: [] }), rows = new Map(live.days.filter((d) => d.final).map((d) => [d.date, d.rows]));
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const today = `${p.year}-${p.month}-${p.day}`, closed = [...rows.keys()].sort(), miss = missingDays(file, closed, +p.hour >= 18 ? today + '~' : today);   // a session's volume is whole in the evening
  if (!miss.length) return console.log(JSON.stringify({ ok: true, missing: 0 }));
  const on = new Map(miss.map((d) => [d, new Set(Object.entries(rows.get(d)).filter(([, r]) => r[2] >= 20 && r[0] >= 5).map(([s]) => norm(s)))]));
  const syms = [...new Set([...on.values()].flatMap((s) => [...s]))], cal = [...new Set(seed.dates.concat(closed))].sort(), i0 = Math.max(0, cal.indexOf(miss[0]) - N - 5), dates = cal.slice(i0, cal.indexOf(miss[miss.length - 1]) + 1);
  const vol = {}, work = syms.slice(), t0 = Date.now();
  await Promise.all(Array.from({ length: 5 }, async () => { while (work.length && Date.now() - t0 < 240e3) { const s = work.shift(), b = await bars(s, dates[0], dates[dates.length - 1]); if (b) vol[s] = dates.map((d) => b[d] || null); await sleep(60); } }));
  const got = Object.keys(vol).length, full = miss.filter((d) => { const t = dates.indexOf(d); return Object.values(vol).filter((v) => v[t] > 0).length >= 0.6 * on.get(d).size; });   // most of the list, not the few that came first
  const add = ratios(dates, vol, (s, t) => { const o = on.get(dates[t]); return !!o && o.has(s); }, new Set(full));
  if (Object.keys(add).length) { file.d = Object.fromEntries(Object.entries(Object.assign(file.d, add)).sort((a, b) => (a[0] < b[0] ? -1 : 1))); file.built = new Date().toISOString(); fs.writeFileSync(FILE, JSON.stringify(file)); }
  console.log(JSON.stringify({ ok: true, missing: miss.length, asked: syms.length, got, added: add, sec: Math.round((Date.now() - t0) / 1000) }));
}
async function history() {
  const V = await import('./verify.mjs'), E = createRequire(import.meta.url)('../engine.js'), P = V.longParts(), live = readJSON('data/live.json', { days: [] });
  const D = E.prepare(V.longSeed(readJSON('data/seed.json'), P), Object.assign({}, live, { days: live.days.filter((d) => d.final) }), {}, {}), ix = new Map(D.S.map((x, i) => [norm(x.s), i])), vol = {};
  for (const s of ix.keys()) { const v = V.volumeOn(P, s, D.dates); if (v) vol[s] = v; }
  const d = ratios(D.dates, vol, (s, t) => { const x = D.S[ix.get(s)]; return x.e[t] && x.c[t] > 0; });
  fs.writeFileSync(FILE, JSON.stringify({ v: 1, src: 'cnbc', built: new Date().toISOString(), d }));
  const k = Object.keys(d); console.log(JSON.stringify({ days: k.length, from: k[0], to: k[k.length - 1], names: Object.keys(vol).length }));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) { 
  process.chdir(fileURLToPath(new URL('..', import.meta.url)));
  (process.argv[2] === 'history' ? history() : update()).catch((e) => { console.log('mvol failed', String((e && e.stack) || e).slice(0, 300)); process.exitCode = 1; });   // not awaited here: verify.mjs imports this file
}
