// Runs the combined account and writes what the page shows (data/state.json), the list of stocks held for the next
// intraday run (data/held.json) and a short summary. The account has three parts that share one balance:
// - stocks, bonds and the hedge (engine.js), kept as a book (data/book.json): a day goes in once its closing prices are
//   final and later runs continue from it, so fills that happened never change; the evolution lab runs each evening;
// - futures, options and ELS (deriv.js, data/deriv/state.json): settled once per closed day, managed during the session;
// - coins and tokenized stocks around the clock (crypto.js, run by tools/crypto_loop.mjs, data/crypto/view.json).
// Once per closed day the allocator (cio.js) reads the market, sets each part's budget and moves money between the parts
// (data/alloc.json). Idle cash earns the RP rate.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as Verify from './verify.mjs';
import { mvolOf } from './mvol.mjs';
import { planMoves } from './flows.mjs';
import { isTradingDay } from './nyse.mjs';
const require = createRequire(import.meta.url);
const E = require('../engine.js');
const Lab = require('../evolve.js');
const Bonds = require('../bonds.js');
const Dv = require('../deriv.js');
const CIO = require('../cio.js');
const IXL = require('../indexes.js').LIST;
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

const t0 = Date.now();
const seed = readJSON('data/seed.json');
const live = readJSON('data/live.json', { meta: {}, days: [] });
const settings = readJSON('data/settings.json', {});
const today = readJSON('data/today.json', null);
const days = (live.days || []).slice();
if (today && today.date && !days.some((d) => d.date === today.date) && (!days.length || today.date > days[days.length - 1].date)) days.push(today);
const intra = {};
if (fs.existsSync('data/intraday')) for (const f of fs.readdirSync('data/intraday')) {
  const m = /^(\d{4}-\d{2}-\d{2})\.json$/.exec(f);
  if (m && m[1] >= (settings.liveStart || '')) intra[m[1]] = readJSON(`data/intraday/${f}`, null);
}
const L = Object.assign({}, live, { days });
const capital = settings.capital || 100000, liveStart = settings.liveStart || '2026-11-17';
// after the owner's reset the stock book holds only its own share (bookCapital); capital is the whole account's start.
// quietDay: the book's first day is the last closed one, replayed without new trades so the account starts flat
const bookCapital = settings.bookCapital || capital;
const QUIET = Object.fromEntries(E.METHODS.map((k) => [k, 0]));   // a day that opens nothing new, whatever methods the engine knows
// leverage for the stock account: buying power up to 1.5 × its value (margin interest on what is borrowed); shorts need
// 150% of their value set aside. Sizing still goes by the risk to each stop, so this is a ceiling, not a target
// the owner's settings (2026-11-21): long entries in every market phase (regimeLevel 0: the S&P 500's trend no longer
// blocks them; the drawdown brake still does), shorts in every phase too
const FORCE = { lev: 1.5, regimeLevel: 0, shortAny: 1 };
// the live account's starting state, saved once (data/warm.json) from what the past test learned
let warm = readJSON('data/warm.json', null);
let book = readJSON('data/book.json', null), flowsFixed = false;
if (!book && !warm) {
  const r0 = E.runAll(seed, L, settings, intra);
  if (r0.start) { warm = Object.assign({ saved: new Date().toISOString().slice(0, 10) }, r0.start); fs.writeFileSync('data/warm.json', JSON.stringify(warm)); }
}
// bonds: each country's government bond (from its yield and currency) and bond ETFs, on the same trading days
const bondsHist = readJSON('data/bonds_hist.json', null);
// the market picture and futures history (data/macro_hist.json), and live futures, indexes and options (data/markets.json)
const macro = readJSON('data/macro_hist.json', null), MS = (macro && macro.s) || {};
const mk = readJSON('data/markets.json', null) || {};
// today's closing values from the live quotes, where the daily history has not caught up yet
for (const [sym, q] of Object.entries(mk.ix || {})) { const d = q && q.time && q.time.slice(0, 10); if (d && q.px > 0) { MS[sym] = MS[sym] || {}; if (MS[sym][d] == null) MS[sym][d] = q.px; } }
for (const f of Dv.FUT) { const c = mk.fut && mk.fut[f.key] && mk.fut[f.key].c1, k = f.cnbc + '.1'; if (c && c.settle > 0 && c.settleDate) { MS[k] = MS[k] || {}; if (MS[k][c.settleDate] == null) MS[k][c.settleDate] = c.settle; } }
// the allocator's ledger: its last decision, the stock engine's tilts by day, and money moved between the parts
const allocRaw = readJSON('data/alloc.json', null);
let alloc = !allocRaw ? { v: 2, cio: null, tilts: [], transfers: [], history: [] }
  : allocRaw.v === 2 ? allocRaw : { v: 2, cio: null, tilts: [], transfers: (allocRaw.transfers || []).map((t) => Object.assign({ from: 'core' }, t)), history: [], first: { why: allocRaw.why, target: allocRaw.target } };
let allocChanged = !allocRaw || allocRaw.v !== 2;
// money moved in and out of the stock book before 2026-12-16 was dropped from the book by an old engine version, so the
// statement counted a move as a gain or a loss: put it back from the allocator's own record
if (book) {
  const have = new Set((book.flows || []).map((f) => f.id));
  const lost = alloc.transfers.filter((t) => t.stockDone && !have.has(t.id) && t.date >= book.from0 && t.date < book.date && (t.from === 'core' || t.to === 'core'))
    .map((t) => (t.to === 'core' ? { id: t.id, date: t.date, amount: t.amount, from: t.from } : { id: t.id, date: t.date, amount: -t.amount, to: t.to }));
  if (lost.length) { book = Object.assign({}, book, { flows: lost.concat(book.flows || []).sort((a, b) => (a.date < b.date ? -1 : 1)) }); flowsFixed = true; }
}
// the account-wide daily brake: a day it was set opens nothing new in any part, the stock book included
const brakeDay = (date) => !!(alloc.brake && alloc.brake.date === date);
const tiltAt = (date) => { let t = null; for (const x of alloc.tilts) { if (x.from < date) t = x.core; else break; } return t; };
// RP rate for each trading day: the 1-month T-bill yield less 0.25%p
const rpFor = (dates) => {
  const y = MS.US1M || {}, ks = Object.keys(y).sort();
  let j = 0, last = null;
  return dates.map((d) => { while (j < ks.length && ks[j] <= d) last = y[ks[j++]]; return last == null ? null : Math.max(0, last - Dv.CFG.rpSpread * 100) / 100; });
};
// earnings reports (tools/earnings.mjs): the ea method, the pullback filter and the guard, where the checks kept them
const EARN = Verify.earnData();
// the market's traded volume against its usual level, day by day (tools/mvol.mjs), for the disparity split
const MVOL = readJSON('data/mvol.json', null);
const D = E.prepare(seed, L, intra, { instruments: bondsHist ? (dates) => Bonds.build(bondsHist, L.days, dates) : null, rp: rpFor, earn: EARN, mvol: mvolOf(MVOL) });
const T = D.dates.length;
// the strategy checks (tools/verify.mjs, owner 2026-11-26: only what a backtest has proved trades), once for each new
// closed day: every method alone over all the history, the overlays, the futures, rates and coin strategies. The account
// then runs only the verified methods with fixed rules (no retuning, no ranking of the methods against each other)
const lastFinal = ((L.days || []).filter((x) => x.final !== false).slice(-1)[0] || {}).date || null;
// the locked method decides what trades (strategy.json); the checks watch it. With `only` in the lock nothing else is left:
// only its methods are checked, what the others still hold is sold, and the money goes to the part it trades in
const LOCK = readJSON('strategy.json', null), ONLY = LOCK && LOCK.only ? LOCK.allow : null;
let ver = readJSON('data/verify.json', null), verChanged = false;
if (lastFinal && (!ver || ver.day !== lastFinal || ver.v !== Verify.VERSION || (ver.lockV || null) !== (LOCK ? LOCK.v : null) || (ver.longKey || null) !== Verify.longKey())) {
  const t1 = Date.now();
  try {
    const toI = D.dates.lastIndexOf(lastFinal);
    ver = Object.assign(Verify.run({ E, D, MS, Dv, C: require('../crypto.js'), to: toI >= 0 ? toI : T - 1, seed, L, Bonds, bondsHist, lastFinal, earn: EARN, lock: LOCK }), { day: lastFinal });
    verChanged = true; console.log('verify', Math.round((Date.now() - t1) / 1000) + 's', JSON.stringify(ver.allow));
  } catch (e) { console.log('verify failed', String((e && e.stack) || e).slice(0, 400)); }
}
if (ver && LOCK) {
  const before = JSON.stringify(ver);
  ver = Verify.applyLock(ver, LOCK, Verify.liveStats(book && book.hist && book.hist.trades));
  if (JSON.stringify(ver) !== before) verChanged = true;
}
const FIXED_MODE = !!(ver && ver.allow);
if (FIXED_MODE) FORCE.lev = ver.cfg.lev;
// days whose closing prices are final go into the book
const RULES = FIXED_MODE ? { allow: ver.allow.stock, keep: ONLY ? ONLY.stock : null, brakes: ver.cfg.brakes, earnFilter: !!ver.cfg.earnFilter, earnGuard: !!ver.cfg.earnGuard, journal: !!ver.cfg.journal } : {};
const adv = warm || book ? E.advanceBook(D, Object.assign({ book, warm, capital: bookCapital, liveStart, btStart: settings.btStart, tilt: (dt) => (dt === settings.quietDay || brakeDay(dt) ? QUIET : tiltAt(dt)), force: FORCE },
  FIXED_MODE ? Object.assign({ fixed: true }, RULES) : {})) : { book: null, added: [] };
book = adv.book;
let bookChanged = adv.added.length > 0 || flowsFixed;
// the evolution lab, once for each evening (a failure is noted once for that day and does not stop the account)
let evo = readJSON('data/evolution.json', null), evoChanged = false, labMs = null, promoted = null;
// (stopped while the account runs fixed, verified rules: a rule found by searching the same data is not a verified one)
if (!FIXED_MODE && book && (!evo || !evo.lastRun || evo.lastRun < book.date) && !(evo && evo.lastError && evo.lastError.date === book.date)) {
  const t1 = Date.now();
  try {
    const r = Lab.night(E, D, book, evo, { tilt: tiltAt });
    if (r.changed) { evo = r.evo; evoChanged = true; }
    if (r.book !== book) { book = r.book; bookChanged = true; promoted = r.promoted; }
  } catch (e) {
    evo = Object.assign({ v: 1, gen: 0, since: book.from0, seq: 0, shadows: [], history: [], lastRun: null, lastScreen: null }, evo || {},
      { lastError: { date: book.date, at: new Date().toISOString(), msg: String((e && e.stack) || e).slice(0, 800) } });
    evoChanged = true;
  }
  labMs = Date.now() - t1;
}
// every hour (New York clock, when the nightly lab did not just run): another search round for better rules
const hourKey = `${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())} ${new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date())}`;
if (!FIXED_MODE && book && evo && labMs == null && Lab.hourly) {
  const t1 = Date.now();
  try { const r = Lab.hourly(E, D, book, evo, { tilt: tiltAt }, hourKey); if (r.changed) { evo = r.evo; evoChanged = true; labMs = Date.now() - t1; } } catch (e) { /* the next hour tries again */ }
}
// what the account's own trades say about each method in each market phase (the S&P 500 at entry: rising above its
// 50-day average, between the averages, or at or below its 200-day average). The rules' 2-year record is the prior;
// each live trade counts three times. The allocator turns it into risk multipliers for the phase it sees now
// every closed trade of the coin account (its own list keeps only the last 500): the learning reads them all
function coinClosed() {
  const f = 'data/crypto/closed_all.json', all = readJSON(f, []), cs = readJSON('data/crypto/state.json', null);
  const seen = new Set(all.map((x) => `${x.t}|${x.s}|${x.c}`));
  let added = 0;
  for (const x of (cs && cs.closed) || []) {
    const k = `${x.t}|${x.s}|${x.c}`;
    if (!seen.has(k) && isFinite(x.R)) { seen.add(k); all.push({ t: x.t, s: x.s, c: x.c, pnl: x.pnl, R: x.R, side: x.side }); added++; }
  }
  if (added) { all.sort((a, b) => a.t - b.t); fs.writeFileSync(f, JSON.stringify(all)); }
  return all;
}
// a market's phase each day: at or below its 200-day average 'down', at or below its 50-day 'mixed', else 'up'
function phases(series) {
  const ks = Object.keys(series || {}).sort(), px = ks.map((k) => +series[k]), ph = {};
  for (let i = 199; i < ks.length; i++) {
    let a50 = 0, a200 = 0; for (let j = i - 199; j <= i; j++) { a200 += px[j]; if (j > i - 50) a50 += px[j]; }
    ph[ks[i]] = px[i] <= a200 / 200 ? 'down' : px[i] <= a50 / 50 ? 'mixed' : 'up';
  }
  const of = (d) => { if (ph[d]) return ph[d]; let best = null; for (const k of ks) { if (k > d) break; if (ph[k]) best = ph[k]; } return best; };
  return { of, last: ks.length ? of(ks[ks.length - 1]) : null };
}
function learnByPhase() {
  const SPXp = phases(MS['.SPX']), BTCp = phases(MS['BTC.CM='] || MS['@BTC.1']), phaseOf = SPXp.of;
  const dayBefore = (ms, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(ms - 864e5));
  const out = {}, add = (tr, w, src, ph0) => { const p = ph0 || phaseOf(tr.entryDate), k = tr.pb; if (!p || !k || !isFinite(tr.R)) return; const c = (((out[p] = out[p] || {})[k] = out[p][k] || { n: 0, live: 0, w: 0, sumR: 0, pnl: 0 })); c.n++; if (src === 'live') c.live++; c.w += w; c.sumR += w * tr.R; c.pnl += tr.pnl || 0; };
  const i0 = D.dates.findIndex((d) => d >= (settings.btStart || '2025-01-02'));
  const bt = E.simulate(D, { from: Math.max(0, i0), to: T - 1, capital, params: book.state.P, adaptive: true, log: false, force: { lev: 1.5, regimeLevel: 0, shortAny: 1 } });
  for (const tr of bt.trades || []) add(tr, 1, 'bt');
  for (const tr of (book.hist && book.hist.trades) || []) add(tr, 3, 'live');
  for (const tr of readJSON('data/trades_archive.json', [])) add(tr, 3, 'live');   // live trades from before the account reset
  // the coin account's trades too (the owner, 2026-11-25: every scalp buy and sell is a sample): coins by bitcoin's phase
  // the day before, tokenized stocks by the S&P 500's; scalp, trend and tokens each as a method of their own
  const CK = { scalp: 'c_scalp', trend: 'c_trend', tok: 'c_tok' };
  for (const x of coinClosed()) {
    const k = CK[x.s]; if (!k) continue;
    const ph0 = k === 'c_tok' ? SPXp.of(dayBefore(x.t, 'America/New_York')) : BTCp.of(dayBefore(x.t, 'UTC'));
    add({ pb: k, R: x.R, pnl: x.pnl }, 3, 'live', ph0);
  }
  for (const p in out) for (const k in out[p]) { const c = out[p][k]; c.avgR = Math.round((c.sumR / c.w) * 1000) / 1000; c.pnl = Math.round(c.pnl); delete c.sumR; }
  out.now = { spx: SPXp.last, btc: BTCp.last };
  return out;
}
// ── the allocator and the other two parts of the account
const r2 = (v) => Math.round(v * 100) / 100;
const etToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const cv = readJSON('data/crypto/view.json', null);
let dst = readJSON('data/deriv/state.json', null), derivChanged = false;
const moveCore = (amount, id, other) => {          // money into (+) or out of (−) the stock book, after its last close
  book = JSON.parse(JSON.stringify(book));
  book.state.cash += amount; book.state.peak += amount; book.state.prevEq += amount;
  if (ONLY && amount > 0) book.state.fresh = (book.state.fresh || 0) + amount;   // put to work at the next close (engine.js, dv)
  book.flows = (book.flows || []).concat([amount < 0 ? { id, date: book.date, amount: r2(amount), to: other } : { id, date: book.date, amount: r2(amount), from: other }]);
  bookChanged = true;
};
// money the 24-hour part has sent out: the book takes it in now
for (const tr of alloc.transfers) {
  if (tr.from === 'crypto' && !tr.stockDone && book && cv && (cv.transfers || []).some((x) => x.id === tr.id)) { moveCore(tr.amount, tr.id, 'crypto'); tr.stockDone = true; tr.doneAt = new Date().toISOString(); allocChanged = true; }
}
const coreNow = () => { const e = book.hist.equity, l = e[e.length - 1]; return l.eq + (book.flows || []).filter((f) => f.date >= l.date).reduce((a, f) => a + f.amount, 0); };
const cryptoSeen = new Set(((cv && cv.transfers) || []).map((x) => x.id));
const transit = () => alloc.transfers.reduce((a, t) => a + (t.to === 'crypto' && t.stockDone && !cryptoSeen.has(t.id) ? t.amount : t.from === 'crypto' && !t.stockDone && cryptoSeen.has(t.id) ? t.amount : 0), 0);
const valAt = (sym, d) => { const m = MS[sym] || {}; if (m[d] != null) return m[d]; const q = (mk.ix || {})[sym]; if (q && q.time && q.time.slice(0, 10) === d) return q.px; const ks = Object.keys(m).filter((k) => k <= d).sort(); return ks.length ? m[ks[ks.length - 1]] : null; };
let decided = false;
// (and again the same day when the checks came out differently, so the page lists what now trades)
const verSig = ver && ver.allow ? JSON.stringify(ver.allow) + '|' + JSON.stringify(ver.cfg || {}) + '|' + JSON.stringify(ver.lock || null) : null;
if (book && MS['.SPX'] && (!alloc.cio || alloc.cio.date < book.date || alloc.cio.v !== CIO.V || (verSig && alloc.cio.verSig !== verSig))) {
  const pic = CIO.picture(MS, book.date);
  // what the allocator needs to know about the account: the stocks it would protect, and today's ELS coupon
  const expo = book.state.positions.filter((p) => p.pb !== 'bd').reduce((a, p) => a + p.qty * (p.lastPx || p.fill || 0), 0)
    + (dst ? Object.values(dst.fut).filter((p) => (p.g === 'eq' || p.g === 'sc') && p.qty > 0).reduce((a, p) => a + p.qty * p.px * p.mult, 0) : 0)
    + (((cv && cv.toks) || []).reduce((a, t) => a + (t.value || 0), 0));
  let elsCoupon = null;
  if (pic.vix > 0) {
    const E2 = Dv.CFG.els, obs = E2.obs.map((b, i) => [0.5 * (i + 1), b]);
    const v = Dv.elsValue({ perf: [1, 1], t0: 0, obs, ki: E2.ki, kiHit: false, T: 3, paths: 3000, seed: 11, sig: [0.5 * pic.vix / 100 + 0.09, 0.5 * (pic.vxn || pic.vix * 1.3) / 100 + 0.115], rho: pic.rho || 0.9, r: (pic.y2 || 4) / 100, q: [E2.qSpx, E2.qNdx] });
    elsCoupon = (E2.fvTarget - v.A) / v.B;
  }
  // the IWM wheel: its price, the account, and what it already holds (shares and the cash a short put ties up)
  const iwm = (mk.ix && mk.ix.IWM && mk.ix.IWM.px) || (mk.chain && mk.chain.IWM && mk.chain.IWM.spot) || null;
  const acct0 = coreNow() + (dst ? Dv.equity(dst) : 0) + ((cv && cv.eq) || 0) + transit();
  const wheelHeld = dst ? Object.values(dst.stk || {}).reduce((a, x) => a + x.qty * x.px, 0) + dst.opt.filter((o) => o.side === 'csp').reduce((a, o) => a + o.n * 100 * o.k, 0) : 0;
  let learn = null; if (!ONLY) try { learn = learnByPhase(); } catch (e) { learn = null; }
  const dec = CIO.decide(pic, { exposure: expo, elsCoupon, iwm, account: acct0, wheelHeld, learn, verify: ver });
  alloc.cio = Object.assign(dec, { verSig }); decided = true; allocChanged = true;
  alloc.history = (alloc.history || []).filter((h) => h.date !== book.date).concat([{ date: book.date, key: dec.regime.key, label: dec.regime.label, headline: dec.headline, target: dec.target }]).slice(-250);
  const lt = alloc.tilts[alloc.tilts.length - 1];
  if (!lt || JSON.stringify(lt.core) !== JSON.stringify(dec.tilt.core)) alloc.tilts.push({ from: book.date, core: dec.tilt.core });
}
// each part toward its share of the account (tools/flows.mjs): the derivatives part's both sides move in this run; to the
// coins the book pays now, from the coins the 24-hour loop sends it first and the book takes it in at a later run
if (book && alloc.cio && alloc.cio.target) {
  const moves = planMoves({ target: alloc.cio.target, core: coreNow(), deriv: dst ? Dv.equity(dst) : 0, h24: ((cv && cv.eq) || 0) + transit(), coreCash: book.state.cash,
    derivFree: dst ? Dv.free(dst) : 0, h24Free: (cv && cv.usd) || 0, decided, pending: alloc.transfers.some((t) => (t.to === 'crypto' && !cryptoSeen.has(t.id)) || (t.from === 'crypto' && !t.stockDone)) });
  for (const m of moves) {
    const id = 't' + (alloc.transfers.length + 1) + '-' + book.date.replace(/-/g, ''), row = { id, at: new Date().toISOString(), date: book.date, from: m.from, to: m.to, amount: r2(m.amount), stockDone: m.from !== 'crypto', why: alloc.cio.headline };
    if (m.from === 'deriv' || m.to === 'deriv') {
      const amt = m.to === 'deriv' ? m.amount : -m.amount;
      if (!dst) dst = Dv.init(Date.now(), book.date);
      moveCore(-amt, id, 'deriv'); Dv.fund(dst, amt, Date.now(), id); dst.transfers[dst.transfers.length - 1].date = book.date; derivChanged = true; row.derivDone = true;
    } else if (m.to === 'crypto') moveCore(-m.amount, id, 'crypto');
    alloc.transfers.push(row); allocChanged = true;
  }
}
// the derivatives part: one closed day (settle, decide), or a session pass (marks, options)
// the account-wide daily brake, set by an earlier run today (see the end of this file)
const brakeNow = alloc.brake && alloc.brake.date === etToday ? alloc.brake : null;
if (dst && book) {
  const d = book.date, coreV = coreNow(), derivV = Dv.equity(dst), cryptoV = (cv && cv.eq) || 0, total = coreV + derivV + cryptoV + transit();
  const stocksLong = book.state.positions.filter((p) => p.pb !== 'bd').reduce((a, p) => a + p.qty * (p.lastPx || p.fill || 0), 0);
  const futLong = Object.values(dst.fut).filter((p) => (p.g === 'eq' || p.g === 'sc') && p.qty > 0).reduce((a, p) => a + p.qty * p.px * p.mult, 0);
  const toksLong = ((cv && cv.toks) || []).reduce((a, t) => a + (t.value || 0), 0);
  let rho = null;
  if (alloc.cio && alloc.cio.pic) rho = alloc.cio.pic.rho;
  const ctx = { date: d, now: Date.now(), fut: mk.fut || {}, hist: MS, chain: mk.chain || null, cio: alloc.cio ? alloc.cio.tilt : null, account: total,
    exposure: stocksLong + futLong + toksLong, spx: valAt('.SPX', d), ndx: valAt('.NDX', d), vix: valAt('.VIX', d), vxn: valAt('.VXN', d), y2: valAt('US2Y', d), rp: valAt('US1M', d), rho,
    spy: mk.chain && mk.chain.SPY ? mk.chain.SPY.spot : null, today: etToday,
    px: { SPY: (mk.ix && mk.ix.SPY && mk.ix.SPY.px) || null, IWM: (mk.ix && mk.ix.IWM && mk.ix.IWM.px) || null },
    spxNow: (mk.ix && mk.ix['.SPX'] && mk.ix['.SPX'].px) || null, rf: mk.ix && mk.ix.US3M && mk.ix.US3M.px > 0 ? mk.ix.US3M.px / 100 : null, brake: brakeNow,
    allow: FIXED_MODE ? ver.allow.deriv : null, keep: ONLY ? ONLY.deriv : null, btc: (cv && cv.last && cv.last.BTC) || valAt('BTC.CM=', d) };
  if (!dst.date || dst.date < d) { Dv.nightly(dst, ctx); const h = dst.hist[dst.hist.length - 1]; if (h) h.pre = r2(h.eq - (dst.transfers || []).filter((x) => x.date === d).reduce((a, x) => a + x.amount, 0)); }
  else Dv.session(dst, ctx);
  derivChanged = true;
  // the bitcoin basis: the coin part holds what the futures here are short
  const bq = dst.basis ? { qty: dst.basis.qty, date: dst.basis.date, why: dst.basis.why || null } : null;
  if (JSON.stringify(alloc.basis || null) !== JSON.stringify(bq)) { alloc.basis = bq; allocChanged = true; }
}
if (verChanged && ver) fs.writeFileSync('data/verify.json', JSON.stringify(ver, null, 1) + '\n');
if (derivChanged && dst) { fs.mkdirSync('data/deriv', { recursive: true }); fs.writeFileSync('data/deriv/state.json', JSON.stringify(dst)); }
if (allocChanged) fs.writeFileSync('data/alloc.json', JSON.stringify(alloc, null, 1));
if (bookChanged) fs.writeFileSync('data/book.json', JSON.stringify(book));
if (evoChanged) fs.writeFileSync('data/evolution.json', JSON.stringify(evo));
// what the page shows: the book, plus today while the market is open

const tiltLive = (dt) => (brakeDay(dt) ? QUIET : tiltAt(dt));   // a brake day opens nothing new
const lv = book ? E.simulate(D, Object.assign({ resume: book, to: T - 1, adaptive: true, log: true, tilt: tiltLive, force: FORCE }, ONLY ? Object.assign({ adaptive: false }, RULES) : {})) : null;
const mv = E.marketView(D, lv ? lv.params : null);
const res = { D: { last: D.dates[T - 1], lastTime: D.times[T - 1] || null, prov: D.prov ? { date: D.dates[D.prov.t], time: D.prov.time } : null },
  regime: mv.regime, gate: mv.gate, capital, liveStart, live: lv };
const fin = (st) => Object.fromEntries(Object.entries(st || {}).map(([k, v]) => [k, typeof v === 'number' && !Number.isFinite(v) ? null : v]));
// index levels for the page's comparison chart: closes from the account's first day, and the last day's samples with
// the indexes' previous closes (S&P 500 from the price files; Nasdaq 100 and Dow Jones as the collector saved them)
function compareView() {
  const r2 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
  const byDate = new Map(L.days.map((d) => [d.date, d]));
  const li = D.dates.findIndex((d) => d >= liveStart);
  // each day's close: the level collected at that day's close, else the market's last daily close on or before it
  const histAt = (sym, d) => { const m = MS[sym]; if (!m) return null; if (m[d] != null) return m[d]; let best = null, bd = ''; for (const k in m) if (k <= d && k > bd) { bd = k; best = m[k]; } return best; };
  const daily = [];
  if (li >= 0) for (let t = li; t < T; t++) {
    const d = D.dates[t], ix = (byDate.get(d) || {}).ix || {}, row = { date: d, spx: r2(D.spx[t]) };
    for (const x of IXL) if (x.k !== 'spx') row[x.k] = r2(ix[x.k] != null ? ix[x.k] : histAt(x.sym, d));
    daily.push(row);
  }
  const doc = intra[D.dates[T - 1]];
  const intraday = doc && Array.isArray(doc.snaps) ? doc.snaps.map((s) => { const o = { t: s.t, spx: r2(s.spx) }; for (const x of IXL) if (x.k !== 'spx') o[x.k] = r2(s.ix && s.ix[x.k]); return o; }).sort((a, b) => (a.t < b.t ? -1 : 1)) : [];
  // the close before the first day shown, for each index (the 1-day view starts there)
  const prev = Object.assign({}, (doc && doc.prev) || {});
  const pd = D.dates[T - 2];
  if (pd) for (const x of IXL) if (prev[x.k] == null) { const v = x.k === 'spx' ? D.spx[T - 2] : histAt(x.sym, pd); if (v != null) prev[x.k] = r2(v); }
  return { names: Object.fromEntries(IXL.map((x) => [x.k, x.name])), list: IXL.map((x) => ({ k: x.k, name: x.name, chip: x.chip, group: x.group })), daily, intraday, prev };
}
// fills: every buy and sell, newest first (a trade still open has only its buy)
const orders = [];
if (lv) {
  for (const t of lv.trades) {
    orders.push({ side: 'buy', id: t.id, date: t.entryDate, time: t.et || null, sym: t.sym, name: t.name, pb: t.pb, qty: t.qty, price: t.entry, fee: t.feeBuy || 0, why: t.why || null, ctx: t.ctx || null });
    orders.push({ side: 'sell', id: t.id, date: t.exitDate, time: t.xt || null, sym: t.sym, name: t.name, pb: t.pb, qty: t.qty, price: t.exit, entry: t.entry,
      fee: t.feeSell ? t.feeSell.total : 0, feeDetail: t.feeSell || null, pnl: t.pnl, pct: t.pct, R: t.R, reason: t.reason, days: t.days });
  }
  for (const p of lv.open) orders.push({ side: 'buy', id: p.id, date: p.entryDate, time: p.et || null, sym: p.sym, name: p.name, pb: p.pb, qty: p.qty, price: p.entry, fee: p.feeBuy || 0, open: true, why: p.why || null, ctx: p.ctx || null });
  (lv.hedgeFills || []).forEach((h, k) => orders.push({ side: h.side, id: 'h' + k, date: h.date, time: h.time || null, sym: h.kind === 'bond' ? 'IEF' : 'SH', name: h.kind === 'bond' ? '미국 10년 국채 헷지' : 'S&P 500 인버스(−1배) 헷지', pb: 'hedge', kind: h.kind || 'inv',
    amount: h.amount, fee: h.fee || 0, spx: h.spx, ratio: h.ratio, why: h.why }));
  const key = (o) => `${o.date} ${o.time || '16:00'} ${o.side === 'sell' ? 1 : 0} ${String(o.id).padStart(6, '0')}`;
  orders.sort((a, b) => (key(a) < key(b) ? 1 : -1));
}
// money moved between the parts is not a gain or a loss of the stock account: the moves after row `a` and up to row `b`
const flowsIn = (a, b) => ((book && book.flows) || []).filter((f) => (!a || f.date >= a) && f.date < b).reduce((t, f) => t + f.amount, 0);
if (lv && lv.stats && lv.equity.length) {
  let pk = -Infinity, dd = 0;
  const own = lv.equity.map((e) => e.eq - flowsIn(null, e.date));
  for (const v of own) { pk = Math.max(pk, v); dd = Math.max(dd, 1 - v / pk); }
  lv.stats.ret = own[own.length - 1] / lv.capital - 1; lv.stats.mdd = dd;
}
// profit by day
const daily = [];
if (lv) lv.equity.forEach((e, k) => {
  const prev = k ? lv.equity[k - 1] : { eq: lv.capital, bench: lv.capital };
  const base = prev.eq + (k ? flowsIn(prev.date, e.date) : 0);
  daily.push({ date: e.date, time: e.time || null, prov: !!e.prov, eq: e.eq, pnl: Math.round((e.eq - base) * 100) / 100, pct: e.eq / base - 1, bench: e.bench / prev.bench - 1 });
});
// by playbook (and the hedge)
const byPb = {};
if (lv) {
  const ep = lv.hedgeEpisodes || [];
  const open = lv.hedge ? lv.hedge.value + lv.hedge.got - lv.hedge.paid : 0;
  byPb.hedge = { n: ep.length, wins: ep.filter((e) => e.pnl > 0).length, pnl: Math.round((ep.reduce((a, e) => a + e.pnl, 0)) * 100) / 100, open: Math.round(open * 100) / 100 };
}
if (lv) for (const t of lv.trades) {
  const b = (byPb[t.pb] = byPb[t.pb] || { n: 0, wins: 0, pnl: 0, fees: 0 });
  b.n++; if (t.pnl > 0) b.wins++; b.pnl = Math.round((b.pnl + t.pnl) * 100) / 100; b.fees = Math.round((b.fees + (t.fee || 0)) * 100) / 100;
}
// what each of the four teams is doing: its rules (changed ones marked), its latest corrections, and its own view
function teamsView(lv) {
  const P = lv.params, own = (team) => Object.keys(E.TEAM_OF).filter((k) => E.TEAM_OF[k] === team)
    .map((k) => ({ key: k, label: E.LABELS[k], unit: E.UNITS[k], value: P[k], start: E.DEFAULTS[k], changed: P[k] !== E.DEFAULTS[k] }));
  const logs = (team) => lv.changes.filter((c) => c.kind !== 'start' && (c.teams || []).includes(team)).slice(-8).reverse()
    .map((c) => ({ date: c.date, kind: c.kind, title: c.title, body: c.body, changes: c.changes }));
  const day = res.D.last;
  return {
    select: { name: E.TEAMS.select, rules: own('select'), log: logs('select'), watch: lv.watch || [] },
    entry: { name: E.TEAMS.entry, rules: own('entry'), log: logs('entry'), mults: lv.mults, dtPaused: lv.dtPaused,
      buysToday: lv.trades.filter((t) => t.entryDate === day).length + lv.open.filter((p) => p.entryDate === day).length },
    exit: { name: E.TEAMS.exit, rules: own('exit'), log: logs('exit'), sellsToday: lv.trades.filter((t) => t.exitDate === day).length,
      watching: lv.open.length, nearest: lv.open.length ? lv.open.map((p) => ({ sym: p.sym, gap: p.price > 0 ? p.price / p.stop - 1 : null })).sort((a, b) => a.gap - b.gap)[0] : null },
    risk: { name: E.TEAMS.risk, rules: own('risk'), log: logs('risk'), gate: res.gate, regime: res.regime, hedge: lv.hedge, hedgeNow: lv.hedgeNow || null, risk: lv.risk },
  };
}
// a bond's own daily values (last year) go with it to the page, for its chart: a bond built from yields has no quote,
// and a bond ETF is kept as a total-return index (its distributions added), which its market price is not
const withHist = (p) => {
  if (p.kind !== 'bond') return p;
  const x = D.S.find((y) => y.s === p.sym);
  if (!x) return p;
  const hist = [];
  for (let t = Math.max(0, D.dates.length - 260); t < D.dates.length; t++) if (Number.isFinite(x.c[t])) hist.push([D.dates[t], Math.round(x.c[t] * 1e4) / 1e4]);
  return Object.assign({}, p, { hist });
};
// the disparity split as the page shows it: the list at the latest prices, the market's volume of the last 60 days and
// the next day the names are changed
function dvView() {
  if (!ONLY || !ONLY.stock.includes('dv')) return null;
  const t = T - 1, K = E.FIXED.dv, r4 = (v) => Math.round(v * 1e4) / 1e4, own = new Set(((lv && lv.open) || []).filter((p) => p.pb === 'dv').map((p) => p.sym)), lst = E.dvRank(D, t);
  const left = D.prov && t % K.every === 0 ? 0 : K.every - (t % K.every); let day = D.dates[t];
  for (let n = 0; n < left;) { day = new Date(Date.parse(day + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10); if (isTradingDay(day)) n++; }
  return { date: D.dates[t], time: D.prov ? D.prov.time : null, n: lst.length, top: K.top, keep: K.keep, every: K.every, next: { in: left, date: day },
    mv: D.dates.slice(-61).map((d, k, a) => [d, Number.isFinite(D.mvol[T - a.length + k]) ? D.mvol[T - a.length + k] : null]),
    rank: lst.map((r, k) => ({ r: k + 1, s: D.S[r.i].s, nm: D.S[r.i].n, q: r4(Math.exp(r.q) - 1), z: r4(Math.exp(r.z) - 1), dis: r4(r.dis), own: own.has(D.S[r.i].s) || undefined })).filter((x) => x.r <= K.top || x.own) };
}
const state = {
  v: 2, built: new Date().toISOString(),
  asOf: { date: res.D.last, time: res.D.lastTime, prov: !!res.D.prov },
  regime: res.regime, gate: res.gate, capital: res.capital, liveStart: res.liveStart, rebase: (settings.rebases || []).slice(-1)[0] || null,
  account: lv ? { equity: lv.equity, intraday: lv.intraday, open: lv.open.map(withHist), stats: fin(lv.stats), mults: lv.mults, dtPaused: lv.dtPaused, risk: lv.risk,
    hedge: lv.hedge, hedgeFees: Math.round((lv.hedgeFills || []).reduce((a, h) => a + (h.fee || 0), 0) * 100) / 100, lockedThrough: book ? book.date : null,
    marginPaid: lv.marginPaid || 0, rpGot: lv.rpGot || 0, lev: lv.lev || 1, flows: (book && book.flows) || [],
    // money moved out after the last row (the row is before the move): the stock account's value now
    flowsAfter: Math.round(((book && book.flows) || []).filter((f) => lv.equity.length && f.date >= lv.equity[lv.equity.length - 1].date).reduce((a, f) => a + f.amount, 0) * 100) / 100 } : null,
  alloc: { cio: alloc.cio ? Object.assign({}, alloc.cio, { pic: undefined }) : null, transfers: alloc.transfers.slice(-40), history: (alloc.history || []).slice(-60), first: alloc.first || null,
    reset: alloc.reset ? { id: alloc.reset.id, at: alloc.reset.at, capital: alloc.reset.capital } : null },
  deriv: dst ? Dv.view(dst) : null,
  rates: { rp: (() => { const r = rpFor([res.D.last])[0]; return r == null ? null : Math.round(r * 1e5) / 1e5; })(), y1m: valAt('US1M', res.D.last) },
  macro: lv ? E.macroView(D, lv) : null,
  teams: lv ? teamsView(lv) : null,
  evolution: Lab.view(E, evo),
  dv: dvView(),
  compare: compareView(),
  orders, daily, byPb,
  data: { liveBuilt: live.built || null, sources: readJSON('data/source.json', null) },
  // each held stock's earnings reports (tools/earnings.mjs) and its latest headlines (tools/news.mjs), for the page
  info: infoView(),
};
function infoView() {
  const held = [...new Set(((lv && lv.open) || []).filter((p) => p.kind !== 'bond').map((p) => p.sym))], key = (s) => String(s).toUpperCase().replace(/[./]/g, '-');
  const N = readJSON('data/news.json', null), out = {};
  for (const s of held) {
    const rows = (EARN && EARN.s[key(s)]) || [], last = rows.filter((r) => r[1] != null && r[0] <= res.D.last).slice(-1)[0] || null, nx = EARN && EARN.next[key(s)];
    const i = D.S.findIndex((x) => x.s === s), t = last && i >= 0 ? D.dates.findIndex((d) => d >= last[0]) : -1;
    // the reaction: the close before the report day to the close after it, against the S&P 500 (as the checks measure it)
    let ear = null;
    if (t >= 1 && t + 1 < D.dates.length) { const c = D.S[i].c, a = c[t - 1], b = c[t + 1], sa = D.spx[t - 1], sb = D.spx[t + 1]; if (a > 0 && b > 0 && sa > 0 && sb > 0) ear = Math.round((b / a - 1 - (sb / sa - 1)) * 10000) / 10000; }
    out[s] = { last: last ? { d: last[0], eps: last[1], fc: last[2], surp: last[3], n: last[4], ear } : null, next: nx ? { d: nx[0], time: nx[1] || '', fc: nx[2] } : null,
      news: ((N && N.s && N.s[s]) || []).slice(0, 6) };
  }
  return { at: (N && N.built) || null, earnTo: EARN ? EARN.to : null, s: out };
}
// the account's direction in each underlying (+1 long, −1 short) outside the coin account: stocks held or sold short,
// index and metal futures as their ETFs, SPY options by the sign of the contracts (puts bought and calls sold count as
// short). The coin account reads it and never holds a token the other way (the owner: no long and short of one thing)
{
  const dirs = {}, add = (k, v) => { if (k && v) dirs[k] = (dirs[k] || 0) + v; };
  for (const p of (lv && lv.open) || []) if (p.kind !== 'bond') add(p.sym, p.dir === -1 ? -1 : 1);
  const FUT_ETF = { MES: 'SPY', ES: 'SPY', MNQ: 'QQQ', NQ: 'QQQ', M2K: 'IWM', RTY: 'IWM', MGC: 'GLD', GC: 'GLD', SIL: 'SLV', SI: 'SLV' };
  const OPT_DIR = { lput: -1, ncall: -1, ccall: -1, hedge: -1, lcall: 1, csp: 1, base: 1, cc: 1, credit: 1 };
  const dv = state.deriv || {};
  for (const f of dv.fut || []) add(FUT_ETF[f.key], Math.sign(f.qty || 0));
  for (const o of dv.opt || []) add(o.und, (OPT_DIR[o.side] || 0) * (o.n || 1));
  for (const x of dv.stk || []) add(x.sym, 1);
  for (const k of Object.keys(dirs)) { dirs[k] = Math.sign(dirs[k]); if (!dirs[k]) delete dirs[k]; }
  fs.writeFileSync('data/dirs.json', JSON.stringify({ at: new Date().toISOString(), dirs }));
}
// the derivatives part's value at each run of the day, so the account's one-day chart follows it like the stock book and
// the coins (one point a run, kept for the last day only)
if (state.deriv && state.asOf) {
  const di0 = readJSON('data/deriv/intra.json', null);
  let di = di0 && di0.date === state.asOf.date && Array.isArray(di0.pts) ? di0 : null;
  if (state.asOf.prov && state.asOf.time && isFinite(state.deriv.eq)) {
    di = di || { date: state.asOf.date, pts: [] };
    const pt = [state.asOf.time, Math.round(state.deriv.eq * 100) / 100], lp = di.pts[di.pts.length - 1];
    if (lp && lp[0] === pt[0]) lp[1] = pt[1]; else if (!lp || lp[0] < pt[0]) di.pts.push(pt);
    fs.writeFileSync('data/deriv/intra.json', JSON.stringify(di));
  }
  if (di) state.deriv.intra = di.pts;
}
fs.writeFileSync('data/state.json', JSON.stringify(state));
// the account-wide daily brake (checked after every run, acted on from the next one, five minutes later): once the whole
// account (stocks, derivatives, coins) is 3% below its value at the last run of the day before (a gap at the open counts
// too, and so does a day whose session started late), no part opens new
// risk for the rest of that day; open positions keep their own stops and exits. The evening decision lifts it
{
  const BRAKE = 0.03, le = lv && lv.equity.length ? lv.equity[lv.equity.length - 1] : null;
  if (le && isFinite(le.eq)) {
    const tot = le.eq + ((state.account && state.account.flowsAfter) || 0) + (dst ? Dv.equity(dst) : 0) + ((cv && cv.eq) || 0) + transit();
    let ch = false;
    if (!alloc.day || alloc.day.date !== etToday) { alloc.day = { date: etToday, start: alloc.day && alloc.day.last > 0 ? alloc.day.last : Math.round(tot * 100) / 100 }; }
    alloc.day.last = Math.round(tot * 100) / 100; ch = true;
    const chg = alloc.day.start > 0 ? tot / alloc.day.start - 1 : 0;
    if (chg <= -BRAKE && !(alloc.brake && alloc.brake.date === etToday)) {
      alloc.brake = { date: etToday, loss: Math.round(chg * 1e4) / 1e4, at: new Date().toISOString(), why: `계좌 전체가 오늘 ${(chg * 100).toFixed(1)}%: 하루 손실 한도(−3%)에 닿아 오늘은 새 매매를 멈춥니다` };
      if (alloc.cio && alloc.cio.tilt && alloc.cio.tilt.h24) alloc.cio.tilt.h24 = Object.assign({}, alloc.cio.tilt.h24, { trend: 0, scalp: 0, tok: 0 });
      ch = true;
    }
    if (ch) fs.writeFileSync('data/alloc.json', JSON.stringify(alloc, null, 1));
  }
}
// the stocks held, for the next intraday quotes (bonds are not quoted: under their names CNBC gives the yield)
fs.writeFileSync('data/held.json', JSON.stringify({ syms: lv ? lv.open.filter((p) => p.kind !== 'bond').map((p) => p.sym).sort() : [] }));
// the earlier summary kept in the repository
const last = lv && lv.equity[lv.equity.length - 1];
const summary = {
  built: state.built, asOf: state.asOf, regime: res.regime.text,
  account: lv ? { equity: last, ret: state.account.stats.ret, bench: state.account.stats.bench, trades: lv.trades.length, fees: state.account.stats.fees,
    open: lv.open.map((p) => ({ sym: p.sym, qty: p.qty, entry: p.entry, price: p.price, stop: p.stop, pnl: p.pnl })),
    lastTrades: lv.trades.slice(-5).map((t) => ({ sym: t.sym, exit: t.exitDate, R: t.R, pnl: t.pnl, reason: t.reason })),
    lastChanges: lv.changes.slice(-5).map((c) => ({ date: c.date, kind: c.kind, title: c.title })) } : null,
  signals: ((lv ? lv.signals : []) || []).slice(0, 10).map((s) => ({ sym: s.sym, pb: s.pb, taken: s.taken, why: s.why })),
  book: book ? book.date : null, evolution: evo ? { gen: evo.gen, shadows: evo.shadows.length, lastRun: evo.lastRun, error: evo.lastError || null } : null,
};
fs.writeFileSync('data/summary.json', JSON.stringify(summary, null, 1));
console.log(JSON.stringify({ ok: true, ms: Date.now() - t0, asOf: state.asOf, equity: last ? last.eq : null, open: lv ? lv.open.length : 0, book: book ? book.date : null, added: adv.added,
  lab: labMs == null ? null : { ms: labMs, gen: evo.gen, shadows: evo.shadows.length, promoted: promoted ? promoted.gen : null, error: evo.lastError ? evo.lastError.msg.slice(0, 120) : null }, bytes: fs.statSync('data/state.json').size }));
