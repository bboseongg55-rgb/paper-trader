// The 24-hour part of the combined account, run by .github/workflows/crypto.yml around the clock (one job of up to about
// 6 hours, the hourly schedule starts the next). About every 15 seconds it reads the best bid and ask for BTC, ETH and SOL
// at five US exchanges and for the tokenized stocks at Kraken (public endpoints, no keys), runs crypto.js, and every 2
// minutes saves what the page shows (data/crypto/view.json) and pushes it; the full state (data/crypto/state.json) is
// saved every 10 minutes and at the end. The allocator (tools/run.mjs → data/alloc.json) moves money in and out and sets
// this part's risk tilts: money in arrives once the main book has paid it; money out leaves here first, when dollars
// are free, and the main book takes it in at its next run.
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as S from './sources.mjs';
import { etParts } from './nyse.mjs';
import { sessionLate } from './session_watch.mjs';
const require = createRequire(import.meta.url);
const C = require('../crypto.js');

const MINUTES = +(process.env.MINUTES || 340), TICK = 15e3, SAVE_VIEW = 120e3, SAVE_STATE = 600e3, PULL = 300e3;
const END = Date.now() + MINUTES * 60e3;
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
fs.mkdirSync('data/crypto', { recursive: true });
const getJ = async (url) => JSON.parse(await S.getText(url, { timeout: 6000, tries: 1 }));
const n = (v) => { const x = +v; return Number.isFinite(x) ? x : NaN; };
const COINS = C.COINS;

// best bid and ask (with sizes where the exchange gives them) for each coin at each exchange
const FETCH = {
  coinbase: async () => { const o = {}; await Promise.all(COINS.map(async (c) => { const j = await getJ(`https://api.exchange.coinbase.com/products/${c}-USD/book?level=1`); const b = j.bids && j.bids[0], a = j.asks && j.asks[0]; if (b && a) o[c] = { bid: n(b[0]), bidSz: n(b[1]), ask: n(a[0]), askSz: n(a[1]) }; })); return o; },
  kraken: async () => {
    const j = await getJ('https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD,SOLUSD'), map = { XXBTZUSD: 'BTC', XBTUSD: 'BTC', XETHZUSD: 'ETH', ETHUSD: 'ETH', SOLUSD: 'SOL' }, o = {};
    for (const [k, r] of Object.entries(j.result || {})) { const c = map[k]; if (c && r.a && r.b) o[c] = { bid: n(r.b[0]), bidSz: n(r.b[2]), ask: n(r.a[0]), askSz: n(r.a[2]) }; }
    return o;
  },
  bitstamp: async () => { const o = {}; await Promise.all(COINS.map(async (c) => { const j = await getJ(`https://www.bitstamp.net/api/v2/ticker/${c.toLowerCase()}usd/`); o[c] = { bid: n(j.bid), ask: n(j.ask), bidSz: NaN, askSz: NaN }; })); return o; },
  gemini: async () => { const o = {}; await Promise.all(COINS.map(async (c) => { const j = await getJ(`https://api.gemini.com/v1/book/${c.toLowerCase()}usd?limit_bids=1&limit_asks=1`); const b = j.bids && j.bids[0], a = j.asks && j.asks[0]; if (b && a) o[c] = { bid: n(b.price), bidSz: n(b.amount), ask: n(a.price), askSz: n(a.amount) }; })); return o; },
  binanceus: async () => { const o = {}; await Promise.all(COINS.map(async (c) => { const j = await getJ(`https://api.binance.us/api/v3/ticker/bookTicker?symbol=${c}USD`); o[c] = { bid: n(j.bidPrice), bidSz: n(j.bidQty), ask: n(j.askPrice), askSz: n(j.askQty) }; })); return o; },
};
const TOKS = Object.keys(C.TOKS);
const krakenTok = async () => {
  const j = await getJ(`https://api.kraken.com/0/public/Ticker?pair=${TOKS.map((k) => k + 'USD').join(',')}&asset_class=tokenized_asset`), o = {};
  for (const [k, r] of Object.entries(j.result || {})) { const s = k.replace(/USD$/, ''); if (TOKS.includes(s) && r.a && r.b) o[s] = { bid: n(r.b[0]), ask: n(r.a[0]) }; }
  return o;
};
const errs = {};
async function poll() {
  const books = {}, t0 = Date.now();
  let toks = {};
  try { toks = await krakenTok(); } catch (e) { errs.toks = (errs.toks || 0) + 1; }
  await Promise.all(Object.entries(FETCH).map(async ([k, f]) => {
    try {
      const o = await f();
      const ok = Object.fromEntries(Object.entries(o).filter(([, v]) => v.bid > 0 && v.ask > 0 && v.ask >= v.bid));
      if (Object.keys(ok).length) books[k] = ok;
    } catch (e) { errs[k] = (errs[k] || 0) + 1; }
  }));
  return { at: Date.now(), ms: Date.now() - t0, books, toks };
}
// hourly and minute candles from Coinbase, so the strategies start with history
async function seedBars(st) {
  for (const c of COINS) {
    for (const [kind, g] of [['h', 3600], ['m', 60]]) {
      if ((st.bars[kind][c] || []).length >= (kind === 'h' ? 120 : 40)) continue;
      try { const j = await getJ(`https://api.exchange.coinbase.com/products/${c}-USD/candles?granularity=${g}`); C.seed(st, c, kind, j.map((r) => [r[0] * 1000, r[3], r[2], r[1], r[4]]).filter((r) => r[0] < Math.floor(Date.now() / (g * 1000)) * g * 1000)); }
      catch (e) { console.log('seed failed', c, kind, String(e.message || e).slice(0, 120)); }
    }
  }
}
async function seedToks(st) {
  for (const k of TOKS) {
    if (((st.tok && st.tok.bars[k]) || []).length >= 120) continue;
    try {
      const j = await getJ(`https://api.kraken.com/0/public/OHLC?pair=${k}USD&interval=60&asset_class=tokenized_asset`);
      const key = Object.keys(j.result || {}).find((x) => x !== 'last'), rows = (j.result || {})[key] || [];
      C.seedTok(st, k, rows.map((r) => [r[0] * 1000, n(r[1]), n(r[2]), n(r[3]), n(r[4])]).filter((r) => r[0] < Math.floor(Date.now() / 3600e3) * 3600e3));
    } catch (e) { console.log('token seed failed', k, String(e.message || e).slice(0, 120)); }
  }
}
// staking yields from public sources every 6 hours: Lido stETH (7-day average APR) and Marinade mSOL (30-day APY)
async function stakeRates(st) {
  const S = (st.stake = st.stake || { at: Date.now(), rates: {}, earned: {} }), src = Object.assign({}, S.src || {});
  try { const j = await getJ('https://eth-api.lido.fi/v1/protocol/steth/apr/sma'); const v = n(j && j.data && j.data.smaApr); if (v > 0 && v < 20) { S.rates.ETH = v / 100; src.ETH = 'Lido stETH 7일 평균'; } }
  catch (e) { console.log('lido failed', String(e.message || e).slice(0, 100)); }
  try { const j = await getJ('https://api.marinade.finance/msol/apy/30d'); const v = n(j && j.value); if (v > 0 && v < 0.3) { S.rates.SOL = v; src.SOL = 'Marinade mSOL 30일'; } }
  catch (e) { console.log('marinade failed', String(e.message || e).slice(0, 100)); }
  S.src = src; S.ratesAt = Date.now();
}
// perpetual funding from Hyperliquid's public info endpoint (no key; the same fundingHistory call tools/fetch_long.mjs
// uses for data/hist/hl_funding): each coin's latest hourly rate, read once an hour. Rates older than 3 hours are
// dropped, and crypto.js then charges its assumed yearly rate (CFG.perp.fund)
const FUND = { at: 0, tried: 0, rates: {} };
async function fundRates() {
  const got = {};
  await Promise.all(COINS.map(async (c) => {
    try {
      const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 8000);
      try {
        const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'fundingHistory', coin: c, startTime: Date.now() - 3 * 3600e3 }), signal: ac.signal });
        const j = r.ok ? await r.json() : null, last = Array.isArray(j) && j.length ? j[j.length - 1] : null, v = last ? n(last.fundingRate) : NaN;
        if (Number.isFinite(v) && Math.abs(v) < 0.01) got[c] = v;
      } finally { clearTimeout(tm); }
    } catch (e) { errs.funding = (errs.funding || 0) + 1; }
  }));
  if (Object.keys(got).length) { FUND.rates = Object.assign({}, FUND.rates, got); FUND.at = Date.now(); }
}
const fundNow = () => (Date.now() - FUND.at < 3 * 3600e3 ? FUND.rates : undefined);
const sh = (cmd) => { try { return execSync(cmd, { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return 'ERR ' + String(e.stderr || e.message || e).slice(0, 200); } };
const pull = () => sh('git pull -q --rebase -X theirs || git rebase --abort');
const save = (full) => {
  if (st) {
    fs.writeFileSync('data/crypto/view.json', JSON.stringify(C.view(st)));
    if (full) fs.writeFileSync('data/crypto/state.json', JSON.stringify(st));
  }
  return sh('bash tools/save.sh crypto');
};

// the stock session's watch (tools/session_watch.mjs), after every pull: a missing session is started from here
let watchSent = 0;
function watchSession() {
  try {
    const now = new Date(), { date } = etParts(now), doc = readJSON(`data/intraday/${date}.json`, null), live = readJSON('data/live.json', { days: [] });
    const why = sessionLate({ now, snaps: doc && doc.snaps, done: (live.days || []).some((d) => d.date === date && d.final), sentAt: watchSent });
    if (!why) return;
    watchSent = now.getTime();
    console.log('stock session missing', why, sh('gh workflow run trade.yml --ref main -f mode=session') || 'started');
  } catch (e) { console.log('session watch failed', String(e.message || e).slice(0, 160)); }
}

let st = readJSON('data/crypto/state.json', null);
let lastView = 0, lastState = Date.now(), lastPull = 0, ticks = 0, seeded = false, lastRates = 0;
// a stopped job (cancelled or out of time) saves everything first
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { if (stopping) return; stopping = true; console.log('stop signal', sig, save(true)); process.exit(0); });
sh('git config user.name "paper-trader-bot"');
sh('git config user.email "41898282+github-actions[bot]@users.noreply.github.com"');
console.log('crypto loop start', new Date().toISOString(), st ? `equity ${st.eq}` : 'no account yet');
while (Date.now() < END) {
  const now = Date.now();
  if (now - lastPull >= PULL) { pull(); lastPull = now; watchSession(); }
  if (now - FUND.tried >= 3600e3) { FUND.tried = now; await fundRates(); }
  const q = await poll(), nVenues = Object.keys(q.books).length;
  // one bad tick is logged and the loop goes on (the state is saved as usual)
  try {
    // the allocator: money in (already paid by the main book), money out (when the dollars are free), and the tilts
    const alloc = readJSON('data/alloc.json', null);
    // the verified strategies (data/verify.json; none until it exists), the stock and derivatives books' direction in each
    // underlying (a token is never held against them), the bitcoin the basis trade holds against its CME futures, and
    // the latest perpetual funding rates
    const ver = readJSON('data/verify.json', null);
    C.setExt({ dirs: (readJSON('data/dirs.json', null) || {}).dirs || {}, allow: (ver && ver.allow && ver.allow.crypto) || [], basis: (alloc && alloc.basis) || null, fund: fundNow() });
    if (nVenues >= 3) {
      // the owner's account reset comes before any transfer: close everything, keep the records, wait for new money
      if (st && alloc && alloc.reset && alloc.reset.id && st.resetId !== alloc.reset.id) {
        st = C.reset(st, q, q.at, alloc.reset.id); if (alloc.reset.crypto > 0) C.fund(st, alloc.reset.crypto, q, q.at, alloc.reset.id + '-crypto');
        console.log('reset', alloc.reset.id, st.eq); lastView = 0; lastState = 0;   // saved in full this tick
      }
      for (const tr of (alloc && alloc.transfers) || []) {
        if (st && (st.transfers || []).some((x) => x.id === tr.id)) continue;
        if (tr.to === 'crypto' && tr.stockDone) {
          if (!st) { st = C.init(0, q, q.at); await seedBars(st); }
          C.fund(st, tr.amount, q, q.at, tr.id); console.log('in', tr.id, tr.amount); lastView = 0; lastState = 0;
        } else if (tr.from === 'crypto' && st && C.freeUsd(st) >= tr.amount) {
          // the full state is saved this tick, with the page's view: tools/run.mjs takes the view as proof that the money
          // left, so the state must never lag it (a crash before a later save would send the money twice)
          C.fund(st, -tr.amount, q, q.at, tr.id); console.log('out', tr.id, tr.amount); lastView = 0; lastState = 0;
        }
      }
      if (st) st.tilt = (alloc && alloc.cio && alloc.cio.tilt && alloc.cio.tilt.h24) || null;
      if (st && alloc && alloc.cio && Number.isFinite(alloc.cio.rp)) { st.stake = st.stake || { at: Date.now(), rates: {}, earned: {} }; st.stake.rates.USD = alloc.cio.rp; }
      if (st && Date.now() - lastRates >= 6 * 3600e3) { lastRates = Date.now(); await stakeRates(st); }
      if (st && !seeded) { await seedToks(st); seeded = true; }
      if (st) { C.step(st, q, q.at); ticks++; }
    } else if (st && nVenues >= 1) {
      // too few exchanges answered: prices are still marked and every stop checked, but nothing new opens
      C.step(st, Object.assign({}, q, { exitsOnly: true }), q.at); ticks++;
    }
  } catch (e) {
    errs.step = (errs.step || 0) + 1;
    console.log('tick failed', new Date().toISOString().slice(11, 19), String((e && e.stack) || e).slice(0, 400));
  }
  if (st && Date.now() - lastView >= SAVE_VIEW) {
    const full = Date.now() - lastState >= SAVE_STATE;
    const r = save(full);
    if (full) lastState = Date.now();
    lastView = Date.now();
    console.log(new Date().toISOString().slice(11, 19), `eq ${st.eq}`, `ticks ${ticks}`, `venues ${Object.keys(q.books).join(',')}`, `tokens ${Object.keys(q.toks || {}).length}`, `poll ${q.ms}ms`, `fills ${st.fills.length}`, full ? 'state saved' : '', r.split('\n').pop(), Object.keys(errs).length ? 'errors ' + JSON.stringify(errs) : '');
  }
  const wait = TICK - (Date.now() % TICK);
  await new Promise((r) => setTimeout(r, Math.max(1000, wait)));
}
console.log('crypto loop end', save(true));
