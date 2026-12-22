// 자동매매 연습장 — helpers, account state, the account chart and index comparison.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, d = 2) => Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = (v, d = 2) => (v < 0 ? '−$' : '$') + fmt(v, d);
// the account figure as a brokerage app shows it: the dollars large, the cents a step down
const bigUsd = (v) => { const t = usd(v), i = t.lastIndexOf('.'); return i < 0 ? esc(t) : `${esc(t.slice(0, i))}<small>${esc(t.slice(i))}</small>`; };
const setBig = (el, v) => { if (el) el.innerHTML = bigUsd(v); };
const sgnUsd = (v, d = 2) => (v >= 0.005 ? '+$' : v <= -0.005 ? '−$' : '$') + fmt(v, d);
const pct = (v, d = 2) => (v >= 0.00005 ? '+' : v <= -0.00005 ? '−' : '') + fmt(v * 100, d) + '%';
const cls = (v) => (v >= 0.005 ? 'up' : v <= -0.005 ? 'down' : '');
const rcls = (v) => (v >= 0.00005 ? 'up' : v <= -0.00005 ? 'down' : '');      // for returns shown by pct()
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const dLabel = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일 (${WD[new Date(d + 'T12:00:00Z').getUTCDay()]})`;
const PB = { bo: '돌파', pb: '눌림목', dt: '단타', bd: '채권', hedge: '헷지', ch: '차트', cs: '차트 공매도', mo: '모멘텀', ea: '실적', rt: '돌파 눌림', lt: '장기 돌파' };
const PB_LONG = { rt: '저항선 돌파 뒤 눌림목', lt: '장기(2년) 저항선 돌파', ea: '실적 서프라이즈 추세', mo: '모멘텀(12-1개월)', c_mr: '코인 평균회귀', c_mm: '코인 시장 조성', bo: '신고가 돌파', pb: '추세 눌림목', dt: '당일 단타', bd: '채권 추세', sb: '하락 돌파 공매도', hedge: '하락 대비 헷지', ch: '차트 저항 돌파', cs: '차트 지지 이탈 공매도', c_scalp: '코인 초단타', c_trend: '코인 추세', c_tok: '토큰 주식' };
// the stock book's hedge: the inverse S&P 500 or US Treasuries (kind), chosen each evening (engine.js hedge team)
const HEDGE = { inv: { sym: 'SH', name: 'S&P 500 인버스(SH)', does: 'S&amp;P 500이 내리면 이익' }, bond: { sym: 'IEF', name: '미국 10년 국채', does: '국채값이 오르면 이익(주식과 반대로 움직일 때)' } };
const hedgeOf = (h) => HEDGE[(h && h.kind) || 'inv'] || HEDGE.inv;
const VIEWS = ['chart', 'account', 'fills', 'profit', 'team'];
const TITLES = { chart: '차트', account: '통합계좌', fills: '체결내역', profit: '수익', team: 'AI 운용' };
// NYSE full holidays and 1 PM early closes for any year, from the exchange's standing rules (unscheduled closures,
// such as a national day of mourning, are not known in advance)
function nyseCal(y) {
  const iso = (m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  const wd = (m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const nth = (m, w, n) => { let d = 1 + ((w - wd(m, 1) + 7) % 7) + (n - 1) * 7; return iso(m, d); };
  const last = (m, w) => { const dim = new Date(Date.UTC(y, m, 0)).getUTCDate(); return iso(m, dim - ((wd(m, dim) - w + 7) % 7)); };
  const obs = (m, d) => (wd(m, d) === 6 ? iso(m, d - 1) : wd(m, d) === 0 ? iso(m, d + 1) : iso(m, d));
  // Easter (anonymous Gregorian algorithm), Good Friday two days before
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d0 = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d0 - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m0 = Math.floor((a + 11 * h + 22 * l) / 451);
  const em = Math.floor((h + l - 7 * m0 + 114) / 31), ed = ((h + l - 7 * m0 + 114) % 31) + 1;
  const hol = [wd(1, 1) === 6 ? null : obs(1, 1), nth(1, 1, 3), nth(2, 1, 3), new Date(Date.UTC(y, em - 1, ed - 2)).toISOString().slice(0, 10), last(5, 1), obs(6, 19), obs(7, 4), nth(9, 1, 1), nth(11, 4, 4), obs(12, 25)].filter(Boolean);
  const tg = nth(11, 4, 4), early = [new Date(Date.parse(tg + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)];
  if (wd(7, 4) >= 2 && wd(7, 4) <= 5) early.push(iso(7, 3));
  if (wd(12, 24) >= 1 && wd(12, 24) <= 4) early.push(iso(12, 24));
  return { hol, early };
}
const nyseOf = (date) => nyseCal(+date.slice(0, 4));
let S = null, period = 'day', filter = 'all', range = null;
let RD = null;   // data/rd.json: the daily research log and the latest backtest

function nyNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}
function marketOpen() {
  const n = nyNow(), wd = new Date(n.date + 'T12:00:00Z').getUTCDay();
  if (wd === 0 || wd === 6 || nyseOf(n.date).hol.includes(n.date)) return false;
  return n.hm >= '09:30' && n.hm < (nyseOf(n.date).early.includes(n.date) ? '13:00' : '16:00');
}
const clock = (iso) => { try { return new Intl.DateTimeFormat('ko-KR', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)); } catch (e) { return ''; } };
function setLive() {
  const on = marketOpen(), lq = Object.values(LQ).reduce((m, q) => Math.max(m, q.t || 0), 0), fresh = Date.now() - lq < 120e3;
  $('live').className = 'live' + (on || fresh || (funded() && wsOk) ? ' on' : '');
  // the account file's own time, with its date whenever that is not today in New York (an old copy must not look current)
  const bt = S ? Date.parse(S.built) || 0 : 0, bd = bt ? etDate(bt) : '', old = bd && bd !== nyNow().date;
  $('live').lastElementChild.textContent = S ? `${on ? '장중' : '장 마감'}${fresh || wsOk ? ' · 실시간' : funded() ? ' · 코인 24시간' : ''} · ${old ? `${md(bd)} ${clock(new Date(bt).toISOString())} 기준` : clock(new Date(Math.max(lq, bt)).toISOString())}` : '불러오는 중';
}

// ── tabs
const viewKey = () => { const h = (location.hash || '#chart').slice(1); return h.startsWith('a/') ? 'chart' : VIEWS.includes(h) ? h : 'chart'; };
function showView() {
  const v = viewKey();
  document.querySelectorAll('.tabbar a').forEach((a) => a.setAttribute('aria-current', a.dataset.v === v ? 'page' : 'false'));
  document.querySelectorAll('section.view').forEach((s) => s.classList.toggle('on', s.id === 'v-' + v));
  $('title').textContent = TITLES[v];
  document.body.classList.toggle('on-chart', v === 'chart');   // the chart has its own head and the full width
  if (v === 'account') drawChart();
  if (v === 'chart') renderChart();
  setLive();
}
// a chart opened from a list goes back to the same place in that list
let lastV = null, aBack = false;
const scrollAt = {};
window.addEventListener('hashchange', () => {
  const prev = lastV || 'chart', v = viewKey();
  scrollAt[prev] = window.scrollY;
  aBack = v === 'chart' && (location.hash || '').startsWith('#a/') ? (prev !== 'chart' ? true : aBack) : false;
  renderChart.done = null;   // the same trade opened again is shown again
  if (v === 'profit' && S && S.account) renderProfit();                  // drawn at the prices of now, like the account's total
  showView();
  window.scrollTo(0, prev === 'chart' && v !== 'chart' && scrollAt[v] != null ? scrollAt[v] : 0);
  lastV = v;
});

// ── account value over the chosen period
// ── the crypto account (its own file, saved every 2 minutes) and live prices from Coinbase's public feed
let CV = null, ws = null, wsOk = false, lastTick = 0;
const live = {};
const funded = () => !!(CV && CV.funded > 0);
const coinPx = (c) => (live[c] > 0 ? live[c] : CV && CV.last && CV.last[c] > 0 ? CV.last[c] : 0);
// a perpetual future: its margin plus the move since entry (fees and funding were paid from the dollars), coins at the live price
// a perpetual future's id: its coin and its method (a trend and a mean-reversion perpetual can hold the same coin)
const perpId = (x) => 'p:' + x.c + ':' + (x.s || (x.tok ? 'tok' : 'trend'));
const perpVal = (p) => (p.margin || 0) + p.side * p.qty * ((!p.tok && live[p.c] > 0 ? live[p.c] : p.px || p.entry) - p.entry);
const cryptoLive = () => (funded() ? CV.usd + (CV.hold || []).reduce((t, h) => t + h.qty * coinPx(h.c), 0) + (CV.toks || []).reduce((t, x) => t + (x.value || 0), 0)
  + (CV.perps || []).reduce((t, p) => t + perpVal(p), 0) : 0);   // dollars, coins at live prices, tokens as last saved, perpetual futures
function cryptoAt(ms) {                 // the crypto account's value at a time (0 before its money arrived)
  if (!funded()) return 0;
  const pick = (list) => { let v = null; for (const [t, e] of list || []) { if (t <= ms) v = e; else break; } return v; };
  const m = CV.eqMin || [];
  const v = m.length && ms >= m[0][0] ? pick(m) : pick(CV.eqHour);
  if (v != null) return v;
  // before its first record: the account had just started again (the owner's reset), so its first value, not zero
  const f = m[0] || (CV.eqHour || [])[0];
  return f ? f[1] : 0;
}
function etMs(d, hm) {                  // a New York date and HH:MM as a moment
  const [H, M] = String(hm || '16:00').split(':').map(Number);
  const guess = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), H + 5, M);
  const h = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(guess));
  return h === H ? guess : guess - 3600e3;
}
const rowMs = (e) => etMs(e.date, e.time || '16:00');
const stockNow = () => { const a = S.account, l = a.equity[a.equity.length - 1]; return (l ? l.eq : S.capital || 0) + (a.flowsAfter || 0) + (a.liveD || 0); };   // no closes yet: the starting money
// money between the parts of the account: left the stock book but not yet in the 24-hour part, or the reverse
const inTransit = () => { const got = new Set(((CV && CV.transfers) || []).map((t) => t.id)); return ((S && S.alloc && S.alloc.transfers) || []).reduce((x, t) => x + (t.to === 'crypto' && t.stockDone && !got.has(t.id) ? t.amount : t.from === 'crypto' && !t.stockDone && got.has(t.id) ? t.amount : 0), 0); };
const derivNow = () => (S && S.deriv ? S.deriv.eq + (S.deriv.liveD || 0) : 0);
function derivAt(date) {               // futures, options and ELS at a day's close (before that evening's money moves)
  const h = (S && S.deriv && S.deriv.hist) || [];
  let v = 0;
  for (const r of h) { if (r.date < date) v = r.eq; else { if (r.date === date) v = r.pre != null ? r.pre : r.eq; break; } }
  return v;
}
const hasCoin = () => funded() || inTransit() > 0 || derivNow() > 0;
const coinTotal = () => cryptoLive() + inTransit();
const totalNow = () => stockNow() + derivNow() + coinTotal();
const otherAt = (e) => cryptoAt(rowMs(e)) + derivAt(e.date);   // the parts other than the stock book at a row's time
function derivAtT(t) {                 // futures, options and ELS during the last day: the value saved at each run up to that time
  const pts = (S && S.deriv && S.deriv.intra) || [];
  let v = null;
  for (const [tt, e] of pts) { if (tt <= t) v = e; else break; }
  return v != null ? v : pts.length ? pts[0][1] : derivAt(S.asOf.date);
}
const md = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;
const rowLabel = (e) => (e.prov ? `${dLabel(e.date)} ${e.time} 기준` : dLabel(e.date));
const periodName = () => (period === 'custom' && range ? (range.from === range.to ? md(range.from) : `${md(range.from)}~${md(range.to)}`) : { day: '최근 거래일', week: '1주', month: '1개월', all: '시작 후' }[period]);
// the account's closes in the chosen period, and the close just before it (none when the period starts on day one)
function dailyWindow() {
  const eqs = S.account.equity;
  let i0 = 0, i1 = eqs.length - 1;
  if (period === 'day') i0 = Math.max(0, eqs.length - 1);
  else if (period === 'week' || period === 'month') i0 = Math.max(0, eqs.length - (period === 'week' ? 5 : 21));
  else if (period === 'custom' && range) {
    i0 = eqs.findIndex((e) => e.date >= range.from);
    i1 = -1;
    for (let i = eqs.length - 1; i >= 0; i--) if (eqs[i].date <= range.to) { i1 = i; break; }
  }
  if (i0 < 0 || i1 < i0) return null;
  return { rows: eqs.slice(i0, i1 + 1), before: i0 > 0 ? eqs[i0 - 1] : null };
}
function series() {
  const a = S.account, eqs = a.equity;
  const prevClose = eqs.length > 1 ? eqs[eqs.length - 2].eq : S.capital;
  const nowPt = (pts) => { if (hasCoin() && (period !== 'custom' || !range || range.to >= eqs[eqs.length - 1].date)) pts.push({ label: '지금', v: totalNow() }); return pts; };
  if (period === 'day') {
    const pts = (a.intraday || []).map((x) => ({ label: `${dLabel(S.asOf.date)} ${x.t}`, v: x.eq + (cryptoAt(etMs(S.asOf.date, x.t)) + derivAtT(x.t)) }));
    const lastRow = eqs[eqs.length - 1];
    if (pts.length >= 2 && !S.asOf.prov && lastRow.date === S.asOf.date) pts.push({ label: `${dLabel(lastRow.date)} 종가`, v: lastRow.eq + otherAt(lastRow) });
    if (pts.length >= 2) return { pts: nowPt(pts), base: prevClose + (eqs.length > 1 ? otherAt(eqs[eqs.length - 2]) : 0), name: S.asOf.prov ? '오늘' : '최근 거래일' };
  }
  const w = dailyWindow();
  if (!w) return { pts: [], base: 0, name: periodName(), none: true };
  const pts = [w.before ? { label: `${dLabel(w.before.date)} 종가`, v: w.before.eq + otherAt(w.before) } : { label: '시작', v: S.capital }].concat(w.rows.map((e) => ({ label: rowLabel(e), v: e.eq + otherAt(e) })));
  return { pts: nowPt(pts), base: pts[0].v, name: periodName() };
}
function heroChange(v, base, when) {
  const d = v - base;
  const k = cls(d), tri = k === 'up' ? '<i aria-hidden="true">▲</i><span class="vh">상승 </span>' : k === 'down' ? '<i aria-hidden="true">▼</i><span class="vh">하락 </span>' : '';
  return `<span class="${k}">${tri}${usd(Math.abs(d))} (${pct(base ? d / base : 0)})</span><span class="when">${esc(when)}</span>`;
}
// ── index comparison, like TradingView's compare: the account and each chosen index as % change from the same start
// the indexes come with the data (indexes.js); each chosen index keeps its colour until it is turned off
const SLOTS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)'], CMP_MAX = 4;
const IDX = () => ((S && S.compare && S.compare.list) || [{ k: 'spx', name: 'S&P 500', chip: 'S&P 500' }, { k: 'ndx', name: '나스닥 100', chip: '나스닥 100' }, { k: 'dji', name: '다우존스', chip: '다우' }]);
const loadLS = (key, d) => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
let cmp = (() => { const v = loadLS('cmp', []); return Array.isArray(v) ? v.slice(0, CMP_MAX) : []; })();
let cmpCol = (() => { const v = loadLS('cmpCol', {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })();
const takeSlot = (k) => { const used = new Set(cmp.filter((x) => x !== k).map((x) => cmpCol[x])); let i = 0; while (used.has(i)) i++; cmpCol[k] = i; };
cmp.forEach((k) => { if (cmpCol[k] == null) takeSlot(k); });
const colOf = (k) => SLOTS[(cmpCol[k] || 0) % SLOTS.length];
const saveCmp = () => { try { localStorage.setItem('cmp', JSON.stringify(cmp)); localStorage.setItem('cmpCol', JSON.stringify(cmpCol)); } catch (e) { /* storage off: keep it for this visit */ } };
const hasIdx = (k) => { const C = S && S.compare; return !!C && ((C.daily || []).some((r) => r[k] != null) || (C.intraday || []).some((r) => r[k] != null)); };
function cmpSeries(keys) {
  const a = S.account, C = S.compare || {}, eqs = a.equity;
  const pick = (row, k) => (row && row[k] != null ? row[k] : null);
  if (period === 'day') {
    const rows = a.intraday || [];
    if (rows.length >= 2) {
      const byT = new Map((C.intraday || []).map((r) => [r.t, r]));
      const daily = C.daily || [], prevRow = daily.length > 1 ? daily[daily.length - 2] : null;
      const base = { acct: eqs.length > 1 ? eqs[eqs.length - 2].eq + otherAt(eqs[eqs.length - 2]) : S.capital };
      keys.forEach((k) => { base[k] = pick(C.prev, k) || pick(prevRow, k); });
      const pts = rows.map((r) => { const o = { label: `${dLabel(S.asOf.date)} ${r.t}`, acct: r.eq + (cryptoAt(etMs(S.asOf.date, r.t)) + derivAtT(r.t)) }; keys.forEach((k) => { o[k] = pick(byT.get(r.t), k); }); return o; });
      return { pts, base, name: S.asOf.prov ? '오늘' : '최근 거래일', baseLabel: '전일 종가' };
    }
  }
  const w = dailyWindow();
  if (!w) return { pts: [], base: {}, name: periodName(), none: true };
  const byD = new Map((C.daily || []).map((r) => [r.date, r]));
  const mk = (e, label) => { const o = { label: label || rowLabel(e), acct: e.eq + otherAt(e) }; keys.forEach((k) => { o[k] = pick(byD.get(e.date), k); }); return o; };
  const all = (w.before ? [mk(w.before, `${dLabel(w.before.date)} 종가`)] : []).concat(w.rows.map((e) => mk(e)));
  // one common start: the first point where the account and every chosen index have a value
  let b = all.findIndex((p) => keys.every((k) => p[k] != null));
  if (b < 0) b = 0;
  const pts = all.slice(b);
  const base = { acct: pts[0].acct };
  keys.forEach((k) => { const f = pts.find((p) => p[k] != null); base[k] = f ? f[k] : null; });
  return { pts, base, name: periodName(), baseLabel: pts[0].label };
}
function drawCompare(el, keys) {
  const sr = cmpSeries(keys), pts = sr.pts, lg = $('cmpLegend');
  const W = Math.floor(el.clientWidth), H = Math.floor(el.clientHeight);
  if (!W || !H) return;
  if (sr.none || !pts.length) { noDays(el); lg.hidden = true; return; }
  const lines = [{ k: 'acct', name: '내 계좌', col: 'var(--ink)', w: 2.4 }].concat(keys.map((k) => { const d = IDX().find((x) => x.k === k) || { name: k }; return { k, name: d.name, col: colOf(k), w: 2 }; }));
  const ret = (p, k) => (p && p[k] != null && sr.base[k] ? p[k] / sr.base[k] - 1 : null);
  const lastAt = (k, upto) => { for (let i = upto; i >= 0; i--) if (ret(pts[i], k) != null) return i; return -1; };
  const legend = (i, when) => {
    lg.hidden = false;
    lg.innerHTML = lines.map((l) => { const j = lastAt(l.k, i), v = j < 0 ? null : ret(pts[j], l.k);
      return `<li><i class="key" style="background:${l.col}"></i><span>${esc(l.name)}</span><b class="${v == null ? '' : rcls(v)}">${v == null ? '-' : pct(v)}</b></li>`; }).join('') + `<li class="when">${esc(when)} · ${esc(sr.baseLabel || '같은 출발점')} 대비 수익률</li>`;
  };
  const end = pts.length - 1;
  setBig($('heroValue'), pts[end].acct);
  $('heroChange').innerHTML = heroChange(pts[end].acct, sr.base.acct, sr.name);
  legend(end, sr.name);
  if (pts.length < 2) { el.innerHTML = '<div class="empty">비교할 기록이 아직 부족합니다</div>'; return; }
  let lo = 0, hi = 0;
  for (const p of pts) for (const l of lines) { const v = ret(p, l.k); if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  const padV = (hi - lo) * 0.12 || 0.001; lo -= padV; hi += padV;
  const L = 20, R = 20, T = 12, B = 30;
  const x = (i) => L + (i / (pts.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = (k) => { let d = '', pen = false; pts.forEach((p, i) => { const v = ret(p, k); if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; }); return d; };
  const order = lines.slice(1).concat(lines[0]);           // the account is drawn last, on top
  const y0 = y(0).toFixed(1);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">
    <line x1="${L}" x2="${W - R}" y1="${y0}" y2="${y0}" stroke-width="1" style="stroke:var(--line)"/>
    ${order.map((l) => `<path d="${path(l.k)}" fill="none" stroke-width="${l.w}" stroke-linejoin="round" stroke-linecap="round" style="stroke:${l.col}"/>`).join('')}
    <line class="cur" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke-width="1" style="stroke:var(--muted);display:none"/>
    ${order.map((l) => { const i = lastAt(l.k, end); return i < 0 ? '' : `<circle class="dot" data-k="${l.k}" cx="${x(i).toFixed(1)}" cy="${y(ret(pts[i], l.k)).toFixed(1)}" r="4" stroke-width="2" style="fill:${l.col};stroke:var(--bg)"/>`; }).join('')}
    <text x="${L}" y="${H - 6}" class="cax">${esc(shortLabel(pts[0].label))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end" class="cax">${esc(shortLabel(pts[end].label))}</text></svg>`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${sr.name} 수익률 비교: ` + lines.map((l) => { const j = lastAt(l.k, end); return `${l.name} ${j < 0 ? '기록 없음' : pct(ret(pts[j], l.k))}`; }).join(', '));
  const svg = el.querySelector('svg'), cur = svg.querySelector('.cur'), dots = svg.querySelectorAll('.dot');
  const at = (clientX) => {
    const r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(end, Math.round(((clientX - r.left) / r.width * W - L) / (W - L - R) * end)));
    cur.setAttribute('x1', x(i)); cur.setAttribute('x2', x(i)); cur.style.display = '';
    dots.forEach((d) => { const v = ret(pts[i], d.dataset.k); d.style.display = v == null ? 'none' : ''; if (v != null) { d.setAttribute('cx', x(i)); d.setAttribute('cy', y(v)); } });
    setBig($('heroValue'), pts[i].acct);
    $('heroChange').innerHTML = heroChange(pts[i].acct, sr.base.acct, pts[i].label);
    legend(i, pts[i].label);
  };
  const reset = () => drawChart();
  el.onpointerdown = (e) => at(e.clientX);
  el.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.buttons) at(e.clientX); };
  el.onpointerleave = reset;
  el.onpointerup = (e) => { if (e.pointerType !== 'mouse') reset(); };
  el.onpointercancel = reset;
}
function noDays(el) {
  const eqs = S.account.equity, last = eqs[eqs.length - 1];
  setBig($('heroValue'), totalNow());
  $('heroChange').innerHTML = `<span class="when" style="margin-left:0">${esc(periodName())}</span>`;
  el.innerHTML = '<div class="empty">고른 기간에 거래일이 없습니다</div>';
}
// a short date or time for the chart's ends: '11/18' or '15:50'
function shortLabel(l) { const t = /(\d{1,2}:\d{2})/.exec(l || ''); if (t) return t[1]; const d = /(\d+)월 (\d+)일/.exec(l || ''); return d ? `${d[1]}/${d[2]}` : (l || ''); }
let hType = (() => { try { return localStorage.getItem('pt.htype') === 'candle' ? 'candle' : 'line'; } catch (e) { return 'line'; } })();
// candles from the account's value points: each bar opens where the previous one closed (about 40 bars a chart)
function hBars(pts) {
  const n = pts.length, k = Math.max(1, Math.ceil(n / 40)), out = [];
  let prev = pts[0].v;
  for (let i = 0; i < n; i += k) {
    const g = pts.slice(i, i + k), c = g[g.length - 1].v, vs = g.map((p) => p.v).concat([prev]);
    out.push({ i0: i, i1: Math.min(n - 1, i + k - 1), o: prev, c, h: Math.max(...vs), l: Math.min(...vs) });
    prev = c;
  }
  return out;
}
// round steps for the value axis, and its labels with enough digits to tell two lines apart: $998.4K
const niceStep = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v || 1))), m = v / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
const axisUsd = (v, step) => { const d = step < 100 ? 2 : step < 1000 ? 1 : 0; return Math.abs(v) >= 1e4 ? `$${(v / 1e3).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}K` : usd(v, 0); };
function drawChart() {
  const el = document.querySelector('#v-account .chart');
  if (!el || !S || !S.account) return;
  const keys = cmp.filter(hasIdx);
  if (keys.length) return drawCompare(el, keys);
  if ($('cmpLegend')) $('cmpLegend').hidden = true;
  const sr = series(), pts = sr.pts;
  const W = Math.floor(el.clientWidth), H = Math.floor(el.clientHeight);
  if (!W || !H) return;
  if (sr.none) { noDays(el); return; }
  const end = pts[pts.length - 1].v;
  setBig($('heroValue'), end);
  $('heroChange').innerHTML = heroChange(end, sr.base, sr.name);
  if (pts.length < 2) { el.innerHTML = '<div class="empty">매매가 시작되면 그래프가 그려집니다</div>'; return; }
  const vals = pts.map((p) => p.v).concat([sr.base]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  // a quiet stretch stays flat: the scale never spans less than 1% of the account, so a $600 move on $1,000,000 is a
  // small step rather than a cliff from the top to the bottom of the chart
  const minSpan = Math.abs((hi + lo) / 2) * 0.01;
  if (hi - lo < minSpan) { const mid = (hi + lo) / 2; lo = mid - minSpan / 2; hi = mid + minSpan / 2; }
  const padV = (hi - lo) * 0.12 || Math.max(1, hi * 0.0005); lo -= padV; hi += padV;
  const L = 12, R = 74, T = 26, B = 30;   // the value axis on the right, like the price chart
  const x = (i) => L + (i / (pts.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const col = end >= sr.base ? 'var(--up)' : 'var(--down)';
  let iHi = 0, iLo = 0; pts.forEach((p, i) => { if (p.v > pts[iHi].v) iHi = i; if (p.v < pts[iLo].v) iLo = i; });
  const tag = (i, txt, above) => { const tx = Math.max(L, Math.min(W - R, x(i))), anchor = tx < W * 0.2 ? 'start' : tx > W * 0.8 ? 'end' : 'middle';
    return `<text x="${tx.toFixed(1)}" y="${(above ? y(pts[i].v) - 9 : y(pts[i].v) + 20).toFixed(1)}" text-anchor="${anchor}" class="ctag">${txt}</text>`; };
  const marks = (iHi !== iLo ? tag(iHi, '최고 ' + usd(pts[iHi].v, 0), true) + tag(iLo, '최저 ' + usd(pts[iLo].v, 0), false) : '')
    + `<text x="${L}" y="${H - 6}" class="cax">${esc(shortLabel(pts[0].label))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end" class="cax">${esc(shortLabel(pts[pts.length - 1].label))}</text>`;
  const d = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.v).toFixed(1)).join('');
  const yb = y(sr.base).toFixed(1);
  const step = niceStep((hi - lo) / 4), xa = W - R + 12, grid = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    const gy = y(v).toFixed(1);
    grid.push(`<line x1="0" x2="${W - R + 6}" y1="${gy}" y2="${gy}" class="cgrid"/>` + (Math.abs(y(v) - y(end)) > 18 ? `<text x="${xa}" y="${(y(v) + 4).toFixed(1)}" class="cval">${axisUsd(v, step)}</text>` : ''));
  }
  const now = `<rect x="${W - R + 6}" y="${(y(end) - 11).toFixed(1)}" width="${R - 6}" height="22" rx="3" style="fill:${end >= sr.base ? 'var(--up-tag)' : 'var(--down-tag)'}"/><text x="${xa}" y="${(y(end) + 4.5).toFixed(1)}" class="cval now">${axisUsd(end, step)}</text>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">${grid.join('')}
    <line x1="${L}" x2="${W - R}" y1="${yb}" y2="${yb}" stroke-width="1.2" stroke-dasharray="2 5" style="stroke:var(--muted)"/>
    ${hType === 'candle' ? (() => { const bs = hBars(pts), bw = Math.max(2, Math.min(14, ((W - L - R) / bs.length) * 0.62));
      return bs.map((b) => { const cx = x((b.i0 + b.i1) / 2), up = b.c >= b.o, c2 = up ? 'var(--up)' : 'var(--down)', y1 = y(Math.max(b.o, b.c)), y2 = y(Math.min(b.o, b.c));
        return `<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${y(b.h).toFixed(1)}" y2="${y(b.l).toFixed(1)}" stroke-width="1.4" style="stroke:${c2}"/><rect x="${(cx - bw / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, y2 - y1).toFixed(1)}" rx="1.5" style="fill:${c2}"/>`; }).join(''); })()
      : `<path d="${d}" fill="none" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" style="stroke:${col}"/>`}
    <line class="cur" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke-width="1" style="stroke:var(--muted);display:none"/>
    <circle class="dot" cx="${x(pts.length - 1).toFixed(1)}" cy="${y(end).toFixed(1)}" r="5" stroke-width="2.5" style="fill:${col};stroke:var(--bg)"/>${marks}${now}</svg>`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${sr.name} 계좌 금액 ${usd(pts[0].v)}에서 ${usd(end)}, 최고 ${usd(pts[iHi].v)}, 최저 ${usd(pts[iLo].v)}`);
  // touch or hover to read any point
  const svg = el.querySelector('svg'), cur = svg.querySelector('.cur'), dot = svg.querySelector('.dot');
  const at = (clientX) => {
    const r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(pts.length - 1, Math.round(((clientX - r.left) / r.width * W - L) / (W - L - R) * (pts.length - 1))));
    cur.setAttribute('x1', x(i)); cur.setAttribute('x2', x(i)); cur.style.display = '';
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(pts[i].v));
    setBig($('heroValue'), pts[i].v);
    $('heroChange').innerHTML = heroChange(pts[i].v, sr.base, pts[i].label);
  };
  const reset = () => drawChart();
  el.onpointerdown = (e) => at(e.clientX);
  el.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.buttons) at(e.clientX); };
  el.onpointerleave = reset;
  el.onpointerup = (e) => { if (e.pointerType !== 'mouse') reset(); };
  el.onpointercancel = reset;
}
let rz = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(drawChart); });
