// 자동매매 연습장 — the TradingView-style charts (owner 2026-12-21 "포트폴리오를 트뷰차트처럼 … 매수, 매도 타점 뜨게"):
// the open-source TradingView Lightweight Charts library (js/lwc.js, Apache 2.0) with the account's own trades drawn on
// it. Every badge is a real fill from the records (S.orders, S.deriv.fills, CV.fills), at its bar; none is computed.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
const cv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const alpha = (hex, a) => { const m = /^#([0-9a-f]{6})$/i.exec(hex); if (!m) return hex; const v = parseInt(m[1], 16); return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${a})`; };
// the chart's clock is New York time: moments are moved by the offset and handed over as if they were UTC
const etOff = {};
function etSec(ms) {
  const h = Math.floor(ms / 3600e3);
  if (etOff[h] == null) { const s = etStamp(h * 3600e3); etOff[h] = Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10)) - h * 3600e3; }
  return Math.floor((ms + etOff[h]) / 1000);
}
const DAY = 86400, daySec = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 1000;
const weekSec = (t) => { const d = Math.floor(t / DAY); return (d - ((d + 3) % 7)) * DAY; };   // that week's Monday
const p2 = (n) => String(n).padStart(2, '0');
const tText = (t, day) => { const d = new Date(t * 1000), s = `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; return day ? `${d.getUTCFullYear()}년 ${s}` : `${s} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };

// ── the trades: every fill since the account's restart, as {id, ms, side, px, qty, …}; an exit knows its entry
let TRC = null;
function allTrades() {
  if (TRC && TRC.s === S && TRC.c === CV) return TRC.v;
  const rs = S.alloc && S.alloc.reset, t0 = rs && rs.at ? Date.parse(rs.at) - 86400e3 : etMs(S.liveStart || '2000-01-01', '00:00'), out = [];
  const byOrd = {};
  for (const o of (S.orders || []).slice().reverse()) {
    if (!(o.price > 0) || o.pb === 'hedge') continue;
    const x = { id: (o.pb === 'bd' ? 'b:' : 's:') + o.sym, sym: o.sym, name: o.name, ms: etMs(o.date, o.time || '16:00'), side: o.side, px: o.price, qty: o.qty, unit: '주', pnl: o.pnl, r: o.pct, how: PB_LONG[o.pb] || '', why: o.why || o.reason || '', days: o.days };
    const k = o.id != null ? o.id : o.sym;
    if (o.pnl != null) { x.exit = true; x.from = byOrd[k] || null; if (x.from) x.from.to = x; } else byOrd[k] = x;
    out.push(x);
  }
  const chain = (list, mk) => { const open = {}; for (const f of list) { const x = mk(f); if (!x) continue; if (f.pnl != null) { x.exit = true; x.from = open[x.id] || null; if (x.from) x.from.to = x; delete open[x.id]; } else if (!open[x.id]) open[x.id] = x; out.push(x); } };
  if (S.deriv) chain((S.deriv.fills || []).filter((f) => f.t >= t0 && f.kind === 'fut' && (f.side === 'buy' || f.side === 'sell')).sort((a, b) => a.t - b.t),
    (f) => ({ id: 'f:' + f.key, sym: f.key, name: f.name, ms: f.t, side: f.side, px: f.px, qty: Math.abs(f.qty), unit: '계약', pnl: f.pnl, how: '선물', why: f.why || '' }));
  if (funded()) chain((CV.fills || []).filter((f) => f.t >= Math.max(t0, CV.start || 0) && f.s !== 'tok' && f.px > 0 && coinSide(f.side)).sort((a, b) => a.t - b.t),
    (f) => ({ id: 'c:' + f.c, sym: f.c, name: assetName(f.c), ms: f.t, side: coinSide(f.side), px: f.px, qty: f.qty, unit: '개', pnl: f.pnl, how: SNAME[f.s] || f.s, why: f.why || '' }));
  for (const x of out) x.sec = etSec(x.ms);
  out.sort((a, b) => a.ms - b.ms);
  TRC = { s: S, c: CV, v: out };
  return out;
}
const tradesOf = (id) => allTrades().filter((x) => x.id === id);

// what can be charted: the holdings, then what was traded and closed
function chartList() {
  const held = assetList().filter((x) => x.src && (x.src.k === 'cnbc' || x.src.k === 'kraken' || x.src.k === 'hist')), have = new Set(held.map((x) => x.id)), out = held.slice();
  for (const x of allTrades().slice().reverse()) {
    if (have.has(x.id)) continue;
    have.add(x.id);
    const k = x.id[0], base = { id: x.id, title: x.sym, short: x.sym, name: x.name, closed: true, entry: null, lines: [], rows: [], unit: '$', dp: 2 };
    if (k === 's') out.push(Object.assign(base, { src: { k: 'cnbc', sym: cnSym(x.sym), reg: true } }));
    else if (k === 'f' && FUTQ[x.sym]) out.push(Object.assign(base, { short: x.name.replace(/\(.*\)| ?마이크로 선물| 선물$/g, '').trim(), src: { k: 'cnbc', sym: FUTQ[x.sym] + '.1' }, unit: '', dp: FUTDP[x.sym] || 2 }));
    else if (k === 'c') out.push(Object.assign(base, { short: x.name, src: { k: 'kraken', pair: KPAIR[x.sym] || x.sym + 'USD' } }));
  }
  return out;
}
const chartOf = (id) => chartList().find((x) => x.id === id) || assetOf(id);

// ── price bars: CNBC keeps 5-minute bars for a month, hourly for three, daily for seven years; coins come from Kraken
const TFS = [['5m', '5분'], ['30m', '30분'], ['1h', '1시간'], ['1d', '일'], ['1w', '주']];
const TFN = { '5m': 300, '30m': 1800, '1h': 3600 }, isDay = (tf) => tf === '1d' || tf === '1w';
const barC = {};
function weekly(b) {
  const out = [];
  for (const q of b) { const t = weekSec(q.t), z = out[out.length - 1]; if (z && z.t === t) { z.h = Math.max(z.h, q.h); z.l = Math.min(z.l, q.l); z.c = q.c; z.v += q.v; } else out.push(Object.assign({}, q, { t })); }
  return out;
}
async function cnbcBars(sym, tf, reg) {
  const IV = { '5m': ['5M', 29], '30m': ['30M', 40], '1h': ['1H', 100], '1d': ['1D', 1100], '1w': ['1D', 2600] }[tf], now = Date.now();
  const j = await getJ(CNB(sym, IV[0], etStamp(now - IV[1] * 86400e3).slice(0, 8) + '000000', etStamp(now).slice(0, 8) + '235959'));
  const day = isDay(tf), from = tf === '1h' ? '0900' : '0930', out = [];
  for (const r of (j && j.barData && j.barData.priceBars) || []) {
    const s = String(r.tradeTime), hm = s.slice(8, 12), c = numOf(r.close), o = numOf(r.open) || c;
    if (!(c > 0) || (!day && reg && !(hm >= from && hm < '1600'))) continue;
    const t = Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), day ? 0 : +s.slice(8, 10), day ? 0 : +s.slice(10, 12)) / 1000;
    if (out.length && t <= out[out.length - 1].t) continue;
    out.push({ t, o, h: Math.max(numOf(r.high) || c, o, c), l: Math.min(numOf(r.low) || c, o, c), c, v: numOf(r.volume) || 0 });
  }
  return tf === '1w' ? weekly(out) : out;
}
async function krakenBars(pair, tok, tf) {
  const j = await getJ(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${{ '5m': 5, '30m': 30, '1h': 60, '1d': 1440, '1w': 1440 }[tf]}${tok ? '&asset_class=tokenized_asset' : ''}`);
  const k = Object.keys((j && j.result) || {}).find((x) => x !== 'last'), out = [];
  for (const r of k ? j.result[k] : []) { const t = isDay(tf) ? r[0] : etSec(r[0] * 1000); if (numOf(r[4]) > 0 && (!out.length || t > out[out.length - 1].t)) out.push({ t, o: numOf(r[1]), h: numOf(r[2]), l: numOf(r[3]), c: numOf(r[4]), v: numOf(r[6]) || 0 }); }
  return tf === '1w' ? weekly(out) : out;
}
async function barsOf(x, tf) {
  const s = x.src;
  if (s.k === 'cnbc') return s.sym ? cnbcBars(s.sym, tf, s.reg) : [];
  if (s.k === 'kraken') return krakenBars(s.pair, s.tok, tf);
  if (s.k === 'els') { const [a, b] = await Promise.all([cnbcBars('.SPX', tf, true), cnbcBars('.NDX', tf, true)]), m = new Map(b.map((q) => [q.t, q.c])); return a.filter((q) => m.has(q.t)).map((q) => ({ t: q.t, c: Math.min(q.c / s.s0[0], m.get(q.t) / s.s0[1]) * 100 })); }
  if (s.k === 'hist') { const b = (s.d || []).map(([d, v]) => ({ t: daySec(d), o: v, h: v, l: v, c: v, v: 0 })); return (tf === '1w' ? weekly(b) : b).map((q) => ({ t: q.t, c: q.c })); }
  return [];
}
// the account itself: one point a day, or the last trading day's points
function acctBars(tf) {
  const a = S.account, eqs = a.equity, L = eqs[eqs.length - 1];
  if (tf === '5m') {
    const out = [], add = (t, c) => { const z = out[out.length - 1]; if (z && t <= z.t) z.c = c; else out.push({ t, c }); };
    for (const x of a.intraday || []) { const ms = etMs(S.asOf.date, x.t); add(etSec(ms), x.eq + cryptoAt(ms) + derivAtT(x.t)); }
    add(etSec(Date.now()), totalNow());
    return { bars: out, base: eqs.length > 1 ? eqs[eqs.length - 2].eq + otherAt(eqs[eqs.length - 2]) : S.capital };
  }
  const out = [{ t: daySec(eqs[0].date) - DAY, c: S.capital }].concat(eqs.map((e) => ({ t: daySec(e.date), c: e.eq + otherAt(e) }))), now = Math.floor(etSec(Date.now()) / DAY) * DAY;
  if (now > daySec(L.date)) out.push({ t: now, c: totalNow() }); else out[out.length - 1].c = totalNow();
  return { bars: out, base: S.capital };
}

// ── indicators
const sma = (b, n) => { const out = []; let s = 0; b.forEach((q, i) => { s += q.c; if (i >= n) s -= b[i - n].c; if (i >= n - 1) out.push({ time: q.t, value: s / n }); }); return out; };
function rsi(b, n) {
  const out = []; let g = 0, l = 0;
  for (let i = 1; i < b.length; i++) {
    const d = b[i].c - b[i - 1].c, u = Math.max(d, 0), w = Math.max(-d, 0);
    if (i <= n) { g += u / n; l += w / n; } else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + w) / n; }
    if (i >= n) out.push({ time: b[i].t, value: l === 0 ? 100 : 100 - 100 / (1 + g / l) });
  }
  return out;
}

// ── the badges: a drawing layer on the price series. A buy sits under its bar pointing up (B), a sell over it pointing
//    down (S); several on one bar share a badge with their number. A dashed line joins an entry to its exit, green or
//    red by the result; the chosen trade is filled in with its return
class TradeLayer {
  constructor() { this.groups = []; this.pairs = []; this.sel = null; this.hits = []; this.zone = null; this.lanes = 0; const self = this; this.view = { zOrder: () => 'top', renderer: () => ({ draw: (t) => t.useMediaCoordinateSpace((s) => self.draw(s.context, s.mediaSize)) }) }; }
  attached(p) { this.chart = p.chart; this.series = p.series; this.req = p.requestUpdate; }
  detached() { this.chart = null; }
  updateAllViews() {}
  paneViews() { return [this.view]; }
  set(o) { Object.assign(this, o); if (this.req) this.req(); }
  draw(g, size) {
    if (!this.chart) return;
    const ts = this.chart.timeScale(), X = (t) => ts.timeToCoordinate(t), Y = (v) => this.series.priceToCoordinate(v), up = cv('--up'), dn = cv('--down'), sp = ts.options().barSpacing;
    this.hits = [];
    g.save();
    g.font = `700 11px ${cv('--font') || 'sans-serif'}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (this.zone) {                    // the open position: from its entry to the right edge, down to the stop
      const z = this.zone, x0 = X(z.t), y0 = Y(z.entry), y1 = Y(z.stop);
      if (x0 != null && y0 != null && y1 != null) { g.fillStyle = alpha(dn, 0.1); g.fillRect(x0, Math.min(y0, y1), size.width - x0, Math.abs(y1 - y0)); }
      const y2 = Y(z.px);
      if (x0 != null && y0 != null && y2 != null) { g.fillStyle = alpha(z.win ? up : dn, 0.12); g.fillRect(x0, Math.min(y0, y2), size.width - x0, Math.abs(y2 - y0)); }
    }
    for (const p of this.pairs) {
      const x0 = X(p.t0), x1 = X(p.t1), y0 = Y(p.p0), y1 = Y(p.p1);
      if (x0 == null || x1 == null || y0 == null || y1 == null) continue;
      const on = this.sel && (this.sel === p.x || this.sel === p.x.from), c = p.x.pnl >= 0 ? up : dn;
      if (on) { g.fillStyle = alpha(c, 0.16); g.fillRect(x0, Math.min(y0, y1), Math.max(2, x1 - x0), Math.max(1, Math.abs(y1 - y0))); }
      g.strokeStyle = on ? c : alpha(c, 0.75); g.lineWidth = on ? 2 : 1.3; g.setLineDash(on ? [] : [4, 3]);
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]);
      for (const [a, b] of [[x0, y0], [x1, y1]]) { g.beginPath(); g.arc(a, b, on ? 3.5 : 2.5, 0, 7); g.fillStyle = c; g.fill(); }
    }
    const R = sp < 5 ? 8 : 10, bottom = [], top = [];
    for (const q of this.groups) {
      const x = X(q.t), y = Y(q.y);
      if (x == null || y == null || x < -R || x > size.width + R) continue;
      const buy = q.side === 'buy', list = buy ? bottom : top;
      // on the account's line the buys share one row under it and the sells one over it, a thin stem to the day's value
      let cy = this.lanes ? (buy ? size.height - R - 34 : this.lanes) : y + (buy ? 1 : -1) * (R + 9);
      // neighbours that would cover each other step further away from the prices
      for (let k = 0; k < 6 && list.some((h) => Math.abs(h[0] - x) < R * 2 && Math.abs(h[1] - cy) < R * 2 + 3); k++) cy += (buy ? 1 : -1) * (this.lanes ? -1 : 1) * (R * 2 + 4);
      cy = Math.max(R + 2, Math.min(size.height - R - 2, cy));
      list.push([x, cy]);
      if (this.lanes) { g.strokeStyle = alpha(buy ? up : dn, 0.35); g.lineWidth = 1; g.beginPath(); g.moveTo(x, cy); g.lineTo(x, y); g.stroke(); g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fillStyle = cv('--ink'); g.fill(); }
      const n = q.list.length, label = (buy ? 'B' : 'S') + (n > 1 ? n : ''), w = Math.max(R, g.measureText(label).width / 2 + 5), on = this.sel && q.list.includes(this.sel), d = buy ? -1 : 1, r = 4;
      g.fillStyle = buy ? up : dn;
      g.beginPath();
      g.moveTo(x, cy + d * (R + 5)); g.lineTo(x + 5, cy + d * R); g.lineTo(x + w - r, cy + d * R); g.quadraticCurveTo(x + w, cy + d * R, x + w, cy + d * (R - r));
      g.lineTo(x + w, cy - d * (R - r)); g.quadraticCurveTo(x + w, cy - d * R, x + w - r, cy - d * R); g.lineTo(x - w + r, cy - d * R); g.quadraticCurveTo(x - w, cy - d * R, x - w, cy - d * (R - r));
      g.lineTo(x - w, cy + d * (R - r)); g.quadraticCurveTo(x - w, cy + d * R, x - w + r, cy + d * R); g.lineTo(x - 5, cy + d * R); g.closePath(); g.fill();
      if (on) { g.strokeStyle = cv('--ink'); g.lineWidth = 2; g.stroke(); }
      g.fillStyle = '#0b0e12'; g.fillText(label, x, cy + 0.5);
      this.hits.push({ x, y: cy, w, q });
    }
    g.restore();
  }
  at(x, y) { let best = null, bd = 26; for (const h of this.hits) { const d = Math.hypot(Math.max(0, Math.abs(h.x - x) - h.w + 8), h.y - y); if (d < bd) { bd = d; best = h.q; } } return best; }
}
// which bar a fill belongs to: the last one that had begun by then
function barAt(bars, sec) { if (!bars.length || sec < bars[0].t) return -1; let a = 0, b = bars.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (bars[m].t <= sec) a = m; else b = m - 1; } return a; }
function badges(bars, trades, ohlc) {
  const m = new Map(), pairs = [];
  for (const x of trades) {
    const i = barAt(bars, x.sec); if (i < 0) continue;
    const q = bars[i], k = q.t + x.side;
    if (!m.has(k)) m.set(k, { t: q.t, side: x.side, y: ohlc ? (x.side === 'buy' ? q.l : q.h) : q.c, list: [] });
    m.get(k).list.push(x);
    if (x.exit && x.from) { const j = barAt(bars, x.from.sec); if (j >= 0) pairs.push({ t0: bars[j].t, t1: q.t, p0: x.from.px, p1: x.px, x }); }
  }
  return { groups: [...m.values()], pairs };
}
const chartOpts = (o) => Object.assign({
  autoSize: true,
  layout: { background: { type: 'solid', color: 'transparent' }, textColor: cv('--muted'), fontFamily: cv('--font') || undefined, fontSize: 12, attributionLogo: true, panes: { separatorColor: cv('--line') } },
  grid: { vertLines: { color: alpha(cv('--line'), 0.55) }, horzLines: { color: alpha(cv('--line'), 0.55) } },
  crosshair: { mode: 0, vertLine: { color: cv('--muted'), labelBackgroundColor: cv('--tag') }, horzLine: { color: cv('--muted'), labelBackgroundColor: cv('--tag') } },
  rightPriceScale: { borderColor: cv('--line'), scaleMargins: { top: 0.14, bottom: 0.24 } },
  timeScale: { borderColor: cv('--line'), rightOffset: 4, minBarSpacing: 1.5 },
  localization: { locale: 'ko-KR' },
  handleScroll: { vertTouchDrag: false }, kineticScroll: { touch: true, mouse: false },
}, o || {});

// ── the trading terminal: toolbar, legend, chart and the trade the reader touched
const tvSet = Object.assign({ tf: '1d', kind: 'candle', tr: true, ma: true, vol: true, rsi: false }, loadLS('pt.tv', {}));
const saveTv = () => { try { localStorage.setItem('pt.tv', JSON.stringify(tvSet)); } catch (e) { /* private mode */ } };
const MAS = [[20, '--s2'], [50, '--s1'], [200, '--s5']];
class Terminal {
  constructor(root, id) {
    this.root = root; this.id = id; this.sel = null; this.port = id === 'port';
    const btn = (k, t, l) => `<button type="button" data-t="${k}" aria-pressed="false"${l ? ` aria-label="${l}"` : ''}>${t}</button>`;
    root.innerHTML = `<div class="tv"><div class="tv-bar"><div class="tv-tfs" role="group" aria-label="봉 간격"></div><button type="button" class="tv-full" aria-label="전체 화면"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5"/></svg></button></div>
      <div class="tv-box"><div class="tv-lg num" aria-hidden="true"></div><div class="tv-cv"></div><p class="tv-msg">차트를 불러오는 중입니다</p></div>
      <div class="tv-ind" role="group" aria-label="표시할 것">${btn('tr', '매매 타점')}${this.port ? '' : btn('kind', '캔들') + btn('ma', '이동평균') + btn('vol', '거래량') + btn('rsi', 'RSI')}</div>
      <div class="tv-pick" hidden></div></div>`;
    this.q = (s) => root.querySelector(s);
    root.querySelectorAll('.tv-ind button').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.t; if (k === 'kind') tvSet.kind = tvSet.kind === 'candle' ? 'line' : 'candle'; else tvSet[k] = !tvSet[k]; saveTv(); this.build(true); }));
    this.q('.tv-full').addEventListener('click', () => this.full());
    this.tfs();
    this.load(true);
  }
  x() { return this.port ? { id: 'port', short: '내 포트폴리오', name: '내 포트폴리오', unit: '$', dp: 0, src: {}, lines: [] } : chartOf(this.id); }
  tf() { if (this.port) return tvSet.ptf === '5m' ? '5m' : '1d'; const x = this.x(); return x && x.src.k === 'hist' && !isDay(tvSet.tf) ? '1d' : tvSet.tf; }
  tfs() {
    const x = this.x(), L = this.port ? [['5m', '최근 거래일'], ['1d', '전체']] : x && x.src.k === 'hist' ? TFS.slice(3) : TFS;
    this.q('.tv-tfs').innerHTML = L.map(([k, l]) => `<button type="button" data-tf="${k}" aria-pressed="${k === this.tf()}">${l}</button>`).join('');
    this.root.querySelectorAll('.tv-tfs button').forEach((b) => b.addEventListener('click', () => { if (this.port) tvSet.ptf = b.dataset.tf; else tvSet.tf = b.dataset.tf; saveTv(); this.tfs(); this.load(true); }));
  }
  full(off) {
    const on = off === true ? false : !this.root.firstChild.classList.contains('full');
    this.root.firstChild.classList.toggle('full', on); document.documentElement.classList.toggle('tv-open', on);
    this.q('.tv-full').setAttribute('aria-label', on ? '전체 화면 닫기' : '전체 화면');
    if (this.chart) this.chart.applyOptions({ handleScroll: { vertTouchDrag: on } });
  }
  async load(force) {
    if (this.port) { const r = acctBars(this.tf()); this.bars = r.bars; this.base = r.base; this.build(force); return; }
    const x = this.x(), tf = this.tf();
    if (!x) { this.msg('지금은 볼 수 없는 자산입니다'); return; }
    const key = this.id + '|' + tf, c = barC[key], age = c ? Date.now() - c.at : Infinity;
    if (c && c.bars.length > 1) { this.bars = c.bars.map((q) => Object.assign({}, q)); if (force || !this.chart) this.build(force); } else if (force) { this.drop(); this.msg('차트를 불러오는 중입니다'); }
    if (this.busy === key || age < (isDay(tf) ? 600e3 : 60e3)) return;
    this.busy = key;
    let bars = null;
    try { bars = await barsOf(x, tf); } catch (e) { /* shown below */ }
    if (this.busy === key) this.busy = null;
    if (bars && bars.length > 1) barC[key] = { at: Date.now(), bars }; else if (c) c.at = Date.now() - (isDay(tf) ? 540e3 : 30e3); else barC[key] = { at: Date.now() - (isDay(tf) ? 570e3 : 40e3), bars: [] };
    if (this.dead || key !== this.id + '|' + this.tf()) return;
    if (bars && bars.length > 1) { this.bars = bars.map((q) => Object.assign({}, q)); this.build(!c || !c.bars.length); } else if (!c || !c.bars.length) { this.drop(); this.msg(bars ? '이 봉 간격의 가격 기록이 없습니다' : '차트를 받지 못했습니다. 잠시 뒤 다시 받습니다'); }
  }
  msg(t) { const m = this.q('.tv-msg'); m.textContent = t || ''; m.hidden = !t; }
  drop() { if (this.chart) { this.chart.remove(); this.chart = null; } }
  destroy() { this.dead = true; this.full(true); this.drop(); }
  build(fit) {
    const b = this.bars, x = this.x();
    this.root.querySelectorAll('.tv-ind button').forEach((e) => { const k = e.dataset.t; e.setAttribute('aria-pressed', String(k === 'kind' ? tvSet.kind === 'candle' : !!tvSet[k])); });
    if (!b || b.length < 2 || !x) { this.drop(); this.msg('매매가 시작되면 그래프가 그려집니다'); return; }
    this.msg('');
    const old = !fit && this.chart ? this.chart.timeScale().getVisibleLogicalRange() : this.chart && this.fitKey === this.id + this.tf() ? this.chart.timeScale().getVisibleLogicalRange() : null;
    this.drop();
    const L = LightweightCharts, tf = this.tf(), day = isDay(tf), up = cv('--up'), dn = cv('--down'), ohlc = !this.port && b[0].o != null, dp = x.dp == null ? 2 : x.dp;
    this.ohlc = ohlc; this.day = day; this.dp = dp;
    const chart = this.chart = L.createChart(this.q('.tv-cv'), chartOpts({ localization: { locale: 'ko-KR', timeFormatter: (t) => tText(t, day) } }));
    chart.applyOptions({ timeScale: { timeVisible: !day, secondsVisible: false }, rightPriceScale: { scaleMargins: this.port ? { top: 0.34, bottom: 0.26 } : { top: 0.2, bottom: tvSet.vol && ohlc ? 0.26 : 0.16 } } });
    const fm = { type: 'custom', formatter: (v) => (v < 0 ? '−' : '') + fmt(v, dp), minMove: 1 / 10 ** dp }, refs = [];
    if (x.entry > 0) refs.push(x.entry);
    const ext = (orig) => { const r = orig(); if (r && r.priceRange && refs.length) { const p = r.priceRange; for (const v of refs) if (v > 0) { p.minValue = Math.min(p.minValue, v); p.maxValue = Math.max(p.maxValue, v); } } return r; };
    if (this.port) { this.main = chart.addSeries(L.BaselineSeries, { baseValue: { type: 'price', price: this.base }, topLineColor: up, bottomLineColor: dn, topFillColor1: alpha(up, 0.3), topFillColor2: alpha(up, 0.02), bottomFillColor1: alpha(dn, 0.02), bottomFillColor2: alpha(dn, 0.3), lineWidth: 2, priceFormat: fm }); this.main.createPriceLine({ price: this.base, color: cv('--muted'), lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: tf === '5m' ? '전일' : '시작' }); }
    else if (ohlc && tvSet.kind === 'candle') this.main = chart.addSeries(L.CandlestickSeries, { upColor: up, downColor: dn, wickUpColor: up, wickDownColor: dn, borderVisible: false, priceFormat: fm, autoscaleInfoProvider: ext });
    else this.main = chart.addSeries(L.AreaSeries, { lineColor: cv('--s1'), topColor: alpha(cv('--s1'), 0.35), bottomColor: alpha(cv('--s1'), 0.02), lineWidth: 2, priceFormat: fm, autoscaleInfoProvider: ext });
    this.candle = ohlc && tvSet.kind === 'candle';
    const pt = (q) => (this.candle ? { time: q.t, open: q.o, high: q.h, low: q.l, close: q.c } : { time: q.t, value: q.c });
    this.pt = pt;
    this.main.setData(b.map(pt));
    this.volS = null; this.maS = [];
    if (ohlc && tvSet.vol && b.some((q) => q.v > 0)) { this.volS = chart.addSeries(L.HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false }); chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } }); this.volS.setData(b.map((q) => ({ time: q.t, value: q.v, color: alpha(q.c >= q.o ? up : dn, 0.4) }))); }
    if (!this.port && tvSet.ma) for (const [n, c] of MAS) { const d = sma(b, n); if (d.length > 1) { const s = chart.addSeries(L.LineSeries, { color: cv(c), lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null }); s.setData(d); this.maS.push([n, c, new Map(d.map((q) => [q.time, q.value]))]); } }
    if (!this.port && tvSet.rsi && b.length > 16) { const s = chart.addSeries(L.LineSeries, { color: cv('--s5'), lineWidth: 1, priceLineVisible: false, priceFormat: { type: 'price', precision: 0, minMove: 1 }, title: 'RSI 14' }, 1); s.setData(rsi(b, 14)); for (const v of [70, 30]) s.createPriceLine({ price: v, color: cv('--muted'), lineStyle: 2, lineWidth: 1, axisLabelVisible: false, title: '' }); const ps = chart.panes(); if (ps[1]) { ps[0].setStretchFactor(3); ps[1].setStretchFactor(1); } }
    // the position's own lines, labelled on the price scale
    if (x.entry > 0) this.main.createPriceLine({ price: x.entry, color: cv('--s2'), lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: x.entryL || '평단' });
    for (const r of x.lines || []) if (r && r.v > 0) this.main.createPriceLine({ price: r.v, color: /손절|낙인/.test(r.l) ? dn : cv('--sub'), lineStyle: 3, lineWidth: 1, axisLabelVisible: true, title: r.l });
    this.layer = new TradeLayer(); if (this.port) this.layer.lanes = 84;
    this.main.attachPrimitive(this.layer);
    this.trades = this.port ? allTrades() : tradesOf(this.id);
    this.marks();
    chart.subscribeCrosshairMove((p) => this.legend(p && p.time != null ? this.find(p.time) : null));
    chart.subscribeClick((p) => { if (!p.point || !tvSet.tr) return; const q = this.layer.at(p.point.x, p.point.y); if (q) this.pick(q.list, q.list.length === 1 ? q.list[0] : null); else this.pick(null); });
    this.legend(null);
    if (this === TV) setTimeout(() => { if (this === TV && !this.dead) chartLive(); }, 0);
    // where to look: as the reader left it; else the last 90 bars, reaching back to the first trade
    this.fitKey = this.id + tf;
    if (old) chart.timeScale().setVisibleLogicalRange(old);
    else if (this.port) chart.timeScale().fitContent();
    else { const n = b.length, f = this.trades.length ? barAt(b, this.trades[0].sec) : -1, span = { '5m': 78, '30m': 65, '1h': 70, '1d': 70, '1w': 60 }[tf]; chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, Math.min(n - span, f >= 0 ? Math.max(f - 12, n - 260) : n)), to: n + 4 }); }
  }
  find(t) { const i = barAt(this.bars, t); return i >= 0 ? this.bars[i] : null; }
  marks() {
    const x = this.x(), b = this.bars, on = tvSet.tr, g = on ? badges(b, this.trades, this.candle) : { groups: [], pairs: [] };
    let zone = null;
    const last = this.trades.filter((q) => !q.exit).pop(), stop = (x.lines || []).find((r) => r && /손절/.test(r.l));
    if (on && !this.port && !x.closed && x.entry > 0 && x.px > 0 && last && !last.to) { const i = barAt(b, last.sec); if (i >= 0) zone = { t: b[i].t, entry: x.entry, stop: stop ? stop.v : NaN, px: x.px, win: x.pnl >= 0 }; }
    this.layer.set({ groups: g.groups, pairs: this.port ? [] : g.pairs, sel: this.sel, zone });
  }
  legend(q) {
    const x = this.x(), b = this.bars, el = this.q('.tv-lg'); if (!x || !el || !b || !b.length) return;
    const z = q || b[b.length - 1], i = b.indexOf(z), pv = i > 0 ? b[i - 1].c : z.c, f = (v) => fmt(v, this.dp), tfn = this.port ? '' : ` · ${(TFS.find((t) => t[0] === this.tf()) || [])[1]}`;
    const r = this.port ? z.c / this.base - 1 : z.c / pv - 1, k = rcls(r);
    el.innerHTML = `<b>${esc(x.short || x.title)}</b><span>${esc(tfn)}</span>${this.ohlc ? `<div class="${k}"><i>시</i>${f(z.o)} <i>고</i>${f(z.h)} <i>저</i>${f(z.l)} <i>종</i>${f(z.c)} ${pct(r)}</div>` : `<div class="${k}">${this.port ? usd(z.c) : f(z.c)} ${pct(r)}</div>`}`
      + (this.maS.length ? `<div>${this.maS.map(([n, c, m]) => (m.has(z.t) ? `<span style="color:var(${c})">MA${n} ${f(m.get(z.t))}</span>` : '')).join(' ')}</div>` : '') + (q ? `<div class="muted">${tText(z.t, this.day)}</div>` : '');
  }
  // the touched badge's fills, in full, under the chart
  pick(list, one) {
    const el = this.q('.tv-pick');
    this.sel = one || (list && list[0]) || null;
    this.layer.set({ sel: this.sel });
    if (!list || !list.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = list.map((x) => `<div class="tp"><span class="side ${x.side}">${x.side === 'buy' ? '매수' : '매도'}</span><div><b>${this.port ? `<a href="#t/${encodeURIComponent(x.id)}">${esc(x.sym)}</a> ` : ''}${this.px(x)} · ${fmt(x.qty, x.unit === '개' ? 4 : 0).replace(/\.?0+$/, (m) => (m.startsWith('.') ? '' : m))}${x.unit}</b><span>${tText(x.sec, false)} · ${esc(x.how)}</span>${x.why ? `<p>${esc(x.why)}</p>` : ''}</div>${x.pnl != null ? `<strong class="num ${cls(x.pnl)}">${sgnUsd(x.pnl)}${x.r != null ? `<small>${pct(x.r)}</small>` : ''}</strong>` : ''}</div>`).join('');
  }
  px(x) { return x.id[0] === 'f' ? fmt(x.px, FUTDP[x.sym] || 2) : usd(x.px); }
  focus(x) {
    if (!this.chart) return;
    const b = this.bars, a = barAt(b, (x.from || x).sec), z = barAt(b, (x.to || x).sec);
    if (!tvSet.tr) { tvSet.tr = true; saveTv(); this.build(false); }
    if (a >= 0) { const w = Math.max(24, (z - a) * 1.2); this.chart.timeScale().setVisibleLogicalRange({ from: a - w * 0.7, to: Math.max(a, z) + w * 0.7 }); }
    this.pick(x.from ? [x.from, x] : x.to ? [x, x.to] : [x], x.exit ? x : x.to || x);
    this.root.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  // every second: the price now is the last bar's close, or a new bar once its time has begun
  live() {
    if (!this.chart || !this.bars) { this.load(false); return; }
    const b = this.bars, z = b[b.length - 1], tf = this.tf();
    if (this.port) { const v = totalNow(); if (Math.abs(v - z.c) >= 0.01) { z.c = v; this.main.update(this.pt(z)); this.legend(null); } return; }
    const x = this.x();
    if (x && x.px > 0 && x.liveAt && this.ohlc && (!x.src.reg || marketOpen())) {
      const s = etSec(x.liveAt), reg = x.src.reg, d = Math.floor((x.src.k === 'kraken' ? x.liveAt / 1000 : s + (reg ? 0 : 6 * 3600)) / DAY) * DAY, t = tf === '1d' ? d : tf === '1w' ? weekSec(d) : Math.floor(s / TFN[tf]) * TFN[tf];
      if (t > z.t) { const n = { t, o: x.px, h: x.px, l: x.px, c: x.px, v: 0 }; b.push(n); this.main.update(this.pt(n)); this.marks(); this.legend(null); }
      else if (t === z.t && x.px !== z.c) { z.c = x.px; z.h = Math.max(z.h, x.px); z.l = Math.min(z.l, x.px); this.main.update(this.pt(z)); this.marks(); this.legend(null); }
    }
    this.load(false);
  }
}

// ── the chart screen: what to look at, the terminal, and every round trip (a tap shows it on the chart)
let TV = null, tvId = 'port', aTV = null;
const tvPos = {};
function openChart(id) { if (location.hash !== '#t/' + encodeURIComponent(id)) location.hash = '#t/' + encodeURIComponent(id); }
function roundTrips(list) {
  const seen = new Set(), out = [];
  for (const x of list.slice().reverse()) { if (seen.has(x)) continue; seen.add(x); if (x.exit) { if (x.from) seen.add(x.from); out.push({ e: x.from, x }); } else out.push({ e: x, x: null }); }
  return out;
}
function tripHTML(q, i, port) {
  const a = q.e || q.x, x = q.x, p = (o) => (o.id[0] === 'f' ? fmt(o.px, FUTDP[o.sym] || 2) : usd(o.px)), h = !x && assetOf(a.id), pnl = x ? x.pnl : h ? h.pl : null, r = x ? x.r : h ? h.plr : null, d = (o) => tText(o.sec, false).replace(/ \d\d:\d\d$/, '');
  return `<li><button type="button" class="row trip" data-i="${i}"><span class="l"><b>${esc(a.sym)}<span class="tag">${x ? '매도 완료' : '보유 중'}</span></b><span>${q.e ? `<em class="${q.e.side}">${q.e.side === 'buy' ? 'B' : 'S'}</em>${p(q.e)}` : ''}${x ? ` <em class="${x.side}">${x.side === 'buy' ? 'B' : 'S'}</em>${p(x)}` : ''}</span><span>${d(a)}${x && q.e ? ` ~ ${d(x)}` : ''} · ${esc(a.how)}</span></span><span class="r"><b class="${pnl != null ? cls(pnl) : ''}">${pnl != null ? sgnUsd(pnl) : '—'}</b><span class="${r != null ? rcls(r) : ''}">${r != null ? pct(r) : ''}</span></span></button></li>`;
}
function statsHTML(list, port) {
  const ex = list.filter((x) => x.exit), win = ex.filter((x) => x.pnl > 0), g = win.reduce((t, x) => t + x.pnl, 0), l = ex.filter((x) => x.pnl < 0).reduce((t, x) => t - x.pnl, 0);
  const cell = (k, v, c) => `<div><span>${k}</span><b class="num ${c || ''}">${v}</b></div>`;
  return `<div class="tv-st">${cell('끝난 매매', ex.length + '건')}${cell('승률', ex.length ? fmt(win.length / ex.length * 100, 0) + '%' : '—')}${cell('실현 손익', ex.length ? sgnUsd(g - l, 0) : '—', cls(g - l))}${cell('이익÷손실', l > 0 ? fmt(g / l, 2) : '—')}</div>`;
}
function renderChart() {
  const el = $('v-chart');
  if (!S || !S.account || !el) return;
  const h = (location.hash || '').slice(1);
  if (h.startsWith('t/')) tvId = decodeURIComponent(h.slice(2));
  const list = chartList();
  if (tvId !== 'port' && !list.some((x) => x.id === tvId)) tvId = 'port';
  if (!el.firstChild) el.innerHTML = '<div class="tv-syms" role="group" aria-label="볼 차트"></div><div class="tv-head"></div><div id="tvRoot"></div><div class="tv-below"></div>';
  if (!TV || TV.id !== tvId) { if (TV) TV.destroy(); TV = new Terminal($('tvRoot'), tvId); }
  else { const tr = tvId === 'port' ? allTrades() : tradesOf(tvId); if (TV.trades !== tr && TV.chart) { TV.trades = tr; TV.sel = null; if (TV.port) { const r = acctBars(TV.tf()); TV.bars = r.bars; TV.main.setData(r.bars.map(TV.pt)); } TV.marks(); } }
  const S1 = el.querySelector('.tv-syms'), sl = S1.scrollLeft;
  S1.innerHTML = [{ id: 'port', short: '포트폴리오' }].concat(list).map((x) => { const tr = x.closed ? tradesOf(x.id).filter((q) => q.exit).reduce((t, q) => t + q.pnl, 0) : null; return `<button type="button" data-id="${esc(x.id)}" aria-pressed="${x.id === tvId}"><b>${esc((x.short || x.title) + (x.id === 'f:MBT' ? ' 선물' : ''))}</b><span class="num" data-ls="${esc(x.id)}">${x.closed ? `<i class="${cls(tr)}">${sgnUsd(tr, 0)}</i>` : ''}</span></button>`; }).join('');
  S1.scrollLeft = sl;
  S1.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => openChart(b.dataset.id)));
  const on = S1.querySelector('[aria-pressed="true"]');
  if (on && (on.offsetLeft < S1.scrollLeft || on.offsetLeft + on.offsetWidth > S1.scrollLeft + S1.clientWidth)) S1.scrollLeft = on.offsetLeft - 16;
  const tr = tvId === 'port' ? allTrades() : tradesOf(tvId), trips = roundTrips(tr), box = el.querySelector('.tv-below');
  box.innerHTML = `${statsHTML(tr)}<div class="band"></div><h2>매매 기록 <span class="count">${trips.length}</span></h2>${trips.length ? `<p class="lnote">누르면 차트에서 산 자리와 판 자리를 보여 줍니다.</p><ul class="list">${trips.map((q, i) => tripHTML(q, i)).join('')}</ul>` : '<p class="empty-row">이 자산의 매매 기록이 없습니다.</p>'}`
    + `<p class="lnote">B·S는 연습 계좌의 실제 체결 기록이고, 봉은 CNBC(코인은 Kraken) 가격이며 시각은 미국 동부 기준입니다. ${tvId[0] === 'f' ? '선물은 근월물을 이은 차트라 체결한 월물의 가격과 다를 수 있습니다. ' : ''}주식은 분할만 반영되고 배당은 빠져 있습니다. 차트: <a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView</a> Lightweight Charts™</p>`;
  box.querySelectorAll('.trip').forEach((b) => b.addEventListener('click', () => { const q = trips[+b.dataset.i], x = q.x || q.e; if (tvId === 'port' && chartList().some((c) => c.id === x.id)) { tvPos.go = x; openChart(x.id); } else TV.focus(x); }));
  chartLive();
}
function chartLive() {
  if (!TV) return;
  TV.live();
  if (tvPos.go && TV.id === tvPos.go.id && TV.chart) { const x = tvPos.go; tvPos.go = null; const y = tradesOf(TV.id).find((q) => q.ms === x.ms && q.side === x.side) || x; TV.focus(y); }
  const el = $('v-chart'), x = TV.x(), hd = el.querySelector('.tv-head');
  if (!x || !hd) return;
  const b = TV.bars, z = b && b[b.length - 1], pv = b && b.length > 1 ? b[b.length - 2].c : null;
  let html;
  if (TV.port) { const t = totalNow(); html = `<span class="nm">내 포트폴리오<small>시작 ${usd(S.capital, 0)}</small></span><span class="pv num"><b>${usd(t)}</b><span class="${cls(t - S.capital)}">${sgnUsd(t - S.capital)} (${pct(t / S.capital - 1)})</span></span>`; }
  else { const px = x.px > 0 ? x.px : z ? z.c : null, dayR = isDay(TV.tf()) && TV.tf() === '1d' && pv ? px / pv - 1 : null; html = `<span class="nm">${esc(x.title)}${x.tag ? `<span class="tag">${esc(x.tag)}</span>` : x.closed ? '<span class="tag">보유 안 함</span>' : ''}<small>${esc(String(x.name).replace(x.title + ' · ', ''))}</small></span><span class="pv num"><b>${pxText(x, px)}</b>${x.pl != null ? `<span class="${cls(x.pl)}">내 손익 ${sgnUsd(x.pl)}${x.plr != null ? ` (${pct(x.plr)})` : ''}</span>` : dayR != null ? `<span class="${rcls(dayR)}">${pct(dayR)}</span>` : ''}</span>`; }
  if (hd.innerHTML !== html) hd.innerHTML = html;
  const M = new Map(assetList().map((q) => [q.id, q]));
  el.querySelectorAll('[data-ls]').forEach((s) => { const q = M.get(s.dataset.ls), id = s.dataset.ls, r = id === 'port' ? totalNow() / S.capital - 1 : q ? q.plr : null; if (r != null) { const t = `<i class="${rcls(r)}">${pct(r)}</i>`; if (s.innerHTML !== t) s.innerHTML = t; } });
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (TV) TV.full(true); if (aTV) aTV.full(true); } });
window.addEventListener('resize', () => { const c = cv('--up'); if (c !== tvPos.up) { tvPos.up = c; if (TV && TV.chart) TV.build(false); if (aTV && aTV.chart) aTV.build(false); } });   // the 색 button

// ── the account screen's own chart: the same library, over the period chosen there; a drag reads any point
let hero = null, heroEl = null;
const dropHero = () => { if (hero) { hero.chart.remove(); hero = null; } };
function heroChart(el, lines, o) {                        // lines: [{data:[{t,v}], color, w, base?}]
  if (hero && (heroEl !== el || !el.isConnected || hero.key !== o.key)) { hero.chart.remove(); hero = null; }
  const L = LightweightCharts;
  if (!hero) {
    el.innerHTML = ''; heroEl = el;
    const chart = L.createChart(el, chartOpts({ handleScroll: false, handleScale: false, localization: { locale: 'ko-KR', timeFormatter: (t) => tText(t, o.day) } }));
    chart.applyOptions({ rightPriceScale: { scaleMargins: o.marks ? { top: 0.24, bottom: 0.32 } : { top: 0.12, bottom: 0.12 } }, timeScale: { timeVisible: !o.day, rightOffset: 0, fixLeftEdge: true, fixRightEdge: true } });
    hero = { chart, key: o.key, s: lines.map((l) => { const fm = o.pct ? { type: 'custom', formatter: (v) => pct(v / 100), minMove: 0.01 }   : { type: 'custom', formatter: (v) => fmt(v, 0), minMove: 1 }, up = cv('--up'), dn = cv('--down');
      return l.base != null ? (o.candle ? chart.addSeries(L.CandlestickSeries, { upColor: up, downColor: dn, wickUpColor: up, wickDownColor: dn, borderVisible: false, priceFormat: fm })
        : chart.addSeries(L.BaselineSeries, { topLineColor: up, bottomLineColor: dn, topFillColor1: alpha(up, 0.28), topFillColor2: alpha(up, 0.02), bottomFillColor1: alpha(dn, 0.02), bottomFillColor2: alpha(dn, 0.28), lineWidth: 2, priceFormat: fm, priceLineVisible: false }))
        : chart.addSeries(L.LineSeries, { color: l.color, lineWidth: l.w || 2, priceFormat: fm, priceLineVisible: false }); }) };
    if (o.marks) { hero.layer = new TradeLayer(); hero.layer.lanes = 18; hero.s[0].attachPrimitive(hero.layer); }
    if (o.base != null) hero.pl = hero.s[0].createPriceLine({ price: o.base, color: cv('--muted'), lineStyle: 2, lineWidth: 1, axisLabelVisible: false, title: '' });
  }
  lines.forEach((l, i) => { hero.s[i].setData(o.candle && l.base != null ? l.data.map((q) => ({ time: q.t, open: q.o, high: q.h, low: q.l, close: q.v })) : l.data.map((q) => ({ time: q.t, value: q.v }))); if (l.base != null && !o.candle) hero.s[i].applyOptions({ baseValue: { type: 'price', price: l.base } }); });
  if (hero.pl) hero.pl.applyOptions({ price: o.base });
  const main = lines[0].data, bars = main.map((q) => ({ t: q.t, c: q.v, h: q.h, l: q.l }));
  if (hero.layer) hero.layer.set(Object.assign({ sel: null }, badges(bars, allTrades(), !!o.candle), { pairs: [] }));
  hero.chart.timeScale().fitContent();
  const ts = hero.chart.timeScale(), at = (e) => { const r = el.getBoundingClientRect(), k = ts.coordinateToLogical(e.clientX - r.left); if (k == null) return; const i = Math.max(0, Math.min(main.length - 1, Math.round(k))); el.dataset.scrub = '1'; hero.chart.setCrosshairPosition(main[i].v, main[i].t, hero.s[0]); o.show(i); };
  const reset = () => { delete el.dataset.scrub; if (hero) hero.chart.clearCrosshairPosition(); drawChart(); };
  el.onpointerdown = at; el.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.buttons) at(e); };
  el.onpointerleave = reset; el.onpointercancel = reset; el.onpointerup = (e) => { if (e.pointerType !== 'mouse') reset(); };
}
