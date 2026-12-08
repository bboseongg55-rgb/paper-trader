// 자동매매 연습장 — live prices: market board, stock/futures/coin quotes applied to the account.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
// ── live prices for stocks and futures (the coins already stream from Coinbase): CNBC answers a web page directly.
//    Stocks, ETFs, the S&P 500 and Treasury yields come in real time every 5 seconds while the market is open; futures
//    from CNBC's one-minute bars every 15 seconds, about a minute behind (its futures quotes run 10 minutes late);
//    tokenized stocks from Kraken every 10 seconds. The book itself still moves on the server's 5-minute runs; these
//    prices move what the page shows in between.
const CNQ = 'https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&events=1&output=json&symbols=';
const CNB = (sym, iv, a, b) => `https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(sym)}/${iv}/${a}/${b}/adjusted/EST5EDT.json`;
const FUTQ = { MES: '@SP', MNQ: '@ND', MYM: '@DJ', M2K: '@TFS', ZT: '@TU', ZF: '@FV', ZN: '@TY', ZB: '@US', MCL: '@CL', MGC: '@GC', SIL: '@SI', MHG: '@HG', MBT: '@BTC', MET: '@ETH' };
const FUTDP = { MES: 2, MNQ: 2, MYM: 0, M2K: 1, ZT: 4, ZF: 4, ZN: 4, ZB: 4, MCL: 2, MGC: 1, SIL: 3, MHG: 4, MBT: 0, MET: 1 };
const KPAIR = { BTC: 'XBTUSD', ETH: 'ETHUSD', SOL: 'SOLUSD' };
// ── the market board (owner 2026-12-04 "최대한 현실과 같게"): the indexes a brokerage app shows on top. The server's market
//    file (every 5 minutes in the session) until CNBC's live quotes arrive (every second while the market is open, every
//    30 seconds otherwise, in the same request as the holdings). Yields show their change in points, the rest in percent
const BOARD = [['.SPX', 'S&P 500', 2], ['.NDX', '나스닥 100', 2], ['.RUT', '러셀 2000', 2], ['.VIX', 'VIX(변동성)', 2], ['US10Y', '미 10년물 금리', 3, '%'], ['.DXY', '달러 인덱스', 2]];
let MK = null;
async function loadMarkets() {
  for (const u of [RAW ? RAW.replace(/state\.json$/, 'markets.json') : null, 'data/markets.json'].filter(Boolean)) {
    try { const r = await fetch(u + '?ts=' + Date.now(), { cache: 'no-store' }); if (r.ok) { const v = await r.json(); if (v && v.ix) return v; } } catch (e) { /* next */ }
  }
  return null;
}
function boardQuote(sym) {
  const l = LQ[sym], m = MK && MK.ix && MK.ix[sym];
  if (l && l.px > 0) return { px: l.px, prev: l.prev > 0 ? l.prev : m && m.prev };
  return m && m.px > 0 ? { px: m.px, prev: m.prev } : null;
}
function renderBoard() {
  const ul = $('boardList');
  if (!ul) return;
  if (!ul.children.length) ul.innerHTML = BOARD.map(([sym, name]) => `<li data-s="${esc(sym)}" hidden><span class="bn">${esc(name)}</span><b class="bv num"></b><span class="bc num"></span></li>`).join('');
  for (const li of ul.children) {
    const [, name, dp, unit] = BOARD.find((b) => b[0] === li.dataset.s), q = boardQuote(li.dataset.s);
    if (!q) { li.hidden = true; continue; }
    li.hidden = false;
    const ch = q.prev > 0 ? q.px - q.prev : null, pts = unit === '%';
    const k = ch == null ? 'flat' : (pts ? Math.abs(ch) < 0.0005 : Math.abs(ch / q.prev) < 0.00005) ? 'flat' : ch > 0 ? 'up' : 'down';
    const chTxt = ch == null ? '' : pts ? fmt(Math.abs(ch), 3) : fmt(Math.abs(ch / q.prev) * 100, 2) + '%';
    const v = fmt(q.px, dp) + (unit || '');
    li.querySelector('.bv').textContent = v;
    const c = li.querySelector('.bc');
    c.className = 'bc num ' + k;
    c.innerHTML = ch == null ? '' : `<i aria-hidden="true">${k === 'up' ? '▲' : k === 'down' ? '▼' : '−'}</i>${chTxt}`;
    li.setAttribute('aria-label', `${name} ${v}${ch == null ? '' : `, ${k === 'up' ? '상승' : k === 'down' ? '하락' : '보합'} ${chTxt}`}`);
  }
}
const LQ = {}, FSUF = {}, COINB = {};       // live prices; futures contract → CNBC '.1' or '.2'; coins' average cost
const r2 = (v) => Math.round(v * 100) / 100;
const cnSym = (x) => String(x).replace('/', '.');
const numOf = (v) => { const x = parseFloat(String(v == null ? '' : v).replace(/[,%]/g, '')); return Number.isFinite(x) ? x : NaN; };
const isoMs = (x) => Date.parse(String(x || '').replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
const etStamp = (ms) => { const q = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return `${q.year}${q.month}${q.day}${q.hour}${q.minute}${q.second}`; };
async function getJ(url, ms = 9000) {
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { cache: 'no-store', signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(tm); }
}
function futOpen() {                    // CME: Sunday 18:00 to Friday 17:00 New York time, paused 17:00-18:00 each day
  const n = nyNow(), wd = new Date(n.date + 'T12:00:00Z').getUTCDay();
  if (wd === 6) return false;
  if (wd === 0) return n.hm >= '18:00';
  if (wd === 5) return n.hm < '17:00';
  return !(n.hm >= '17:00' && n.hm < '18:00');
}
const futSym = (f) => (FUTQ[f.key] ? FUTQ[f.key] + (FSUF[f.key + '|' + f.contract] || '.1') : null);
function quoteSyms() {
  const out = new Set(BOARD.map((b) => b[0])), a = S.account, dv = S.deriv;
  for (const p of a.open) if (p.kind !== 'bond') out.add(cnSym(p.sym));      // bonds move with the server's runs (their values are indexes)
  if (a.hedge) out.add(a.hedge.kind === 'bond' ? 'IEF' : '.SPX');
  if (dv) {
    for (const o of dv.opt) out.add(o.und || 'SPY');
    for (const x of dv.stk || []) out.add(x.sym);
    if (dv.els.length) { out.add('.SPX'); out.add('.NDX'); }
    for (const f of dv.fut) if (FUTQ[f.key] && !FSUF[f.key + '|' + f.contract]) { out.add(FUTQ[f.key] + '.1'); out.add(FUTQ[f.key] + '.2'); }
  }
  return [...out];
}
async function pollQuotes() {
  const syms = quoteSyms();
  if (!syms.length) return;
  const j = await getJ(CNQ + syms.map(encodeURIComponent).join('%7C'));
  let q = j && j.FormattedQuoteResult && j.FormattedQuoteResult.FormattedQuote; if (q && !Array.isArray(q)) q = [q];
  for (const x of q || []) {
    if (!x || !x.symbol) continue;
    if (x.symbol[0] === '@') {           // futures: only which of .1 and .2 is the contract held (their quotes are late)
      const m = /\(([^)]+)\)\s*$/.exec(x.name || ''), root = x.symbol.replace(/\.\d$/, ''), key = Object.keys(FUTQ).find((k) => FUTQ[k] === root);
      if (m && key) FSUF[key + '|' + m[1]] = x.symbol.slice(-2);
      continue;
    }
    const px = numOf(x.last);
    if (px > 0) LQ[x.symbol] = { px, t: isoMs(x.last_time) || Date.now(), prev: numOf(x.previous_day_closing) };
  }
}
async function pollFut() {
  const dv = S.deriv;
  if (!dv || !dv.fut.length) return;
  const now = Date.now(), a = etStamp(now - 30 * 60e3), b = etStamp(now).slice(0, 8) + '235959';
  await Promise.allSettled(dv.fut.map(async (f) => {
    const sym = futSym(f); if (!sym) return;
    const j = await getJ(CNB(sym, '1M', a, b)), bars = (j && j.barData && j.barData.priceBars) || [], last = bars[bars.length - 1];
    const px = last ? numOf(last.close) : NaN;
    if (px > 0) LQ['f:' + f.key] = { px, t: Math.min(Date.now(), (+last.tradeTimeinMills || now) + 60e3) };
  }));
}
async function pollToks() {
  if (!funded() || !(CV.toks || []).length) return;
  const j = await getJ('https://api.kraken.com/0/public/Ticker?asset_class=tokenized_asset&pair=' + CV.toks.map((t) => t.s + 'USD').join(','));
  for (const k in (j && j.result) || {}) {
    const r = j.result[k], bid = numOf(r.b && r.b[0]), ask = numOf(r.a && r.a[0]);
    if (bid > 0 && ask > 0) LQ['t:' + k.replace(/USD$/, '')] = { px: (bid + ask) / 2, t: Date.now(), bid, ask };
  }
}
function spxBook() {                    // the S&P 500 behind the book's last valuation
  const c = S.compare || {}, ia = c.intraday || [], d = c.daily || [];
  if (S.asOf && S.asOf.prov && ia.length && ia[ia.length - 1].spx) return ia[ia.length - 1].spx;
  const r = d.find((x) => x.date === (S.asOf && S.asOf.date)) || d[d.length - 1];
  return r && r.spx ? r.spx : null;
}
// the newest prices onto the holdings, measured from the server's own valuation (kept in _b)
function applyLive() {
  if (!S || !S.account) return;
  const a = S.account, dv = S.deriv;
  let dc = 0, df = 0;
  for (const p of a.open) {
    if (!p._b) p._b = { price: p.price, value: p.value, pnl: p.pnl };
    const q = p.kind !== 'bond' && LQ[cnSym(p.sym)];
    if (!q || !(q.px > 0)) continue;
    if (p._b.price > 0 && Math.abs(q.px / p._b.price - 1) > 0.25) continue;   // a live tick 25% off the book price is a bad quote, not a move
    const sg = p.dir === -1 ? -1 : 1, d = (q.px - p._b.price) * p.qty * sg;
    p.price = q.px; p.value = r2(p._b.value + d); p.pnl = r2(p._b.pnl + d); if (p.entry > 0) p.pct = sg * (q.px / p.entry - 1); dc += d;
  }
  const h = a.hedge && a.hedge.kind !== 'bond' ? a.hedge : null, sq = LQ['.SPX'], s0 = h ? spxBook() : null;   // Treasuries: valued once a day
  if (h) { if (!h._b) h._b = { value: h.value }; if (sq && s0) { const v = h._b.value * (1 - (sq.px / s0 - 1)); dc += v - h._b.value; h.value = r2(v); } }
  a.liveD = dc;
  if (dv) {
    for (const f of dv.fut) {
      if (!f._b) f._b = { px: f.px, pnl: f.pnl, notional: f.notional };
      const q = LQ['f:' + f.key];
      if (!q || !(q.px > 0) || !(f._b.px > 0) || !f.qty) continue;
      const mult = f._b.notional / (Math.abs(f.qty) * f._b.px), d = f.qty * mult * (q.px - f._b.px);
      f.px = q.px; f.pnl = r2(f._b.pnl + d); f.notional = r2(Math.abs(f.qty) * mult * q.px); df += d;
    }
    for (const x of dv.stk || []) {
      if (!x._b) x._b = { px: x.px, value: x.value, pnl: x.pnl };
      const q = LQ[x.sym];
      if (!q || !(q.px > 0)) continue;
      const d = (q.px - x._b.px) * x.qty;
      x.px = q.px; x.value = r2(x._b.value + d); x.pnl = r2(x._b.pnl + d); df += d;
    }
    dv.liveD = df;
  }
  if (funded()) for (const t of CV.toks || []) {
    if (!t._b) t._b = { value: t.value, pnl: t.pnl };
    const q = LQ['t:' + t.s];
    if (!q || !(t.qty > 0)) continue;
    const v = t.qty * q.px;
    if (t._b.pnl != null) t.pnl = r2(t._b.pnl + v - t._b.value);
    t.value = r2(v); t.bid = q.bid; t.ask = q.ask;
  }
}
let lqAt = 0, lfAt = 0, ltAt = 0, polling = false;
async function livePoll() {
  if (polling || document.visibilityState !== 'visible' || !S || !S.account) return;
  const now = Date.now(), jobs = [];
  // owner 2026-11-26: prices within seconds. Stocks every second while the market is open (each answer replaces
  // the last; a slow answer only skips a beat), futures and tokens every 3 seconds
  if (now - lqAt >= (marketOpen() ? 1e3 : 30e3)) { lqAt = now; jobs.push(pollQuotes()); }
  if (now - lfAt >= (futOpen() ? 3e3 : 60e3)) { lfAt = now; jobs.push(pollFut()); }
  if (now - ltAt >= 3e3) { ltAt = now; jobs.push(pollToks()); }
  if (!jobs.length) return;
  polling = true;
  try { await Promise.allSettled(jobs); } finally { polling = false; }
  applyLive(); tick(); setLive();
}
// the coins' average cost: the exchanges' coin stock was bought when money arrived (price from Coinbase's one-minute
// candles at that moment, kept on this device), plus any open trade at its entry
async function coinBasis() {
  if (!funded() || coinBasis.busy) return;
  coinBasis.busy = true;
  let changed = false;
  try {
    const trs = (CV.transfers || []).filter((t) => t.amount > 0), share = (CV.cfg && CV.cfg.arbShare) || 0.3, coins = (CV.cfg && CV.cfg.coins) || ['BTC', 'ETH', 'SOL'];
    for (const c of coins) {
      let q = 0, spent = 0, ok = trs.length > 0;
      for (const tr of trs) {
        const key = `pt.cost.${c}.${tr.id}`;
        let px = null;
        try { px = +localStorage.getItem(key) || null; } catch (e) { /* private mode */ }
        if (!px) {
          try {
            const rows = await getJ(`https://api.exchange.coinbase.com/products/${c}-USD/candles?granularity=60&start=${new Date(tr.t - 180e3).toISOString()}&end=${new Date(tr.t + 120e3).toISOString()}`);
            let best = null;
            for (const r of rows || []) if (!best || Math.abs(r[0] * 1000 + 30e3 - tr.t) < Math.abs(best[0] * 1000 + 30e3 - tr.t)) best = r;
            if (best) { px = (+best[3] + +best[4]) / 2; try { localStorage.setItem(key, String(px)); } catch (e) { /* private mode */ } }
          } catch (e) { /* try again later */ }
        }
        if (!(px > 0)) { ok = false; break; }
        const usdIn = tr.amount * share / 2 / coins.length;
        q += usdIn / px; spent += usdIn;
      }
      const hold = (CV.hold || []).find((x) => x.c === c);
      if (!ok || !(q > 0) || !hold) continue;
      let cq = hold.arb || 0, cu = cq * (spent / q);
      for (const k of ['trend', 'scalp']) { const ps = CV.pos && CV.pos[k] && CV.pos[k][c]; if (ps && ps.qty > 0 && ps.entry > 0) { cq += ps.qty; cu += ps.qty * ps.entry; } }
      const avg = cq > 0 ? cu / cq : null;
      if (avg && Math.abs((COINB[c] || 0) - avg) > 1e-9) { COINB[c] = avg; changed = true; }
    }
  } finally { coinBasis.busy = false; }
  if (changed && S) { renderAccount(); showView(); }
}

const sideTag = (q) => (q > 0 ? '매수' : '매도');
