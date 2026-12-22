// 자동매매 연습장 — the account screen: allocation ring, AI summary, risk, verification list.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
// ── screens
const kv = (rows) => '<div class="kv">' + rows.map(([k, v, c]) => `<div><span>${k}</span><b class="${c || ''}">${v}</b></div>`).join('') + '</div>';
const more = (rows) => '<div class="more">' + rows.filter(Boolean).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('') + '</div>';

// ── portfolio ring by asset class (colours fixed per class)
function allocation() {
  const a = S.account, dv = S.deriv, segs = [];
  const sum = (xs, f) => xs.reduce((t, x) => t + f(x), 0);
  const it = (nm, sub, v, id) => ({ nm, sub, v, id });
  const add = (key, name, items, col) => { const v = sum(items, (x) => x.v); if (v > 0.5) segs.push({ key, name, v, col, items: items.filter((x) => Math.abs(x.v) >= 0.005).sort((p, q) => q.v - p.v) }); };
  const stockL = a.open.filter((p) => p.kind !== 'bond' && p.dir !== -1), bondL = a.open.filter((p) => p.kind === 'bond');
  add('stock', '주식', stockL.map((p) => it(p.sym, `${p.name} · ${p.qty.toLocaleString()}주`, p.value, 's:' + p.sym)).concat(dv ? (dv.stk || []).map((x) => it(x.sym, `${ETFN[x.sym] || x.sym} · ${x.qty}주 · 휠 전략`, x.value, 'k:' + x.sym)) : []), 'var(--s1)');
  add('bond', '채권', bondL.map((p) => it(p.sym, p.name + (p.yld != null ? ` · 금리 ${p.yld}%` : ''), p.value, 'b:' + p.sym)), 'var(--s2)');
  add('coin', '코인', funded() ? (CV.hold || []).map((h) => it(assetName(h.c), `${h.c} · ${fmt(h.qty, 6)}개 · 개당 ${usd(coinPx(h.c), 0)}`, h.qty * coinPx(h.c), 'c:' + h.c)) : [], 'var(--s3)');
  add('fut', '선물', dv ? dv.fut.map((f) => it(f.name.replace(/ 선물$/, ''), `${f.key} · ${f.qty > 0 ? '매수' : '매도'} ${Math.abs(f.qty)}계약 · 금액은 증거금`, f.margin, 'f:' + f.key)) : [], 'var(--s4)');
  add('opt', '옵션', dv ? dv.opt.map((o) => { const x = optKind(o); return it(x.title, `${x.tag} ${o.n}계약 · ${o.side === 'hedge' ? '평가액' : o.side === 'csp' ? '금액은 담보' : '금액은 손실 한도'}`, optTied(o), 'o:' + o.id); }) : [], 'var(--s5)');
  add('els', 'ELS', dv ? dv.els.map((e) => it(`ELS 연 ${fmt(e.coupon * 100, 1)}%`, `S&P 500·나스닥 100 · 가입 ${usd(e.amount, 0)}`, e.value, 'e:' + e.id)) : [], 'var(--s6)');
  add('perp', '코인 선물', funded() ? (CV.perps || []).map((x) => it(`${assetName(x.c)} ${x.s === 'scalp' ? '초단타 ' : x.s === 'mr' ? '평균회귀 ' : ''}${x.side > 0 ? '매수' : '공매도'}`, `${x.c} · 무기한 선물 ${x.lev}배 한도 · 금액은 증거금+평가손익`, x.margin + x.side * x.qty * (x.tok ? x.px : coinPx(x.c)) - x.side * x.qty * x.entry, perpId(x))) : [], '#0e9aa7');
  add('tok', '토큰화 주식', funded() ? (CV.toks || []).map((t) => it(`${t.name} 토큰`, `${t.s} · ${fmt(t.qty, 4)}주`, t.value || 0, 't:' + t.s)) : [], 'var(--s7)');
  if (a.hedge) add('hedge', '헷지', [it(hedgeOf(a.hedge).name, `보유 주식의 ${Math.round((a.hedge.ratio || 0) * 100)}% 안쪽 · ${hedgeOf(a.hedge).does}`, a.hedge.value, 'h:SH')], 'var(--s-other)');
  // the cash is what is left of each part once its holdings are counted
  const total = totalNow(), cashT = total - segs.reduce((t, x) => t + x.v, 0), tr = inTransit(), cu = funded() ? CV.usd : 0;
  const core = stockNow() - sum(a.open.filter((p) => p.dir !== -1), (p) => p.value) - (a.hedge ? a.hedge.value : 0);   // shorts' buy-back cost comes off the cash
  const rp = S.rates && S.rates.rp != null ? `RP 연 ${fmt(S.rates.rp * 100, 2)}%로 운용` : '현금';
  const ur = funded() && CV.stake && CV.stake.net && CV.stake.net.USD;
  add('cash', '현금·RP', [it('주식·채권 쪽 현금', rp, core), it('선물·옵션 쪽 현금', '증거금을 뺀 나머지 · ' + rp, cashT - core - cu - tr), it('코인 거래소 달러', `코인·토큰 매매 대기 자금${ur ? ` · USDC 보상 연 ${fmt(ur * 100, 2)}%` : ''}`, cu), it('계좌 안에서 옮기는 중', '한쪽에서 나가 다른 쪽에 아직 도착 전', tr)], 'var(--s-cash)');
  const all = segs.reduce((t, x) => t + x.v, 0);
  segs.forEach((x) => { x.share = all > 0 ? x.v / all : 0; });
  return { segs, total: all };
}
const PART = { core: '주식·채권', deriv: '선물·옵션·ELS', crypto: '24시간(코인·토큰)' };
// the account screen's short version: the call and the first three things it does
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l5 5L20 6"/></svg>';
const vShort = (nm) => String(nm || '').replace(/\(.*?\)/g, '').replace(/:.*$/, '').trim();
function aiSummaryHTML() {
  const c = S.alloc && S.alloc.cio;
  if (!c) return '';
  if (soloLock() && S.dv) return methodSummaryHTML();
  if (c.mode === 'verified') {
    const on = c.items.filter((x) => x.on);
    return `<div class="band"></div><h2>운용 방식</h2><div class="aisum"><p class="h">백테스트를 통과한 ${on.length}가지만 매매합니다</p>
      <ul class="vlist">${on.map((x) => `<li>${CHECK}<span>${esc(vShort(x.name))} <span class="tag">${esc(x.part || '')}</span></span></li>`).join('')}</ul>
      <p class="lline">순위를 매기지 않고 각자 정해진 위험으로 매매합니다 · 나머지 ${c.items.length - on.length}가지는 증명될 때까지 쉽니다</p>
      <a href="#team">검증 결과 전체 보기</a></div>`;
  }
  const top = c.items.filter((x) => x.on).slice(0, 3);
  return `<div class="band"></div><h2>AI 운용 방향</h2><div class="aisum"><p class="h">${esc(c.regime.label)}${c.regime.tags.length ? ' · ' + esc(c.regime.tags.slice(0, 2).join(' · ')) : ''}</p>
    <ol>${top.map((x) => `<li><i>${x.rank}</i><span>${esc(x.k === 'rp' ? x.name : x.name.replace(/\(.*\)/, ''))} <span class="tag">${esc(x.k === 'base' ? '기반' : x.lean)}${x.k === 'rp' || x.k === 'stake' || x.k === 'base' ? '' : ' ' + Math.round(x.w * 100) + '%'}</span></span></li>`).join('')}</ol>
    ${c.learn && (c.learn.rows || []).length ? `<p class="lline">학습 중 · ${PHASE[c.learn.phase] || ''}: ${c.learn.rows.map((x) => `${esc((PB_LONG[x.k] || x.k).replace(/ .*/, ''))} ×${fmt(x.f, 2)}`).join(' · ')}</p>` : ''}
    <a href="#team">이유와 매크로 지표 전체 보기</a></div>`;
}
// exposure by asset class: face value bought and sold against the account's size, and what a normal day can move
// in the futures (their recent daily volatility); a single net figure across classes would mean nothing
const PAIR_DUR = { ZT: 1.9, ZN: 6.3 };   // the durations deriv.js sizes the 2y/10y pair with (CFG.curve D2, D10)
function riskHTML() {
  const a = S.account, dv = S.deriv, total = totalNow() || 1;
  const G = {
    eq: { nm: '주식', up: '주가가 오르면 이익', dn: '주가가 내리면 이익', L: 0, S: 0, r: 0 },
    rt: { nm: '채권·금리', up: '금리가 내리면(채권값이 오르면) 이익', dn: '금리가 오르면(채권값이 내리면) 이익', L: 0, S: 0, r: 0 },
    cm: { nm: '원자재·금', up: '값이 오르면 이익', dn: '값이 내리면 이익', L: 0, S: 0, r: 0 },
    cr: { nm: '코인', up: '코인값이 오르면 이익', dn: '코인값이 내리면 이익', L: 0, S: 0, r: 0 },
  };
  // gross counts face value as it is; the bars (w) can weigh it, as for the rate futures below
  let grossRaw = 0;
  const add = (g, v, r, w, pair) => { const x = G[g], u = v * (w == null ? 1 : w); grossRaw += Math.abs(v); if (u >= 0) x.L += u; else x.S -= u; x.r += r || 0; if (!pair) x.solo = 1; };
  for (const p of a.open) add(p.kind === 'bond' ? 'rt' : 'eq', p.value);
  if (dv) for (const x of dv.stk || []) add('eq', x.value);
  if (a.hedge) { if (a.hedge.kind === 'bond') add('rt', a.hedge.value); else add('eq', -a.hedge.value); }
  let futRisk = 0;
  if (dv) {
    for (const f of dv.fut) {
      const g = { rt: 'rt', cm: 'cm', cr: 'cr' }[f.g] || 'eq', sgn = f.qty > 0 ? 1 : -1;
      // the two halves of a pair offset each other, so neither adds its own daily swing: the 2y/10y pair is weighed
      // in 10-year terms (by the same durations the engine sized it with), so a level-neutral pair nets near zero
      if (f.book === 'curve') { add('rt', sgn * f.notional, 0, (PAIR_DUR[f.key] || PAIR_DUR.ZN) / PAIR_DUR.ZN, 1); G.rt.pair = 1; continue; }
      if (f.book === 'basis') { add(g, sgn * f.notional, 0, 1, 1); G[g].pair = 2; continue; }
      const sg = (dv.signals || {})[f.key], r = sg && sg.vol ? f.notional * sg.vol : 0; futRisk += r; add(g, sgn * f.notional, r);
    }
    for (const e of dv.els) add('eq', e.value);
  }
  if (funded()) {
    for (const x of CV.hold || []) { const bq = x.c === 'BTC' && CV.basis ? Math.min(x.qty, CV.basis.qty || 0) : 0; if (bq > 0) add('cr', bq * coinPx(x.c), 0, 1, 1); if (x.qty - bq > 1e-9) add('cr', (x.qty - bq) * coinPx(x.c)); }
    for (const t of CV.toks || []) add(t.s === 'GLDx' ? 'cm' : 'eq', t.value || 0);
  }
  const rows = Object.values(G).filter((x) => x.L || x.S), gross = grossRaw;
  // bars against the account's size, so a small net reads small (not against the largest row)
  const big = Math.max(total, ...rows.map((x) => Math.abs(x.L - x.S)));
  const margin = dv ? dv.margin : 0, optLoss = dv ? dv.opt.reduce((t, o) => t + (o.maxLoss || 0), 0) : 0;
  const pc = (v) => { const x = Math.abs(v) / total * 100; return fmt(x, x < 1 ? 1 : 0) + '%'; };
  const cv = dv && dv.curve;
  let h = `<div class="band"></div><h2>위험 노출</h2>` + kv([
    ['총 노출(명목)', `${usd(gross, 0)} <small class="muted">${fmt(gross / total, 2)}배</small>`],
    ['선물 하루 위험(1σ)', futRisk ? `${usd(futRisk, 0)} <small class="muted">${fmt(futRisk / total * 100, 2)}%</small>` : '—'],
    ['선물 증거금', `${usd(margin, 0)} <small class="muted">${pc(margin)}</small>`],
    cv && cv.risk ? ['금리차 거래 손절 시', `−${usd(cv.risk, 0)} <small class="muted">${fmt(cv.risk / total * 100, 2)}%</small>`] : ['옵션 최대 손실', usd(optLoss, 0)],
  ].filter((r) => !soloLock() || (dv && (dv.fut.length || dv.opt.length)) || !/^선물|^옵션/.test(r[0]))   // no futures left: their lines go
    .concat(soloLock() && a.open.length ? [['모두 손절될 때 손실', `−${usd(a.open.reduce((t, p) => t + (p.riskToStop || 0), 0), 0)} <small class="muted">${pc(a.open.reduce((t, p) => t + (p.riskToStop || 0), 0))}</small>`]] : []));
  // a pair's own line: what it bets on instead of a direction
  const pairNote = (x) => x.pair === 1 && cv ? `2년·10년 한 쌍(10년물 환산): 금리 수준에는 거의 중립, 금리차가 ${cv.side < 0 ? '줄면' : '벌어지면'} 이익 · 1bp당 약 ${usd(cv.K, 0)}`
    : x.pair === 2 ? '비트코인 현물 매수·선물 매도 한 쌍: 값 변동은 서로 상쇄되고 만기까지 프리미엄이 수익' : '';
  if (rows.length) h += '<ul class="expo">' + rows.map((x) => {
    const net = x.L - x.S, w = Math.abs(net) / big * 50, dir = !x.pair || x.solo;
    const sub = [pairNote(x), net > 0 && dir ? x.up : net < 0 && dir ? x.dn : '', x.L && x.S ? `매수 ${usd(x.L, 0)} · 매도 ${usd(x.S, 0)}` : '', x.r ? `선물 하루 위험 약 ${usd(x.r, 0)}` : ''].filter(Boolean).join(' · ');
    return `<li><span class="nm">${x.nm}</span><span class="v">${net < 0 ? '매도 ' : '매수 '}${usd(Math.abs(net), 0)} · ${pc(net)}</span>`
      + `<span class="bar" role="img" aria-label="${x.nm} 순${net < 0 ? '매도' : '매수'} 계좌의 ${pc(net)}"><b style="${net >= 0 ? `left:50%;width:${w.toFixed(1)}%` : `right:50%;width:${w.toFixed(1)}%`}"></b></span>`
      + (sub ? `<span class="sb">${sub}</span>` : '') + '</li>';
  }).join('') + '</ul>';
  h += soloLock() && !(dv && dv.fut.length) ? `<details class="explain"><summary>읽는 법</summary><p>총 노출은 보유한 주식의 금액입니다. 주가가 모두 1% 움직이면 손익이 그 1%만큼 생깁니다. '모두 손절될 때 손실'은 보유 종목이 전부 지금의 손절가에 팔렸을 때의 손실로, 가격이 손절가를 건너뛰어 내리면 더 커질 수 있습니다.</p></details>` : `<details class="explain"><summary>읽는 법</summary><p>막대는 가운데 선에서 오른쪽이 순매수, 왼쪽이 순매도입니다. 명목 금액은 값이 1% 움직이면 손익이 그 1%만큼 생기는 크기이고, 하루 위험(1σ)은 최근 변동성으로 잰 하루 손익의 보통 폭(약 3일 중 2일은 이 안)입니다. 국채 선물은 명목이 커도 값이 적게 움직여 하루 위험은 작습니다. 한 쌍으로 잡은 거래(금리차, 비트코인 현·선물)는 두 쪽 값 변동이 서로 상쇄되므로 하루 위험에 넣지 않고, 금리차 거래는 손절 시 손실로 따로 보여 드립니다.</p></details>`;
  return h;
}
function verifyItemHTML(x) {
  const st = x.stat, R = (v) => (v >= 0 ? '+' : '−') + fmt(Math.abs(v), 2) + 'R', $ = (v) => (v >= 0 ? '+' : '−') + usd(Math.abs(v), 0);
  // the record as a small table: the whole period, then its first and second half (both must be above zero)
  const row = (nm, o) => `<tr><th scope="row">${nm}</th><td>${o.n.toLocaleString()}건</td><td class="${cls(o.avgR * 100)}">${R(o.avgR)}</td><td class="${cls(o.pnl)}">${$(o.pnl)}</td></tr>`;
  const line = st ? `<table class="vt"><thead><tr><th scope="col">구간</th><th scope="col">거래</th><th scope="col">평균</th><th scope="col">손익</th></tr></thead><tbody>${row('전체', st)}${row('전반', st.h1)}${row(`후반${st.split ? `<small>${esc(st.split)}~</small>` : ''}`, st.h2)}</tbody></table><p class="vw">승률 ${st.win}%</p>` : '';
  return `<li class="${x.on ? 'on' : 'off'}"><div class="vhd"><b>${esc(x.name)}</b><span class="tag">${esc(x.part || '')}</span></div>`
    + `${x.on ? (line ? '' : `<p class="vw">${esc(x.why || '')}</p>`) : `<p class="vw"><b>쉬는 이유</b> ${esc(x.reason || x.why || '')}</p>`}${line}${x.data ? `<span class="vd">자료: ${esc(x.data)}</span>` : ''}</li>`;
}
function prioHTML() {
  const c = S.alloc && S.alloc.cio;
  if (!c) return '';
  if (c.mode === 'verified') {
    const on = c.items.filter((x) => x.on), off = c.items.filter((x) => !x.on);
    let h = `<h2>검증 결과</h2><div class="mac"><p class="mac-head">${esc(c.headline)}</p><span class="mac-sub">${md(c.verifyDay || c.date)} 종가까지의 전체 자료 · 매일 밤 다시 검증합니다</span></div>`;
    if (c.lock) h += `<p class="vrule"><b>${esc(c.lock.name)}</b> · ${md(c.lock.locked)} 고정, 다음 검토 ${esc(c.lock.reviewAfter)} 이후. ${esc(c.lock.why || '')}</p>`;
    h += `<p class="vrule">통과 기준: ${esc(c.rule || '')}. R은 손절까지 걸었던 금액 대비 손익입니다(+1R = 건 위험만큼 이익).</p>`;
    h += `<h3 class="vgrp">매매 중 ${on.length}가지</h3><ul class="vits">${on.map(verifyItemHTML).join('')}</ul>`;
    h += `<h3 class="vgrp">쉼 ${off.length}가지(증명될 때까지 매매 안 함)</h3><ul class="vits">${off.map(verifyItemHTML).join('')}</ul>`;
    const t = totalNow() || 1, now = { core: stockNow() / t, deriv: derivNow() / t, h24: coinTotal() / t };
    h += `<h3 class="sub-h">자산 배분 (지금 / 목표)</h3><ul class="abar">` + [['core', '주식·채권 (현금·RP 포함)'], ['deriv', '선물·금리 (증거금·현금)'], ['h24', '코인 (현물·현금)']].map(([k, nm]) => {
      const v = Math.max(0, Math.min(1, now[k])), g = Math.max(0, Math.min(1, c.target[k]));
      return `<li><div class="t"><b>${nm}</b><span>${fmt(v * 100, 0)}% / ${fmt(g * 100, 0)}%</span></div><div class="track" role="img" aria-label="${nm} 지금 ${fmt(v * 100, 0)}%, 목표 ${fmt(g * 100, 0)}%"><div class="fill" style="width:${(v * 100).toFixed(1)}%"></div><div class="goal" style="left:calc(${(g * 100).toFixed(1)}% - 1px)"></div></div></li>`;
    }).join('') + '</ul>';
    h += `<h3 class="sub-h">시장 지표(참고용, 매매 비중은 바꾸지 않음)</h3><div class="sig">${c.signals.map((g) => `<div><span>${esc(g.k)}</span><b class="${/VIX|스프레드/.test(g.k) ? '' : g.c || ''}">${esc(g.v)}</b><small>${esc(g.sub)}</small></div>`).join('')}</div>`;
    h += `<details class="teamlog"><summary>운용 규칙</summary>${c.rules.map((r) => `<div class="logitem"><p>${esc(r)}</p></div>`).join('')}</details>`;
    return h;
  }
  let h = `<h2>AI 운용 방향</h2><div class="mac"><p class="mac-head">${esc(c.headline)}</p><span class="mac-sub">${md(c.date)} 종가 기준 · 매일 장 마감 뒤 다시 정합니다</span></div>`;
  h += '<ol class="prio">' + c.items.map((it) => `<li class="${it.on ? '' : 'off'}"><span class="rk">${it.on ? it.rank + '순위' : '쉼'}</span><div class="bd"><b>${esc(it.name)}${it.on ? `<span class="tag">${esc(it.k === 'base' ? '기반' : it.lean)}${it.k === 'rp' || it.k === 'stake' || it.k === 'base' ? '' : ' ' + Math.round(it.w * 100) + '%'}</span>` : ''}${matTag(it.k === 'hedge' ? 'optHedge' : it.k)}</b><p>${esc(it.why)}</p></div></li>`).join('') + '</ol>';
  const t = totalNow() || 1, now = { core: stockNow() / t, deriv: derivNow() / t, h24: coinTotal() / t };
  h += `<h3 class="sub-h">자산 배분 (지금 / AI 목표)</h3><ul class="abar">` + [['core', '주식·채권 (현금·RP 포함)'], ['deriv', '선물·옵션·ELS'], ['h24', '코인·토큰화 주식 (24시간)']].map(([k, nm]) => {
    const v = Math.max(0, Math.min(1, now[k])), g = Math.max(0, Math.min(1, c.target[k]));
    return `<li><div class="t"><b>${nm}</b><span>${fmt(v * 100, 0)}% / ${fmt(g * 100, 0)}%</span></div><div class="track" role="img" aria-label="${nm} 지금 ${fmt(v * 100, 0)}%, 목표 ${fmt(g * 100, 0)}%"><div class="fill" style="width:${(v * 100).toFixed(1)}%"></div><div class="goal" style="left:calc(${(g * 100).toFixed(1)}% - 1px)"></div></div></li>`;
  }).join('') + '</ul><p class="sumline" style="padding-top:8px">목표와 2%p 넘게 벌어지면 매일 저녁 계좌 안에서 옮깁니다(수수료 없음).</p>';
  h += `<h3 class="sub-h">매크로 지표</h3><div class="sig">${c.signals.map((g) => `<div><span>${esc(g.k)}</span><b class="${/VIX|스프레드/.test(g.k) ? '' : g.c || ''}">${esc(g.v)}</b><small>${esc(g.sub)}</small></div>`).join('')}</div>`;
  h += `<details class="teamlog"><summary>판단 기준</summary>${c.rules.map((r) => `<div class="logitem"><p>${esc(r)}</p></div>`).join('')}</details>`;
  const trs = ((S.alloc && S.alloc.transfers) || []).slice().reverse();
  if (trs.length) h += `<details class="teamlog"><summary>계좌 안 자금 이동 ${trs.length}건</summary>${trs.map((x) => `<div class="logitem"><span class="d">${dLabel(x.date)}</span><b>${esc(PART[x.from] || x.from)} → ${esc(PART[x.to] || x.to)} ${usd(x.amount)}${x.from === 'crypto' && !x.stockDone ? ' (진행 중)' : ''}</b>${x.why ? `<p>${esc(x.why)}</p>` : ''}</div>`).join('')}</details>`;
  return h;
}
function arcPath(c, r0, r1, a0, a1) {
  const p = (r, a) => `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`;
  const big = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r1, a0)}A${r1} ${r1} 0 ${big} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0} ${r0} 0 ${big} 0 ${p(r0, a0)}Z`;
}
const allocCenter = (x, total) => (x ? `<span>${esc(x.name)}</span><b>${usd(x.v, 0)}</b><span>${fmt(x.share * 100, 1)}%</span>` : `<span>총 자산</span><b>${usd(total, 0)}</b>`);
const ETFN = { IWM: 'iShares 러셀 2000 ETF', SPY: 'SPDR S&P 500 ETF' };
// what each kind of option position is called, and the cash it ties up (a covered call is covered by its shares)
function optKind(o) {
  const u = o.und || 'SPY', md = o.exp.slice(5).replace('-', '/'), prem = Math.abs(o.cost);
  const L = (a, b) => [{ v: a, l: '매도 행사가', keep: true }, { v: b, l: '매수 행사가', keep: true }];
  return ({
    base: { title: `${u} ${md} ${o.kShort}/${o.kLong} 풋`, tag: 'S&P 500 기반층', be: o.kShort - prem, lines: L(o.kShort, o.kLong), how: 'S&P 500 기반층(풋 스프레드 매도)', strikes: `${o.kShort} 풋 매도 · ${o.kLong} 풋 매수` },
    credit: { title: `${u} ${md} ${o.kLong}/${o.kShort} 풋`, tag: '풋 스프레드 매도', be: o.kShort - prem, lines: L(o.kShort, o.kLong), how: '옵션 프리미엄 매도(풋 스프레드)', strikes: `${o.kShort} 풋 매도 · ${o.kLong} 풋 매수` },
    ccall: { title: `${u} ${md} ${o.kShort}/${o.kLong} 콜`, tag: '콜 스프레드 매도', be: o.kShort + prem, lines: L(o.kShort, o.kLong), how: '옵션 프리미엄 매도(콜 스프레드)', strikes: `${o.kShort} 콜 매도 · ${o.kLong} 콜 매수` },
    hedge: { title: `${u} ${md} ${o.kLong}/${o.kShort} 풋`, tag: '보호 풋 스프레드', be: o.kLong - prem, lines: [{ v: o.kLong, l: '매수 행사가', keep: true }, { v: o.kShort, l: '매도 행사가', keep: true }], how: '하락 대비 보호', strikes: `${o.kLong} 풋 매수 · ${o.kShort} 풋 매도` },
    csp: { title: `${u} ${md} ${o.k} 풋`, tag: '현금 담보 풋', be: o.k - prem, lines: [{ v: o.k, l: '행사가', keep: true }], how: '현금 담보 풋 매도(휠)', strikes: `${o.k} 풋 매도` },
    cc: { title: `${u} ${md} ${o.k} 콜`, tag: '커버드콜', be: null, lines: [{ v: o.k, l: '콜 행사가', keep: true }], how: '커버드콜(휠)', strikes: `${o.k} 콜 매도` },
    lcall: { title: `${u} ${md} ${o.k} 콜`, tag: '콜 매수', be: o.k + prem, lines: [{ v: o.k, l: '행사가', keep: true }], how: '콜 매수(옵션이 쌀 때, 상승 추세)', strikes: `${o.k} 콜 매수` },
    lput: { title: `${u} ${md} ${o.k} 풋`, tag: '풋 매수', be: o.k - prem, lines: [{ v: o.k, l: '행사가', keep: true }], how: '풋 매수(옵션이 쌀 때, 하락 추세)', strikes: `${o.k} 풋 매수` },
    ncall: { title: `${u} ${md} ${o.k} 콜`, tag: '콜 매도(무담보)', be: o.k + prem, lines: [{ v: o.k, l: '행사가', keep: true }], how: '콜 매도(무담보, 옵션이 비쌀 때)', strikes: `${o.k} 콜 매도` },
  })[o.side] || { title: `${u} ${md}`, tag: '옵션', be: null, lines: [], how: '옵션', strikes: '' };
}
const optTied = (o) => (o.side === 'credit' || o.side === 'base' ? o.n * 100 * (o.kShort - o.kLong) : o.side === 'ccall' ? o.n * 100 * (o.kLong - o.kShort) : o.side === 'csp' ? o.n * 100 * o.k : o.side === 'cc' ? 0 : o.side === 'ncall' ? o.margin || 0 : o.value);
function allocInHTML(x, all) {
  if (!x) return '<p class="ain-hint">항목이나 고리를 누르면 그 안에 든 자산을 보여 줍니다.</p>';
  const pc = (v) => { const p = v / (all || 1) * 100; return fmt(p, p < 1 ? 2 : 1) + '%'; };
  return `<div class="ain-h"><i class="sw" style="background:${x.col}"></i><b>${esc(x.name)}</b><span>${x.key === 'cash' ? '' : x.items.length + '종 · '}${usd(x.v, 0)} · 계좌의 ${pc(x.v)}</span></div>`
    + `<ul class="ain">${x.items.map((t) => { const inner = `<span class="l"><b>${esc(t.nm)}</b><span>${esc(t.sub)}</span></span><span class="r"><b>${usd(t.v, Math.abs(t.v) >= 100 ? 0 : 2)}</b><span>${pc(t.v)}</span></span>`;
      return `<li>${t.id ? `<a class="ain-r" href="#a/${encodeURIComponent(t.id)}">${inner}</a>` : `<div class="ain-r">${inner}</div>`}</li>`; }).join('')}</ul>`;
}
function allocHTML() {
  const { segs, total } = allocation();
  if (!segs.length || total <= 0) return '<p class="empty-row">보유 자산이 없습니다.</p>';
  const C = 84, R1 = 82, R0 = 56, gap = 2 / ((R0 + R1) / 2), TAU = Math.PI * 2;
  let a0 = 0;
  const paths = segs.map((x, i) => {
    const span = x.share * TAU, a1 = a0 + span;
    let d;
    if (span >= TAU - 1e-6) d = arcPath(C, R0, R1, 0, Math.PI) + arcPath(C, R0, R1, Math.PI, TAU);
    else { const g = Math.min(gap, span * 0.4); d = arcPath(C, R0, R1, a0 + g / 2, a1 - g / 2); }
    a0 = a1;
    return `<path data-i="${i}" d="${d}" style="fill:${x.col}"><title>${esc(x.name)} ${fmt(x.share * 100, 1)}%</title></path>`;
  }).join('');
  return `<div class="alloc"><div class="donut"><svg viewBox="0 0 168 168" role="img" aria-label="포트폴리오 구성: ${esc(segs.map((x) => `${x.name} ${fmt(x.share * 100, 1)}%`).join(', '))}">${paths}</svg><div class="c">${allocCenter(null, total)}</div></div>
    <ul>${segs.map((x, i) => `<li><button type="button" data-i="${i}" aria-pressed="false" aria-label="${esc(`${x.name} ${usd(x.v, 0)}, ${fmt(x.share * 100, 1)}%`)}"><i class="sw" style="background:${x.col}"></i><span class="nm">${esc(x.name)}</span><span class="sh">${fmt(x.share * 100, 1)}%</span></button></li>`).join('')}</ul></div><div class="ain-box" aria-live="polite"></div>`;
}
let allocSel = null;                   // the slice the reader opened; kept when the screen refreshes
function wireAlloc() {
  const box = document.querySelector('#v-account .alloc'), inn = document.querySelector('#v-account .ain-box');
  if (!box || !inn) return;
  const { segs, total } = allocation();
  const svg = box.querySelector('svg'), c = box.querySelector('.c');
  const show = () => {
    const i = segs.findIndex((x) => x.key === allocSel);
    if (i < 0) allocSel = null;
    svg.classList.toggle('sel', i >= 0);
    svg.querySelectorAll('path').forEach((p) => p.classList.toggle('on', +p.dataset.i === i));
    box.querySelectorAll('li button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.i === i)));
    c.innerHTML = allocCenter(segs[i] || null, total);
    inn.innerHTML = allocInHTML(segs[i] || null, total);
  };
  const pick = (i) => { allocSel = segs[i] && segs[i].key !== allocSel ? segs[i].key : null; show(); };
  svg.querySelectorAll('path').forEach((p) => p.addEventListener('click', () => pick(+p.dataset.i)));
  box.querySelectorAll('li button').forEach((b) => b.addEventListener('click', () => pick(+b.dataset.i)));
  show();
}

const sigOf = (d) => { const m = d.querySelector(':scope > summary'); return (m ? m.textContent : '').replace(/[0-9$,.+−\-%:/()]/g, '').replace(/\s+/g, ' ').trim(); };
function put(el, html) {
  const open = new Set([...el.querySelectorAll('details[open]')].map(sigOf));
  el.innerHTML = html;
  if (open.size) el.querySelectorAll('details').forEach((d) => { if (open.has(sigOf(d))) d.open = true; });
}
let acctPrev = 0;
function chipHTML(x) {
  const on = cmp.includes(x.k);
  return `<button type="button" data-k="${x.k}" aria-pressed="${on}" aria-label="${esc(x.name)}와 비교"${!on && cmp.length >= CMP_MAX ? ' aria-disabled="true"' : ''}><i class="key" style="background:${on ? colOf(x.k) : 'var(--line)'}"></i>${esc(x.chip)}</button>`;
}
function wireCmp() {
  $('v-account').querySelectorAll('.cmp button').forEach((b) => { b.onclick = () => {
    const k = b.dataset.k;
    if (cmp.includes(k)) { cmp = cmp.filter((x) => x !== k); delete cmpCol[k]; }
    else if (cmp.length < CMP_MAX) { takeSlot(k); cmp = cmp.concat(k); }
    else return;
    saveCmp();
    $('v-account').querySelectorAll('.cmp button').forEach((x) => { const d = IDX().find((y) => y.k === x.dataset.k); if (d) x.outerHTML = chipHTML(d); });
    $('cmpNote').hidden = cmp.length < CMP_MAX;
    wireCmp();
    drawChart();
  }; });
}
function renderAccount() {
  const a = S.account;
  if (!a || !(a.equity || []).length) { $('v-account').innerHTML = '<p class="empty-row">연습 계좌가 아직 시작되지 않았습니다.</p>'; return; }
  const eqs = a.equity, last = eqs[eqs.length - 1];
  const prevClose = eqs.length > 1 ? eqs[eqs.length - 2].eq : S.capital;
  const cashNow = last.cash + (a.flowsAfter || 0), total = totalNow();
  const dv = S.deriv, cashAll = cashNow + (dv ? dv.cash - dv.margin - dv.optRisk : 0) + (funded() ? CV.usd : 0) + inTransit();
  const prevTotal = prevClose + (eqs.length > 1 ? otherAt(eqs[eqs.length - 2]) : 0);
  let h = `<div class="hero"><div class="hero-label">총 자산${hasCoin() ? ' (통합계좌)' : ''}</div><div class="hero-value num" id="heroValue">${bigUsd(total)}</div><div class="hero-change num" id="heroChange"></div></div>
    <div class="chart hchart"></div><p class="hbig"><span>아래 칸은 산 매매, 위 칸은 판 매매입니다</span><a href="#a/port">크게 보기</a></p><ul class="legend" id="cmpLegend" hidden></ul>
    <div class="periods" role="group" aria-label="기간">${[['day', '1일'], ['week', '1주'], ['month', '1달'], ['all', '전체'], ['custom', '직접']].map(([k, t]) => `<button type="button" data-p="${k}" aria-pressed="${period === k}">${t}</button>`).join('')}<i class="sep" aria-hidden="true"></i>
      <button type="button" class="ct" data-ht="line" aria-pressed="${hType === 'line'}" aria-label="선 차트"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 14l5-5 4 3 7-8"/></svg></button>
      <button type="button" class="ct" data-ht="candle" aria-pressed="${hType === 'candle'}" aria-label="캔들 차트"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 2v16M14 4v13"/><rect x="3.5" y="6" width="5" height="7" rx="1"/><rect x="11.5" y="8" width="5" height="5" rx="1"/></svg></button></div>`;
  const d0 = eqs[0].date, d1 = eqs[eqs.length - 1].date, inR = (d) => (d < d0 ? d0 : d > d1 ? d1 : d);
  range = period === 'custom' && range ? { from: inR(range.from), to: inR(range.to) } : { from: d0, to: d1 };
  h += `<div class="range"${period === 'custom' ? '' : ' hidden'}><label><span>시작일</span><input type="date" id="rgFrom" min="${d0}" max="${d1}" value="${range.from}"></label><span class="dash" aria-hidden="true">~</span><label><span>끝일</span><input type="date" id="rgTo" min="${d0}" max="${d1}" value="${range.to}"></label></div>`;
  const avail = IDX().filter((x) => hasIdx(x.k));
  if (avail.length) h += `<div class="cmp" role="group" aria-label="지수와 수익률 비교 (최대 ${CMP_MAX}개)"><span class="cmp-label">비교</span>${avail.map(chipHTML).join('')}</div><p class="cmp-note" id="cmpNote"${cmp.length >= CMP_MAX ? '' : ' hidden'}>최대 ${CMP_MAX}개까지 함께 비교합니다. 하나를 끄면 다른 지수를 고를 수 있습니다.</p>`;
  h += kv([
    cashNow < 0 ? ['증거금 대출(주식)', usd(-cashNow)] : ['현금·RP', usd(cashAll)],
    ['투자 중', `<span id="kvInv">${usd(total - cashAll)}</span>`],
  ].concat([
    [S.asOf.prov ? '오늘 손익' : eqs.length > 1 ? `${md(eqs[eqs.length - 2].date)} 종가 이후` : '시작 후', `<span id="kvDay" class="${cls(total - prevTotal)}">${sgnUsd(total - prevTotal)}</span>`],
    ['총 손익', `<span id="kvAll" class="${cls(total - S.capital)}">${sgnUsd(total - S.capital)}</span>`],
  ]));
  acctPrev = prevTotal;
  // why the account may not be buying (the AI summary below says what it does instead)
  const notes = [];
  if (S.gate && !S.gate.ok && !(S.alloc && S.alloc.cio)) notes.push('시장이 하락 추세라 돌파·눌림목 새 매수는 쉽니다.');
  if (a.dtPaused) notes.push('단타는 최근 성과가 나빠 잠시 쉬는 중입니다.');
  if (a.risk && a.risk.blocked && a.risk.blocked.length) notes.push(a.risk.blocked.join(' '));
  else if (a.risk && a.risk.mult < 1) notes.push(`손실 관리: ${a.risk.why.join(' ')}`);
  h += notes.map((n) => `<p class="note"><i aria-hidden="true"></i><span>${esc(n)}</span></p>`).join('');
  const hold = holdHTML();
  const recent = allFills().slice(0, 4);
  const fills = `<div class="band"></div><h2>최근 체결</h2>` + (recent.length ? '<ul class="list">' + recent.map((x) => x.html).join('') + '</ul><p class="sumline"><a href="#fills" style="color:inherit">체결내역 전체 보기</a></p>' : '<p class="empty-row">아직 체결된 매매가 없습니다.</p>');
  h = `<div class="col-a"><div class="sec-hero">${h}</div><div class="sec-hold">${hold}</div><div class="sec-fills">${fills}</div></div>`
    + `<div class="col-b"><div class="sec-ai">${aiSummaryHTML()}</div><div class="sec-risk">${riskHTML()}</div></div>`;
  put($('v-account'), h);
  const rg = $('v-account').querySelector('.range');
  $('v-account').querySelectorAll('.periods button[data-ht]').forEach((b) => b.addEventListener('click', () => {
    hType = b.dataset.ht;
    try { localStorage.setItem('pt.htype', hType); } catch (e) { /* private mode */ }
    $('v-account').querySelectorAll('.periods button[data-ht]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    drawChart();
  }));
  $('v-account').querySelectorAll('.periods button[data-p]').forEach((b) => b.addEventListener('click', () => {
    period = b.dataset.p;
    $('v-account').querySelectorAll('.periods button[data-p]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (rg) rg.hidden = period !== 'custom';
    drawChart();
  }));
  const onRange = () => {
    let f = $('rgFrom').value || d0, t = $('rgTo').value || d1;
    if (f > t) [f, t] = [t, f];
    range = { from: inR(f), to: inR(t) };
    $('rgFrom').value = range.from; $('rgTo').value = range.to;
    drawChart();
  };
  $('rgFrom').addEventListener('change', onRange);
  $('rgTo').addEventListener('change', onRange);
  wireCmp();
  wireHold();
}

const byVal = (p, q) => q.value - p.value;
