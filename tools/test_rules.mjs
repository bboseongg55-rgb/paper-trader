// Regression checks for the faults found on 2026-12-21 (node tools/test_rules.mjs): the session watch, the locked
// method, pinned prices, the trend places in the futures book, and the daily brake. No network, no writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { sessionLate } from './session_watch.mjs';
import { applyLock, liveStats } from './verify.mjs';
const require = createRequire(import.meta.url);
const E = require('../engine.js'), Dv = require('../deriv.js');
const LOCK = JSON.parse(fs.readFileSync(new URL('../data/archive/strategy_v1.json', import.meta.url), 'utf8'));   // the first lock: several methods in three parts
const at = (s) => new Date(s);
// 1. the session watch
assert.ok(sessionLate({ now: at('2026-12-21T15:00:00Z'), snaps: null }), 'Monday 10:00, no sample: start');
assert.equal(sessionLate({ now: at('2026-12-21T14:40:00Z'), snaps: null }), null, '09:40: too early to say');
assert.equal(sessionLate({ now: at('2026-12-21T15:00:00Z'), snaps: [{ t: '09:55' }] }), null, 'fresh sample');
assert.ok(sessionLate({ now: at('2026-12-21T17:00:00Z'), snaps: [{ t: '11:30' }] }), 'stopped halfway: start');
assert.equal(sessionLate({ now: at('2026-12-21T17:00:00Z'), snaps: [{ t: '11:30' }], sentAt: +at('2026-12-21T16:50:00Z') }), null, 'just started');
assert.equal(sessionLate({ now: at('2026-12-21T21:00:00Z'), snaps: [{ t: '15:50' }], done: true }), null, 'day closed');
assert.equal(sessionLate({ now: at('2026-12-25T16:00:00Z'), snaps: null }), null, 'Christmas');
assert.equal(sessionLate({ now: at('2026-12-19T16:00:00Z'), snaps: null }), null, 'Saturday');
assert.equal(sessionLate({ now: at('2026-12-24T19:00:00Z'), snaps: null }), null, '14:00 on an early close');
// 2. the lock: a method that passes tonight is not added, a locked one that turns to a loss stops, applying twice is the same
const it = (k, book, pass, R, pnl) => ({ k, book, name: k, pass, why: pass ? '통과' : 'x', all: { n: 500, avgR: R, t: 1, pnl }, h1: {}, h2: {} });
const V0 = { allow: { stock: ['pb', 'mo'], deriv: ['cta'], crypto: [] }, cfg: { lev: 1.5 }, items: [it('pb', 'stock', true, 0.03, 9), it('mo', 'stock', false, 0.1, 5), it('ea', 'stock', true, 0.2, 5), it('cta', 'deriv', true, 0.1, 5), it('curve', 'deriv', true, 0.1, 5), it('basis', 'deriv', true, 0.4, 5)] };
const a = applyLock(V0, LOCK, {});
assert.deepEqual(a.allow, { stock: ['mo', 'ea'], deriv: ['cta', 'curve', 'basis'], crypto: ['basis'] });
assert.equal(a.cfg.lev, 1); assert.equal(a.items[0].pass, false);
assert.equal(JSON.stringify(applyLock(a, LOCK, {})), JSON.stringify(a), 'idempotent');
const V1 = JSON.parse(JSON.stringify(V0)); V1.items[2].all.avgR = -0.01;
assert.deepEqual(applyLock(V1, LOCK, {}).allow.stock, ['mo'], 'ea turned to a loss: stopped');
const bad = Array.from({ length: 40 }, (_, i) => ({ pb: 'mo', R: i % 5 ? -1 : 0.5, pnl: -1 }));
assert.deepEqual(applyLock(V0, LOCK, liveStats(bad)).allow.stock, ['ea'], 'mo loses for real: stopped');
// 3. a pinned price is not bought: 300 days of a riser that a bid then holds at one level, among ordinary risers
{
  const T = 420, rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(7), dates = [], d = new Date('2024-01-02T12:00:00Z');
  while (dates.length < T) { const w = d.getUTCDay(); if (w && w < 6) dates.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  const mk = (drift, pin) => { let p = 50; const c = []; for (let t = 0; t < T; t++) { p *= pin && t > 330 ? 1 + (rnd() - 0.5) * 0.001 : 1 + drift + (rnd() - 0.5) * 0.03; c.push(+p.toFixed(3)); } return c; };
  const syms = [{ s: 'PIN', n: 'Pinned target', sec: 'A', c: mk(0.004, true), e: '1'.repeat(T) }];
  for (let i = 0; i < 40; i++) syms.push({ s: 'S' + i, n: 'Stock number ' + i, sec: 'B' + (i % 11), c: mk(0.0002 + i * 0.00003), e: '1'.repeat(T) });
  const D = E.prepare({ dates, spx: mk(0.0005), syms }, { days: [] }, {}, {});
  for (const m of ['mo', 'hi', 'rt', 'pb']) {
    const r = E.simulate(D, { from: 360, to: T - 1, capital: 1e6, params: E.DEFAULTS, adaptive: false, log: false, allow: [m], brakes: 'emergency', force: { lev: 1, regimeLevel: 0 } });
    assert.ok(!r.trades.concat(r.open).some((x) => x.sym === 'PIN'), m + ' bought a pinned price');
  }
  // 4. a brake day (every method at 0) opens nothing in the stock book, whichever method is on
  const zero = Object.fromEntries(E.METHODS.map((k) => [k, 0]));
  const o = { from: 360, to: T - 1, capital: 1e6, params: E.DEFAULTS, adaptive: false, log: false, allow: ['mo', 'ea', 'hi', 'rv', 'lt', 'rt', 'pb'], brakes: 'emergency', force: { lev: 1, regimeLevel: 0 } };
  assert.ok(E.simulate(D, o).open.length + E.simulate(D, o).trades.length > 0);
  const z = E.simulate(D, Object.assign({}, o, { tilt: () => zero })); assert.equal(z.open.length + z.trades.length, 0, 'brake day still bought');
}
// 5. the curve's legs and the basis leg do not use up the trend places
{
  const day = '2026-12-21', hist = {}, fut = {}, ds = []; const d = new Date('2026-01-02T12:00:00Z');
  while (d <= new Date(day + 'T13:00:00Z')) { const w = d.getUTCDay(); if (w && w < 6) ds.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  for (const f of Dv.FUT) { const lvl = { MES: 7000, MNQ: 25000, MYM: 48000, M2K: 2600, MCL: 80, MGC: 3600, SIL: 42, MHG: 5.4, MBT: 45000, MET: 1500 }[f.key] || 105; hist[f.cnbc + '.1'] = Object.fromEntries(ds.map((x, i) => [x, lvl * (1 - 0.0012 * i + (i % 2 ? 0.004 : 0))])); const px = hist[f.cnbc + '.1'][day]; fut[f.key] = { c1: { contract: 'C', px, settle: px, settleDate: day, exp: '2099-12-31' } }; }
  const st = Dv.init(Date.now(), day); Dv.fund(st, 1000000, Date.now(), 'x', 'test');
  const leg = (k, qty, tag) => { const px = fut[k].c1.px, f = Dv.FUT_BY[k]; st.fut[k] = Object.assign({ key: k, name: f.name, g: f.g, mult: f.mult, qty, contract: 'C', exp: '2099-12-31', entry: px, mark: px, px, best: px, date: day, t: 0, why: '', real: 0, feesPaid: 0 }, tag); };
  leg('ZT', -5, { curve: true }); leg('ZN', 3, { curve: true }); leg('MBT', -5, { basis: true }); st.curve = { side: -1, s0: 0.2, d0: day, risk: 1 };
  Dv.nightly(st, { date: day, now: Date.now(), account: 1000000, rp: 4, hist, fut, chain: null, allow: ['cta', 'curve', 'basis'], cio: { fut: { budget: 0.06, tilt: {} }, els: { on: false } } });
  const n = Object.values(st.fut).filter((p) => !p.curve && !p.basis).length;
  assert.equal(n, Dv.CFG.cta.maxPos, `trend positions ${n}`);
}
console.log('ok: session watch, lock, pinned prices, brake day, trend places');
