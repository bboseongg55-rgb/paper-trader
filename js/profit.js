// 자동매매 연습장 — the profit screen: metrics and the monthly statement.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
function metricsHTML(rowsC) {
  const fin = rowsC.filter((e) => !e.prov), N = fin.length;
  const r = fin.map((e, k) => e.eq / (k ? fin[k - 1].eq : S.capital) - 1);
  const mean = (a) => a.reduce((t, x) => t + x, 0) / (a.length || 1), sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((t, x) => t + (x - m) * (x - m), 0) / Math.max(1, a.length - 1)); };
  const rf = S.rates && S.rates.rp != null ? S.rates.rp / 252 : 0, ENOUGH = 20, ok = N >= ENOUGH;
  const spx = new Map(((S.compare && S.compare.daily) || []).map((d) => [d.date, d.spx]));
  const rs = []; for (let k = 0; k < fin.length; k++) { const a = spx.get(fin[k].date), b = k ? spx.get(fin[k - 1].date) : null; rs.push(a && b ? a / b - 1 : null); }
  const pair = r.map((x, k) => [x, rs[k]]).filter(([, y]) => y != null);
  let beta = null, alpha = null, corr = null;
  if (pair.length >= 2) {
    const ma = mean(pair.map((p) => p[0])), mb = mean(pair.map((p) => p[1]));
    let c = 0, vb = 0, va = 0; for (const [x, y] of pair) { c += (x - ma) * (y - mb); vb += (y - mb) ** 2; va += (x - ma) ** 2; }
    beta = vb > 0 ? c / vb : null; corr = va > 0 && vb > 0 ? c / Math.sqrt(va * vb) : null; alpha = beta != null ? (ma - beta * mb) * 252 : null;
  }
  const vol = r.length > 1 ? sd(r) * Math.sqrt(252) : null, down = r.filter((x) => x < rf);
  const sharpe = vol ? (mean(r) - rf) / sd(r) * Math.sqrt(252) : null;
  const sortino = down.length > 1 ? (mean(r) - rf) / Math.sqrt(down.reduce((t, x) => t + (x - rf) ** 2, 0) / down.length) * Math.sqrt(252) : null;
  let pk = S.capital, dd = 0, ddNow = 0; for (const e of rowsC) { pk = Math.max(pk, e.eq); dd = Math.max(dd, 1 - e.eq / pk); ddNow = 1 - e.eq / pk; }
  const pn = closedPnls(), gp = pn.filter((x) => x > 0).reduce((t, x) => t + x, 0), gl = -pn.filter((x) => x < 0).reduce((t, x) => t + x, 0);
  const best = r.length ? Math.max(...r) : null, worst = r.length ? Math.min(...r) : null;
  const f2 = (v, d = 2) => (v == null || !Number.isFinite(v) ? '—' : fmt(v, d));
  let h = `<div class="band"></div><h2>성과 지표</h2><p class="sumline">마감한 거래일 ${N}일 기준입니다. ${ok ? '무위험 수익률은 RP 금리, 비교 지수는 S&amp;P 500입니다.' : `연 변동성·샤프·소르티노·베타·알파·상관은 ${ENOUGH}거래일이 쌓이면 계산합니다(지금 ${N}일). 며칠치로는 의미가 없기 때문입니다.`}</p>`;
  h += kv((ok ? [
    ['연 변동성', vol == null ? '—' : fmt(vol * 100, 1) + '%'],
    ['샤프 지수', f2(sharpe)],
    ['소르티노 지수', f2(sortino)],
    ['S&amp;P 500 대비 베타', f2(beta)],
    ['연 알파', alpha == null ? '—' : pct(alpha)],
    ['S&amp;P 500과 상관', f2(corr)],
  ] : []).concat([
    ['최대 낙폭 / 지금', `${fmt(dd * 100, 1)}% / ${fmt(ddNow * 100, 1)}%`],
    ['손익비(이익 합 ÷ 손실 합)', gl > 0 ? f2(gp / gl) : gp > 0 ? '손실 없음' : '—'],
    ['가장 좋은 날', best == null ? '—' : pct(best), best > 0 ? 'up' : ''],
    ['가장 나쁜 날', worst == null ? '—' : pct(worst), worst < 0 ? 'down' : ''],
    ['오른 날', r.length ? `${r.filter((x) => x > 0).length}/${r.length}일` : '—'],
    ['정리한 매매', `${pn.length}건`],
  ]));
  // months, a grid per year
  const byM = new Map(); for (const e of fin) byM.set(e.date.slice(0, 7), e.eq);
  const curM = rowsC.length ? rowsC[rowsC.length - 1].date.slice(0, 7) : null;
  if (curM) byM.set(curM, totalNow());              // the month in progress: up to now, like the total above
  const ms = [...byM.keys()].sort(); let prevEq = S.capital; const ret = {};
  for (const m of ms) { ret[m] = byM.get(m) / prevEq - 1; prevEq = byM.get(m); }
  const years = [...new Set(ms.map((m) => m.slice(0, 4)))].reverse();
  if (years.length) {
    h += `<div class="band"></div><h2>월별 수익률</h2>`;
    for (const y of years) h += `<h3 class="yr">${y}년</h3><div class="months">` + Array.from({ length: 12 }, (_, i) => { const k = `${y}-${String(i + 1).padStart(2, '0')}`, v = ret[k];
      return `<div class="${v == null ? '' : v > 0 ? 'pos' : v < 0 ? 'neg' : ''}"><span>${i + 1}월</span><b class="${v == null ? 'muted' : cls(v * 100)}">${v == null ? '—' : pct(v)}</b></div>`; }).join('') + '</div>';
  }
  return h;
}
function closedPnls() {             // every closed trade in the account: stocks and bonds, futures, options, ELS, coins and tokens
  const out = [];
  for (const o of S.orders || []) if (o.side === 'sell' && typeof o.pnl === 'number') out.push(o.pnl);
  if (S.deriv) for (const f of S.deriv.fills || []) if (typeof f.pnl === 'number') out.push(f.pnl);
  if (funded()) for (const f of CV.fills || []) if (typeof f.pnl === 'number') out.push(f.pnl);
  return out;
}
// ── the monthly account statement (owner 2026-12-04 "finance 플러그인도 가능한거 써서 최대한 현실과 같게"): what a brokerage
//    sends each month, laid out like the finance plugin's income statement and balance sheet. 기간 손익: the opening value,
//    the month's gain or loss in three parts (realized on stocks, realized on futures and coins, and the rest — the change
//    in unrealized gains, interest and fees), the closing value, each against the month before. 잔고 명세: the assets as
//    the holdings ring counts them, the short positions' buy-back cost as the liability, and a footing check that the lines add up to the total shown on top.
//    The whole account: money moved between its stock, futures and crypto parts is neither a deposit nor a gain
let stmtM = null;                          // the month the reader picked; kept when the screen refreshes
const PARTN = { crypto: '코인', deriv: '선물', core: '주식' };
const monthKeyMs = (ms) => { const st = etStamp(ms); return `${st.slice(0, 4)}-${st.slice(4, 6)}`; };
function stmtMonths(rowsC) {
  const a = S.account, keys = [...new Set(rowsC.map((e) => e.date.slice(0, 7)))];
  const resets = S.deriv ? (S.deriv.transfers || []).filter((t) => /^reset/.test(t.id || '')).map((t) => t.t || 0) : [];
  const dStart = resets.length ? Math.max(...resets) : etMs(S.liveStart, '00:00'), cStart = funded() ? CV.start || 0 : 0;
  return keys.map((k) => {
    const idx = rowsC.map((e, i) => (e.date.slice(0, 7) === k ? i : -1)).filter((i) => i >= 0), i1 = idx[idx.length - 1], i0 = idx[0] - 1;
    const open = i0 >= 0 ? rowsC[i0].eq : S.capital, close = rowsC[i1].eq;
    const b0 = i0 >= 0 ? a.equity[i0].bench : a.equity[0].bench, b1 = a.equity[i1].bench;
    const inM = (d) => String(d || '').slice(0, 7) === k;
    const ords = (S.orders || []).filter((o) => inM(o.date));
    const buys = ords.filter((o) => o.side === 'buy'), sells = ords.filter((o) => o.side === 'sell');
    const amt = (xs) => xs.reduce((t, o) => t + (o.amount != null ? o.amount : o.qty * o.price), 0);
    // the futures and crypto parts keep fills from before their restart (11-26 09:31); the statement counts from it
    const dFills = S.deriv ? (S.deriv.fills || []).filter((f) => (f.t || 0) >= dStart && inM(f.date || monthKeyMs(f.t))) : [];
    const cFills = funded() ? (CV.fills || []).filter((f) => f.t >= cStart && monthKeyMs(f.t) === k) : [];
    const sum = (xs, f) => xs.reduce((t, x) => t + (Number(f(x)) || 0), 0);
    const realS = sum(sells, (o) => o.pnl), realO = sum(dFills, (f) => f.pnl) + sum(cFills, (f) => f.pnl);
    const pnl = close - open;
    return { k, open, close, pnl, r: open ? pnl / open : 0, bench: b0 > 0 && b1 > 0 ? b1 / b0 - 1 : null, realS, realO, rest: pnl - realS - realO,
      nBuy: buys.length, aBuy: amt(buys), nSell: sells.length, aSell: amt(sells), nOther: dFills.length + cFills.length,
      fees: sum(ords, (o) => o.fee) + sum(dFills, (f) => f.fee) + sum(cFills, (f) => f.fee),
      moves: (a.flows || []).filter((f) => inM(f.date)), asOf: rowsC[i1], first: i0 < 0, live: k === keys[keys.length - 1] };
  });
}
const mLabel = (k) => `${+k.slice(5, 7)}월`;
function stmtBody(M, k) {
  const i = M.findIndex((x) => x.k === k), m = M[i], p = i > 0 ? M[i - 1] : null;
  const prevV = (f, fmtF) => (p ? `<small class="prev">${mLabel(p.k)} ${fmtF(f(p))}</small>` : '');
  const line = (lab, v, c, f, fmtF, kind) => `<li class="${kind || ''}"><span>${lab}</span><span class="v"><b class="${c || ''}">${v}</b>${f ? prevV(f, fmtF) : ''}</span></li>`;
  const when = `${md(m.asOf.date)}${m.asOf.time ? ' ' + esc(m.asOf.time) : ''}`;
  let h = '<ul class="stm">';
  h += line(`기초 평가액<small>${m.first ? `${md(S.liveStart)} 시작` : '지난달 말'}</small>`, usd(m.open), '', (x) => x.open, (v) => usd(v));
  h += line('실현 손익(주식)', sgnUsd(m.realS), cls(m.realS), (x) => x.realS, (v) => sgnUsd(v), 'sub');
  h += line('실현 손익(선물·코인)', sgnUsd(m.realO), cls(m.realO), (x) => x.realO, (v) => sgnUsd(v), 'sub');
  h += line('평가손익 변동·이자 등', sgnUsd(m.rest), cls(m.rest), (x) => x.rest, (v) => sgnUsd(v), 'sub');
  h += line('기간 손익', `${sgnUsd(m.pnl)} <span class="pc">(${pct(m.r)})</span>`, cls(m.pnl), (x) => x.pnl, (v) => sgnUsd(v), 'tot');
  h += line(`기말 평가액<small>${m.live ? `${when} 기준` : '월말'}</small>`, usd(m.close), '', (x) => x.close, (v) => usd(v), 'tot2');
  if (m.bench != null) h += line('S&amp;P 500 같은 기간', pct(m.bench), cls(m.bench * 1e4), (x) => x.bench, (v) => (v == null ? '-' : pct(v)));
  h += '</ul><h3 class="stm-h">거래 내역</h3><ul class="stm">';
  h += line('주식 매수 체결', `${m.nBuy}건 · ${usd(m.aBuy)}`, '', null);
  h += line('주식 매도 체결', `${m.nSell}건 · ${usd(m.aSell)}`, '', null);
  if (m.nOther) h += line('선물·코인 체결', `${m.nOther}건`, '', null);
  h += line('수수료 합계', usd(m.fees), '', (x) => x.fees, (v) => usd(v));
  for (const f of m.moves) {
    const out = f.amount < 0, other = PARTN[f.to || f.from] || '다른 계좌';
    h += line(`계좌 안 이동<small>${md(f.date)} · 입출금 아님</small>`, `${out ? `주식 → ${other}` : `${other} → 주식`} ${usd(Math.abs(f.amount))}`, '', null);
  }
  return h + '</ul>';
}
function bsHTML() {
  const { segs } = allocation(), total = totalNow(), a = S.account;
  const shorts = a.open.filter((p) => p.dir === -1).reduce((t, p) => t + Math.abs(p.value), 0);
  const assets = segs.reduce((t, x) => t + x.v, 0) + shorts, liab = shorts, diff = assets - liab - total;
  let h = '<h3 class="stm-h">잔고 명세<small>지금 기준</small></h3><ul class="stm">';
  const order = ['cash', 'stock', 'bond', 'fut', 'opt', 'els', 'coin', 'perp', 'tok', 'hedge'];
  for (const g of segs.slice().sort((x, y) => order.indexOf(x.key) - order.indexOf(y.key))) {
    const v = g.key === 'cash' ? g.v + shorts : g.v;
    h += `<li class="sub"><span>${esc(g.name)}${g.key === 'fut' ? '<small>증거금</small>' : ''}</span><span class="v"><b>${usd(v)}</b></span></li>`;
  }
  h += `<li class="tot"><span>자산 합계</span><span class="v"><b>${usd(assets)}</b></span></li>`;
  h += `<li class="sub"><span>공매도 되사기 금액</span><span class="v"><b>${liab > 0.005 ? usd(liab) : '없음'}</b></span></li>`;
  h += `<li class="tot2"><span>순자산(총 자산)</span><span class="v"><b>${usd(assets - liab)}</b></span></li>`;
  h += `<li><span>합계 확인<small>항목 합계와 맨 위 총 자산</small></span><span class="v"><b class="${Math.abs(diff) < 1 ? 'ok' : 'warn'}">${Math.abs(diff) < 1 ? '일치' : `차이 ${sgnUsd(diff)} (확인필요)`}</b></span></li>`;
  return h + '</ul>';
}
function stmtHTML(rowsC) {
  const M = stmtMonths(rowsC);
  if (!M.length) return '';
  if (!stmtM || !M.some((x) => x.k === stmtM)) stmtM = M[M.length - 1].k;
  const sumM = M.reduce((t, x) => t + x.pnl, 0), last = M[M.length - 1].close - S.capital;
  let h = `<div class="band"></div><h2>계좌 명세서</h2><div class="periods mtabs" role="group" aria-label="명세서 달">${M.slice().reverse().map((x) => `<button type="button" data-m="${x.k}" aria-pressed="${x.k === stmtM}">${mLabel(x.k)}${x.live ? '(진행 중)' : ''}</button>`).join('')}</div>`;
  h += `<div id="stmtBody">${stmtBody(M, stmtM)}</div>`;
  h += bsHTML();
  h += `<p class="stm-note">달마다 손익을 더하면 ${sgnUsd(sumM)}로, 시작 뒤 총 손익(${sgnUsd(last)}, 마지막 저장 기준)과 ${Math.abs(sumM - last) < 1 ? '같습니다' : `${sgnUsd(sumM - last)} 다릅니다(확인필요)`}. 실현 손익은 체결 기록의 손익을 더한 값이고, '평가손익 변동·이자 등'은 기간 손익에서 실현 손익을 뺀 나머지입니다. 가상 계좌의 명세이며 세금 신고용 자료가 아닙니다.</p>`;
  return h;
}
function wireStmt(rowsC) {
  const box = $('v-profit').querySelector('.mtabs');
  if (!box) return;
  box.querySelectorAll('button[data-m]').forEach((b) => b.addEventListener('click', () => {
    stmtM = b.dataset.m;
    box.querySelectorAll('button[data-m]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('stmtBody').innerHTML = stmtBody(stmtMonths(rowsC), stmtM);
  }));
}
function renderProfit() {
  const a = S.account;
  if (!a || !(a.equity || []).length) { $('v-profit').innerHTML = '<p class="empty-row">연습 계좌가 아직 시작되지 않았습니다.</p>'; return; }
  const last = a.equity[a.equity.length - 1], st = a.stats || {};
  const total = totalNow() - S.capital;
  const rowsC = a.equity.map((e) => ({ date: e.date, time: e.time, prov: e.prov, eq: e.eq + otherAt(e) }));
  let pk = S.capital, mddC = 0;
  for (const e of rowsC) { pk = Math.max(pk, e.eq); mddC = Math.max(mddC, 1 - e.eq / pk); }
  const coinPnl = funded() ? cryptoLive() - CV.funded : 0, coinFees = funded() ? Object.values(CV.stats || {}).reduce((t, x) => t + (x.fees || 0), 0) : 0;
  const dv = S.deriv, derivPnl = dv ? dv.eq - dv.funded : 0, rpAll = (a.rpGot || 0) + (dv ? dv.rp || 0 : 0);
  const hb = (S.byPb || {}).hedge || { pnl: 0, open: 0 };
  const unreal = a.open.reduce((s, p) => s + p.pnl, 0) + (hb.open || 0);
  const realized = (st.realized || 0) + (hb.pnl || 0);
  const feesOpen = a.open.reduce((s, p) => s + (p.feeBuy || 0), 0);
  const sells = (S.orders || []).filter((o) => o.side === 'sell');
  const wins = sells.filter((o) => o.pnl > 0), losses = sells.filter((o) => o.pnl <= 0);
  const avg = (xs) => (xs.length ? xs.reduce((s, o) => s + o.pnl, 0) / xs.length : 0);
  let h = `<div class="hero"><div class="hero-label">총 수익 (${dLabel(S.liveStart)} 시작)</div>
    <div class="hero-value num ${cls(total)}">${sgnUsd(total)}</div>
    <div class="hero-change num"><span class="${cls(total)}">${pct(total / S.capital)}</span><span class="when">S&amp;P 500 같은 기간 ${pct(st.bench || 0)}</span></div></div>`;
  const rb = S.rebase;
  if (rb && rb.date) h += `<p class="note"><i aria-hidden="true"></i><span>${md(rb.date)} ${esc(rb.t || '')}(뉴욕 시간)에 종목은 그대로 두고 계좌를 ${usd(rb.value, 0)}로 다시 맞췄습니다. 차액(${sgnUsd(rb.delta)})은 주식 계좌 현금으로 넣었습니다. 총 수익과 그래프는 이때부터 계산하고, 아래 항목별 손익은 이전 초기화부터 누적한 값입니다.</span></p>`;
  h += kv([
    ['실현 손익(주식·채권)', sgnUsd(realized), cls(realized)],
    ['평가 손익(주식·채권)', sgnUsd(unreal), cls(unreal)],
  ].concat(dv ? [['선물·옵션·ELS 손익', sgnUsd(derivPnl), cls(derivPnl)]] : []).concat(funded() ? [['코인·토큰 손익', sgnUsd(coinPnl), cls(coinPnl)]] : []).concat([
    ['RP 이자', usd(rpAll)], ['증거금 이자', usd(a.marginPaid || 0)],
    ['낸 수수료', usd((st.fees || 0) + feesOpen + (a.hedgeFees || 0) + coinFees + (dv ? dv.fees : 0))],
    ['최대 낙폭', fmt(mddC * 100, 1) + '%'],
  ]));
  h += stmtHTML(rowsC);
  // by day (the whole account; money moved between the stock and crypto accounts is not a gain or loss)
  const days = rowsC.map((e, k) => { const prev = k ? rowsC[k - 1].eq : S.capital; return { date: e.date, time: e.time, prov: e.prov, eq: e.eq, pnl: Math.round((e.eq - prev) * 100) / 100, pct: e.eq / prev - 1 }; }).reverse();
  h += `<div class="band"></div><h2>일별 손익</h2><ul class="list">` + days.map((d) => `<li><div class="row"><span class="l"><b>${dLabel(d.date)}</b><span>${d.prov ? `${esc(d.time)} 기준 · 장중` : `자산 ${usd(d.eq)}`}</span></span>
    <span class="r"><b class="${cls(d.pnl)}">${sgnUsd(d.pnl)}</b><span class="${cls(d.pnl)}">${pct(d.pct)}</span></span></div></li>`).join('') + '</ul>';
  // by method, with the share of risk the strategy tournament gives each
  const bp = S.byPb || {}, mm = a.mults || {};
  // 방법별 수익 since the account last started: the verified methods and anything else that traded since, each tagged
  // by the strategy checks (owner 2026-11-26: only what a backtest proved trades)
  const VI = S.alloc && S.alloc.cio && S.alloc.cio.mode === 'verified' ? S.alloc.cio.items : null;
  const vOn = (k) => !!(VI && VI.some((x) => x.on && (x.k === k || (k === 'c_scalp' && /^c_scalp:/.test(x.k)))));
  const vTag = (k) => (!VI ? matTag(k) : vOn(k) ? `<span class="tag ok">${soloLock() ? '매매 중' : '검증 통과'}</span>` : `<span class="tag">${soloLock() ? '정리됨' : '쉼'}</span>`);
  const li = (nm, k, pnl, stat) => `<li><span class="name">${nm} ${vTag(k)}</span><span class="pnl ${cls(pnl)}">${sgnUsd(pnl)}</span><span class="stat">${stat}</span></li>`;
  const rowsM = [];
  for (const k of ['dv', 'mo', 'pb', 'ea', 'rt', 'lt', 'bd', 'bo', 'dt', 'ch', 'cs']) {
    const b = bp[k] || { n: 0, wins: 0, pnl: 0 }, held = (S.account.open || []).filter((p) => p.pb === k), open = held.reduce((t, p) => t + (p.pnl || 0), 0);
    if (!(VI ? vOn(k) : true) && !b.n && !held.length) continue;
    rowsM.push(li(PB_LONG[k] || k, k, b.pnl + open, `매도 ${b.n}건${b.n ? ` · 승률 ${Math.round((b.wins / b.n) * 100)}%` : ''}${held.length ? ` · 보유 ${held.length}종목(평가 ${sgnUsd(open)})` : ''}`));
  }
  if (bp.hedge && (bp.hedge.n || bp.hedge.open)) rowsM.push(li('S&amp;P 500 인버스 헷지', 'hedge', bp.hedge.pnl + (bp.hedge.open || 0), `헷지 ${bp.hedge.n}번 정리${bp.hedge.open ? ' · 지금 보유 중' : ''}`));
  if (dv) {
    const by = dv.by || {}, legs = (bk) => dv.fut.filter((p) => (p.book || 'cta') === bk);
    for (const [k, nm] of [['curve', '장단기 금리차(2년·10년)'], ['cta', '선물 추세']]) {
      const b = by[k] || { n: 0, wins: 0, pnl: 0 }, L = legs(k), open = L.reduce((t, p) => t + p.pnl, 0);
      if (!vOn(k) && !b.n && !L.length) continue;
      rowsM.push(li(nm, k, b.pnl + open, `정리 ${b.n}건${b.n ? ` · 승률 ${Math.round((b.wins / b.n) * 100)}%` : ''}${L.length ? ` · 보유 ${L.map((p) => `${p.key} ${p.qty > 0 ? '+' : ''}${p.qty}`).join(', ')}(평가 ${sgnUsd(open)})` : ''}`));
    }
    { // the basis: its futures here and its bitcoin in the coin part, as one trade
      const b = by.basis || { n: 0, wins: 0, pnl: 0 }, L = legs('basis'), fo = L.reduce((t, p) => t + p.pnl, 0);
      const cb = funded() && CV.basis && CV.basis.qty > 0 ? CV.basis : null, so = cb ? cb.qty * (coinPx('BTC') - cb.cost) : 0, sr = funded() ? ((CV.stats || {}).basis || {}).pnl || 0 : 0;
      if (vOn('basis') || b.n || L.length || cb) rowsM.push(li('비트코인 현·선물 차익', 'basis', b.pnl + fo + so + sr, `선물 ${sgnUsd(b.pnl + fo)} + 현물 ${sgnUsd(so + sr)}${L.length ? ` · 선물 ${Math.abs(L[0].qty)}계약 매도, 현물 ${cb ? fmt(cb.qty, 4) : 0} BTC` : ''}`));
    }
    const OPTN = [['base', 'S&P 500 기반층(풋 스프레드)'], ['lcall', '콜 매수'], ['lput', '풋 매수'], ['ncall', '콜 매도(무담보)'], ['credit', '옵션 풋 스프레드 매도'], ['ccall', '옵션 콜 스프레드 매도'], ['hedge', '보호 풋 스프레드'], ['csp', '현금 담보 풋'], ['cc', '커버드콜']];
    for (const [k, nm] of OPTN) {
      const b = by[k] || { n: 0, wins: 0, pnl: 0 }, O = dv.opt.filter((o) => o.side === k), open = O.reduce((t, o) => t + o.pnl, 0);
      if (!b.n && !O.length) continue;
      rowsM.push(li(nm, 'opt', b.pnl + open, `정리 ${b.n}건${O.length ? ` · 보유 ${O.length}건(평가 ${sgnUsd(open)})` : ''}`));
    }
    { const b = by.els || { n: 0, wins: 0, pnl: 0 }, open = dv.els.reduce((t, e) => t + e.value - e.amount, 0); if (b.n || dv.els.length) rowsM.push(li('ELS', 'els', b.pnl + open, `상환 ${b.n}건${dv.els.length ? ` · 보유 ${dv.els.length}건` : ''}`)); }
  }
  if (funded()) for (const [k, nm, vk] of [['trend', '코인 추세', 'c_trend'], ['scalp', '코인 초단타', 'c_scalp'], ['mr', '코인 평균회귀', 'c_mr'], ['mm', '코인 시장 조성', 'c_mm'], ['arb', '코인 거래소 간 차익거래', 'c_arb'], ['tok', '토큰화 주식', 'c_tok']]) {
    const x = (CV.stats || {})[k] || { n: 0, pnl: 0, fees: 0 };
    if (!vOn(vk) && !x.n) continue;
    rowsM.push(li(nm, vk, x.pnl, `${x.n}건 · 수수료 ${usd(x.fees)}`));
  }
  h += `<div class="band"></div><h2>방법별 수익</h2><p class="sumline" style="padding-top:2px">계좌를 새로 시작한 뒤의 손익입니다. ${soloLock() ? `${esc(soloLock().name)}만 매매하고, 나머지는 지난 기록입니다.` : '검증을 통과한 방법만 매매합니다.'}</p><ul class="mix">` + rowsM.join('') + '</ul>';
  h += metricsHTML(rowsC);
  h += `<div class="band"></div><h2>주식·채권 매매 성적</h2>`;
  h += kv([
    ['승률', sells.length ? Math.round((wins.length / sells.length) * 100) + '%' : '-'],
    ['매도 건수', sells.length + '건'],
    ['평균 이익', wins.length ? sgnUsd(avg(wins)) : '-', wins.length ? 'up' : ''],
    ['평균 손실', losses.length ? sgnUsd(avg(losses)) : '-', losses.length ? cls(avg(losses)) : ''],
  ]);
  h += `<footer>가상 계좌입니다. 실제 돈이 아니며 투자 권유가 아닙니다.<details class="fine"><summary>계산 방식과 가정</summary><p>체결은 받은 가격에서 0.1% 불리하게 잡았고, 수수료는 로빈후드 기준입니다: 위탁 수수료 없음, 매도 때 SEC 수수료(100만 달러당 $20.60, $500 이하 매도는 면제)와 FINRA 수수료(주당 $0.000195, 최대 $9.79, 50주 이하는 면제, 2026년 10~12월은 일시 중단), 매수·매도 때 CAT 수수료(주당 $0.000003, 1센트 미만은 면제). 배당과 세금은 넣지 않았습니다. 채권: 각국 국채는 그 나라 국채 금리와 환율로 계산한 합성 지수(이자 + 금리 변화 × 듀레이션 + 환율, 달러 기준, 실제 상품 아님)이고, 회사채·신흥국·해외 채권은 미국 상장 채권 ETF(분배금 포함 총수익)입니다. 증거금(레버리지)을 쓰면 로빈후드 기준 이자(빌린 금액 5만 달러까지 연 5%, 10만 달러까지 4.8%, 그 이상 4.5%, 하루 단위)를 냅니다. 시세: CNBC 공개 시세(약 5분 간격). 남는 현금은 RP 이자(미국 1개월 국채 금리 − 0.25%p, 365일 기준, 확인필요)를 받습니다. 선물: CME 마이크로 선물 등, CNBC 근월·차월물 시세와 정산가, 로빈후드 수수료(계약당 한쪽 $0.75 + NFA $0.02 + 거래소 수수료, 확인필요)와 체결 1틱 불리, 만기 12일 전 차월물로 교체, 증거금은 명목 금액의 일정 비율로 가정(확인필요). 옵션: CBOE 지연 시세의 매수·매도 호가로 체결, 계약당 약 $0.04 규제·청산 수수료(확인필요). ELS: 실제 상품이 아닌 합성 상품으로, 발행사가 쓰는 방식(몬테카를로)으로 공정 쿠폰을 계산하고 발행사 마진 2%를 뺐습니다(확인필요). 매일 같은 방식으로 평가하며 실제 중도환매 가격과 다를 수 있습니다.</p></details></footer>`;
  put($('v-profit'), h);
  wireStmt(rowsC);
}

const ruleVal = (r) => {
  const v = r.value;
  if (r.key === 'maxPosW') return Math.round(v * 100) + '%';
  if (r.key === 'lev') return v + '배';
  if (r.unit === '백분위') return `상위 ${100 - v}%`;
  if (r.unit === '%') return v + '%';
  if (r.unit === '거래일') return v + '거래일';
  if (r.unit === '단계') return v + '단계';
  return `${r.unit} ${v}`.trim();
};
const teamBlock = (tm, intro, body) => {
  const logs = tm.log || [];
  return `<div class="band"></div><div class="team-head"><h2 style="padding:0">${esc(tm.name)}</h2><p>${intro}</p></div>${body}
    <ul class="rules">${tm.rules.map((r) => `<li><span>${esc(r.label)}</span><b class="${r.changed ? 'changed' : ''}">${esc(ruleVal(r))}</b></li>`).join('')}</ul>
    <details class="teamlog"><summary>스스로 고친 기록 ${logs.length}건</summary>${logs.length ? logs.map((c) => `<div class="logitem"><span class="d">${dLabel(c.date)}</span><b>${esc(c.title)}</b><p>${esc(c.body)}</p>${(c.changes || []).length ? `<p>${c.changes.map((g) => `${esc(g.label)} ${esc(g.from)} → <b style="display:inline">${esc(g.to)}</b>`).join(', ')}</p>` : ''}</div>`).join('') : '<div class="logitem"><p>아직 이 팀이 고친 규칙이 없습니다.</p></div>'}</details>`;
};
// the evolution lab: rule values as the page writes them, the shadows on trial, and the lab's record
const RV = { maxPosW: (v) => Math.round(v * 100) + '%', hedgeK: (v) => Math.round(v * 100) + '%', rsMin: (v) => `상위 ${100 - v}%`, pbRsMin: (v) => `상위 ${100 - v}%`, dtRsMin: (v) => `상위 ${100 - v}%`,
  boLookback: (v) => v + '거래일', timeStop_bo: (v) => v + '거래일', timeStop_pb: (v) => v + '거래일', regimeLevel: (v) => v + '단계', dtMinUp: (v) => v + '%', pbRsi: (v) => 'RSI(2) ' + v };
const rv = (k, v) => (RV[k] ? RV[k](v) : v + '배');
const diffTxt = (d) => (d || []).map((g) => `${esc(g.label)} ${esc(rv(g.key, g.from))} → ${esc(rv(g.key, g.to))}`).join(', ');
const pp = (v) => (v >= 0.00005 ? '+' : v <= -0.00005 ? '−' : '') + fmt(v * 100, 2) + '%p';
const ppCls = (v) => (v >= 0.0005 ? 'up' : v <= -0.0005 ? 'down' : '');
const KIND = { screened: '과거 검증 통과', forward: '단타 · 앞으로만 시험', previous: '바꾸기 전 규칙' };
