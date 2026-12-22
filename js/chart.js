// 자동매매 연습장 — the chart screen, the app's first screen: candles with a BUY or SELL label on every fill, the
// position under it, and the list of everything held, sold or compared. The chart itself is Lightweight Charts
// (js/lwc.js, Apache-2.0); this file gives it our prices, our fills and the labels.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
const IVS = [['5m', '5분'], ['30m', '30분'], ['1h', '1시간'], ['D', '일'], ['W', '주']];
const MAS = [[20, '--ma1'], [50, '--ma2'], [200, '--ma3']];
let cIv = IVS.some((x) => x[0] === lsGet('pt.iv')) ? lsGet('pt.iv') : 'D';
const cOn = { ma: lsGet('pt.ma', '1') === '1', vol: lsGet('pt.vol', '1') === '1', sig: lsGet('pt.sig', '1') === '1', rsi: lsGet('pt.rsi', '0') === '1' };
let cType = lsGet('pt.ctype') === 'line' ? 'line' : 'candle';
let cTab = 'syms', cPick = null, cFocus = null, cId = null;
const cBars = {};                        // 'id|interval' → {at, bars, err}
const wide = () => window.matchMedia('(min-width: 1024px)').matches;
const pxText = (x, v) => (v == null || !Number.isFinite(v) ? '—' : x.unit === '$' ? usd(v, x.dp) : x.unit === '%' ? fmt(v, x.dp) + '%' : fmt(v, x.dp));

// ── what can be charted: everything held, every stock and future the account has sold, and two indexes to compare with
const INDEXES = [['.SPX', 'S&P 500'], ['.NDX', '나스닥 100']];
const resetMs = () => { const r = S && S.alloc && S.alloc.reset; return r && r.at ? Date.parse(r.at) : 0; };
const SHORT_PB = new Set(['sb', 'cs']);  // methods that open by selling
function symList() {
  if (!S || !S.account) return [];
  const t = totalNow(), acct = { id: 'port', acct: true, title: '내 계좌', sub: '전체 매매', name: '모든 매매를 계좌 금액 위에', px: t, liveAt: Date.now(), unit: '$', dp: 0, src: { k: 'acct' }, entry: acctBase(cIv), entryL: cIv === '5m' ? '전일' : '시작', pnl: t - S.capital, plr: t / S.capital - 1 };
  const out = assetList().filter((x) => x.src).map((x) => Object.assign(x, { held: true })), have = new Set(out.map((x) => x.id)), last = new Map();
  for (const o of S.orders || []) {
    if (o.pb === 'hedge' || o.pb === 'bd' || have.has('s:' + o.sym)) continue;
    const c = last.get(o.sym); if (!c || o.date + (o.time || '') > c.date + (c.time || '')) last.set(o.sym, o);
  }
  for (const [sym, o] of last) {
    const q = LQ[cnSym(sym)];
    out.push({ id: 's:' + sym, grp: '매도 완료', closed: true, title: sym, sub: o.name, name: o.name, px: q ? q.px : null, liveAt: q ? q.t : null, unit: '$', dp: 2, src: { k: 'cnbc', sym: cnSym(sym), reg: true }, at: etMs(o.date, o.time || '16:00') });
  }
  const futs = new Map();
  for (const f of (S.deriv && S.deriv.fills) || []) if (f.kind === 'fut' && f.t >= resetMs() && !have.has('f:' + f.key) && FUTQ[f.key] && !futs.has(f.key)) futs.set(f.key, f);
  for (const [k, f] of futs) out.push({ id: 'f:' + k, grp: '매도 완료', closed: true, title: k, sub: f.name, name: f.name, px: null, unit: '', dp: FUTDP[k] != null ? FUTDP[k] : 2, src: { k: 'cnbc', sym: FUTQ[k] + '.1' }, at: f.t });
  for (const [sym, name] of INDEXES) { const q = LQ[sym]; out.push({ id: 'i:' + sym, grp: '지수', index: true, title: name, sub: '비교용 지수', name, px: q ? q.px : null, liveAt: q ? q.t : null, unit: '', dp: 2, src: { k: 'cnbc', sym, reg: true } }); }
  return [acct].concat(out);
}
// a holding's short name for the chart: the ticker where there is one
const symCode = (x) => (x.id.startsWith('f:') || x.id.startsWith('c:') ? x.id.slice(2) : x.title);
const symFull = (x) => { const n = String(x.name || x.sub || ''); return n.startsWith(x.title + ' · ') ? n.slice(x.title.length + 3) : n; };
const hashSym = () => { const h = (location.hash || '').slice(1); if (!/^[at]\//.test(h)) return null; const [id, ms] = h.slice(2).split('~'); return { id: decodeURIComponent(id), ms: +ms || null }; };
function curSym(list) {
  const L = list || symList(), h = hashSym(), id = h ? h.id : cId || lsGet('pt.sym');
  return L.find((x) => x.id === id) || L.filter((x) => x.held && x.grp === '주식').sort((a, b) => (b.val || 0) - (a.val || 0))[0] || L[0] || null;
}
const chartHref = (id, ms) => `#a/${encodeURIComponent(id)}${ms ? '~' + ms : ''}`;

// ── the fills of one symbol, oldest first: {ms, side, px, qty, pnl, ret, why, how, out}
function marksOf(x) {
  if (x.acct) return allMarks();
  const k = x.id.slice(0, 2), key = x.id.slice(2), out = [];
  if (k === 's:' || k === 'b:' || k === 'h:') {
    for (const o of S.orders || []) {
      if (k === 'h:' ? o.pb !== 'hedge' : o.sym !== key || o.pb === 'hedge') continue;
      const short = SHORT_PB.has(o.pb), side = short ? (o.side === 'buy' ? 'sell' : 'buy') : o.side;
      out.push({ ms: etMs(o.date, o.time || '16:00'), side, px: k === 'h:' ? o.spx : o.price, qty: o.qty, unit: '주', pnl: o.side === 'sell' ? o.pnl : null, ret: o.side === 'sell' ? o.pct : null, R: o.R, why: o.side === 'sell' ? o.reason : o.why, how: PB_LONG[o.pb] || '', out: o.side === 'sell', pair: o.id, amount: o.amount });
    }
  } else if (k === 'f:') {
    for (const f of (S.deriv && S.deriv.fills) || []) if (f.kind === 'fut' && f.key === key && f.t >= resetMs() && (f.side === 'buy' || f.side === 'sell')) out.push({ ms: f.t, side: f.side, px: f.px, qty: Math.abs(f.qty), unit: '계약', pnl: f.pnl != null ? f.pnl : null, why: f.why, how: '선물', out: f.pnl != null });
  } else if (k === 'c:' || k === 'p:' || k === 't:') {
    const c = k === 'p:' ? key.split(':')[0] : key;
    for (const f of (funded() && CV.fills) || []) { const sd = coinSide(f.side); if (f.c === c && f.t >= resetMs() && sd) out.push({ ms: f.t, side: sd, px: f.px, qty: f.qty, unit: '개', pnl: f.pnl != null ? f.pnl : null, why: f.why, how: SNAME[f.s] || '비트코인 현·선물 차익', out: f.pnl != null }); }
  }
  return out.sort((a, b) => a.ms - b.ms);
}
const sideName = (s) => (s === 'buy' ? 'BUY' : 'SELL');
const sideKo = (s) => (s === 'buy' ? '매수' : '매도');
const sideChip = (s, hollow) => `<span class="sg ${s}${hollow ? ' hollow' : ''}" aria-label="${sideKo(s)}">${sideName(s)}</span>`;

// ── prices. Times are New York clock time written as if it were UTC, which is how the chart prints them
const NYF = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const nySec = (ms) => { const q = {}; for (const p of NYF.formatToParts(ms)) q[p.type] = +p.value; return Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute) / 1000; };
const stSec = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10) || 0, +s.slice(10, 12) || 0) / 1000;
const dayOf = (t) => Math.floor(t / 86400) * 86400;
const weekSec = (t) => { const d = dayOf(t); return d - ((new Date(d * 1000).getUTCDay() + 6) % 7) * 86400; };
const tidy = (bars) => { const m = new Map(); for (const b of bars) if (b.close > 0 && Number.isFinite(b.time)) m.set(b.time, b); return [...m.values()].sort((a, b) => a.time - b.time); };
const joinBars = (time, g) => ({ time, open: g[0].open, high: Math.max(...g.map((q) => q.high)), low: Math.min(...g.map((q) => q.low)), close: g[g.length - 1].close, volume: g.reduce((a, q) => a + (q.volume || 0), 0) });
function weekly(bars) { const m = new Map(); for (const b of bars) { const w = weekSec(b.time); if (!m.has(w)) m.set(w, []); m.get(w).push(b); } return [...m].map(([w, g]) => joinBars(w, g)); }
async function cnBars(sym, iv, reg) {
  const now = Date.now(), K = { '5m': ['5M', 9], '30m': ['30M', 45], '1h': ['1H', 150], D: ['1D', 1500], W: ['1D', 1500] }[iv], day = K[0] === '1D';
  const get = async (k, d) => {
    const j = await getJ(CNB(sym, k, etStamp(now - d * 864e5).slice(0, 8) + '000000', etStamp(now).slice(0, 8) + '235959'));
    return ((j && j.barData && j.barData.priceBars) || []).map((r) => { const s = String(r.tradeTime), c = numOf(r.close), o = numOf(r.open), h = numOf(r.high), l = numOf(r.low); return { time: stSec(s), hm: s.slice(8, 12), open: o > 0 ? o : c, high: h > 0 ? h : c, low: l > 0 ? l : c, close: c, volume: +r.volume || 0 }; });
  };
  const inSession = (from) => (q) => !reg || (q.hm >= from && q.hm < '1600');
  const [a, m] = await Promise.all([get(K[0], K[1]), day ? get('5M', 1).catch(() => []) : []]);
  let bars = tidy(day ? a : a.filter(inSession(iv === '1h' ? '0900' : '0930')));
  // the daily series gets a day's bar only after the night: until then today's is made from the five-minute bars
  if (day && m.length) {
    const g0 = tidy(m.filter(inSession('0930'))), d = g0.length ? dayOf(g0[g0.length - 1].time) : 0, g = g0.filter((q) => dayOf(q.time) === d);
    if (g.length && !(bars.length && bars[bars.length - 1].time >= d)) bars.push(joinBars(d, g));
  }
  return iv === 'W' ? weekly(bars) : bars;
}
async function krBars(pair, tok, iv) {
  const n = { '5m': 5, '30m': 30, '1h': 60, D: 1440, W: 1440 }[iv];
  const j = await getJ(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${n}${tok ? '&asset_class=tokenized_asset' : ''}`);
  const k = Object.keys((j && j.result) || {}).find((x) => x !== 'last');
  const bars = tidy((k ? j.result[k] : []).map((r) => ({ time: n === 1440 ? r[0] : nySec(r[0] * 1000), open: numOf(r[1]), high: numOf(r[2]), low: numOf(r[3]), close: numOf(r[4]), volume: numOf(r[6]) || 0 })));
  return iv === 'W' ? weekly(bars) : bars;
}
const flat = (rows) => tidy(rows.map(([t, v]) => ({ time: t, open: v, high: v, low: v, close: v, volume: 0 })));
async function fetchBars(x, iv) {
  const s = x.src;
  if (s.k === 'cnbc') return s.sym ? cnBars(s.sym, iv, s.reg) : [];
  if (s.k === 'kraken') return krBars(s.pair, s.tok, iv);
  if (s.k === 'hist') { const b = flat((s.d || []).map(([d, v]) => [stSec(d.replace(/-/g, '')), v])); return iv === 'W' ? weekly(b) : b; }
  if (s.k === 'els') { const [a, b] = await Promise.all([cnBars('.SPX', iv, true), cnBars('.NDX', iv, true)]), m = new Map(b.map((q) => [q.time, q.close])); return flat(a.filter((q) => m.has(q.time)).map((q) => [q.time, Math.min(q.close / s.s0[0], m.get(q.time) / s.s0[1]) * 100])); }
  return [];
}
const lineOnly = (x) => x.src.k === 'hist' || x.src.k === 'els' || !!x.acct;
const ivsOf = (x) => (x.acct ? ['5m', 'D'] : x.src.k === 'hist' ? ['D', 'W'] : IVS.map((v) => v[0]));

// ── the BUY and SELL labels, drawn over the candles: BUY under the bar, SELL above it, each with a dot at the price it
// filled at; a finished trade has a dashed line from its entry to its exit. Labels that would overlap step outward
class SigLayer {
  constructor() { this.marks = []; this.links = []; this.zone = null; this.lanes = null; this.sel = null; this.box = []; const view = { zOrder: () => 'top', renderer: () => ({ draw: (t) => this.draw(t) }) }; this.views = [view]; }
  attached(p) { this.chart = p.chart; this.series = p.series; this.ask = p.requestUpdate; }
  detached() { this.chart = this.series = this.ask = null; }
  updateAllViews() { /* drawn from the scales each time */ }
  paneViews() { return this.views; }
  set(marks, links, col) { this.marks = marks; this.links = links; this.col = col; if (this.ask) this.ask(); }
  pick(key) { this.sel = key; if (this.ask) this.ask(); }
  hit(x, y) { return (this.box.find((b) => x >= b.x - 5 && x <= b.x + b.w + 5 && y >= b.y - 5 && y <= b.y + b.h + 5) || {}).m || null; }
  draw(target) {
    this.box = [];
    if (!this.chart || (!this.marks.length && !this.zone)) return;
    target.useMediaCoordinateSpace(({ context: g, mediaSize: sz }) => {
      const ts = this.chart.timeScale(), X = (t) => ts.timeToCoordinate(t), Y = (v) => this.series.priceToCoordinate(v), C = this.col;
      g.save();
      if (this.zone) {                     // the open position: from its entry to now, tinted by its result
        const z = this.zone, x0 = X(z.t), y0 = Y(z.p), y1 = Y(z.px);
        if (x0 != null && y0 != null && y1 != null) { g.fillStyle = alpha(z.win ? C.up : C.down, 0.13); g.fillRect(x0, Math.min(y0, y1), sz.width - x0, Math.abs(y1 - y0)); }
      }
      g.lineWidth = 1.25; g.setLineDash([4, 3]);
      for (const l of this.links) {
        const x0 = X(l.t0), x1 = X(l.t1), y0 = Y(l.p0), y1 = Y(l.p1);
        if (x0 == null || x1 == null || y0 == null || y1 == null || x1 < 0 || x0 > sz.width) continue;
        g.strokeStyle = l.win ? C.up : C.down; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      }
      g.setLineDash([]);
      const seen = this.marks.map((m) => ({ m, x: X(m.time) })).filter((q) => q.x != null && q.x > -40 && q.x < sz.width + 40), roomy = seen.length <= 14, put = [], ln = this.lanes;
      // on the account's line the buys share a row at the bottom and the sells one at the top; when they stand close, only how many
      const tight = ln && ['buy', 'sell'].some((sd) => { const q = seen.filter((v) => v.m.side === sd).map((v) => v.x); return q.some((v, i) => i && v - q[i - 1] < 58); });
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const { m, x } of seen) {
        const buy = m.side === 'buy', edge = Y(buy ? m.low : m.high), at = Y(m.px), fill = buy ? C.buy : C.sell, sel = this.sel === m.key;
        if (edge == null) continue;
        const t1 = tight ? String(m.n) : sideName(m.side) + (m.n > 1 ? ' ×' + m.n : ''), t2 = roomy && m.tail ? m.tail : '';
        g.font = `700 12px ${C.font}`; const w1 = g.measureText(t1).width; g.font = `600 11px ${C.font}`; const w2 = t2 ? g.measureText(t2).width : 0;
        const w = Math.ceil(Math.max(w1, w2)) + (tight ? 9 : 14), h = t2 ? 34 : 21, tip = 6, bx = Math.max(2, Math.min(sz.width - w - 2, x - w / 2));
        const home = ln ? (buy ? sz.height - h - 34 : ln.top) : buy ? edge + 5 + tip : edge - 5 - tip - h, dir = ln ? (buy ? -1 : 1) : buy ? 1 : -1;
        let y = home;
        for (let again = true, k = 0; again && k < 12; k++) { again = false; for (const b of put) if (bx < b.x + b.w + 3 && bx + w + 3 > b.x && y < b.y + b.h + 3 && y + h + 3 > b.y) { y = dir > 0 ? b.y + b.h + 4 : b.y - h - 4; again = true; } }
        const y2 = Math.max(2, Math.min(sz.height - h - 2, y));
        put.push({ x: bx, y: y2, w, h, m });
        g.fillStyle = fill; g.strokeStyle = fill; g.lineWidth = 1;
        if (ln || Math.abs(y2 - home) > 2) { g.globalAlpha = 0.55; g.beginPath(); g.moveTo(x, buy ? edge + 5 : edge - 5); g.lineTo(x, buy ? y2 : y2 + h); g.stroke(); g.globalAlpha = 1; }
        const px = Math.max(bx + 8, Math.min(bx + w - 8, x));
        g.beginPath(); if (buy) { g.moveTo(px, y2 - tip); g.lineTo(px + tip, y2 + 1); g.lineTo(px - tip, y2 + 1); } else { g.moveTo(px, y2 + h + tip); g.lineTo(px + tip, y2 + h - 1); g.lineTo(px - tip, y2 + h - 1); } g.closePath(); g.fill();
        g.beginPath(); g.roundRect(bx, y2, w, h, 4); g.fill();
        if (sel) { g.lineWidth = 2; g.strokeStyle = C.ink; g.stroke(); }
        g.fillStyle = '#fff'; g.font = `700 12px ${C.font}`; g.fillText(t1, bx + w / 2, y2 + (t2 ? 11 : h / 2 + 0.5));
        if (t2) { g.font = `600 11px ${C.font}`; g.fillText(t2, bx + w / 2, y2 + 25); }
        if (at != null) { g.beginPath(); g.arc(x, at, sel ? 5 : 3.5, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 1.5; g.strokeStyle = C.bg; g.stroke(); }
      }
      g.restore();
      this.box = put;
    });
  }
}

// ── the chart
let LC = null;
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const alpha = (hex, a) => { const m = /^#(..)(..)(..)$/.exec(hex); return m ? `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${a})` : hex; };
const pad2 = (n) => String(n).padStart(2, '0');
const barLabel = (t, day) => { const d = new Date(t * 1000), md = `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${WD[d.getUTCDay()]})`; return day ? `${String(d.getUTCFullYear()).slice(2)}년 ${md}` : `${md} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`; };
const isDay = () => cIv === 'D' || cIv === 'W';
const chartLook = (o) => Object.assign({
  autoSize: true,
  layout: { background: { type: 'solid', color: cssVar('--bg') }, textColor: cssVar('--sub'), fontSize: 13, fontFamily: getComputedStyle(document.body).fontFamily, panes: { separatorColor: cssVar('--line') } },
  grid: { vertLines: { color: cssVar('--grid') }, horzLines: { color: cssVar('--grid') } },
  crosshair: { mode: 0, vertLine: { color: cssVar('--muted'), labelBackgroundColor: cssVar('--tag') }, horzLine: { color: cssVar('--muted'), labelBackgroundColor: cssVar('--tag') } },
  rightPriceScale: { borderColor: cssVar('--line'), scaleMargins: { top: 0.16, bottom: 0.24 } },
  timeScale: { borderColor: cssVar('--line'), rightOffset: wide() ? 10 : 5, minBarSpacing: 1.5, secondsVisible: false, tickMarkFormatter: (t, k) => { const d = new Date(t * 1000); return k === 0 ? String(d.getUTCFullYear()) : k === 1 ? `${d.getUTCMonth() + 1}월` : k === 2 ? `${d.getUTCMonth() + 1}/${d.getUTCDate()}` : `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`; } },
  handleScroll: { vertTouchDrag: false }, kineticScroll: { touch: true, mouse: false },
}, o || {});
// the account's line: green over where it started, red under it
const baseLook = (c) => ({ topLineColor: c.up, bottomLineColor: c.down, topFillColor1: alpha(c.up, 0.26), topFillColor2: alpha(c.up, 0.02), bottomFillColor1: alpha(c.down, 0.02), bottomFillColor2: alpha(c.down, 0.26), lineWidth: 2 });
// every series on the price scale prints with the shown symbol's own decimals: the scale takes its format from the first
const PXF = { type: 'custom', formatter: (v) => fmt(v, LC && LC.x ? LC.x.dp : 2), minMove: 0.0001 };
function mkChart() {
  if (LC) { LC.chart.remove(); LC = null; }
  const el = $('cBox'), L = window.LightweightCharts;
  if (!el || !L) return;
  const c = { bg: cssVar('--bg'), ink: cssVar('--ink'), up: cssVar('--up'), down: cssVar('--down'), line: cssVar('--line'), mute: cssVar('--muted'), buy: cssVar('--buy'), sell: cssVar('--sell'), font: getComputedStyle(document.body).fontFamily };
  const chart = L.createChart(el, chartLook({ localization: { locale: 'ko-KR', timeFormatter: (t) => barLabel(t, isDay()) } }));
  const quiet = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
  const vol = chart.addSeries(L.HistogramSeries, Object.assign({ priceScaleId: 'vol', priceFormat: { type: 'volume' } }, quiet));
  chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.86, bottom: 0 }, visible: false });
  const ma = MAS.map(([, v]) => chart.addSeries(L.LineSeries, Object.assign({ color: cssVar(v), priceFormat: PXF, lineWidth: 1.5, autoscaleInfoProvider: () => null }, quiet)));
  LC = { chart, vol, ma, main: null, kind: null, sig: new SigLayer(), rsi: null, lines: [], bars: [], x: null, key: null, c };
  chart.subscribeCrosshairMove((p) => { if (LC) LC.at = p && p.time != null && p.point ? p.time : null; legend(LC && LC.at); });
  chart.subscribeClick((p) => {
    if (!p || !p.point || !LC) return;
    const m = LC.sig.hit(p.point.x, p.point.y) || (cOn.sig ? LC.sig.marks.find((q) => q.time === p.time) : null);
    pickTrade(m ? m.key : null);
  });
}
function mainSeries(kind) {
  const L = window.LightweightCharts, c = LC.c;
  if (LC.main && LC.kind === kind) return;
  if (LC.main) LC.chart.removeSeries(LC.main);
  LC.lines = []; LC.kind = kind;
  const near = (orig) => {               // the average price and the stop stay in view when they are near the prices
    const r = orig(); if (!r || !r.priceRange || !LC || !LC.refs) return r;
    let { minValue: lo, maxValue: hi } = r.priceRange; const span = hi - lo || hi * 0.01;
    for (const v of LC.refs) if (v > lo - span * 0.5 && v < hi + span * 0.5) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return Object.assign({}, r, { priceRange: { minValue: lo, maxValue: hi } });
  };
  const priceFormat = PXF;
  LC.main = kind === 'base' ? LC.chart.addSeries(L.BaselineSeries, Object.assign(baseLook(c), { priceFormat, autoscaleInfoProvider: near }))
    : kind === 'line' ? LC.chart.addSeries(L.AreaSeries, { priceFormat, lineColor: cssVar('--accent'), lineWidth: 2, topColor: alpha(cssVar('--accent'), 0.22), bottomColor: alpha(cssVar('--accent'), 0), autoscaleInfoProvider: near })
    : LC.chart.addSeries(L.CandlestickSeries, { priceFormat, upColor: c.up, downColor: c.down, borderVisible: false, wickUpColor: c.up, wickDownColor: c.down, autoscaleInfoProvider: near });
  LC.main.attachPrimitive(LC.sig);
}
const smaOf = (bars, n) => { const out = []; let s = 0; for (let i = 0; i < bars.length; i++) { s += bars[i].close; if (i >= n) s -= bars[i - n].close; if (i >= n - 1) out.push({ time: bars[i].time, value: s / n }); } return out; };
// the bar a fill belongs to: the last one that had started by then
function barAt(bars, ms) {
  const t = cIv === 'W' ? weekSec(nySec(ms)) : cIv === 'D' ? dayOf(nySec(ms)) : nySec(ms);
  if (!bars.length || t < bars[0].time - (isDay() ? 0 : 86400)) return -1;
  let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].time <= t) lo = m; else hi = m - 1; }
  return lo;
}
// RSI(14) in its own pane under the prices
function rsiOf(bars, n) {
  const out = []; let g = 0, l = 0;
  for (let i = 1; i < bars.length; i++) {
    const d = bars[i].close - bars[i - 1].close, u = Math.max(d, 0), w = Math.max(-d, 0);
    if (i <= n) { g += u / n; l += w / n; } else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + w) / n; }
    if (i >= n) out.push({ time: bars[i].time, value: l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l) });
  }
  return out;
}
function layRsi(x) {
  const on = cOn.rsi && !x.acct && LC.bars.length > 16, L = window.LightweightCharts;
  document.querySelector('#v-chart .cwrap').classList.toggle('rsi', on);
  if (!on) { if (LC.rsi) { LC.chart.removeSeries(LC.rsi); LC.rsi = null; LC.rsiKey = null; } return; }
  if (!LC.rsi) {
    LC.rsi = LC.chart.addSeries(L.LineSeries, { color: cssVar('--ma3'), lineWidth: 1.5, priceLineVisible: false, crosshairMarkerVisible: false, priceFormat: { type: 'custom', formatter: (v) => fmt(v, 0), minMove: 1 }, title: '', autoscaleInfoProvider: () => ({ priceRange: { minValue: 10, maxValue: 90 } }) }, 1);
    for (const v of [70, 30]) LC.rsi.createPriceLine({ price: v, color: cssVar('--muted'), lineStyle: 2, lineWidth: 1, axisLabelVisible: false, title: '' });
    const p = LC.chart.panes(); if (p[1]) { p[0].setStretchFactor(3); p[1].setStretchFactor(1); }
  }
  if (LC.rsiKey !== LC.key) { LC.rsi.setData(rsiOf(LC.bars, 14)); LC.rsiKey = LC.key; }
}
const tkey = (m) => `${m.ms}|${m.side}|${m.px}`;
function layMarks(x) {
  LC.sig.lanes = x.acct ? { top: 48 } : null; LC.sig.zone = null;
  if (x.acct) { LC.sig.set(cOn.sig ? acctMarks(LC.bars, barAt) : [], [], LC.c); return; }
  const all = marksOf(x), bars = LC.bars, by = new Map(), links = [], ins = new Map();
  for (const m of all) {
    const i = barAt(bars, m.ms); if (i < 0) continue;
    const b = bars[i], k = b.time + m.side, g = by.get(k);
    if (g) { g.n++; g.items.push(m); g.pnl = (g.pnl || 0) + (m.pnl || 0); if (m.pnl != null) g.tail = sgnUsd(g.pnl, 0); }
    else by.set(k, { time: b.time, low: b.low, high: b.high, side: m.side, px: m.px, n: 1, items: [m], pnl: m.pnl, key: tkey(m), tail: m.pnl != null ? (m.ret != null ? pct(m.ret, 1) : sgnUsd(m.pnl, 0)) : '' });
    if (!m.out) ins.set(m.pair != null ? m.pair : 'x', { t: b.time, p: m.px });
    else { const a = ins.get(m.pair != null ? m.pair : 'x'); if (a) links.push({ t0: a.t, p0: a.p, t1: b.time, p1: m.px, win: m.pnl > 0 }); }
  }
  const inn = all.filter((m) => !m.out).pop(), i0 = cOn.sig && x.held && x.entry > 0 && inn ? barAt(LC.bars, inn.ms) : -1;
  if (i0 >= 0) LC.sig.zone = { t: bars[i0].time, p: x.entry, get px() { return LC && LC.x && LC.x.px > 0 ? LC.x.px : x.entry; }, get win() { return ((LC && LC.x && LC.x.pnl) || 0) >= 0; } };
  LC.sig.set(cOn.sig ? [...by.values()].sort((a, b) => a.time - b.time) : [], cOn.sig ? links : [], LC.c);
}
function layLines(x) {
  const L = window.LightweightCharts, want = [];
  if ((x.held || x.acct) && x.entry > 0) want.push([x.entry, x.entryL || '평단', cssVar('--ink')]);
  for (const r of (x.held && x.lines) || []) if (r && r.v > 0) want.push([r.v, r.l, /손절|낙인/.test(r.l) ? cssVar('--sell') : cssVar('--muted')]);
  const sig = JSON.stringify(want);
  if (LC.lineSig === sig && LC.lines.length === want.length) return;
  for (const l of LC.lines) LC.main.removePriceLine(l);
  LC.lines = want.map(([price, title, color]) => LC.main.createPriceLine({ price, title, color, lineWidth: 1, lineStyle: L.LineStyle.Dashed, axisLabelVisible: true, axisLabelColor: color === cssVar('--ink') ? cssVar('--tag') : color, axisLabelTextColor: '#fff' }));
  LC.lineSig = sig; LC.refs = want.map((w) => w[0]);
}
function drawBars(x) {
  const c = cBars[x.id + '|' + cIv], el = $('cMsg');
  if (!c) return;
  const key = [x.id, cIv, c.at, cType].join('|'), fresh = !LC || LC.view !== x.id + '|' + cIv;
  el.hidden = c.bars.length > 1;
  if (c.bars.length < 2) { el.textContent = c.err ? '차트를 받지 못했습니다. 잠시 뒤 다시 받습니다.' : '이 봉의 가격 기록이 없습니다.'; }
  if (!LC) { el.hidden = false; el.textContent = '차트를 그리는 파일을 받지 못했습니다. 새로 고침해 주세요.'; return; }
  if (LC.key !== key) {
    const bars = c.bars.map((b) => Object.assign({}, b)), kind = x.acct ? 'base' : lineOnly(x) || cType === 'line' ? 'line' : 'candle';
    LC.x = x; LC.bars = bars; LC.refs = null; LC.lineSig = null;
    mainSeries(kind);
    if (kind === 'base') LC.main.applyOptions({ baseValue: { type: 'price', price: x.entry } });
    LC.main.setData(kind !== 'candle' ? bars.map((b) => ({ time: b.time, value: b.close })) : bars);
    LC.vol.setData(bars.some((b) => b.volume > 0) && !x.index ? bars.map((b) => ({ time: b.time, value: b.volume, color: alpha(b.close >= b.open ? LC.c.up : LC.c.down, 0.38) })) : []);
    LC.ma.forEach((s, i) => s.setData(x.acct ? [] : smaOf(bars, MAS[i][0])));
    LC.chart.timeScale().applyOptions({ timeVisible: !isDay() });
    LC.key = key;
  }
  LC.x = x;
  LC.vol.applyOptions({ visible: cOn.vol }); LC.ma.forEach((s) => s.applyOptions({ visible: cOn.ma }));
  layLines(x); layMarks(x); layRsi(x); liveBar(x);
  if (fresh) { LC.view = x.id + '|' + cIv; homeView(); }
  if (cFocus) { const f = cFocus; cFocus = null; focusTrade(f); }
  if (fresh) LC.at = null;
  legend(LC.at); head(x);   // the bar under the finger or the mouse stays read out while prices tick
}
function homeView() {
  if (LC.x && LC.x.acct) { LC.chart.priceScale('right').applyOptions({ autoScale: true }); LC.chart.timeScale().setVisibleLogicalRange({ from: -0.6, to: LC.bars.length - 0.2 }); return; }
  const n = LC.bars.length, w = $('cBox').clientWidth || 360, show = Math.round((w - 60) / (wide() ? 8 : 6.5));
  LC.chart.priceScale('right').applyOptions({ autoScale: true });
  LC.chart.timeScale().setVisibleLogicalRange({ from: Math.max(-2, n - show), to: n + (wide() ? 9 : 5) });
}
// the price now moves the last candle, while its market trades
function liveBar(x) {
  if (!LC || !LC.main || !LC.bars.length || !(x.px > 0) || !x.liveAt || (x.src.reg && !marketOpen() && cIv !== 'D' && cIv !== 'W')) return;   // after the close only the day's own bar takes the closing price
  const b = LC.bars[LC.bars.length - 1], t = barAt(LC.bars, x.liveAt) === LC.bars.length - 1 && nySec(x.liveAt) >= b.time;
  if (!t || Math.abs(x.px / b.close - 1) > 0.25) return;
  b.close = x.px; b.high = Math.max(b.high, x.px); b.low = Math.min(b.low, x.px);
  LC.main.update(LC.kind !== 'candle' ? { time: b.time, value: b.close } : b);
}
function legend(time) {
  const el = $('cLeg'); if (!el || !LC || !LC.x) return;
  const bars = LC.bars, i = time == null ? bars.length - 1 : bars.findIndex((b) => b.time === time), b = bars[i], x = LC.x;
  if (!b) { el.innerHTML = ''; return; }
  const p = x.acct ? { close: x.entry } : bars[i - 1], ch = p ? b.close / p.close - 1 : 0, k = cls(ch * 100), v = (n) => `<b class="${k}">${esc(fmt(n, x.dp))}</b>`;
  const mas = cOn.ma && !x.acct ? MAS.map(([n, c]) => { if (i < n - 1) return ''; let s = 0; for (let j = i - n + 1; j <= i; j++) s += bars[j].close; return `<span style="color:var(${c})">${n} ${esc(fmt(s / n, x.dp))}</span>`; }).join('') : '';
  el.innerHTML = `<div>${time != null ? `<span>${esc(barLabel(b.time, isDay()))}</span>` : ''}${LC.kind !== 'candle' ? v(b.close) : `<span>시 ${v(b.open)}</span><span>고 ${v(b.high)}</span><span>저 ${v(b.low)}</span><span>종 ${v(b.close)}</span>`}<b class="${k}">${pct(ch)}</b></div>${mas ? `<div>${mas}</div>` : ''}${LC.rsi ? (() => { const q = rsiOf(bars, 14).find((v) => v.time === b.time); return q ? `<div><span style="color:var(--ma3)">RSI ${fmt(q.value, 0)}</span></div>` : ''; })() : ''}`;
}
async function loadBars(x, force) {
  if (x.acct) { const at = [S.built, CV && CV.at].join(), k = 'port|' + cIv; if (!cBars[k] || cBars[k].at !== at) cBars[k] = { at, bars: acctBars(cIv) }; drawBars(x); return; }
  const iv = cIv, key = x.id + '|' + iv, c = cBars[key], age = c ? Date.now() - c.at : Infinity;
  if (c) drawBars(x); else { const m = $('cMsg'); if (m) { m.hidden = false; m.textContent = '차트를 불러오는 중입니다'; } }
  if (loadBars.busy === key || age < (c && c.err ? 15e3 : iv === '5m' ? 60e3 : iv === '30m' || iv === '1h' ? 180e3 : 600e3)) return;
  loadBars.busy = key;
  try { const bars = await fetchBars(x, iv); if (bars.length || !c) cBars[key] = { at: Date.now(), bars }; else c.at = Date.now(); }
  catch (e) { if (!c) cBars[key] = { at: Date.now(), bars: [], err: true }; }
  finally { if (loadBars.busy === key) loadBars.busy = null; }
  const y = curSym();
  if (viewKey() === 'chart' && y && y.id === x.id && cIv === iv) drawBars(y);
}

// ── picking a trade: its label is outlined and its card shows over the position
function pickTrade(key) { cPick = key; if (LC) LC.sig.pick(key); renderPos(curSym()); if ($('cTrades')) $('cTrades').querySelectorAll('[data-t]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === key))); }
function focusTrade(ms) {
  if (!LC) return;
  const m = LC.sig.marks.find((q) => q.items.some((t) => Math.abs(t.ms - ms) < 6e4)), i = barAt(LC.bars, ms);
  if (i < 0) return;
  const r = LC.chart.timeScale().getVisibleLogicalRange(), n = r ? r.to - r.from : 60;
  if (!r || i < r.from + n * 0.08 || i > r.to - n * 0.08) LC.chart.timeScale().setVisibleLogicalRange({ from: i - n * 0.6, to: i + n * 0.4 });
  pickTrade(m ? m.key : null);
}
const qtyText = (m) => (m.qty != null ? `${m.unit === '개' ? fmt(m.qty, 4) : m.qty.toLocaleString()}${m.unit}` : m.amount != null ? usd(m.amount, 0) : '');
const whenText = (ms) => { const d = etDate(ms); return `${md(d)} ${clock(new Date(ms).toISOString())}`; };
function renderPos(x) {
  const el = $('cPos'); if (!el || !x) return;
  const g = cPick && LC ? LC.sig.marks.find((q) => q.key === cPick) : null;
  if (g) {
    el.className = 'cpos card';
    el.innerHTML = g.items.map((m) => `<div class="tc"><div class="tc-h">${sideChip(m.side)}${m.x ? (m.x.nochart ? `<b>${esc(symCode(m.x))}</b>` : `<a href="${chartHref(m.x.id, m.ms)}">${esc(symCode(m.x))}</a>`) : ''}<b>${esc(pxText(m.x || x, m.px))}</b><span>${esc(qtyText(m))}</span>${m.pnl != null ? `<b class="r ${cls(m.pnl)}">${sgnUsd(m.pnl)}${m.ret != null ? ` <small>${pct(m.ret)}</small>` : ''}</b>` : ''}</div><p class="tc-w">${esc(whenText(m.ms))}${m.how ? ' · ' + esc(m.how) : ''}</p>${m.why ? `<p>${esc(m.why)}</p>` : ''}</div>`).join('') + '<button type="button" class="tc-x" aria-label="닫기">닫기</button>';
    el.querySelector('.tc-x').addEventListener('click', () => pickTrade(null));
    return;
  }
  el.className = 'cpos';
  if (x.acct) { el.innerHTML = `<div class="ps"><span class="ps-n"><b>총 손익</b><span>시작 ${usd(S.capital, 0)}</span></span><span class="ps-p"><b class="${cls(x.pnl)}">${sgnUsd(x.pnl)}</b><span class="${cls(x.pnl)}">${pct(x.plr)}</span></span></div>`; return; }
  const kv2 = (k, v, c) => `<div><span>${k}</span><b class="${c || ''}">${v}</b></div>`;
  if (x.held) {
    const short = /공매도|매도/.test(x.tag || ''), stop = (x.lines || []).find((l) => l && /손절/.test(l.l)), gap = stop && x.px > 0 ? stop.v / x.px - 1 : null;
    el.innerHTML = `<div class="ps">${sideChip(short ? 'sell' : 'buy')}<span class="ps-n"><b>${short ? '매도 보유 중' : '보유 중'}</b><span>${esc(String(x.sub || '').split(' · ').slice(-1)[0])}</span></span>${x.pnl != null ? `<span class="ps-p"><b class="${cls(x.pnl)}">${sgnUsd(x.pnl)}</b><span class="${cls(x.pnl)}">${x.plr != null ? pct(x.plr) : ''}</span></span>` : ''}</div>
      <div class="pk">${x.entry > 0 ? kv2(esc(x.entryL || '평단'), esc(pxText(x, x.entry))) : ''}${kv2('현재가', esc(pxText(x, x.px)))}${stop ? kv2('손절', `${esc(pxText(x, stop.v))}${gap != null ? ` <small>${pct(gap, 1)}</small>` : ''}`) : ''}</div>`;
  } else if (x.closed) {
    const T = marksOf(x), last = T[T.length - 1], sum = T.reduce((a, m) => a + (m.pnl || 0), 0);
    el.innerHTML = `<div class="ps">${last ? sideChip(last.side, true) : ''}<span class="ps-n"><b>매매 끝</b><span>${last ? esc(whenText(last.ms)) : ''}</span></span><span class="ps-p"><b class="${cls(sum)}">${sgnUsd(sum)}</b><span>실현 손익</span></span></div>`;
  } else el.innerHTML = '<div class="ps"><span class="ps-n"><b>비교용 지수</b><span>이 지수는 사고팔지 않습니다</span></span></div>';
}

// ── the lists under (or beside) the chart
const dayChg = (x) => { const q = x.src && x.src.k === 'cnbc' ? LQ[x.src.sym] : null; if (q && q.prev > 0 && q.px > 0) return q.px / q.prev - 1;
  const c = x.src && x.src.reg && cBars[x.id + '|D'], b = c && c.bars, n = b ? b.length : 0; return n > 1 ? b[n - 1].close / b[n - 2].close - 1 : null; };   // before its quote comes: the last two closes
function symRow(x, on) {
  const d = dayChg(x), T = x.index || x.acct ? [] : marksOf(x), last = T[T.length - 1], sum = x.closed ? T.reduce((a, m) => a + (m.pnl || 0), 0) : x.pnl;
  const side = x.held ? (/공매도|매도/.test(x.tag || '') ? 'sell' : 'buy') : last ? last.side : null;
  return `<button type="button" class="sy" data-s="${esc(x.id)}" aria-pressed="${on}"><span class="sy-c">${side ? sideChip(side, x.closed) : ''}</span><span class="sy-n"><b>${esc(symCode(x))}</b><span>${esc(x.closed && last ? `${md(etDate(last.ms))} 매매 끝` : symFull(x))}</span></span>
    <span class="sy-p"><b>${esc(pxText(x, x.px))}</b><span>${d != null ? `<i class="${rcls(d)}">${pct(d)}</i>` : ''}${sum != null && !x.index ? `<i class="${cls(sum)}">${sgnUsd(sum, 0)}</i>` : ''}</span></span></button>`;
}
function renderSyms(list, x) {
  const el = $('cSyms'); if (!el) return;
  const G = [['내 계좌', list.filter((q) => q.acct)], ['보유 중', list.filter((q) => q.held).sort((a, b) => (b.val || 0) - (a.val || 0))], ['매매 끝난 종목', list.filter((q) => q.closed).sort((a, b) => b.at - a.at)], ['지수', list.filter((q) => q.index)]];
  const h = G.filter((g) => g[1].length).map(([n, L]) => `<h3>${n} <span>${L.length}</span></h3>${L.map((q) => symRow(q, q.id === x.id)).join('')}`).join('');
  if (el._h !== h) { const top = el.scrollTop; el.innerHTML = h; el._h = h; el.scrollTop = top; }
}
// what the finished trades come to
function tradeStats(T) {
  const E = T.filter((m) => m.pnl != null), win = E.filter((m) => m.pnl > 0), g = win.reduce((a, m) => a + m.pnl, 0), l = E.filter((m) => m.pnl < 0).reduce((a, m) => a - m.pnl, 0);
  if (!E.length) return '';
  const c = (k, v, q) => `<div><span>${k}</span><b class="${q || ''}">${v}</b></div>`;
  return `<div class="tst num">${c('끝난 매매', E.length + '건')}${c('이긴 비율', fmt(win.length / E.length * 100, 0) + '%')}${c('실현 손익', sgnUsd(g - l, 0), cls(g - l))}${c('이익÷손실', l > 0 ? fmt(g / l, 2) : '—')}</div>`;
}
function renderTrades(x) {
  const el = $('cTrades'); if (!el) return;
  const T = marksOf(x).slice().reverse(), groups = LC ? LC.sig.marks : [];
  const h = T.length ? tradeStats(T) + T.map((m) => { const g = groups.find((q) => q.items.some((t) => tkey(t) === tkey(m))); return `<button type="button" class="tr" data-ms="${m.ms}"${m.x && !m.x.nochart ? ` data-go="${esc(m.x.id)}"` : ''} data-t="${esc(g ? g.key : tkey(m))}" aria-pressed="${!!g && g.key === cPick}">${sideChip(m.side)}<span class="tr-n"><b>${m.x ? esc(symCode(m.x)) + ' ' : ''}${esc(pxText(m.x || x, m.px))}</b><span>${esc(whenText(m.ms))} · ${esc(qtyText(m))}</span></span><span class="tr-p">${m.pnl != null ? `<b class="${cls(m.pnl)}">${sgnUsd(m.pnl)}</b><span class="${cls(m.pnl)}">${m.ret != null ? pct(m.ret) : ''}</span>` : `<span>${esc(m.how)}</span>`}</span></button>`; }).join('')
    : '<p class="empty-row">이 종목은 아직 사고판 기록이 없습니다.</p>';
  if (el._h !== h) { el.innerHTML = h; el._h = h; }
}
function renderInfo(x) {
  const el = $('cInfo'); if (!el) return;
  const rows = (x.rows || []).filter(Boolean).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  if (x.acct) { const a = '<p class="empty-row">계좌 구성과 기간별 그래프는 계좌 화면에 있습니다. 매매기록에서 한 건을 누르면 그 종목 차트로 갑니다.</p>'; if (el._h !== a) { el.innerHTML = a; el._h = a; } return; }
  const h = (rows ? `<div class="ainfo">${rows}</div>` : `<p class="empty-row">${x.index ? '계좌와 견줘 보는 지수입니다.' : '지금은 들고 있지 않은 종목입니다. 매매기록에서 사고판 자리를 볼 수 있습니다.'}</p>`)
    + (x.why ? `<h3>산 이유</h3><p class="awhy">${esc(x.why)}</p>` : '') + infoHTML(x) + (x.note ? `<p class="lnote">${esc([x.chartName, x.note].filter(Boolean).join(' · '))}</p>` : '');
  if (el._h !== h) { el.innerHTML = h; el._h = h; }
}
function setTab(t) {
  cTab = t;
  document.querySelectorAll('#v-chart .ctabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.t === t)));
  const w = wide();
  $('cSyms').hidden = !w && t !== 'syms'; $('cTrades').hidden = w ? t === 'info' : t !== 'trades'; $('cInfo').hidden = t !== 'info';
}
function head(x) {
  const d = dayChg(x), px = x.px > 0 ? x.px : LC && LC.view === x.id + '|' + cIv && LC.bars.length ? LC.bars[LC.bars.length - 1].close : null;
  $('cName').innerHTML = `<b>${esc(symCode(x))}</b><span>${esc(symFull(x))}</span>`;
  $('cPx').innerHTML = `<b>${esc(pxText(x, px))}</b><span class="${d != null ? rcls(d) : ''}">${d != null ? pct(d) : esc(x.grp || '')}</span>`;
}

// ── the screen
function buildChart(el) {
  const ic = (p) => `<svg viewBox="0 0 20 20" aria-hidden="true">${p}</svg>`;
  el.innerHTML = `<div class="cmain"><header class="chead"><a class="cback" id="cBack" href="#account" aria-label="뒤로" hidden>${ic('<path d="M12.5 4 6.5 10l6 6"/>')}</a>
      <button type="button" class="cname" id="cName" aria-label="종목 고르기"></button><div class="cpx num" id="cPx"></div></header>
    <div class="cbar" role="toolbar" aria-label="차트 설정"><div class="ivs" role="group" aria-label="봉 간격">${IVS.map(([k, l]) => `<button type="button" data-iv="${k}" aria-pressed="${k === cIv}">${l}</button>`).join('')}</div>
      <div class="opts"><button type="button" data-o="sig" aria-pressed="${cOn.sig}">BUY·SELL</button><button type="button" data-o="type" aria-pressed="${cType === 'line'}" aria-label="선 차트로 보기">선</button><button type="button" data-o="ma" aria-pressed="${cOn.ma}">이평</button><button type="button" data-o="vol" aria-pressed="${cOn.vol}">거래량</button><button type="button" data-o="rsi" aria-pressed="${cOn.rsi}">RSI</button></div></div>
    <div class="cwrap"><div id="cBox"></div><div class="cleg num" id="cLeg"></div><p class="cmsg" id="cMsg" hidden></p><button type="button" class="chome cfull" id="cFull" aria-label="전체 화면">${ic('<path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5"/>')}</button><button type="button" class="chome" id="cHome" aria-label="처음 위치로">${ic('<path d="M4 4v12M8 10h9M13 6l4 4-4 4"/>')}</button></div>
    <div class="cpos" id="cPos"></div>
    <div class="ctabs" role="tablist"><button type="button" role="tab" data-t="syms">종목</button><button type="button" role="tab" data-t="trades">매매기록</button><button type="button" role="tab" data-t="info">정보</button></div>
    <div class="clist" id="cTrades"></div><div class="clist" id="cInfo"></div></div>
    <aside class="cside" id="cSyms" aria-label="종목 목록"></aside>`;
  el.querySelectorAll('.ivs button').forEach((b) => b.addEventListener('click', () => { cIv = b.dataset.iv; lsSet('pt.iv', cIv); renderChart(); }));
  el.querySelectorAll('.opts button').forEach((b) => b.addEventListener('click', () => {
    const o = b.dataset.o;
    if (o === 'type') { cType = cType === 'line' ? 'candle' : 'line'; lsSet('pt.ctype', cType); b.setAttribute('aria-pressed', String(cType === 'line')); }
    else { cOn[o] = !cOn[o]; lsSet('pt.' + o, cOn[o] ? '1' : '0'); b.setAttribute('aria-pressed', String(cOn[o])); if (o === 'sig') cPick = null; }
    const x = curSym(); if (x) { drawBars(x); renderPos(x); }
  }));
  el.querySelectorAll('.ctabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.t)));
  $('cName').addEventListener('click', () => { if (!wide()) { setTab('syms'); el.querySelector('.ctabs').scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
  $('cSyms').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (!b) return; location.replace(chartHref(b.dataset.s)); if (!wide()) window.scrollTo({ top: 0, behavior: 'smooth' }); });
  $('cFull').addEventListener('click', () => fullChart());
  $('cTrades').addEventListener('click', (e) => { const b = e.target.closest('[data-ms]'); if (!b) return; if (b.dataset.go) { location.hash = chartHref(b.dataset.go, b.dataset.ms); return; } focusTrade(+b.dataset.ms); if (!wide()) window.scrollTo({ top: 0, behavior: 'smooth' }); });
  $('cHome').addEventListener('click', () => { if (LC) homeView(); });
  $('cBack').addEventListener('click', (e) => { e.preventDefault(); history.back(); });
  setTab(wide() ? 'trades' : cTab);
  mkChart();
}
// the chart alone on the whole screen; Escape or the same button closes it
function fullChart(on) {
  const m = document.querySelector('#v-chart .cmain'); if (!m) return;
  const v = on == null ? !m.classList.contains('full') : on;
  if (v === m.classList.contains('full')) return;
  m.classList.toggle('full', v); document.documentElement.classList.toggle('c-full', v);
  $('cFull').setAttribute('aria-label', v ? '전체 화면 닫기' : '전체 화면'); $('cFull').setAttribute('aria-pressed', String(v));
  if (LC) LC.chart.applyOptions({ handleScroll: { vertTouchDrag: v } });
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fullChart(false); });
function renderChart() {
  const el = $('v-chart');
  if (!S || !el) return;
  if (!el.dataset.built) { el.dataset.built = '1'; buildChart(el); }
  const list = symList(), x = curSym(list), h = hashSym();
  if (!x) { $('cMsg').hidden = false; $('cMsg').textContent = '아직 보여 드릴 종목이 없습니다.'; return; }
  if (cId !== x.id) { cId = x.id; cPick = null; if (LC) LC.sig.pick(null); lsSet('pt.sym', x.id); }
  if (h && h.ms && renderChart.done !== location.hash) { cFocus = h.ms; renderChart.done = location.hash; }
  if (!ivsOf(x).includes(cIv)) cIv = 'D';
  el.querySelectorAll('.opts button').forEach((b) => { b.hidden = !!x.acct && b.dataset.o !== 'sig'; });
  el.querySelectorAll('.ivs button').forEach((b) => { b.hidden = !!x.acct && !ivsOf(x).includes(b.dataset.iv); b.textContent = x.acct && b.dataset.iv === '5m' ? '최근 하루' : x.acct && b.dataset.iv === 'D' ? '전체' : IVS.find((q) => q[0] === b.dataset.iv)[1]; b.setAttribute('aria-pressed', String(b.dataset.iv === cIv)); b.disabled = !ivsOf(x).includes(b.dataset.iv); });
  $('cBack').hidden = !aBack;
  $('cBox').setAttribute('role', 'img'); $('cBox').setAttribute('aria-label', `${symCode(x)} 가격 차트, 매매 표시 ${marksOf(x).length}개`);
  loadBars(x);
  head(x); renderPos(x); renderSyms(list, x); renderTrades(x); renderInfo(x);
}
// every live price: the head, the position, the list and the last candle
function chartLive() {
  if (!$('v-chart').dataset.built) return;
  const list = symList(), x = curSym(list);
  if (!x || x.id !== cId) return;
  head(x); if (!cPick) renderPos(x); renderSyms(list, x);
  if (LC && LC.view === x.id + '|' + cIv) { LC.x = x; layLines(x); liveBar(x); }
  loadBars(x);
}
window.addEventListener('updown', () => { if (!$('v-chart').dataset.built) return; mkChart(); if (viewKey() === 'chart') renderChart(); });
window.matchMedia('(min-width: 1024px)').addEventListener('change', () => { if ($('v-chart').dataset.built) setTab(wide() ? 'trades' : 'syms'); });

// ── a new fill while the app is open: BUY or SELL at the top of the screen; tapping it opens the chart at that trade
function newFills() {
  const all = allMarks().filter((m) => !m.x.nochart).map((m) => ({ x: m.x, m }));
  const top = all.length ? all[all.length - 1].m.ms : 0, seen = +lsGet('pt.seen', 0);
  if (top > seen) lsSet('pt.seen', String(top));
  if (!seen) return;
  for (const { x, m } of all.filter((q) => q.m.ms > seen).slice(-3)) {
    const a = document.createElement('a');
    a.className = 'toast ' + m.side; a.href = chartHref(x.id, m.ms); a.setAttribute('role', 'status');
    a.innerHTML = `${sideChip(m.side)}<b>${esc(symCode(x))}</b><span>${esc(pxText(x, m.px))} · ${esc(qtyText(m))}</span>${m.pnl != null ? `<b class="${cls(m.pnl)}">${sgnUsd(m.pnl, 0)}</b>` : ''}`;
    $('toasts').appendChild(a); a.addEventListener('click', () => a.remove()); setTimeout(() => a.remove(), 12000);
  }
}
