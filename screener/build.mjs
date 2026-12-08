// Screener engine: collects daily prices for the stocks in data/universe.json, then scores each chart.
//   node screener/build.mjs full   [US,KR,JP,TW]  → 2 years of daily bars (weekly, or when a stock has no history)
//   node screener/build.mjs update [US,KR,JP,TW]  → the last 5 days, merged in (every 30 minutes while markets are open)
// Price sources, tried in order (all free, no API key):
//   1. Yahoo Finance chart API (query1, then query2)  — all four markets, includes today's live bar
//   2. Stooq daily CSV                                 — US and Japan, when Yahoo fails
//   3. TWSE official open API (today's bar)            — Taiwan, fills today's bar when Yahoo fails
// Writes c/<symbol>.json (bars for the charts) and screen.json (signals for the list) into the data folder:
// $SCREENER_DATA (the workflow points it at a checkout of the screener-data branch), else screener/data/.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const UA = 'paper-trader-screener/1.0 (+https://github.com/bboseongg55-rgb/paper-trader)';
const DIR = process.env.SCREENER_DATA ? new URL('file://' + process.env.SCREENER_DATA.replace(/\/?$/, '/')) : new URL('./data/', import.meta.url);
const MODE = process.argv[2] || 'update';
const MKTS = (process.argv[3] || 'US,KR,JP,TW').split(',');
const KEEP = 520; // bars kept per stock (about 2 years)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (f, d) => (existsSync(new URL(f, DIR)) ? JSON.parse(readFileSync(new URL(f, DIR), 'utf8')) : d);
const write = (f, v) => writeFileSync(new URL(f, DIR), JSON.stringify(v));
const r2 = (x) => (x == null || !isFinite(x) ? null : Math.round(x * 100) / 100);
const ymd = (sec, tz) => +new Date(sec * 1000).toLocaleDateString('en-CA', { timeZone: tz }).replace(/-/g, '');
const TZ = { US: 'America/New_York', KR: 'Asia/Seoul', JP: 'Asia/Tokyo', TW: 'Asia/Taipei' };

async function get(url, ms = 20000) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json,text/csv,*/*' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}

// ---------- sources ----------
async function yahoo(sym, range, mkt) {
  let last;
  for (const host of ['query1', 'query2']) {
    for (let i = 0; i < 2; i++) {
      try {
        const j = JSON.parse(await get(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=1d&includePrePost=false`));
        const r = j.chart.result[0], q = r.indicators.quote[0], m = r.meta;
        const bars = [];
        (r.timestamp || []).forEach((t, k) => {
          if (q.close[k] == null) return;
          bars.push([ymd(t, TZ[mkt]), r2(q.open[k] ?? q.close[k]), r2(q.high[k] ?? q.close[k]), r2(q.low[k] ?? q.close[k]), r2(q.close[k]), q.volume[k] || 0]);
        });
        // the live price can be newer than the last daily bar
        if (m.regularMarketPrice && m.regularMarketTime && bars.length) {
          const d = ymd(m.regularMarketTime, TZ[mkt]), b = bars[bars.length - 1], p = r2(m.regularMarketPrice);
          if (b[0] === d) { b[4] = p; b[2] = Math.max(b[2], p); b[3] = Math.min(b[3], p); }
          else if (d > b[0]) {
            // Asian markets: Yahoo often leaves today's daily bar empty and keeps today's numbers only in the meta
            const k = r.timestamp.findIndex((t) => ymd(t, TZ[mkt]) === d), o = k >= 0 && q.open[k] > 0 ? r2(q.open[k]) : b[4];
            bars.push([d, o, r2(Math.max(m.regularMarketDayHigh || p, p, o)), r2(Math.min(m.regularMarketDayLow || p, p, o)), p, m.regularMarketVolume || 0]);
          }
        }
        return { bars, name: m.longName || m.shortName, cur: m.currency, src: 'yahoo' };
      } catch (e) { last = e; if (/HTTP 404/.test(e.message)) break; await sleep(800 * (i + 1)); }
    }
  }
  throw last;
}

async function stooq(sym, mkt) {
  const s = mkt === 'US' ? sym.replace('-', '.').toLowerCase() + '.us' : sym.replace('.T', '') + '.jp';
  const csv = await get(`https://stooq.com/q/d/l/?s=${s}&i=d`);
  const lines = csv.trim().split('\n').slice(1).filter((l) => /^\d{4}-/.test(l));
  if (!lines.length) throw new Error('stooq empty');
  return { bars: lines.slice(-KEEP).map((l) => { const [d, o, h, lo, c, v] = l.split(','); return [+d.replace(/-/g, ''), +o, +h, +lo, +c, +v || 0]; }), src: 'stooq' };
}

let twseToday = null;
async function twse() {
  if (twseToday) return twseToday;
  twseToday = {};
  try {
    for (const r of JSON.parse(await get('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL'))) {
      const d = +r.Date + 19110000; // ROC calendar (1151207 → 20261207)
      if (+r.ClosingPrice) twseToday[r.Code] = [d, +r.OpeningPrice, +r.HighestPrice, +r.LowestPrice, +r.ClosingPrice, +r.TradeVolume];
    }
  } catch (e) { console.log('twse:', e.message); }
  return twseToday;
}

function merge(old, add) {
  const m = new Map((old || []).map((b) => [b[0], b]));
  for (const b of add) m.set(b[0], b);
  return [...m.values()].sort((a, b) => a[0] - b[0]).slice(-KEEP);
}

async function collect(mkt, list, hist) {
  const stats = { yahoo: 0, stooq: 0, twse: 0, failed: [] };
  let i = 0;
  async function worker() {
    while (i < list.length) {
      const u = list[i++], h = hist[u.y];
      const range = MODE === 'full' || !h || h.b.length < 200 ? '2y' : '5d';
      try {
        const r = await yahoo(u.y, range, mkt);
        // Yahoo's 2-year series can lag a day behind its 5-day series, so a long fetch is topped up with the short one
        if (range === '2y') { try { r.bars = merge(r.bars, (await yahoo(u.y, '5d', mkt)).bars); } catch (e) { /* keep the 2y bars */ } }
        hist[u.y] = { b: merge(h && h.b, r.bars), cur: r.cur };
        stats.yahoo++;
      } catch (e) {
        try {
          if (mkt === 'US' || mkt === 'JP') { const r = await stooq(u.y, mkt); hist[u.y] = { b: merge(h && h.b, r.bars), cur: h && h.cur }; stats.stooq++; }
          else if (mkt === 'TW' && h && (await twse())[u.t]) { hist[u.y] = { b: merge(h.b, [(await twse())[u.t]]), cur: h.cur }; stats.twse++; }
          else throw e;
        } catch (e2) { stats.failed.push(u.y); }
      }
      await sleep(120);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  return stats;
}

// ---------- indicators ----------
const sma = (a, n, i) => { if (i < n - 1) return null; let s = 0; for (let k = i - n + 1; k <= i; k++) s += a[k]; return s / n; };
function emaArr(a, n) { const k = 2 / (n + 1), o = []; a.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; }
function rsiArr(c, n = 14) {
  const o = Array(c.length).fill(null); let g = 0, l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= n) { g += up / n; l += dn / n; if (i === n) o[i] = 100 - 100 / (1 + g / (l || 1e-9)); }
    else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; o[i] = 100 - 100 / (1 + g / (l || 1e-9)); }
  }
  return o;
}

// Horizontal resistance: swing highs (highest within ±5 bars) that cluster within 1.5% of each other.
function resistance(H, end) {
  const piv = [];
  for (let i = Math.max(5, end - 250); i <= end - 5; i++) {
    let top = true;
    for (let k = i - 5; k <= i + 5; k++) if (H[k] > H[i]) { top = false; break; }
    if (top) piv.push([i, H[i]]);
  }
  let best = null;
  for (const [i, p] of piv) {
    const near = piv.filter(([, q]) => Math.abs(q - p) / p <= 0.015);
    if (near.length < 2) continue;
    const span = near[near.length - 1][0] - near[0][0];
    if (span < 20) continue;
    const lvl = Math.max(...near.map(([, q]) => q));
    if (!best || near.length > best.touches || (near.length === best.touches && lvl > best.lvl)) best = { lvl, touches: near.length, first: near[0][0] };
  }
  return best;
}

function analyse(b) {
  const n = b.length, i = n - 1;
  if (n < 210) return null;
  const C = b.map((x) => x[4]), H = b.map((x) => x[2]), L = b.map((x) => x[3]), V = b.map((x) => x[5]);
  const c = C[i], prev = C[i - 1];
  const ma20 = sma(C, 20, i), ma50 = sma(C, 50, i), ma150 = sma(C, 150, i), ma200 = sma(C, 200, i), ma200p = sma(C, 200, i - 20);
  const rsi = rsiArr(C), e12 = emaArr(C, 12), e26 = emaArr(C, 26), macd = e12.map((x, k) => x - e26[k]), sig = emaArr(macd, 9), hist = macd.map((x, k) => x - sig[k]);
  const v50 = sma(V, 50, i - 1) || 1, vr = V[i] / v50;
  const lo = Math.max(0, n - 252), hi52 = Math.max(...H.slice(lo)), lo52 = Math.min(...L.slice(lo));
  const tags = [], why = [];
  let score = 0, level = null;

  // 1) long-term resistance breakout: today's close clears the highest high of the prior year (set 60+ bars ago),
  //    after closing below it within the last 10 bars
  const pre = H.slice(Math.max(0, n - 262), n - 10), preMax = Math.max(...pre), preAt = Math.max(0, n - 262) + pre.lastIndexOf(preMax);
  const recentBelow = C.slice(n - 11, n - 1).some((x) => x < preMax);
  if (c > preMax && recentBelow && i - preAt >= 60) {
    tags.push('장기저항 돌파'); score += 35; level = preMax;
    why.push(`${i - preAt}거래일 전 고점 ${r2(preMax)} 돌파`);
    if (c >= Math.max(...H.slice(0, n - 1))) { tags.push('2년 신고가'); score += 10; }
  }

  // 2) horizontal resistance (several touches at the same price) broken within the last 10 bars, not yet stretched
  const res = resistance(H, n - 11);
  if (res && c > res.lvl && c < res.lvl * 1.08 && C.slice(n - 11, n - 1).some((x) => x <= res.lvl)) {
    tags.push('수평저항 돌파'); score += 25 + Math.min(res.touches - 2, 3) * 5;
    why.push(`${r2(res.lvl)} 저항 ${res.touches}번 막힌 뒤 돌파`);
    level = level || res.lvl;
  }

  // 3) indicators in a good spot
  const aligned = c > ma50 && ma50 > ma150 && ma150 > ma200 && ma200 > ma200p;
  if (aligned) { tags.push('정배열'); score += 15; }
  if (rsi[i] >= 50 && rsi[i] <= 70) { score += 8; }
  if (rsi[i] > 75) { tags.push('과열'); score -= 10; }
  const cross = [0, 1, 2, 3, 4].some((k) => macd[i - k] > sig[i - k] && macd[i - k - 1] <= sig[i - k - 1]);
  if (cross && macd[i] > sig[i]) { tags.push('MACD 골든크로스'); score += 10; }
  else if (hist[i] > 0 && hist[i] > hist[i - 1]) score += 4;
  if (vr >= 1.5 && c > prev) { tags.push('거래량 급증'); score += 10; }
  if (aligned && L[i] <= ma20 * 1.01 && c > ma20 && c > prev) { tags.push('20일선 눌림 반등'); score += 10; }
  // Bollinger squeeze: band width at its narrowest in 120 bars (a coil before a move)
  const bw = (k) => { const m = sma(C, 20, k); let s = 0; for (let j = k - 19; j <= k; j++) s += (C[j] - m) ** 2; return (4 * Math.sqrt(s / 20)) / m; };
  const bwNow = bw(i); let narrowest = true;
  for (let k = i - 120; k < i; k++) if (bw(k) < bwNow) { narrowest = false; break; }
  if (narrowest) { tags.push('변동성 수렴'); score += 8; }
  if (c < ma200) score -= 15;

  return {
    p: r2(c), chg: r2(((c - prev) / prev) * 100), d: b[i][0], vol: V[i], vr: r2(vr), val: Math.round(c * V[i]),
    hi52: r2(hi52), lo52: r2(lo52), off: r2(((c - hi52) / hi52) * 100),
    ma20: r2(ma20), ma50: r2(ma50), ma200: r2(ma200), rsi: r2(rsi[i]), macd: r2(macd[i]), sig: r2(sig[i]),
    r1y: n > 252 ? r2(((c - C[n - 253]) / C[n - 253]) * 100) : null,
    lvl: r2(level), score: Math.max(0, Math.min(100, Math.round(score))), tags, why,
  };
}

// ---------- run ----------
mkdirSync(new URL('./c/', DIR), { recursive: true });
const fname = (y) => `c/${y.replace(/[^A-Za-z0-9.-]/g, '_')}.json`;
const uni = read('universe.json', null);
if (!uni) throw new Error('run universe.mjs first');
const screen = read('screen.json', { markets: {}, rows: [] });
const keepRows = screen.rows.filter((r) => !MKTS.includes(r.m));
const rows = [...keepRows];
for (const m of MKTS) {
  const list = uni.markets[m] || [];
  const h = { s: {} };
  for (const u of list) { const x = read(fname(u.y), null); if (x) h.s[u.y] = x; }
  const t0 = Date.now(), st = await collect(m, list, h.s);
  h.updated = new Date().toISOString();
  for (const u of list) if (h.s[u.y]) write(fname(u.y), h.s[u.y]);
  let asof = 0;
  for (const u of list) {
    const x = h.s[u.y]; if (!x) continue;
    const a = analyse(x.b); if (!a) continue;
    asof = Math.max(asof, a.d);
    rows.push({ y: u.y, t: u.t, n: u.n, s: u.s, m, cur: x.cur, ...a });
  }
  screen.markets[m] = { updated: h.updated, asof, count: list.length, ok: list.length - st.failed.length, sources: { yahoo: st.yahoo, stooq: st.stooq, twse: st.twse }, failed: st.failed.slice(0, 30) };
  console.log(`${m}: yahoo ${st.yahoo}, stooq ${st.stooq}, twse ${st.twse}, failed ${st.failed.length} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
screen.updated = new Date().toISOString();
screen.rows = rows.sort((a, b) => b.score - a.score);
write('screen.json', screen);
