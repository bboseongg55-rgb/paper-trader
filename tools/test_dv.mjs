// Checks for the disparity-split method (dv) and everything it needs (node tools/test_dv.mjs). No network, no writes.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { falseDays, repairSplits, thinDays, splitRatio } from './record.mjs';
import { ratios, mvolOf, missingDays } from './mvol.mjs';
import * as Verify from './verify.mjs';
import { planMoves } from './flows.mjs';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const E = require('../engine.js'), Dv = require('../deriv.js'), CIO = require('../cio.js');
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

// ── synthetic data: n stocks driven by one index and their own noise, in `secs` sectors
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
function days(T, from = '2024-01-02') { const out = [], d = new Date(from + 'T12:00:00Z'); while (out.length < T) { const w = d.getUTCDay(); if (w && w < 6) out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); } return out; }
function market(o = {}) {
  const T = o.T || 420, n = o.n || 70, secs = o.secs || 14, vol = o.vol || 0.02, r = rng(o.seed || 11), dates = days(T), mk = [0];
  for (let t = 1; t < T; t++) mk.push(gauss(r) * 0.008 + 0.0003);
  let p = 5000; const spx = mk.map((x) => (p *= Math.exp(x)));
  const syms = Array.from({ length: n }, (_, i) => { const beta = 0.6 + (i % 9) / 10; let q = 100 + i; return { s: 'S' + i, n: 'Company number ' + i, sec: 'Sector ' + (i % secs), c: mk.map((x) => +(q *= Math.exp(beta * x + gauss(r) * vol)).toFixed(4)), e: '1'.repeat(T) }; });
  const mv = dates.map((_, t) => (t % 7 === 0 ? 1.6 : t % 23 === 0 ? 2.4 : 0.95 + (t % 5) / 50));
  return { seed: { dates, spx, syms }, mv };
}
const prep = (m, x) => E.prepare(m.seed, { days: [] }, (x && x.intra) || {}, Object.assign({ mvol: () => m.mv }, x));
const base = (D, o) => Object.assign({ from: 270, to: D.dates.length - 1, capital: 1e6, params: E.DEFAULTS, adaptive: false, log: false, allow: ['dv'], brakes: 'emergency', force: { lev: 1, regimeLevel: 0 } }, o);
const buys = (r) => r.trades.map((x) => ({ sym: x.sym, date: x.entryDate, entry: x.entry, qty: x.qty, stop: x.stop0, sec: x.sec })).concat(r.open.map((x) => ({ sym: x.sym, date: x.entryDate, entry: x.entry, qty: x.qty, stop: x.stop0, sec: x.sec })));

// ── the score
test('the quiet and loud parts are the weighted sums of the residual days, split by the market volume', () => {
  const m = market(), D = prep(m), t = 330, row = E.dvRank(D, t).find((x) => D.S[x.i].s === 'S5'), c = D.S.find((x) => x.s === 'S5').c;
  const lr = c.map((v, k) => (k ? Math.log(v / c[k - 1]) : NaN)), mk = D.spx.map((v, k) => (k ? Math.log(v / D.spx[k - 1]) : 0));
  const beta = (k) => { let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; for (let j = k - 249; j <= k; j++) if (Number.isFinite(lr[j])) { n++; sx += mk[j]; sy += lr[j]; sxx += mk[j] ** 2; sxy += mk[j] * lr[j]; } return Math.min(3, Math.max(0, (sxy - sx * sy / n) / (sxx - sx * sx / n))); };
  let q = 0, z = 0;
  for (let k = 0; k < 199; k++) { const j = t - k, b = j - 1 >= 250 ? beta(j - 1) : 1, e = lr[j] - b * mk[j], w = (199 - k) / 200, l = k ? Math.min(1, Math.max(0, m.mv[j] - 1)) : 0; q += w * e * (1 - l); z += w * e * l; }
  near(row.q, q, 1e-9, 'quiet'); near(row.z, z, 1e-9, 'loud');
});
test('the two parts add up to the 200-day disparity of the residual series', () => {
  const m = market(), D = prep(m), t = 400, row = E.dvRank(D, t)[3], res = E.dvAux(D).res[row.i];
  let s = 0; const cum = []; for (let j = 0; j <= t; j++) { s += Number.isFinite(res[j]) ? res[j] : 0; cum.push(s); }
  near(row.q + row.z, cum[t] - cum.slice(t - 199, t + 1).reduce((a, b) => a + b, 0) / 200, 1e-9);
});
test("today's volume is not used today; yesterday's is", () => {
  const m = market(), t = m.seed.dates.length - 1, ids = (mv) => E.dvRank(prep({ seed: m.seed, mv }), t).map((x) => x.i + ':' + x.score.toFixed(6)).join(' ');
  const a = m.mv.slice(), b = m.mv.slice(), c = m.mv.slice(); a[t] = null; b[t] = 3; c[t - 1] = 3;
  assert.equal(ids(a), ids(b)); assert.notEqual(ids(a), ids(c));
});
test('a day with no volume record counts as an ordinary day', () => {
  const m = market(), none = E.dvRank(prep({ seed: m.seed, mv: m.mv.map(() => null) }), 400), flat = E.dvRank(prep({ seed: m.seed, mv: m.mv.map(() => 0.9) }), 400);
  assert.deepEqual(none.map((x) => x.i), flat.map((x) => x.i)); assert.ok(none.every((x) => x.z === 0));
});
test('a stock without 180 real closes in the last 200 days is not ranked', () => {
  const m = market(); for (let t = 300; t < 330; t++) m.seed.syms[4].c[t] = null;
  const D = prep(m), has = (t) => E.dvRank(D, t).some((x) => D.S[x.i].s === 'S4');
  assert.ok(has(299)); assert.ok(!has(400)); assert.ok(E.dvRank(D, 400).length === 69);
});

// ── the trades
test('the first close buys at most 15, sized by the swing, with the stop six swings under the fill', () => {
  const m = market(), D = prep(m), r = E.simulate(D, base(D, { to: 270 }));
  assert.equal(r.open.length, 15);
  const top = E.dvRank(D, 270).slice(0, 30).map((x) => D.S[x.i].s);
  for (const p of r.open) {
    const v = Math.max(D.S.find((x) => x.s === p.sym).vol[270], 0.01), w = Math.min(0.0145 / 15 / v, 0.15);
    assert.equal(p.pb, 'dv'); assert.ok(top.includes(p.sym), 'inside the top 30');
    near((p.qty * p.entry) / 1e6, w, 0.0005, 'weight'); near(p.stop, p.entry - 6 * v * (p.entry / 1.001), 0.02, 'stop');
  }
});
test('checked alone it trades at its full size, as the account does', () => {
  const m = market(), D = prep(m), size = (o) => E.simulate(D, Object.assign(base(D, { to: 270 }), o)).open.map((p) => p.sym + p.qty).join();
  assert.equal(size({ allow: undefined, only: 'dv', brakes: false }), size({}));
});
test('at most four of one sector', () => {
  const m = market({ secs: 5 }), D = prep(m), r = E.simulate(D, base(D, { to: 270 })), n = {};
  for (const p of r.open) n[p.sec] = (n[p.sec] || 0) + 1;
  assert.equal(r.open.length, 15); assert.ok(Math.max(...Object.values(n)) <= 4);
  for (const x of m.seed.syms) x.sec = '기타';
  const D2 = prep(m); assert.deepEqual(new Set(E.simulate(D2, base(D2, { to: 270 })).open.map((p) => p.sym)), new Set(E.dvRank(D2, 270).slice(0, 15).map((x) => D2.S[x.i].s)), 'the unknown sector has no cap');
});
test('ranks are looked at every 21 days, a stopped place is filled at the same close, and a stopped name rests ten days', () => {
  const m = market({ T: 900, vol: 0.03, seed: 5 }), D = prep(m), r = E.simulate(D, base(D)), at = (d) => D.dates.indexOf(d);
  const out = r.trades.filter((x) => /순위 밖/.test(x.reason)), st = r.trades.filter((x) => /손절/.test(x.reason));
  assert.ok(out.length > 20 && st.length > 10, `${out.length} rank sales, ${st.length} stops`);
  for (const x of out) { assert.equal(at(x.exitDate) % 21, 0); assert.ok(!E.dvRank(D, at(x.exitDate)).slice(0, 30).some((y) => D.S[y.i].s === x.sym), 'sold inside the top 30'); }
  assert.ok(r.trades.every((x) => /순위 밖|손절/.test(x.reason)), 'no other exits');
  const all = buys(r);
  for (const x of st) assert.ok(!all.some((b) => b.sym === x.sym && at(b.date) >= at(x.exitDate) && at(b.date) < at(x.exitDate) + 10), `${x.sym} bought again too soon`);
  assert.ok(r.equity.every((e) => e.n === 15), 'always fifteen names');
});
test('the stop never moves', () => {
  const m = market({ T: 700, seed: 9 }), D = prep(m), r = E.simulate(D, base(D));
  assert.equal(r.open.length, 15); for (const p of r.open) assert.equal(p.stop, p.stop0);
});
test('a stop touched during the session sells there, and the place is filled at the close', () => {
  const m = market(), D0 = prep(m), h = E.simulate(D0, base(D0, { to: 300 })).open[0], d = D0.dates[301], px = +(h.stop * 0.995).toFixed(2);
  const D = prep(m, { intra: { [d]: { syms: [h.sym], snaps: [{ t: '11:00', spx: null, p: [px] }] } } }), r = E.simulate(D, base(D, { to: 301 }));
  const x = r.trades.find((y) => y.sym === h.sym && y.exitDate === d);
  assert.ok(x && /장중 11:00/.test(x.reason)); assert.equal(r.open.length, 15); assert.ok(!r.open.some((p) => p.sym === h.sym));
});
test('nothing is bought while the market is open or on a brake day', () => {
  const m = market(), D = prep(m), zero = Object.fromEntries(E.METHODS.map((k) => [k, 0]));
  assert.ok(E.METHODS.includes('dv'));
  assert.equal(E.simulate(D, base(D, { to: 280, tilt: () => zero })).open.length, 0);
  D.prov = { t: 270, time: '11:00' }; assert.equal(E.simulate(D, base(D, { to: 270 })).open.length, 0);
});

// ── the long record (tools/record.mjs)
test('a day on which only a few names have a price is not a session', () => {
  const d = days(80), n = d.map((_, t) => 600 + t); n[30] = 18; n[55] = 1;
  assert.deepEqual([...falseDays(d, n)], [d[30], d[55]]);
});
test('a halving on ordinary volume is a split the source missed; on heavy volume, or on a wild market day, it is real', () => {
  const c = Array.from({ length: 120 }, (_, t) => (t < 80 ? 100 : 50)), v = c.map(() => 1000), ix = c.map(() => 0.001);
  assert.deepEqual(repairSplits(c, v, ix).c, c.map(() => 50));
  const v2 = v.slice(); v2[80] = 5000; assert.deepEqual(repairSplits(c, v2, ix).c, c);
  const ix2 = ix.slice(); ix2[80] = -0.05; assert.deepEqual(repairSplits(c, v, ix2).c, c);
  const v3 = v.slice(); v3[80] = null; assert.deepEqual(repairSplits(c, v3, ix).c, c, 'no volume: nothing to judge by');
  const g = c.map((x) => x); g[40] = null; assert.equal(repairSplits(g, v, ix).c[40], null);
});
test('a ticker that trades under $15 million a day is another company, an unknown one is left out unless the book holds it', () => {
  const c = Array(150).fill(20), big = Array(150).fill(3000), small = Array(150).fill(200), none = Array(150).fill(null);
  assert.equal(thinDays(c, big, false)[140], 0); assert.equal(thinDays(c, small, true)[140], 1);
  assert.equal(thinDays(c, none, false)[140], 1); assert.equal(thinDays(c, none, true)[140], 0);
});
// ── splits in the live prices
const liveDays = (rows) => { const D = days(6 + rows.length, '2026-11-02'), m = market({ T: 6, n: 60 }); m.seed.dates = D.slice(0, 6); m.seed.syms[0].c.fill(rows[0].S0[0]); for (const r of rows) for (const x of m.seed.syms) if (!(x.s in r)) r[x.s] = [x.c[5], 0, 50]; return { seed: m.seed, live: { days: rows.map((r, k) => ({ date: D[6 + k], spx: 5000, rows: r, final: true })) } }; };
test('a 10:1 split is read as one although the price moved 4% and the list showed a wrong value that day', () => {
  const o = liveDays([{ S0: [762.54, -1.8, 110] }, { S0: [79.49, -89.58, 967] }, { S0: [87.81, 10.47, 101] }]), D = E.prepare(o.seed, o.live, {}, {}), c = D.S[0].c;
  near(c[6], 76.254, 1e-6); near(c[7], 79.49, 1e-9); assert.equal(D.splits.length, 1);
});
test('a real halving, whose company is worth half the next day, stays a loss', () => {
  const o = liveDays([{ S0: [100, 0, 40] }, { S0: [50, -50, 40] }, { S0: [52, 4, 21] }]), D = E.prepare(o.seed, o.live, {}, {});
  assert.deepEqual(Array.from(D.S[0].c.slice(6)), [100, 50, 52]); assert.equal(D.splits.length, 0);
});
test('on the day itself nobody can tell yet: that close waits, so a held stock is not sold on it', () => {
  const o = liveDays([{ S0: [762.54, -1.8, 110] }, { S0: [79.49, -89.58, 110] }]), D = E.prepare(o.seed, o.live, {}, {});
  assert.ok(Number.isNaN(D.S[0].c[7])); assert.equal(D.S[0].e[7], 0); assert.equal(D.S[0].f[7], 762.54);
});
test('a stock that comes back 44% higher after two weeks without a price did not split 2:3', () => {
  const o = liveDays([{ S0: [14.15, 0.5, 22] }].concat(Array.from({ length: 9 }, () => ({ S0: null })), [{ S0: [23.4, 14.65, 26] }, { S0: [23.9, 2.1, 26] }]));
  for (const d of o.live.days) if (!d.rows.S0) delete d.rows.S0;
  const D = E.prepare(o.seed, o.live, {}, {}); assert.equal(D.splits.length, 0); assert.equal(D.S[0].c[6], 14.15);
});
test("the source's own previous close gives a split away on the day", () => {
  near(splitRatio(762.54, 76.25), 0.1, 1e-12); near(splitRatio(20, 100), 5, 1e-12);
  assert.equal(splitRatio(100, 99), null); assert.equal(splitRatio(100, 80), null); assert.equal(splitRatio(100, null), null);
});

// ── the market's volume (tools/mvol.mjs)
test('the market volume is the median of each stock against its own last sixty days', () => {
  const d = days(100), mk = (k) => d.map((_, t) => (t === 90 ? 1000 * k : t % 2 ? 900 : 1100)), vol = {};
  for (let i = 0; i < 61; i++) vol['A' + i] = mk(1 + i / 30);                  // the middle one trades twice its usual
  vol.NEW = d.map((_, t) => (t >= 60 ? 1e6 : null)); vol.OUT = d.map(() => 1e9);
  const r = ratios(d, vol, (s) => s !== 'OUT');
  near(r[d[90]], 2, 0.05); near(r[d[89]], 0.9, 0.11); assert.equal(r[d[30]], undefined, 'under forty days of record');
  assert.equal(Object.keys(ratios(d, Object.fromEntries(Object.entries(vol).slice(0, 40)), () => true)).length, 0, 'under fifty stocks');
});
test('days line up by date, and only closed days the file does not have are asked for', () => {
  const f = { d: { '2026-12-17': 1.2, '2026-12-18': 2.1 } };
  assert.deepEqual(mvolOf(f)(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21']), [null, 1.2, 2.1, null]);
  assert.deepEqual(missingDays(f, ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22'], '2026-12-22'), ['2026-12-21'], 'after the first day on file and before today');
});

// ── the checks and the locked method (strategy.json v2)
const LOCK2 = JSON.parse(fs.readFileSync(new URL('../strategy.json', import.meta.url), 'utf8'));
test('with the method alone in the lock, only it is checked and only it may trade', () => {
  const m = market({ T: 900, vol: 0.02, seed: 3 }), D = prep(m), v = Verify.run({ E, D, MS: {}, lock: LOCK2 });
  assert.deepEqual(v.items.map((x) => x.k), ['dv', 'rp']); assert.equal(v.lockV, LOCK2.v);
  const x = v.items[0]; assert.ok(x.all.n >= 30 && x.name.includes('이격 분해'), `${x.all.n} trades`);
  const y = Object.assign({}, x, { pass: true, all: { n: 500, avgR: 0.3, t: 3, pnl: 9 } }), L = Verify.applyLock(Object.assign({}, v, { items: [y, v.items[1]] }), LOCK2, {});
  assert.deepEqual(L.allow, { stock: ['dv'], deriv: [], crypto: [] }); assert.equal(L.cfg.brakes, 'emergency'); assert.equal(L.cfg.lev, 1); assert.equal(L.lock.name, LOCK2.name);
  const w = Verify.applyLock(Object.assign({}, v, { items: [Object.assign({}, y, { all: { n: 500, avgR: -0.01, t: 0, pnl: -9 } }), v.items[1]] }), LOCK2, {});
  assert.deepEqual(w.allow.stock, [], 'its whole record turned to a loss: no new trades');
});
test('the whole book is measured beside the index, in both halves', () => {
  const m = market({ T: 900, seed: 3 }), D = prep(m), b = Verify.run({ E, D, MS: {}, lock: LOCK2 }).overlays.tests[0];
  assert.equal(b.k, 'base'); for (const k of ['all', 'h1', 'h2']) { assert.ok(Number.isFinite(b.res[k].sharpe)); assert.ok(Number.isFinite(b.res.bench[k].ret)); }
});

// ── the change-over: what the old methods hold goes, their money comes over
const cut = (m, T) => ({ seed: { dates: m.seed.dates.slice(0, T), spx: m.seed.spx.slice(0, T), syms: m.seed.syms.map((x) => Object.assign({}, x, { c: x.c.slice(0, T), e: x.e.slice(0, T) })) }, mv: m.mv.slice(0, T) });
const FIX = { fixed: true, brakes: 'emergency', force: { lev: 1, regimeLevel: 0 }, capital: 1e6, warm: {} };
const NEW = { allow: ['dv'], keep: ['dv'] };
test('at the first close under the new lock the old holdings are sold and the new ones bought', () => {
  const m = market({ T: 330 }), D0 = prep(cut(m, 300)), o = Object.assign({ liveStart: m.seed.dates[280] }, FIX), b0 = E.advanceBook(D0, Object.assign({ allow: ['mo'] }, o)).book, old = b0.state.positions.map((p) => p.sym);
  assert.ok(old.length >= 3 && b0.state.positions.every((p) => p.pb === 'mo'));
  const D1 = prep(cut(m, 301)); D1.prov = { t: 300, time: '11:00' };
  assert.equal(E.simulate(D1, Object.assign({ resume: b0, to: 300 }, FIX, NEW)).open.filter((p) => p.pb === 'mo').length, old.length, 'nothing is sold while the market is open');
  const b1 = E.advanceBook(prep(cut(m, 301)), Object.assign({ book: b0 }, NEW, o)).book, gone = b1.hist.trades.filter((x) => x.exitDate === m.seed.dates[300]);
  assert.deepEqual(gone.map((x) => x.sym).sort(), old.sort()); assert.ok(gone.every((x) => /매매법 교체|손절/.test(x.reason)));
  assert.equal(b1.state.positions.length, 15); assert.ok(b1.state.positions.every((p) => p.pb === 'dv'));
});
test('money that comes in later goes into the same names in the same proportions, at the next close', () => {
  const m = market({ T: 330 }), o = Object.assign({ liveStart: m.seed.dates[295] }, FIX, NEW), b = E.advanceBook(prep(cut(m, 296)), o).book, had = new Map(b.state.positions.map((p) => [p.sym, p]));
  const eq = b.hist.equity.at(-1).eq; b.state.cash += eq / 2; b.state.peak += eq / 2; b.state.prevEq += eq / 2; b.state.fresh = eq / 2;
  const b1 = E.advanceBook(prep(cut(m, 297)), Object.assign({ book: b }, o)).book, lots = b1.state.positions.filter((p) => p.t0 === 0);
  assert.equal(lots.length, 15);
  for (const p of lots) { near(p.qty / had.get(p.sym).qty, 0.5, 0.03, 'half again'); assert.equal(p.stop, had.get(p.sym).stop, 'one stop for the name'); }
  assert.ok(!b1.state.fresh); const b2 = E.advanceBook(prep(cut(m, 298)), Object.assign({ book: b1 }, o)).book;
  assert.equal(b2.state.positions.length, 30, 'once'); assert.equal(new Set(b2.state.positions.map((p) => p.sym)).size, 15);
});
test('futures of methods outside the lock are closed at the session quotes, the bitcoin leg with them', () => {
  const day = '2026-12-21', px = { ZT: 105, ZN: 112, SIL: 42, MBT: 45000 }, q = (k) => ({ c1: { contract: 'C', px: px[k] * 1.01, settle: px[k], settleDate: day, exp: '2099-12-31' } }), st = Dv.init(0, day);
  Dv.fund(st, 150000, 0, 'x', 't'); st.date = day;
  const leg = (k, qty, tag) => { const f = Dv.FUT_BY[k]; st.fut[k] = Object.assign({ key: k, name: f.name, g: f.g, mult: f.mult, qty, contract: 'C', exp: '2099-12-31', entry: px[k], mark: px[k], px: px[k], best: px[k], date: day, t: 0, why: '', real: 0, feesPaid: 0 }, tag); };
  leg('ZT', -5, { curve: true }); leg('ZN', 3, { curve: true }); leg('SIL', -2, {}); leg('MBT', -21, { basis: true }); st.curve = { side: -1, s0: 0.2, d0: day, risk: 1 }; st.basis = { qty: 2.1, date: day };
  const ctx = { date: day, today: '2026-12-22', now: 1, fut: { ZT: q('ZT'), ZN: q('ZN'), MBT: q('MBT') }, hist: {}, chain: null, allow: [], keep: [] };
  Dv.session(st, ctx); assert.deepEqual(Object.keys(st.fut), ['SIL'], 'no quote, no sale');
  ctx.fut.SIL = q('SIL'); Dv.session(st, ctx); assert.deepEqual(Object.keys(st.fut), []); assert.equal(st.curve, null); assert.equal(st.basis.qty, 0);
  assert.ok(st.fills.filter((f) => f.side !== 'roll').every((f) => /매매법 교체/.test(f.why))); assert.equal(Dv.free(st), st.cash);
  const by = st.closed.map((c) => c.s + ':' + c.kind).sort(); assert.deepEqual(by, ['basis:basis', 'basis:fut', 'cta:fut', 'curve:curve', 'curve:fut', 'curve:fut']);
  const st2 = Dv.init(0, day); Dv.fund(st2, 1e5, 0, 'x', 't'); st2.date = day; Object.assign(st2.fut, {}); const n = st2.fills.length; Dv.session(st2, Object.assign({}, ctx, { keep: null })); assert.equal(st2.fills.length, n);
});
test('money goes to the parts that trade: the shares with every part on, all of it to the stocks with only them', () => {
  const pic = { trend: 'up', vol: 0.12 }, v = (allow, lock) => CIO.verified({ tilt: { els: {} } }, { allow, lock, items: [], cfg: {}, rule: 'r' }, pic).target;
  assert.deepEqual(v({ stock: ['mo'], deriv: ['cta'], crypto: ['basis'] }), { core: 0.55, deriv: 0.15, h24: 0.3 });
  assert.deepEqual(v({ stock: ['mo'], deriv: ['cta'], crypto: [] }, { name: 'v1' }), { core: 0.55, deriv: 0.15, h24: 0.3 }, 'a coin method resting for now keeps its money');
  assert.deepEqual(v({ stock: ['dv'], deriv: [], crypto: [] }, { name: 'v2', only: true }), { core: 1, deriv: 0, h24: 0 });
});
test('a part that no longer trades sends what is free at once, every run, and never twice', () => {
  const T1 = { core: 1, deriv: 0, h24: 0 }, a = { target: T1, core: 545000, deriv: 154000, h24: 300000, coreCash: 2, derivFree: 120000.4, h24Free: 205224.33, decided: false, pending: false };
  assert.deepEqual(planMoves(a), [{ from: 'deriv', to: 'core', amount: 120000 }, { from: 'crypto', to: 'core', amount: 205223 }]);
  assert.deepEqual(planMoves(Object.assign({}, a, { pending: true })), [{ from: 'deriv', to: 'core', amount: 120000 }]);
  assert.deepEqual(planMoves(Object.assign({}, a, { deriv: 0.4, derivFree: 0.4, h24: 0.7, h24Free: 0.7 })), []);
  const T2 = { core: 0.55, deriv: 0.15, h24: 0.3 }, b = { target: T2, core: 600000, deriv: 100000, h24: 300000, coreCash: 90000, derivFree: 80000, h24Free: 200000, decided: true, pending: false };
  assert.deepEqual(planMoves(b), [{ from: 'core', to: 'deriv', amount: 50000 }]); assert.deepEqual(planMoves(Object.assign({}, b, { decided: false })), []);
  assert.deepEqual(planMoves(Object.assign({}, b, { deriv: 140000, core: 560000 })), [], 'under 2% of the account');
});

let bad = 0;
for (const [name, fn] of tests) { try { await fn(); console.log('ok  ', name); } catch (e) { bad++; console.log('FAIL', name, '\n     ', String((e && e.message) || e).split('\n')[0].slice(0, 200)); } }
console.log(`${tests.length - bad} of ${tests.length} passed`);
if (bad) process.exit(1);
