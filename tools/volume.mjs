// Daily traded volume, which the book's own price files never carried (owner 2026-12-21: a method of our own from the
// disparity and the volume). CNBC's daily bars have it from 2009 on, split adjusted like their closes. No API key.
//   node tools/volume.mjs shard <i> <n> <out.json>   one part of the list, from 2009 (.github/workflows/volume.yml runs n at once)
//   node tools/volume.mjs merge <dir>                the parts → data/hist/long_volume.json.gz
// The file: {src, built, dates, s: {SYM: [index of the first day, [thousands of shares, null for a day without a bar]]}, fut: the same for futures}
import fs from 'node:fs';
import zlib from 'node:zlib';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:128.0) Gecko/20100101 Firefox/128.0';
const FROM = '2009-01-01';
const norm = (s) => String(s).trim().toUpperCase().replace(/[./]/g, '-');
const cnbcSym = (s) => (s.startsWith('@') || s.startsWith('.') ? s : s.replace(/-/g, '.'));
const FUT = ['@SP.1', '@ND.1', '@DJ.1', '@TFS.1', '@TU.1', '@FV.1', '@TY.1', '@US.1', '@CL.1', '@GC.1', '@SI.1', '@HG.1', '@BTC.1', '@ETH.1'];
const sig4 = (v) => (v >= 1000 ? Math.round(v) : +v.toPrecision(4));
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

let coolUntil = 0, cool = 15e3, n429 = 0;
async function get(url) {
  for (let i = 0; i < 6; i++) {
    const w = coolUntil - Date.now(); if (w > 0) await sleep(w);
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (r.status === 404) return null;
      if (r.status === 429) { n429++; coolUntil = Math.max(coolUntil, Date.now() + cool); cool = Math.min(cool * 1.5, 120e3); if (n429 < 60) i--; continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      cool = Math.max(15e3, cool * 0.9);
      return await r.json();
    } catch (e) { if (i === 5) { console.log('failed', url.slice(0, 110), String(e.message || e).slice(0, 80)); return null; } await sleep(1200 * (i + 1)); }
  }
  return null;
}
async function bars(sym, from, to) {
  const j = await get(`https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(cnbcSym(sym))}/1D/${from.replace(/-/g, '')}000000/${to.replace(/-/g, '')}235959/adjusted/EST5EDT.json`);
  const out = [];
  for (const b of (j && j.barData && j.barData.priceBars) || []) {
    const t = String(b.tradeTime || ''), c = parseFloat(b.close), v = +b.volume;
    if (t.length >= 8 && c > 0) out.push([`${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`, +c.toPrecision(6), v > 0 ? sig4(v / 1000) : null]);
  }
  return out;
}
// every stock the checks or the book ever look at: the long record's, the book's own list and the later arrivals
export function symbols() {
  const Y = JSON.parse(zlib.gunzipSync(fs.readFileSync('data/hist/long_stocks.json.gz'))), seed = readJSON('data/seed.json', { syms: [] }), live = readJSON('data/live.json', { meta: {} });
  return [...new Set([...Object.keys(Y.s), ...seed.syms.map((x) => norm(x.s)), ...Object.keys(live.meta || {}).map(norm)])].sort();
}
const [mode, a, b, c] = process.argv.slice(2);
if (mode === 'shard') {
  const i = +a, n = +b, list = symbols().concat(FUT, ['.SPX']).filter((_, k) => k % n === i), out = {}, to = new Date().toISOString().slice(0, 10);
  if (i === 0) {   // what a live quote calls its volume fields (the evening run records the day's volume from it)
    const j = await get('https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=AAPL%7CMPC%7CBRK.B%7C@SP.1&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1');
    for (const q of (j && j.FormattedQuoteResult && j.FormattedQuoteResult.FormattedQuote) || []) console.log('QUOTE ' + JSON.stringify(Object.fromEntries(Object.entries(q).filter(([k]) => /vol|time|last$|symbol$|shares|close/i.test(k)))));
  }
  const work = list.slice(); let k = 0;
  await Promise.all([0, 1, 2].map(async () => { while (work.length) { const s = work.shift(), r = await bars(s, FROM, to); if (r.length) out[s] = r; if (++k % 25 === 0) console.log(k, 'of', list.length, 'got', Object.keys(out).length, '429s', n429); await sleep(120); } }));
  fs.writeFileSync(c, JSON.stringify(out));
  console.log('shard', i, 'asked', list.length, 'got', Object.keys(out).length, '429s', n429, 'none:', list.filter((s) => !out[s]).join(' ').slice(0, 600));
} else if (mode === 'merge') {
  const all = {};
  for (const f of fs.readdirSync(a, { recursive: true })) if (String(f).endsWith('.json')) Object.assign(all, readJSON(a + '/' + f, {}));
  const dates = [...new Set((all['.SPX'] || []).map((r) => r[0]).concat(Object.values(all).slice(0, 40).flatMap((r) => r.map((x) => x[0]))))].filter((d) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w > 0 && w < 6; }).sort();
  const at = new Map(dates.map((d, i) => [d, i]));
  const pack = (rows, col) => { const r = rows.filter((x) => at.has(x[0])); if (!r.length) return null; const i0 = at.get(r[0][0]), arr = new Array(at.get(r[r.length - 1][0]) - i0 + 1).fill(null); for (const x of r) arr[at.get(x[0]) - i0] = x[col]; return [i0, arr]; };
  const s = {}, fut = {}, cl = {};
  for (const k of Object.keys(all).sort()) { const v = pack(all[k], 2); if (!v) continue; if (k.startsWith('@')) fut[k] = v; else if (!k.startsWith('.')) s[k] = v; cl[k] = pack(all[k], 1); }
  const put = (f, o) => { const z = zlib.gzipSync(JSON.stringify(o), { level: 9 }); fs.writeFileSync(f, z); console.log('wrote', f, (z.length / 1e6).toFixed(2) + 'MB'); };
  put('data/hist/long_volume.json.gz', { src: 'cnbc', built: new Date().toISOString(), unit: 'thousand shares (contracts for futures)', dates, s, fut });
  if (b) put(b, { dates, c: cl });
  console.log('stocks', Object.keys(s).length, 'futures', Object.keys(fut).length, 'days', dates.length, dates[0], dates[dates.length - 1]);
}
