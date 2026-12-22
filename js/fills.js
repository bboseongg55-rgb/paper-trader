// 자동매매 연습장 — the fills screen.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
// a fill's own place on the chart
const onChart = (o) => (o.pb === 'bd' ? null : ['차트', `<a href="${chartHref('s:' + o.sym, etMs(o.date, o.time || '16:00'))}">이 자리 보기</a>`]);
function derivFillRow(f) {
  const sideTxt = f.side === 'buy' ? 'BUY' : f.side === 'sell' ? 'SELL' : '교체', sideCls = f.side === 'buy' || f.side === 'sell' ? f.side : '';
  const kind = f.kind === 'fut' ? '선물' : f.kind === 'opt' ? '옵션' : f.kind === 'stk' ? '주식' : 'ELS';
  const sub = f.kind === 'fut' ? `${Math.abs(f.qty)}계약 · ${fmt(f.px, 2)}${f.contract ? ' · ' + esc(f.contract) : f.to ? ' · ' + esc(f.from) + '→' + esc(f.to) : ''}` : f.kind === 'opt' ? `${f.qty}계약 · $${fmt(f.px, 2)}` : f.kind === 'stk' ? `${f.qty}주 · ${usd(f.px)}` : usd(f.px);
  const right = f.pnl != null ? `<b class="${cls(f.pnl)}">${sgnUsd(f.pnl)}</b>` : f.kind === 'els' ? `<b>${usd(f.px)}</b>` : `<b>수수료 ${usd(f.fee || 0)}</b>`;
  return `<li><details><summary class="row"><span class="side ${sideCls}">${sideTxt}</span><span class="l"><b>${esc(f.kind === 'fut' ? f.name.replace(/ 선물$/, '') : f.name)}<span class="tag">${kind}</span></b><span>${f.key ? esc(f.key) + ' · ' : ''}${sub}</span></span><span class="r">${right}<span class="muted">${esc(etTime(f.t))}</span></span></summary>
    ${more([f.kind === 'fut' && (f.side === 'buy' || f.side === 'sell') && f.t >= resetMs() ? ['차트', `<a href="${chartHref('f:' + f.key, f.t)}">이 자리 보기</a>`] : null, ['종목', esc(f.name)], ['체결가', f.kind === 'fut' ? fmt(f.px, 4) : usd(f.px)], ['수량', f.kind === 'els' ? '1건' : `${Math.abs(f.qty)}계약`], ['수수료·슬리피지', usd(f.fee || 0)], f.why ? ['이유', esc(f.why)] : null, f.pnl != null ? ['손익', sgnUsd(f.pnl)] : null])}</details></li>`;
}
const coinSide = (s) => (s === 'buy' || s === 'cover' ? 'buy' : s === 'sell' || s === 'short' ? 'sell' : '');
function coinFillRow(f) {
  // a short's buy-back (cover) counts with the buys, a short sale with the sells
  const sideTxt = { arb: '차익', move: '이동', buy: 'BUY', cover: 'BUY' }[f.side] || 'SELL', sideCls = coinSide(f.side);
  const unit = f.s === 'tok' ? '주' : '개';
  const sub = f.side === 'arb' ? `${esc(VN(f.buyAt))} → ${esc(VN(f.sellAt))}` : f.side === 'move' ? `${esc(VN(f.from))} → ${esc(VN(f.to))}` : `${fmt(f.qty, 6)}${unit} · ${usd(f.px)}`;
  const right = f.pnl != null ? `<b class="${cls(f.pnl)}">${sgnUsd(f.pnl)}</b>` : f.side === 'move' ? `<b>−${usd(f.fee)}</b>` : `<b>${usd(f.qty * f.px)}</b>`;
  const rows = f.side === 'arb' ? [['방법', SNAME.arb], ['수량', `${fmt(f.qty, 6)}개`], ['산 곳', `${esc(VN(f.buyAt))} ${usd(f.buy)}`], ['판 곳', `${esc(VN(f.sellAt))} ${usd(f.sell)}`], ['수수료 뺀 가격 차이', pct(f.edge || 0, 2)], ['수수료', usd(f.fee || 0)], ['손익', sgnUsd(f.pnl)]]
    : f.side === 'move' ? [['방법', SNAME.move], ['수량', `${fmt(f.qty, 6)}개`], ['보낸 곳 → 받은 곳', `${esc(VN(f.from))} → ${esc(VN(f.to))}`], ['네트워크 수수료', usd(f.fee || 0)]]
    : [['방법', SNAME[f.s] || f.s], ['체결가', usd(f.px)], ['수량', `${fmt(f.qty, 6)}${unit}`], ['체결 금액', usd(f.qty * f.px)], ['수수료', usd(f.fee || 0)], f.why ? ['이유', esc(f.why)] : null, f.pnl != null ? ['손익', sgnUsd(f.pnl)] : null];
  return `<li><details><summary class="row"><span class="side ${sideCls}">${sideTxt}</span><span class="l"><b>${esc(assetName(f.c))}<span class="tag">${esc(SNAME[f.s] || f.s)}</span></b><span>${esc(f.c)} · ${sub}</span></span><span class="r">${right}<span class="muted">${esc(etTime(f.t))}</span></span></summary>${more(rows)}</details></li>`;
}
function allFills() {
  const out = [];
  for (const o of S.orders || []) out.push({ ms: etMs(o.date, o.time || '16:00'), side: o.side, fee: o.fee || 0, html: fillRow(o) });
  if (S.deriv) for (const f of S.deriv.fills || []) out.push({ ms: f.t, side: f.side, fee: f.fee || 0, html: derivFillRow(f) });
  if (funded()) for (const f of CV.fills || []) out.push({ ms: f.t, side: coinSide(f.side) || f.side, fee: f.fee || 0, html: coinFillRow(f) });
  return out.sort((x, y) => y.ms - x.ms);
}
function fillRow(o) {
  if (o.pb === 'hedge') {
    return `<li><details><summary class="row"><span class="side ${o.side}">${o.side === 'buy' ? 'BUY' : 'SELL'}</span>
      <span class="l"><b>SH<span class="tag">헷지</span></b><span>S&amp;P 500 인버스 · S&amp;P ${Number(o.spx).toLocaleString('en-US')}</span></span>
      <span class="r"><b>${usd(o.amount)}</b><span class="muted">${esc(o.time || '장 마감')}</span></span></summary>
      ${more([['종류', 'S&amp;P 500 인버스(−1배), SH와 같은 방식'], ['체결 금액', usd(o.amount)], ['이유', esc(o.why || '')], ['헷지 비율', `보유 주식의 ${Math.round((o.ratio || 0) * 100)}%`], ['수수료', usd(o.fee || 0) + (o.side === 'sell' ? ' (SEC)' : '')], ['담당', '리스크·헷지팀']])}</details></li>`;
  }
  const amt = o.qty * o.price;
  const when = o.time || '장 마감';
  if (o.side === 'buy') {
    return `<li><details><summary class="row"><span class="side buy">BUY</span>
      <span class="l"><b>${esc(o.sym)}</b><span>${o.pb === 'bd' ? esc(o.name) : `${o.qty.toLocaleString()}주 · ${usd(o.price)}`}</span></span>
      <span class="r"><b>${usd(amt)}</b><span class="muted">${esc(when)}</span></span></summary>
      ${more([onChart(o), o.id != null ? ['주문번호', esc(String(o.id))] : null, ['종목', esc(o.name)], ['방법', PB_LONG[o.pb] || ''], ['체결가', usd(o.price)], ['수량', o.qty.toLocaleString() + '주'], ['체결 금액', usd(amt)], ['수수료', usd(o.fee || 0)], ['상태', o.open ? '보유 중' : '매도 완료'], o.why ? ['편입 이유', esc(o.why)] : null, o.ctx ? ['편입 당시 시장', esc(o.ctx)] : null])}</details></li>`;
  }
  const fd = o.feeDetail || {};
  return `<li><details><summary class="row"><span class="side sell">SELL</span>
    <span class="l"><b>${esc(o.sym)}</b><span>${o.pb === 'bd' ? esc(o.name) : `${o.qty.toLocaleString()}주 · ${usd(o.price)}`}</span></span>
    <span class="r"><b class="${cls(o.pnl)}">${sgnUsd(o.pnl)}</b><span class="muted">${esc(when)}</span></span></summary>
    ${more([onChart(o), o.id != null ? ['주문번호', esc(String(o.id))] : null, ['종목', esc(o.name)], ['방법', PB_LONG[o.pb] || ''], ['매도가 / 매수가', `${usd(o.price)} / ${usd(o.entry)}`], ['수익률', `<span class="${cls(o.pnl)}">${pct(o.pct)}</span>`], ['체결 금액', usd(amt)], ['이유', esc(o.reason)], ['보유', o.pb === 'dt' || !o.days ? '당일' : o.days + '거래일'],
      ['수수료', `${usd(o.fee || 0)}` + (o.fee ? ` (SEC ${usd(fd.sec || 0)} · FINRA ${usd(fd.taf || 0)} · CAT ${usd(fd.cat || 0)})` : '')]])}</details></li>`;
}

function renderFills() {
  const all = allFills();
  const list = all.filter((o) => filter === 'all' || o.side === filter);
  const buys = all.filter((o) => o.side === 'buy').length, sells = all.filter((o) => o.side === 'sell').length, other = all.length - buys - sells;
  const fees = all.reduce((t, o) => t + (o.fee || 0), 0);
  let h = `<div class="filters" role="group" aria-label="체결 종류">${[['all', '전체'], ['buy', 'BUY 매수'], ['sell', 'SELL 매도']].map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${filter === k}">${t}</button>`).join('')}</div>
    <p class="sumline num" style="padding-top:12px">매수 ${buys}건 · 매도 ${sells}건${other ? ` · 차익·이동·교체 ${other}건` : ''} · 수수료 합계 ${usd(fees)}</p>`
    + (S.account && S.account.lockedThrough ? `<p class="sumline">주식·채권, 선물·옵션·ELS, 코인·토큰 체결을 한곳에 모았습니다. 장 마감으로 확정된 주식 체결은 이후 규칙이 바뀌어도 그대로 남습니다.</p>` : '');
  if (!list.length) h += '<p class="empty-row">아직 체결된 매매가 없습니다.</p>';
  let day = '', passed = false;
  // the account's restart (the owner's reset): trades below it belong to the earlier account and stay as a record
  const rs = S.alloc && S.alloc.reset, rms = rs && rs.at ? Date.parse(rs.at) : NaN;
  for (const o of list) {
    const d = etDate(o.ms);
    if (!passed && isFinite(rms) && o.ms < rms) {
      passed = true;
      if (day) h += '</ul>';
      h += `<p class="resetline">${esc(etTime(rms))} 계좌를 ${usd(rs.capital || 1e6, 0)}로 새로 시작했습니다. 아래는 이전 계좌의 기록입니다.</p>`;
      day = '';
    }
    if (d !== day) { if (day) h += '</ul>'; day = d; h += `<h3 class="day">${dLabel(day)}</h3><ul class="list">`; }
    h += o.html;
  }
  if (day) h += '</ul>';
  put($('v-fills'), h);
  $('v-fills').querySelectorAll('.filters button').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; renderFills(); }));
}

// standard performance figures for the whole account, from its daily closes (money moved inside the account is not
// a gain or a loss); ratios wait for 20 trading days because two or three days say nothing
