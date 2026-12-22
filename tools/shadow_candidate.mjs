// Shadow account for the backtest candidate (owner 2026-12-22: "초안 PR 올려" after the long backtest of the locked
// momentum + earnings methods). It trades those two methods with the candidate's settings on the live closing prices
// from START, beside the locked rules re-run the same way, and writes data/shadow_candidate.json. It never touches the
// book, strategy.json or the account: nothing here places or changes a live fill.
//
// The candidate (2010-03 → 2026-12 on the long record, seven monthly rebalance days, median): 12-1 → 6-1 month
// momentum, trailing stop 8 × the daily swing, 3% risk a trade, up to 20 positions, 25% open risk, 6 a sector, no
// market filter. CAGR 14.8% (11.5~16.3%) against 11.6% for the S&P 500 and 8.9% for the locked rules (prices without
// dividends for all), worst drawdown 31% against 37%; behind the S&P 500 in 2015-2019, and 12.4% with costs doubled.
// Some stocks that left the market are missing from the record, so the backtest leans towards survivors (확인필요).
//
// The candidate's sizing lives in engine.FIXED, so this script runs in its own process and changes FIXED for itself.
// Run by .github/workflows/trade.yml after tools/run.mjs; by hand in a copy: node tools/shadow_candidate.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const E = require(ROOT + 'engine.js'), Bonds = require(ROOT + 'bonds.js');
const Verify = await import('./verify.mjs'), { mvolOf } = await import('./mvol.mjs');
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(ROOT + f, 'utf8')); } catch { return d; } };

export const START = '2026-12-22';   // the first trading day the shadow trades
export const MIN_DAYS = 60;          // RESEARCH.md: a new method needs 60+ trading days in a shadow before review
export const CAND = {
  name: '백테스트 후보(6개월 모멘텀·넓은 추적손절·위험 3%)',
  allow: ['mo', 'ea'], params: { trailK: 8, holdK: 1, maxPosW: 0.15 }, force: { lev: 1, regimeLevel: 0 },
  fixed: { riskPct: 0.03, maxPositions: 20, heatMax: 0.25, sectorMax: 6 }, mom: { top: 10, look: 126 },
};
export const CUR = { name: '지금 확정 규칙: 이격 분해(같은 조건으로 다시 계산)', allow: ['dv'], params: {}, force: { lev: 1, regimeLevel: 0 }, fixed: {}, mom: {} };

const seed = readJSON('data/seed.json'), live = readJSON('data/live.json', { days: [] }), settings = readJSON('data/settings.json', {});
const bondsHist = readJSON('data/bonds_hist.json', null), MS = (readJSON('data/macro_hist.json', null) || {}).s || {};
const L = Object.assign({}, live, { days: (live.days || []).filter((d) => d.final !== false) });
const D = E.prepare(seed, L, {}, { instruments: bondsHist ? (dates) => Bonds.build(bondsHist, L.days, dates) : null, rp: Verify.rpOf(MS), earn: Verify.earnData(), mvol: mvolOf(readJSON('data/mvol.json', null)) });
const lastFinal = (L.days.slice(-1)[0] || {}).date || null;
const from = D.dates.findIndex((d) => d >= START), to = lastFinal ? D.dates.lastIndexOf(lastFinal) : -1;
const capital = settings.capital || 1000000;
const F0 = JSON.parse(JSON.stringify(E.FIXED));
const r4 = (v) => Math.round(v * 1e4) / 1e4;

function run(c) {
  Object.assign(E.FIXED, JSON.parse(JSON.stringify(F0)), c.fixed);
  Object.assign(E.FIXED.mom, c.mom);
  delete D._mo; delete D._fac;   // momentum scores are cached on D with the look-back they were made with
  const r = E.simulate(D, { from, to, capital, params: Object.assign({}, E.DEFAULTS, c.params), adaptive: false, log: false, force: c.force, hedgeFlex: 0, chart: 0, chartExit: 0, asym: 1, mom: 1, allow: c.allow, brakes: 'emergency' });
  const eq = r.equity.map((e) => e.eq);
  let pk = -Infinity, mdd = 0; for (const v of eq) { pk = Math.max(pk, v); mdd = Math.max(mdd, 1 - v / pk); }
  const closed = r.trades.filter((t) => Number.isFinite(t.pnl));
  return {
    name: c.name, ret: r4(eq[eq.length - 1] / capital - 1), mdd: r4(mdd), trades: closed.length, wins: closed.filter((t) => t.pnl > 0).length,
    open: (r.open || []).length,
    eq: r.equity.map((e) => [e.date, Math.round(e.eq)]),
    bench: r.equity.map((e) => [e.date, Math.round(e.bench)]),
  };
}

let out;
if (from < 0 || to < from) {
  out = { v: 1, built: new Date().toISOString(), start: START, status: 'waiting', why: `${START} 이후 마감된 거래일이 아직 없습니다.` };
} else {
  const cand = run(CAND), cur = run(CUR), b = cand.bench;
  const spx = { name: 'S&P 500(배당 제외)', ret: r4(b[b.length - 1][1] / capital - 1) };
  const days = to - from + 1;
  out = {
    v: 1, built: new Date().toISOString(), start: D.dates[from], last: D.dates[to], days, minDays: MIN_DAYS,
    status: days >= MIN_DAYS ? 'review' : 'running',
    cfg: { allow: CAND.allow, params: CAND.params, force: CAND.force, fixed: CAND.fixed, mom: CAND.mom },
    rows: [{ k: 'cand', ...cand, bench: undefined }, { k: 'cur', ...cur, bench: undefined }, { k: 'spx', ...spx }],
    note: '그림자 계좌입니다. 실제 장부·확정 규칙·계좌에는 아무 영향이 없고, 60거래일 뒤 분기 검토 때 사용자 확인을 받아 바꿀지 정합니다.',
  };
}
Object.assign(E.FIXED, F0);
fs.writeFileSync(ROOT + 'data/shadow_candidate.json', JSON.stringify(out) + '\n');
console.log('shadow', out.status, out.days || 0, (out.rows || []).map((r) => `${r.k} ${(r.ret * 100).toFixed(2)}%`).join(' | '));
