// 자동매매 연습장 — the account's own line: its value over time with every buy and sell on it, for the account screen
// and for the chart screen's first entry.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
const cv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
// chart times are New York clock time written as if it were UTC
const DAY = 86400, daySec = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 1000;
const etSec = (ms) => nySec(ms) + Math.floor((ms % 60e3) / 1000);
// one point a day, or the last trading day's points; the last one is the value now
function acctBars(tf) {
  const a = S.account, eqs = a.equity, L = eqs[eqs.length - 1], flat1 = (q) => ({ time: q.t, open: q.c, high: q.c, low: q.c, close: q.c, volume: 0 }), out = [];
  if (tf === '5m') {
    const add = (t, c) => { const z = out[out.length - 1]; if (z && t <= z.t) z.c = c; else out.push({ t, c }); };
    for (const x of a.intraday || []) { const ms = etMs(S.asOf.date, x.t); add(etSec(ms), x.eq + cryptoAt(ms) + derivAtT(x.t)); }
    add(etSec(Date.now()), totalNow());
    return out.map(flat1);
  }
  if (!L) return [];
  out.push({ t: daySec(eqs[0].date) - DAY, c: S.capital }, ...eqs.map((e) => ({ t: daySec(e.date), c: e.eq + otherAt(e) })));
  const now = Math.floor(etSec(Date.now()) / DAY) * DAY;
  if (now > daySec(L.date)) out.push({ t: now, c: totalNow() }); else out[out.length - 1].c = totalNow();
  return out.map(flat1);
}
const acctBase = (tf) => { const e = S.account.equity; return tf === '5m' && e.length > 1 ? e[e.length - 2].eq + otherAt(e[e.length - 2]) : S.capital; };
// every fill of every asset, each knowing whose it is (m.x); a coin held in two forms gives its fill once
function allMarks() {
  if (allMarks.s === S && allMarks.c === CV && allMarks.v) return allMarks.v;
  const seen = new Set(), out = [], list = symList().filter((x) => !x.index && !x.acct), have = new Set(list.map((x) => x.id));
  for (const o of S.orders || []) if (o.pb === 'bd' && !have.has('b:' + o.sym)) { have.add('b:' + o.sym); list.push({ id: 'b:' + o.sym, title: o.sym, name: o.name, unit: '$', dp: 2, nochart: true }); }
  for (const x of list) for (const m of marksOf(x)) { const k = [x.id.startsWith('p:') ? 'c:' + x.id.slice(2).split(':')[0] : x.id, m.ms, m.side, m.px, m.qty].join('|'); if (!seen.has(k)) { seen.add(k); out.push(Object.assign({}, m, { x })); } }
  out.sort((a, b) => a.ms - b.ms);
  Object.assign(allMarks, { s: S, c: CV, v: out });
  return out;
}
// the fills on the account's line: one label a bar and side, with how many
function acctMarks(bars, at) {
  const by = new Map();
  for (const m of allMarks()) {
    const i = at(bars, m.ms); if (i < 0) continue;
    const b = bars[i], k = b.time + m.side, g = by.get(k);
    if (g) { g.n++; g.items.push(m); } else by.set(k, { time: b.time, low: b.low, high: b.high, side: m.side, px: b.close, n: 1, items: [m], pnl: null, key: k, tail: '' });
  }
  return [...by.values()].sort((a, b) => a.time - b.time);
}

// ── the account screen's chart, over the period chosen there; a drag reads any point
let hero = null, heroEl = null;
const dropHero = () => { if (hero) { hero.chart.remove(); hero = null; } };
function heroChart(el, lines, o) {                        // lines: [{data:[{t,v}], color, w, base?}]
  const L = window.LightweightCharts;
  if (!L) { el.innerHTML = '<div class="empty">차트를 그리는 파일을 받지 못했습니다. 새로 고침해 주세요.</div>'; return; }
  if (hero && (heroEl !== el || !el.isConnected || hero.key !== o.key)) dropHero();
  const c = { bg: cv('--bg'), ink: cv('--ink'), up: cv('--up'), down: cv('--down'), buy: cv('--buy'), sell: cv('--sell'), font: getComputedStyle(document.body).fontFamily };
  if (!hero) {
    el.innerHTML = ''; heroEl = el;
    const chart = L.createChart(el, chartLook({ handleScroll: false, handleScale: false, localization: { locale: 'ko-KR', timeFormatter: (t) => barLabel(t, o.day) } }));
    chart.applyOptions({ rightPriceScale: { scaleMargins: o.marks ? { top: 0.24, bottom: 0.26 } : { top: 0.12, bottom: 0.12 } }, timeScale: { timeVisible: !o.day, rightOffset: 0, fixLeftEdge: true, fixRightEdge: true } });
    const fm = o.pct ? { type: 'custom', formatter: (v) => pct(v / 100), minMove: 0.01 } : { type: 'custom', formatter: (v) => fmt(v, 0), minMove: 1 };
    hero = { chart, key: o.key, s: lines.map((l) => (l.base == null ? chart.addSeries(L.LineSeries, { color: l.color, lineWidth: l.w || 2, priceFormat: fm, priceLineVisible: false })
      : o.candle ? chart.addSeries(L.CandlestickSeries, { upColor: c.up, downColor: c.down, wickUpColor: c.up, wickDownColor: c.down, borderVisible: false, priceFormat: fm })
        : chart.addSeries(L.BaselineSeries, Object.assign(baseLook(c), { priceFormat: fm, priceLineVisible: false })))) };
    if (o.marks) { hero.sig = new SigLayer(); hero.sig.lanes = { top: 8 }; hero.s[0].attachPrimitive(hero.sig); }
    if (o.base != null) hero.pl = hero.s[0].createPriceLine({ price: o.base, color: cv('--muted'), lineStyle: 2, lineWidth: 1, axisLabelVisible: false, title: '' });
  }
  lines.forEach((l, i) => { hero.s[i].setData(o.candle && l.base != null ? l.data.map((q) => ({ time: q.t, open: q.o, high: q.h, low: q.l, close: q.v })) : l.data.map((q) => ({ time: q.t, value: q.v }))); if (l.base != null && !o.candle) hero.s[i].applyOptions({ baseValue: { type: 'price', price: l.base } }); });
  if (hero.pl) hero.pl.applyOptions({ price: o.base });
  const main = lines[0].data;
  if (hero.sig) {
    // a day's bar holds that day's fills; within a day, the last point that had come by then
    const at = (bars, ms) => { const t = o.day ? Math.floor(nySec(ms) / DAY) * DAY : nySec(ms); if (!bars.length || t < bars[0].time) return -1; let i = 0; while (i + 1 < bars.length && bars[i + 1].time <= t) i++; return i; };
    hero.sig.set(acctMarks(main.map((q) => ({ time: q.t, low: q.l != null ? q.l : q.v, high: q.h != null ? q.h : q.v, close: q.v })), at), [], c);
  }
  hero.chart.timeScale().fitContent();
  const ts = hero.chart.timeScale(), at = (e) => { const r = el.getBoundingClientRect(), k = ts.coordinateToLogical(e.clientX - r.left); if (k == null) return; const i = Math.max(0, Math.min(main.length - 1, Math.round(k))); el.dataset.scrub = '1'; hero.chart.setCrosshairPosition(main[i].v, main[i].t, hero.s[0]); o.show(i); };
  const reset = () => { delete el.dataset.scrub; if (hero) hero.chart.clearCrosshairPosition(); drawChart(); };
  el.onpointerdown = at; el.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.buttons) at(e); };
  el.onpointerleave = reset; el.onpointercancel = reset; el.onpointerup = (e) => { if (e.pointerType !== 'mouse') reset(); };
}
