// 자동매매 연습장 — start-up: live ticking, rendering, loading and refreshing the data.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
function tick() {
  const now = Date.now(), wait = 1000 - (now - lastTick);
  if (wait > 0) { if (!tickT) tickT = setTimeout(() => { tickT = 0; tick(); }, wait); return; }
  if (document.visibilityState !== 'visible' || !S || !S.account) return;
  lastTick = now;
  renderBoard();
  const v = viewKey();
  if (v === 'account') {
    const M = new Map(assetList().map((x) => [x.id, x]));
    document.querySelectorAll('#v-account [data-lv]').forEach((el) => {
      const x = M.get(el.dataset.lv); if (!x) return;
      const b = el.querySelector('.r b'), sp = el.querySelector('.r span');
      if (b) { b.textContent = x.rb; b.className = x.rbC || ''; }
      if (sp) { sp.textContent = x.rs || ''; sp.className = x.rsC || ''; }
    });
    if ($('kvInv')) { const dv = S.deriv, cashAll = stockNow() - (S.account.open.reduce((t, p) => t + p.value, 0) + (S.account.hedge ? S.account.hedge.value : 0)) + (dv ? dv.cash - dv.margin - dv.optRisk : 0) + (funded() ? CV.usd : 0) + inTransit(); $('kvInv').textContent = usd(totalNow() - cashAll); }
    const t = totalNow(), set = (id, d) => { const b = $(id); if (b) { b.textContent = sgnUsd(d); b.className = cls(d); } };
    set('kvDay', t - acctPrev); set('kvAll', t - S.capital);
    if (idle('#v-account')) drawChart();
  } else if (v === 'asset') assetLive();
  else if (v === 'chart') chartLive();
}
function startWS() {
  if (ws || !funded() || typeof WebSocket === 'undefined') return;
  try {
    ws = new WebSocket('wss://ws-feed.exchange.coinbase.com');
    ws.onopen = () => { wsOk = true; ws.send(JSON.stringify({ type: 'subscribe', product_ids: (CV.cfg.coins || ['BTC', 'ETH', 'SOL']).map((c) => c + '-USD'), channels: ['ticker'] })); setLive(); };
    ws.onmessage = (e) => { try { const m = JSON.parse(e.data); if (m.type === 'ticker' && m.product_id && +m.price > 0) { live[m.product_id.split('-')[0]] = +m.price; tick(); } } catch (x) { /* ignore */ } };
    ws.onclose = () => { ws = null; wsOk = false; setLive(); setTimeout(() => { if (document.visibilityState === 'visible') startWS(); }, 5000); };
    ws.onerror = () => { try { ws.close(); } catch (x) { /* closed */ } };
  } catch (e) { ws = null; }
}

function render() {
  renderBoard();
  renderAccount();
  renderFills();
  renderProfit();
  renderTeam();
  if ($('loading')) $('loading').remove();
  setLive();
  showView();
}

// ── data: the newest files straight from the repository, the published copy as the fallback. raw.githubusercontent
//    keeps a branch's files up to 5 minutes (it ignores ?ts= and no-cache), so the newest commit on main comes from
//    GitHub's API and the files are read at that commit, a path that never goes stale. The API answers 60 calls an hour
//    per address without a sign-in: one call a minute for every poll together, and 10 minutes' pause after a 403/429
const GH = (() => {
  const m = /^([^.]+)\.github\.io$/.exec(location.hostname), repo = location.pathname.split('/').filter(Boolean)[0];
  return m && repo ? { o: m[1], r: repo } : null;
})();
let ghSha = null, ghAt = 0, ghWait = 0, ghP = null;
function mainSha() {
  const now = Date.now();
  if (!GH || ghP || now < ghWait || now - ghAt < 60e3) return ghP || Promise.resolve(ghSha);   // ghSha is null while paused
  ghAt = now;
  return (ghP = (async () => {
    try {
      const r = await fetch(`https://api.github.com/repos/${GH.o}/${GH.r}/commits/main`, { cache: 'no-store', headers: { Accept: 'application/vnd.github.sha' } });
      if (r.status === 403 || r.status === 429) ghWait = Date.now() + 600e3;
      const t = r.ok ? (await r.text()).trim() : '';
      ghSha = /^[0-9a-f]{40}$/.test(t) ? t : null;
    } catch (e) { ghSha = null; } finally { ghP = null; }
    return ghSha;               // none: main's own address, as before
  })());
}
async function getData(p, ok) {         // data/<p>: at the newest commit (or main), then the published copy; the first that passes ok
  const sha = await mainSha(), ts = '?ts=' + Date.now();
  for (const u of [GH ? `https://raw.githubusercontent.com/${GH.o}/${GH.r}/${sha || 'main'}/data/${p}${sha ? '' : ts}` : null, 'data/' + p + ts].filter(Boolean)) {
    try { const r = await fetch(u, { cache: 'no-store' }); if (r.ok) { const v = await r.json(); if (ok(v)) return v; } } catch (e) { /* next */ }
  }
  return null;
}
// a copy is taken only when it is newer than the one shown: a lagging cache or the published copy can be older
const stampOf = (x, k) => { const v = x && x[k]; return typeof v === 'number' ? v : Date.parse(v); };
const newer = (n, o, k) => !o || (stampOf(n, k) > 0 && !(stampOf(o, k) >= stampOf(n, k)));
async function load() {
  const v = await getData('state.json', (x) => !!x);
  if (!v) throw new Error('계좌 파일을 받지 못했습니다.');
  return v;
}
const loadCrypto = () => getData('crypto/view.json', (v) => !!(v && v.v));
const loadRD = () => getData('rd.json', (v) => !!(v && Array.isArray(v.log)));
const takeMK = (m) => { if (m && newer(m, MK, 'at')) { MK = m; renderBoard(); } };
async function refreshRD() {
  const v = await loadRD();
  if (v && JSON.stringify(v) !== JSON.stringify(RD)) { RD = v; if (S) render(); }
}
// a re-base: the owner set the whole account back to a round figure and kept every position (the difference went in as
// stock-account cash). The account's story starts again there: earlier days, and today's points before it, are left off
// the charts, and the start and the day's change are measured from the re-based figure, so the added cash is never a gain
function rebaseView(st) {
  const rb = st && st.rebase, a = st && st.account;
  if (!rb || !rb.date || !a || !Array.isArray(a.equity)) return st;
  const rows = a.equity.filter((e) => e.date >= rb.date);
  if (!rows.length) return st;
  a.equity = rows;
  st.liveStart = rb.date;
  if (rb.value) st.capital = rb.value;
  if (st.asOf && st.asOf.date === rb.date) {
    if (Array.isArray(a.intraday)) a.intraday = a.intraday.filter((x) => x.t > rb.t);
    const C = st.compare, p = C && (C.intraday || []).filter((r) => r.t <= rb.t).pop();
    if (p) C.prev = Object.assign({}, C.prev || {}, p);
  }
  if (a.stats && rb.bench > 0 && rows[rows.length - 1].bench > 0) a.stats.bench = rows[rows.length - 1].bench / rb.bench - 1;
  return st;
}
async function refresh() {
  try {
    const st = await load();
    if (newer(st, S, 'built')) { S = rebaseView(st); applyLive(); render(); } else setLive();
  } catch (e) { /* keep the last good state */ }
}
async function refreshCrypto() {
  const v = await loadCrypto();
  if (v && newer(v, CV, 'at')) { CV = v; if (S) { applyLive(); renderAccount(); renderFills(); renderProfit(); renderTeam(); showView(); } coinBasis(); }
  startWS();
}
async function main() {
  showView();
  loadMarkets().then(takeMK);
  try { const [st, cv, rd] = await Promise.all([load(), loadCrypto(), loadRD()]); CV = cv; RD = rd; S = rebaseView(st); lastV = viewKey(); render(); startWS(); coinBasis(); livePoll(); }
  catch (err) { $('loading').textContent = '불러오지 못했습니다: ' + (err.message || err) + ' 잠시 뒤 새로 고침해 주세요.'; }
  setInterval(livePoll, 1000);        // from the start: it waits until an account is loaded
  setInterval(() => { if (document.visibilityState === 'visible') refreshRD(); }, 600000);
  setInterval(() => { if (document.visibilityState === 'visible') { refresh(); loadMarkets().then(takeMK); } }, 60000);
  setInterval(() => { if (document.visibilityState === 'visible') refreshCrypto(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refresh(); refreshCrypto(); } });
}
main();
