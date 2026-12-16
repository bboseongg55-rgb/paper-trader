// 자동매매 연습장 — holdings: each kind of asset, the holdings ring and list, one holding's own chart page.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
function coreA(p) {
  const bond = p.kind === 'bond', syn = bond, P = (v) => (syn ? fmt(v, 2) : usd(v)), q = !bond && LQ[cnSym(p.sym)];
  const sh = p.dir === -1;
  if (sh) return { pl: p.pnl, plr: p.pct, id: 's:' + p.sym, grp: '주식', val: p.value, tag: '공매도', title: p.sym, sub: `${p.name} · ${p.qty.toLocaleString()}주 공매도`,
    rb: usd(-p.value), rs: `${sgnUsd(p.pnl)} (${pct(p.pct)})`, rsC: cls(p.pnl), why: p.why,
    name: `${p.sym} · ${p.name} (공매도)`, px: p.price, liveAt: q ? q.t : null, unit: '$', dp: 2, pnl: p.pnl,
    entry: p.entry, entryL: '공매도 평단', lines: [{ v: p.stop, l: '손절(되사기)' }].concat(p.lvl != null ? [{ v: p.lvl, l: '이탈한 지지선' }] : [], p.tgt != null ? [{ v: p.tgt, l: '목표' }] : []), src: { k: 'cnbc', sym: cnSym(p.sym), reg: true }, periods: null, note: '가격이 내리면 이익, 오르면 손실',
    rows: [['공매도 평단(판 값)', usd(p.entry)], ['현재가', usd(p.price)], ['공매도', `${p.qty.toLocaleString()}주 · 되사는 데 ${usd(-p.value)}`],
      ['손익', `<span class="${cls(p.pnl)}">${sgnUsd(p.pnl)} (${pct(p.pct)})</span>`], ['손절가(이 값 위로 오르면 되삼)', usd(p.stop)], ['주식 대여료', `${usd(p.borrow || 0)} (연 0.5%, 확인필요)`],
      ['증거금', `판 금액의 150%를 묶어 둡니다(판 돈 + 50%)`], ['진입일', p.entryDate]] };
  return { pl: p.pnl, plr: p.pct, id: (bond ? 'b:' : 's:') + p.sym, grp: bond ? '채권' : '주식', val: p.value, title: p.sym, sub: `${p.name}${bond ? (p.yld != null ? ` · 금리 ${p.yld}%` : '') : ` · ${p.qty.toLocaleString()}주`}`,
    rb: usd(p.value), rs: `${sgnUsd(p.pnl)} (${pct(p.pct)})`, rsC: cls(p.pnl), why: p.why,
    name: `${p.sym} · ${p.name}`, px: p.price, liveAt: q ? q.t : null, unit: syn ? '' : '$', dp: 2, pnl: p.pnl,
    entry: p.entry, entryL: syn ? '매수 때 지수' : '평단', lines: [{ v: p.stop, l: '손절' }].concat(p.lvl != null ? [{ v: p.lvl, l: '돌파한 저항선' }] : [], p.tgt != null ? [{ v: p.tgt, l: '목표' }] : []),
    src: syn ? { k: 'hist', d: p.hist || [] } : { k: 'cnbc', sym: cnSym(p.sym), reg: true }, periods: syn ? ['1w', '1m', '3m', '1y'] : null, note: syn ? (p.syn ? '국채 금리로 계산한 지수 · 매일 장 마감 값' : '분배금을 더한 총수익 지수 · 매일 장 마감 값') : 'CNBC 실시간',
    rows: [[syn ? '매수 때 지수(평단)' : '평균 매수가(평단)', P(p.entry)], ['현재가', P(p.price)], ['보유', bond ? usd(p.value) : `${p.qty.toLocaleString()}주 · ${usd(p.value)}`],
      ['손익', `<span class="${cls(p.pnl)}">${sgnUsd(p.pnl)} (${pct(p.pct)})</span>`], ['손절가', P(p.stop)], bond && p.yld != null ? ['금리', `${p.yld}%`] : null,
      ['매수', p.pb === 'dt' ? `오늘 ${esc(p.et || '')}` : `${dLabel(p.entryDate)} 장 마감`], ['방법', PB_LONG[p.pb] || esc(p.pb || '')], p.ctx ? ['편입 당시 시장', esc(p.ctx)] : null] };
}
function hedgeA(h) {
  const hp = h.value + h.got - h.paid, ratio = Math.round((h.ratio || 0) * 100), H = hedgeOf(h);
  const hb = (h.paid || 0) - (h.got || 0), hr = hb > 0 ? hp / hb : null;
  if (h.kind === 'bond') return { pl: hp, plr: hr, id: 'h:SH', grp: '헷지', val: h.value, title: 'IEF', tag: '헷지', sub: '미국 10년 국채(총수익)', rb: usd(h.value), rs: sgnUsd(hp), rsC: cls(hp),
    why: `${h.why || 'S&P 500이 하락 추세이고 국채가 주식과 반대로 움직이는 중'}. 들고 있는 주식의 위험을 줄이려고 미국 10년 국채를 샀습니다.`,
    name: '미국 10년 국채 헷지', chartName: 'IEF(미국 7~10년 국채 ETF)', px: LQ.IEF ? LQ.IEF.px : null, liveAt: LQ.IEF ? LQ.IEF.t : null, unit: '$', dp: 2, pnl: hp,
    entry: null, entryL: '', lines: [], src: { k: 'cnbc', sym: 'IEF', reg: true }, note: 'CNBC · 그래프는 비슷한 ETF(IEF)이고, 평가액은 10년 국채 금리로 매일 장 마감 뒤 계산',
    rows: [['하는 일', H.does], ['평가액', usd(h.value)], ['손익', `<span class="${cls(hp)}">${sgnUsd(hp)}</span>`], ['시작', dLabel(h.since)],
      ['헷지 크기', `보유 주식의 ${ratio}%까지`], ['고른 이유', esc(h.why || '')], ['담당', '리스크·헷지팀']] };
  const q = LQ['.SPX'];
  return { pl: hp, plr: hr, id: 'h:SH', grp: '헷지', val: h.value, title: 'SH', tag: '헷지', sub: 'S&P 500 인버스(−1배)', rb: usd(h.value), rs: sgnUsd(hp), rsC: cls(hp),
    why: `S&P 500이 하락 추세라, 들고 있는 주식의 위험을 줄이려고 보유 주식의 ${ratio}% 안쪽만큼 샀습니다.${h.why ? ` (${h.why})` : ''}`,
    name: 'S&P 500 인버스 헷지', chartName: 'S&P 500 지수', px: q ? q.px : spxBook(), liveAt: q ? q.t : null, unit: '', dp: 2, pnl: hp,
    entry: h.spx0, entryL: '헷지 시작', lines: [], src: { k: 'cnbc', sym: '.SPX', reg: true }, note: 'CNBC 실시간 · 지수가 점선보다 낮으면 헷지가 이익',
    rows: [['하는 일', 'S&amp;P 500이 내리면 오르고, 오르면 내립니다'], ['평가액', usd(h.value)], ['손익', `<span class="${cls(hp)}">${sgnUsd(hp)}</span>`], ['시작', dLabel(h.since)],
      ['시작 때 S&amp;P 500', fmt(h.spx0, 2)], ['헷지 비율', `보유 주식의 ${ratio}%`], ['담당', '리스크·헷지팀']] };
}

function futA(f) {
  const dp = FUTDP[f.key] != null ? FUTDP[f.key] : 2, q = LQ['f:' + f.key];
  // return on the contracts' face value, so it agrees with the P&L beside it (which includes the fees paid)
  const how = f.book === 'curve' ? '장단기 금리차 거래(2년·10년 국채 선물 한 쌍)' : f.book === 'basis' ? '비트코인 현·선물 차익(코인 계좌의 비트코인과 한 쌍)' : '선물 추세추종';
  return { pl: f.pnl, plr: f.notional > 0 && isFinite(f.pnl) ? f.pnl / f.notional : f.entry > 0 && f.px > 0 ? Math.sign(f.qty) * (f.px / f.entry - 1) : null, id: 'f:' + f.key, grp: '선물', val: f.margin, short: f.name.replace(/\(.*\)| ?마이크로 선물| 선물$/g, '').trim(), title: f.name.replace(/ 선물$/, ''), tag: sideTag(f.qty), sub: `${f.key} · ${f.contract || ''} · ${Math.abs(f.qty)}계약`,
    rb: sgnUsd(f.pnl), rbC: cls(f.pnl), rs: `증거금 ${usd(f.margin, 0)}`, rsC: 'muted', why: f.why,
    name: f.name, px: f.px, liveAt: q ? q.t : null, unit: '', dp, pnl: f.pnl, entry: f.entry, entryL: '평단', lines: f.stop ? [{ v: f.stop, l: '추적 손절' }] : [],
    src: { k: 'cnbc', sym: futSym(f) }, note: 'CNBC 1분봉 · 약 1분 지연',
    rows: [['계약', `${esc(f.contract || '')}${f.exp ? ` (만기 ${esc(f.exp)})` : ''}`], ['평단(진입가)', fmt(f.entry, dp)], ['현재가', fmt(f.px, dp)], ['수량', `${sideTag(f.qty)} ${Math.abs(f.qty)}계약`],
      ['손익', `<span class="${cls(f.pnl)}">${sgnUsd(f.pnl)}</span>`], ['명목 금액', usd(f.notional, 0)], ['증거금', usd(f.margin, 0) + ' (확인필요)'], ['추적 손절', f.stop ? fmt(f.stop, dp) : '—'],
      ['진입', f.date ? dLabel(f.date) : '—'], ['방법', how]] };
}
function optA(o) {
  const u = o.und || 'SPY', q = LQ[u], prem = Math.abs(o.cost), K = optKind(o), short = o.side !== 'hedge' && o.side !== 'lcall' && o.side !== 'lput';
  const stk = ((S.deriv && S.deriv.stk) || []).find((x) => x.sym === u);
  const entry = o.side === 'cc' ? (stk ? stk.cost : null) : K.be;
  return { pl: o.pnl, plr: prem > 0 && isFinite(o.pnl) ? o.pnl / prem : null, id: 'o:' + o.id, grp: '옵션', short: `${u} 옵션`, val: Math.abs(optTied(o)), title: K.title, tag: K.tag,
    sub: `${o.n}계약 · ${o.maxLoss != null ? `최대 손실 ${usd(o.maxLoss, 0)}` : o.side === 'ncall' ? '손실 한도 없음 · 3배 손절' : '주식으로 덮인 콜'}`, rb: sgnUsd(o.pnl), rbC: cls(o.pnl),
    rs: `${short ? '되사는 값' : '평가액'} ${usd(Math.abs(o.value), 0)}`, rsC: 'muted', why: o.why,
    name: `${K.title} ${K.tag}`, chartName: u === 'SPY' ? 'SPY(S&P 500 ETF)' : u === 'IWM' ? 'IWM(러셀 2000 ETF)' : u, px: q ? q.px : null, liveAt: q ? q.t : null, unit: '$', dp: 2, pnl: o.pnl,
    entry, entryL: o.side === 'cc' ? '주식 평단' : '손익분기', lines: K.lines, src: { k: 'cnbc', sym: u, reg: true }, note: `${u}는 CNBC 실시간 · 옵션 값은 CBOE 15분 지연`,
    rows: [['만기', esc(o.exp)], ['행사가', K.strikes], [short ? '받은 값(평단)' : '낸 값(평단)', `계약당 $${fmt(prem * 100, 0)}`], K.be != null ? [`손익분기(${u})`, usd(K.be)] : null,
      o.side === 'cc' && stk ? ['주식 평단', usd(stk.cost)] : null, ['최대 손실', o.maxLoss != null ? usd(o.maxLoss, 0) : o.side === 'ncall' ? '이론상 한도 없음(되사는 값이 받은 값의 3배가 되면 손절)' : '없음(주식이 담보, 대신 행사가 위 상승분을 포기)'],
      o.side === 'ncall' ? ['묶인 증거금', usd(o.margin || 0, 0)] : null,
      o.side === 'csp' ? ['묶인 현금(담보)', usd(o.k * 100 * o.n, 0)] : null, ['손익', `<span class="${cls(o.pnl)}">${sgnUsd(o.pnl)}</span>`], ['진입', dLabel(o.date)], ['방법', K.how]] };
}
function stkA(x) {
  const q = LQ[x.sym], cc = ((S.deriv && S.deriv.opt) || []).find((o) => o.side === 'cc' && (o.und || 'SPY') === x.sym);
  return { pl: x.pnl, plr: x.cost > 0 && x.px > 0 ? x.px / x.cost - 1 : null, id: 'k:' + x.sym, grp: '주식', val: x.value, title: x.sym, tag: '휠', sub: `${ETFN[x.sym] || x.sym} · ${x.qty}주`,
    rb: usd(x.value), rs: `${sgnUsd(x.pnl)} (${pct(x.px / x.cost - 1)})`, rsC: cls(x.pnl),
    why: '현금 담보 풋이 행사돼 받은 주식입니다. 이 위에 커버드콜을 팔아 프리미엄을 받고, 콜 행사가 위로 오르면 그 값에 팔립니다.',
    name: `${x.sym} · ${ETFN[x.sym] || ''}`, px: x.px, liveAt: q ? q.t : null, unit: '$', dp: 2, pnl: x.pnl,
    entry: x.cost, entryL: '평단', lines: cc ? [{ v: cc.k, l: '콜 행사가' }] : [], src: { k: 'cnbc', sym: x.sym, reg: true }, note: 'CNBC 실시간',
    rows: [['평균 매수가(평단)', usd(x.cost)], ['현재가', usd(x.px)], ['보유', `${x.qty}주 · ${usd(x.value)}`], ['손익', `<span class="${cls(x.pnl)}">${sgnUsd(x.pnl)}</span>`],
      cc ? ['커버드콜', `${cc.k} 콜 · ${esc(cc.exp)} 만기`] : null, ['받은 날', dLabel(x.since)], ['방법', '휠(현금 담보 풋 → 커버드콜)']] };
}
function elsA(e) {
  const nb = (e.obs || []).find(([d]) => d === e.next), a = LQ['.SPX'], b = LQ['.NDX'];
  const w = a && b ? Math.min(a.px / e.s0[0], b.px / e.s0[1]) * 100 : e.w != null ? e.w * 100 : null;
  return { pl: e.value - e.amount, plr: e.amount > 0 ? e.value / e.amount - 1 : null, id: 'e:' + e.id, grp: 'ELS', short: 'ELS', val: e.value, title: `ELS 연 ${fmt(e.coupon * 100, 1)}%`, tag: e.kiHit ? '낙인 발생' : '스텝다운', sub: `S&P 500·나스닥 100 · 가입 ${usd(e.amount, 0)}`,
    rb: usd(e.value), rs: sgnUsd(e.value - e.amount), rsC: cls(e.value - e.amount), why: e.why,
    name: `ELS 연 ${fmt(e.coupon * 100, 1)}% (S&P 500·나스닥 100)`, chartName: '두 지수 중 낮은 쪽, 가입 때 = 100', px: w, liveAt: a && b ? Math.min(a.t, b.t) : null, unit: '%', dp: 1, pnl: e.value - e.amount,
    entry: 100, entryL: '가입 시점', lines: [nb ? { v: nb[1] * 100, l: '다음 조기상환 기준', keep: true } : null, { v: e.ki * 100, l: '낙인', keep: true }].filter(Boolean),
    src: { k: 'els', s0: e.s0, reg: true }, note: '지수는 CNBC 실시간 · ELS 값은 매일 장 마감 뒤 모형 평가',
    rows: [['가입', dLabel(e.date)], ['가입 금액', usd(e.amount, 0)], ['평가액', usd(e.value)], ['시작 지수', `S&amp;P ${fmt(e.s0[0], 0)} · 나스닥 ${fmt(e.s0[1], 0)}`],
      ['지금(낮은 쪽)', w != null ? `시작의 ${fmt(w, 1)}%` : '—'], ['다음 조기상환 평가', e.next ? `${esc(e.next)}${nb ? ` (시작의 ${Math.round(nb[1] * 100)}% 이상)` : ''}` : '—'],
      ['낙인', `시작의 ${Math.round(e.ki * 100)}%${e.kiHit ? ` (발생 ${esc(e.kiHit)})` : ''}`], ['모형 확률', `조기상환 ${Math.round((e.pCall || 0) * 100)}% · 낙인 ${Math.round((e.pKi || 0) * 100)}%`]] };
}
function coinA(x) {
  const px = coinPx(x.c), v = x.qty * px, bc = x.c === 'BTC' && CV.basis && CV.basis.qty > 0 && Math.abs(CV.basis.qty - x.qty) < 1e-6 ? CV.basis.cost : null;
  const avg = bc || COINB[x.c] || null, pnl = avg ? (px - avg) * x.qty : null;
  const ps = ['trend', 'scalp'].map((k) => (CV.pos && CV.pos[k] && CV.pos[k][x.c] ? [k, CV.pos[k][x.c]] : null)).filter(Boolean);
  const bq = x.c === 'BTC' && CV.basis && CV.basis.qty > 0 ? CV.basis : null;
  const why = bq ? `비트코인 현·선물 차익(베이시스): CME 마이크로 비트코인 선물을 판 만큼(${fmt(bq.qty, 4)} BTC) 현물을 들고 있습니다. 값이 오르내려도 선물과 현물의 손익이 서로 상쇄되고, 선물이 현물보다 비싼 만큼(프리미엄)이 만기까지 수익이 됩니다.${ps.length ? ' / ' + ps.map(([k, p]) => `${SNAME[k]}: ${p.why || ''}`).join(' / ') : ''}`
    : ps.length ? ps.map(([k, p]) => `${SNAME[k]}: ${p.why || ''}`).join(' / ') : '거래소 간 가격 차이가 수수료보다 커지면 바로 사고팔 수 있게 5개 거래소에 나눠 둔 차익거래용 재고입니다.';
  const sk = CV.stake || {}, sr = sk.net && sk.net[x.c], earned = sk.earned && sk.earned[x.c];
  return { pl: pnl, plr: avg ? px / avg - 1 : null, id: 'c:' + x.c, grp: '코인', val: v, title: assetName(x.c), sub: `${x.c} · ${fmt(x.qty, 6)}개${sr ? ` · 스테이킹 연 ${fmt(sr * 100, 1)}%` : ''}`,
    rb: usd(v), rs: pnl != null ? `${sgnUsd(pnl)} (${pct(px / avg - 1)})` : usd(px), rsC: pnl != null ? cls(pnl) : 'muted', why,
    name: `${assetName(x.c)} (${x.c})`, px, liveAt: Date.now(), unit: '$', dp: px >= 1000 ? 0 : 2, pnl,
    entry: avg, entryL: '평단', lines: ps.filter(([, p]) => p.stop).map(([k, p]) => ({ v: p.stop, l: `${SNAME[k]} 손절` })),
    src: { k: 'kraken', pair: KPAIR[x.c] || x.c + 'USD' }, note: `${wsOk ? '가격은 Coinbase 실시간' : '가격은 거래소 약 15초 간격'} · 차트는 Kraken`,
    rows: [['보유', `${fmt(x.qty, 6)}개`], ['평단가', avg ? usd(avg) : '계산 중'], ['현재가', usd(px)], ['평가손익', pnl != null ? `<span class="${cls(pnl)}">${sgnUsd(pnl)}</span>` : '—'],
      ['차익거래용', `${fmt(x.arb, 6)}개`], ['추세·초단타용', `${fmt(x.trade, 6)}개`],
      sr ? ['스테이킹', `연 ${fmt(sr * 100, 2)}% · ${esc((sk.src && sk.src[x.c]) || '기본값')} 기준에서 거래소 수수료 ${Math.round((sk.cut || 0.25) * 100)}% 뺌(확인필요)`] : null,
      earned ? ['받은 스테이킹 보상', `${fmt(earned, 8)}개 · ${usd(earned * px)}`] : null].concat(ps.map(([k, p]) => [SNAME[k], `${usd(p.entry)}에 매수${p.stop ? ` · 손절 ${usd(p.stop)}` : ''}`]))
      .concat([['평단 계산', '자금이 들어온 때의 가격(Coinbase 1분봉)과 진행 중인 매매의 매수가']]) };
}
function perpA(x) {
  const lq = x.tok ? LQ['t:' + x.c] : null, px = (x.tok ? lq && lq.px : coinPx(x.c)) || x.px, pnl = x.side * x.qty * (px - x.entry), notional = x.qty * px;
  return { pl: pnl, plr: x.entry > 0 ? x.side * (px / x.entry - 1) : null, id: perpId(x), grp: '코인 선물', val: x.margin + pnl, tag: (x.s === 'scalp' ? '초단타 ' : x.s === 'mr' ? '평균회귀 ' : '선물 ') + (x.side > 0 ? '매수' : '공매도'), title: assetName(x.c), sub: `${x.c} · ${fmt(x.qty, 6)}개 · 명목 ${usd(notional, 0)}`,
    rb: usd(x.margin + pnl), rs: `${sgnUsd(pnl)} (${pct(x.side * (px / x.entry - 1))})`, rsC: cls(pnl), why: x.why,
    name: `${assetName(x.c)} 무기한 선물 ${x.side > 0 ? '매수' : '공매도'}`, px, liveAt: Date.now(), unit: '$', dp: px >= 1000 ? 0 : 2, pnl,
    entry: x.entry, entryL: x.side > 0 ? '평단' : '공매도 평단', lines: [{ v: x.stop, l: '손절' }], src: x.tok ? { k: 'kraken', pair: x.c + 'USD', tok: true } : { k: 'kraken', pair: KPAIR[x.c] || x.c + 'USD' }, note: x.side > 0 ? '가격이 오르면 이익' : '가격이 내리면 이익',
    rows: [[x.side > 0 ? '매수 평단' : '공매도 평단', usd(x.entry)], ['현재가', usd(px)], ['수량·명목', `${fmt(x.qty, 6)}개 · ${usd(notional)}`], ['증거금', `${usd(x.margin)} (레버리지 최대 ${x.lev}배)`],
      ['평가손익', `<span class="${cls(pnl)}">${sgnUsd(pnl)}</span> (수수료·펀딩 반영 전)`], ['손절', usd(x.stop)], ['펀딩·대여 비용', '명목의 연 8%로 계산(확인필요)'], ['강제 청산 방지', '증거금의 80%를 잃기 전에 정리']] };
}
function tokA(t) {
  const q = LQ['t:' + t.s], px = q ? q.px : t.qty > 0 ? t.value / t.qty : (t.bid + t.ask) / 2;
  return { pl: t.pnl != null ? t.pnl : null, plr: t.entry && px ? px / t.entry - 1 : null, id: 't:' + t.s, grp: '토큰화 주식', val: t.value, title: `${t.name} 토큰`, sub: `${t.s} · ${fmt(t.qty, 4)}주`,
    rb: usd(t.value), rs: t.pnl != null ? `${sgnUsd(t.pnl)}${t.entry ? ` (${pct(px / t.entry - 1)})` : ''}` : '', rsC: t.pnl != null ? cls(t.pnl) : '', why: t.why,
    name: `${t.name} 토큰 (${t.s})`, px, liveAt: q ? q.t : null, unit: '$', dp: 2, pnl: t.pnl, entry: t.entry, entryL: '평단', lines: t.stop ? [{ v: t.stop, l: '손절' }] : [],
    src: { k: 'kraken', pair: t.s + 'USD', tok: true }, note: 'Kraken 실시간 호가 · 24시간',
    rows: [['평단(매수가)', t.entry ? usd(t.entry) : '—'], ['현재가(호가 중간)', usd(px)], ['보유', `${fmt(t.qty, 4)}주 · ${usd(t.value)}`], ['손익', t.pnl != null ? `<span class="${cls(t.pnl)}">${sgnUsd(t.pnl)}</span>` : '—'],
      ['매수·매도 호가', t.bid ? `${usd(t.bid)} / ${usd(t.ask)}` : '—'], ['손절', t.stop ? usd(t.stop) : '—'], ['거래소', 'Kraken xStocks (수수료 0.08%, 확인필요)']] };
}
function assetList() {
  if (!S || !S.account) return [];
  const a = S.account, dv = S.deriv, out = a.open.map(coreA);
  if (a.hedge) out.push(hedgeA(a.hedge));
  if (dv) { (dv.stk || []).forEach((x) => out.push(stkA(x))); dv.fut.forEach((f) => out.push(futA(f))); dv.opt.forEach((o) => out.push(optA(o))); dv.els.forEach((e) => out.push(elsA(e))); }
  if (funded()) { (CV.hold || []).forEach((x) => out.push(coinA(x))); (CV.perps || []).forEach((x) => out.push(perpA(x))); (CV.toks || []).forEach((t) => out.push(tokA(t))); }
  return out;
}
const assetOf = (id) => (id ? assetList().find((x) => x.id === id) || null : null);
const rowHTML = (x) => `<li><a class="row" href="#a/${encodeURIComponent(x.id)}" data-lv="${esc(x.id)}"><span class="l"><b>${esc(x.title)}${x.tag ? `<span class="tag">${esc(x.tag)}</span>` : ''}</b><span>${esc(x.sub)}</span></span>`
  + `<span class="r"><b class="${x.rbC || ''}">${esc(x.rb)}</b><span class="${x.rsC || ''}">${esc(x.rs || '')}</span></span></a>${x.why ? `<p class="why"><b>편입 이유</b>${esc(x.why)}</p>` : ''}</li>`;
function holdGroups() {
  const L = assetList(), g = [];
  const SRC = { 주식: 'CNBC 실시간', 채권: '매일 장 마감 값(금리·총수익 지수)', 헷지: 'CNBC 실시간', 선물: 'CNBC 1분봉 · 약 1분 지연', 옵션: 'CBOE 15분 지연',
    ELS: '매일 장 마감 뒤 모형 평가', 코인: wsOk ? '거래소 실시간' : '거래소 · 약 15초 간격', '코인 선물': '무기한 선물 · 가격은 거래소 실시간', '토큰화 주식': 'Kraken 실시간 호가' };
  for (const grp of ['주식', '채권', '헷지', '선물', '옵션', 'ELS', '코인', '코인 선물', '토큰화 주식']) {
    const xs = L.filter((x) => x.grp === grp);
    if (grp === '주식' || grp === '채권') xs.sort((p, q) => q.val - p.val);
    if (xs.length) g.push([grp, xs.map(rowHTML), SRC[grp]]);
  }
  return g;
}

// ── the holdings ring (owner 2026-11-26: "보유자산도 원그래프, 도미노(앱)처럼 … 종목 이름만 써놓고 종목 누르면 매수,
//    혹은 공매도 이유 뜨게"): one slice per holding by what it holds (futures: their margin; shorts: what buying back
//    would cost), the seven largest in their own colours, the rest grey, the cash last; the list shows names only and
//    a tap opens why it was bought or sold short
const HCOL = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)'];
const SHORTTAG = /공매도|매도|되사/;
function holdName(x) { return x.grp === '주식' && x.sub ? `${x.title} · ${String(x.sub).split(' · ')[0]}` : x.name || x.title; }
function holdSlices() {
  const L = assetList().map((x) => ({ x, v: Math.abs(x.val || 0) })).filter((y) => y.v >= 0.5).sort((a, b) => b.v - a.v);
  const { segs } = allocation(), cash = Math.max(0, ((segs.find((g) => g.key === 'cash') || {}).v) || 0);
  const rows = L.map((y, i) => ({ key: y.x.id, a: y.x, name: holdName(y.x), v: y.v, col: i < HCOL.length ? HCOL[i] : 'var(--s-other)', slice: i < HCOL.length ? i : HCOL.length }));
  const sl = rows.filter((r) => r.slice < HCOL.length).map((r) => ({ key: r.key, name: r.name, v: r.v, col: r.col }));
  const rest = rows.filter((r) => r.slice >= HCOL.length);
  if (rest.length) sl.push({ key: 'rest', name: `그 밖의 ${rest.length}종목`, v: rest.reduce((t, r) => t + r.v, 0), col: 'var(--s-other)' });
  if (cash >= 0.5) sl.push({ key: 'cash', name: '현금·RP', v: cash, col: 'var(--s-cash)' });
  const tot = sl.reduce((t, x) => t + x.v, 0) || 1;
  sl.forEach((x) => { x.share = x.v / tot; });
  rows.forEach((r) => { r.share = r.v / tot; });
  return { sl, rows, tot, cash, segs };
}
const hCenter = (x, tot) => (x ? `<span>${esc(x.name)}</span><b>${usd(x.v, 0)}</b><span>${fmt(x.share * 100, 1)}%</span>` : `<span>총 자산</span><b>${usd(tot, 0)}</b><span>현금 포함</span>`);
// an opened holding's figures (평단, 현재가, 보유, 손절가 …) in a ruled grid, as the asset page lists them, profit left out (the row shows it)
function holdGrid(a) {
  const rows = (a.rows || []).filter((x) => x && !/^손익/.test(x[0])).slice(0, 4);
  return rows.length ? `<dl class="hgrid">${rows.map(([k, v]) => `<div><dt>${esc(String(k).replace(/\(.*\)$/, ''))}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '';
}
let holdSel = null;                      // the holding the reader opened; kept when the screen refreshes
function holdHTML() {
  const { sl, rows, tot, cash, segs } = holdSlices();
  let h = `<div class="band"></div><h2>보유 자산 <span class="count num">${rows.length}</span></h2>`;
  const C = 108, R1 = 106, R0 = 74, gap = 2 / ((R0 + R1) / 2), TAU = Math.PI * 2;
  let a0 = 0;
  const paths = sl.map((x, i) => {
    const span = x.share * TAU, a1 = a0 + span;
    const d = span >= TAU - 1e-6 ? arcPath(C, R0, R1, 0, Math.PI) + arcPath(C, R0, R1, Math.PI, TAU) : arcPath(C, R0, R1, a0 + Math.min(gap, span * 0.4) / 2, a1 - Math.min(gap, span * 0.4) / 2);
    a0 = a1;
    return `<path data-k="${esc(x.key)}" d="${d}" style="fill:${x.col}"><title>${esc(x.name)} ${fmt(x.share * 100, 1)}%</title></path>`;
  }).join('');
  h += `<div class="hring"><div class="donut"><svg viewBox="0 0 216 216" role="img" aria-label="보유 비중: ${esc(sl.map((x) => `${x.name} ${fmt(x.share * 100, 1)}%`).join(', '))}">${paths}</svg><div class="c">${hCenter(null, tot)}</div></div></div>`;
  const cls2 = segs.filter((g) => g.key !== 'cash' && g.v >= 0.5).map((g) => `<span>${esc(g.name)} ${fmt((g.v / tot) * 100, 1)}%</span>`);
  h += `<div class="hmix">${cls2.join('')}${cash >= 0.5 ? `<span>현금·RP ${fmt((cash / tot) * 100, 1)}%</span>` : ''}</div>`;
  if (!rows.length) return h + '<p class="empty-row">보유 종목이 없습니다. 전부 현금(RP)입니다.</p>';
  const chev = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  h += '<div class="hl-head" aria-hidden="true"><span>종목</span><span>평가손익·수익률</span></div><ul class="hl">' + rows.map((r) => {
    const short = r.a.tag && SHORTTAG.test(r.a.tag), lab = r.a.tag ? `${r.a.tag} 이유` : '매수 이유', pid = 'hw-' + r.key.replace(/[^a-zA-Z0-9]/g, '_');
    const pl = r.a.pl, plr = r.a.plr, has = pl != null && isFinite(pl);
    const plH = has ? `<span class="pl"><b class="${cls(pl)}">${sgnUsd(pl)}</b>${plr != null && isFinite(plr) ? `<span class="${cls(pl)}">${pct(plr)}</span>` : ''}</span>` : '<span class="pl"><b class="na">—</b></span>';
    return `<li><button type="button" class="hn" data-k="${esc(r.key)}" aria-expanded="false" aria-controls="${pid}" aria-label="${esc(r.name)}${has ? `, 손익 ${sgnUsd(pl)}${plr != null && isFinite(plr) ? ` ${pct(plr)}` : ''}` : ''}"><i class="dot" style="background:${r.col}" aria-hidden="true"></i><span class="nm"><b>${esc(r.a.title || r.name)}</b>${r.a.sub ? `<small>${esc(r.a.sub)}</small>` : ''}</span>${plH}${chev}</button>`
      + `<div class="hwhy" id="${pid}" hidden><span class="lab${short ? ' sh' : ''}">${esc(lab)}</span><p>${esc(r.a.why || '기록된 이유가 없습니다(확인필요).')}</p>${holdGrid(r.a)}`
      + `<div class="meta"><span>비중 ${fmt(r.share * 100, 1)}%</span><span>${esc(r.a.rb || '')}${r.a.rs ? ' · ' + esc(r.a.rs) : ''}</span><a href="#a/${encodeURIComponent(r.key)}">자세히 보기</a></div></div></li>`;
  }).join('') + '</ul>';
  return h;
}
function wireHold() {
  const box = document.querySelector('#v-account .sec-hold');
  if (!box) return;
  const { sl, rows, tot } = holdSlices(), svg = box.querySelector('.hring svg'), c = box.querySelector('.hring .c');
  const sliceOf = (k) => { const r = rows.find((x) => x.key === k); return r && r.slice >= HCOL.length ? 'rest' : k; };
  const show = () => {
    if (holdSel && !rows.some((r) => r.key === holdSel)) holdSel = null;
    const sk = holdSel ? sliceOf(holdSel) : null, r = rows.find((x) => x.key === holdSel);
    if (svg) { svg.classList.toggle('sel', !!sk); svg.querySelectorAll('path').forEach((p) => p.classList.toggle('on', p.dataset.k === sk)); }
    if (c) c.innerHTML = hCenter(r ? { name: r.name, v: r.v, share: r.share } : null, tot);
    box.querySelectorAll('button.hn').forEach((b) => { const on = b.dataset.k === holdSel; b.setAttribute('aria-expanded', String(on)); const pnl = document.getElementById(b.getAttribute('aria-controls')); if (pnl) pnl.hidden = !on; });
  };
  box.querySelectorAll('button.hn').forEach((b) => b.addEventListener('click', () => { holdSel = holdSel === b.dataset.k ? null : b.dataset.k; show(); }));
  if (svg) svg.querySelectorAll('path').forEach((p) => p.addEventListener('click', () => {
    const k = p.dataset.k;
    if (k === 'cash') { holdSel = null; show(); return; }
    const first = k === 'rest' ? rows.find((r) => r.slice >= HCOL.length) : rows.find((r) => r.key === k);
    holdSel = first && holdSel !== first.key ? first.key : null; show();
    const b = first && box.querySelector(`button.hn[data-k="${CSS.escape(first.key)}"]`); if (b && holdSel) b.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }));
  show();
}

// ── one holding's own page: price chart with the average price (평단가) as a dashed line
const APER = [['1d', '1일'], ['1w', '1주'], ['1m', '1달'], ['3m', '3달'], ['1y', '1년']];
const SPAN = { '1d': 1, '1w': 7, '1m': 30, '3m': 91, '1y': 365 };
const aCache = {};
let aPick = '1d', aPer = '1d', aScrub = false, aDrawn = '';
let aType = (() => { try { return localStorage.getItem('pt.ctype') === 'candle' ? 'candle' : 'line'; } catch (e) { return 'line'; } })();
const hasOHLC = (pts) => pts.length > 1 && pts.every((q) => q.o > 0 && q.h > 0 && q.l > 0);
// candles: at most about 80 on screen (a year shows weekly candles), each from consecutive bars
function candles(pts, per) {
  const n = pts.length, k = per === '1y' ? 5 : Math.max(1, Math.ceil(n / 80)), out = [];
  for (let i = 0; i < n; i += k) {
    const g = pts.slice(i, i + k);
    out.push({ t: g[0].t, o: g[0].o, v: g[g.length - 1].v, h: Math.max(...g.map((q) => q.h)), l: Math.min(...g.map((q) => q.l)), day: g[0].day, utc: g[0].utc, n: g.length });
  }
  return out;
}       // the period the reader chose, and the one this holding can show
const curAssetId = () => { const h = (location.hash || '').slice(1); return h.startsWith('a/') ? decodeURIComponent(h.slice(2)) : null; };
const pxText = (x, v) => (v == null || !Number.isFinite(v) ? '—' : x.unit === '$' ? usd(v, x.dp) : x.unit === '%' ? fmt(v, x.dp) + '%' : fmt(v, x.dp));
function aHead(x, v, scrub) {           // under the price: against the average price, and the profit or loss now
  const parts = [];
  if (x.entry > 0 && Number.isFinite(v)) { const r = v / x.entry - 1; parts.push(`<span class="${cls(r * 1e4)}">${esc(x.entryL)} 대비 ${pct(r)}</span>`); }
  if (!scrub && x.pnl != null) parts.push(`<span class="${cls(x.pnl)}">손익 ${sgnUsd(x.pnl)}</span>`);
  return parts.join(' <span class="muted">·</span> ') || '&nbsp;';
}
function tLabel(p, long) {
  if (p.live) return '지금';
  if (p.utc) { const d = new Date(p.t); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; }
  const st = etStamp(p.t), md = `${+st.slice(4, 6)}/${+st.slice(6, 8)}`, hm = `${st.slice(8, 10)}:${st.slice(10, 12)}`;
  if (p.day) return md;
  return long ? `${md} ${hm}` : aPer === '1d' ? hm : md;
}
async function cnbcSeries(sym, per, reg) {
  const IV = { '1d': ['5M', 5], '1w': ['30M', 9], '1m': ['1H', 33], '3m': ['1D', 95], '1y': ['1D', 370] }[per], now = Date.now();
  const j = await getJ(CNB(sym, IV[0], etStamp(now - IV[1] * 86400e3).slice(0, 8) + '000000', etStamp(now).slice(0, 8) + '235959'));
  const day = IV[0] === '1D', open = IV[0] === '1H' ? '0900' : '0930';
  let pts = ((j && j.barData && j.barData.priceBars) || []).map((r) => ({ t: +r.tradeTimeinMills, v: numOf(r.close), o: numOf(r.open), h: numOf(r.high), l: numOf(r.low), hm: String(r.tradeTime).slice(8, 12), d: String(r.tradeTime).slice(0, 8) })).filter((q) => q.v > 0 && q.t > 0);
  if (!day && reg) pts = pts.filter((q) => q.hm >= open && q.hm < '1600');
  if (per === '1d') {
    if (reg) { const last = pts.length ? pts[pts.length - 1].d : null; pts = pts.filter((q) => q.d === last); }
    else { const end = pts.length ? pts[pts.length - 1].t : 0; pts = pts.filter((q) => q.t > end - 86400e3); }
  } else pts = pts.filter((q) => q.t >= now - SPAN[per] * 86400e3);
  return pts.map((q) => ({ t: q.t, v: q.v, o: q.o, h: q.h, l: q.l, day }));
}
async function krakenSeries(pair, tok, per) {
  const iv = { '1d': 5, '1w': 30, '1m': 60, '3m': 1440, '1y': 1440 }[per];
  const j = await getJ(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${iv}${tok ? '&asset_class=tokenized_asset' : ''}`);
  const k = Object.keys((j && j.result) || {}).find((x) => x !== 'last'), rows = k ? j.result[k] : [], from = Date.now() - SPAN[per] * 86400e3;
  return rows.map((r) => ({ t: r[0] * 1000, v: numOf(r[4]), o: numOf(r[1]), h: numOf(r[2]), l: numOf(r[3]), utc: iv === 1440 })).filter((q) => q.v > 0 && q.t >= from);
}
async function fetchSeries(x, per) {
  const src = x.src;
  if (src.k === 'cnbc') return src.sym ? cnbcSeries(src.sym, per, src.reg) : [];
  if (src.k === 'kraken') return krakenSeries(src.pair, src.tok, per);
  if (src.k === 'els') {
    const [a, b] = await Promise.all([cnbcSeries('.SPX', per, true), cnbcSeries('.NDX', per, true)]), mb = new Map(b.map((q) => [q.t, q.v]));
    return a.filter((q) => mb.has(q.t)).map((q) => ({ t: q.t, v: Math.min(q.v / src.s0[0], mb.get(q.t) / src.s0[1]) * 100, day: q.day }));
  }
  if (src.k === 'hist') return (src.d || []).slice(-({ '1d': 5, '1w': 10, '1m': 23, '3m': 65, '1y': 260 }[per])).map(([d, v]) => ({ t: etMs(d, '16:00'), v, day: true }));
  return [];
}
async function loadAsset(force) {
  const id = curAssetId(), x = assetOf(id);
  if (!x) return;
  const key = id + '|' + aPer, c = aCache[key], age = c ? Date.now() - c.at : Infinity;
  if (c) drawAsset(x); else if ($('aChart')) $('aChart').innerHTML = '<div class="empty">차트를 불러오는 중입니다</div>';
  if (age < (aPer === '1d' || aPer === '1w' ? (force ? 30e3 : 60e3) : 600e3)) return;
  try { aCache[key] = { at: Date.now(), pts: await fetchSeries(x, aPer) }; }
  catch (e) { if (!c) aCache[key] = { at: Date.now() - 50e3, pts: [], err: true }; }
  if (curAssetId() === id && viewKey() === 'asset') { const y = assetOf(id); if (y) drawAsset(y); }
}
// a held stock's earnings reports and latest headlines (tools/earnings.mjs, tools/news.mjs → state.info)
function infoHTML(x) {
  const I = S.info && S.info.s && x.id && x.id.startsWith('s:') ? S.info.s[x.id.slice(2)] : null;
  if (!I) return '';
  const L = I.last, N = I.next, rows = [], usd2 = (v) => (v == null ? '—' : (v < 0 ? '−$' : '$') + fmt(Math.abs(v), 2));
  if (L) rows.push(['지난 실적 발표', `${dLabel(L.d)} · EPS ${usd2(L.eps)} (예상 ${usd2(L.fc)})`]);
  if (L && L.surp != null) rows.push(['서프라이즈', `<span class="${cls(L.surp / 100)}">${L.surp >= 0 ? '+' : '−'}${fmt(Math.abs(L.surp), 1)}%</span>${L.n ? ` · 애널리스트 ${L.n}명` : ''}`]);
  if (L && L.ear != null) rows.push(['발표 앞뒤 2일 주가(S&amp;P 500 대비)', `<span class="${cls(L.ear)}">${pct(L.ear, 1)}</span>`]);
  if (N) rows.push(['다음 실적 발표', `${dLabel(N.d)}${N.time === 'pre' ? ' 장 시작 전' : N.time === 'post' ? ' 장 마감 후' : ''}${N.fc != null ? ` · 예상 EPS ${usd2(N.fc)}` : ''}`]);
  let h = rows.length ? `<div class="band"></div><h2>실적</h2><div class="ainfo">${rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>` : '';
  if ((I.news || []).length) {
    const TONE = { '1': ['호재', 'up'], '-1': ['악재', 'down'], '0': ['중립', ''] };
    h += `<div class="band"></div><h2>최근 뉴스</h2><ul class="news">${I.news.map((n) => { const t = TONE[String(n.tone)] || TONE['0']; return `<li><a href="${esc(n.url)}" target="_blank" rel="noopener"><span class="nt">${esc(n.title)}</span><span class="nm"><span class="tag ${t[1]}">${t[0]}</span>${esc(n.pub || '')}${n.d ? ` · ${dLabel(n.d)}` : ''}</span></a></li>`; }).join('')}</ul>
      <p class="lnote">뉴스의 호재·악재는 제목의 단어로 매긴 참고용이며 매매에는 쓰지 않습니다. 과거 뉴스 기록이 없어 백테스트로 검증할 수 없기 때문입니다. 매일 모아 두고, 충분히 쌓이면 검증합니다.</p>`;
  }
  return h;
}
// a dollar price with its cents a step down, like the account figure (yields and futures points stay as they are)
const setPx = (el, x, v) => { const t = pxText(x, v), i = t.lastIndexOf('.'); el.innerHTML = /\$/.test(t) && i > 0 ? `${esc(t.slice(0, i))}<small>${esc(t.slice(i))}</small>` : esc(t); };
function renderAsset() {
  const el = $('v-asset'), id = curAssetId();
  if (!S || !el) return;
  const x = assetOf(id);
  if (!x) { el.dataset.id = ''; el.innerHTML = '<div class="ast-bar"><a class="back" href="#account">계좌</a></div><p class="empty-row">지금은 들고 있지 않은 자산입니다. 이미 팔았거나 만기가 지났을 수 있습니다.</p>'; return; }
  aPer = x.periods && !x.periods.includes(aPick) ? x.periods[0] : aPick;
  if (el.dataset.id !== id) {
    el.dataset.id = id;
    el.innerHTML = `<div class="ast-bar"><a class="back" href="#account" id="aBackBtn">계좌</a></div>
      <div class="hero"><div class="hero-label">${esc(x.name)}${x.tag ? `<span class="tag">${esc(x.tag)}</span>` : ''}</div><div class="hero-value num" id="aPx"></div><div class="hero-change num" id="aChg"></div></div>
      <div class="periods" id="aPer" role="group" aria-label="차트 기간">${APER.filter(([k]) => !x.periods || x.periods.includes(k)).map(([k, l]) => `<button type="button" data-p="${k}" aria-pressed="${k === aPer}">${l}</button>`).join('')}${x.src.k === 'cnbc' || x.src.k === 'kraken' ? `<i class="sep" aria-hidden="true"></i>
        <button type="button" class="ct" data-ct="line" aria-pressed="${aType === 'line'}" aria-label="선 차트"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 14l5-5 4 3 7-8"/></svg></button>
        <button type="button" class="ct" data-ct="candle" aria-pressed="${aType === 'candle'}" aria-label="캔들 차트"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 2v16M14 4v13"/><rect x="3.5" y="6" width="5" height="7" rx="1"/><rect x="11.5" y="8" width="5" height="5" rx="1"/></svg></button>` : ''}</div>
      <div class="chart achart" id="aChart"></div><p class="asrc" id="aSrc"></p>
      <div class="band"></div><h2>내 투자</h2><div class="ainfo" id="aInfo"></div>
      ${x.why ? `<div class="band"></div><h2>편입 이유</h2><p class="awhy">${esc(x.why)}</p>` : ''}${infoHTML(x)}<div style="height:24px"></div>`;
    $('aBackBtn').addEventListener('click', (e) => { if (aBack) { e.preventDefault(); history.back(); } });
    $('aPer').querySelectorAll('button[data-p]').forEach((b) => b.addEventListener('click', () => {
      aPick = aPer = b.dataset.p;
      $('aPer').querySelectorAll('button[data-p]').forEach((y) => y.setAttribute('aria-pressed', String(y === b)));
      loadAsset(true);
    }));
    $('aPer').querySelectorAll('button[data-ct]').forEach((b) => b.addEventListener('click', () => {
      aType = b.dataset.ct;
      try { localStorage.setItem('pt.ctype', aType); } catch (e) { /* private mode */ }
      $('aPer').querySelectorAll('button[data-ct]').forEach((y) => y.setAttribute('aria-pressed', String(y === b)));
      const y = assetOf(curAssetId()); if (y) drawAsset(y);
    }));
    loadAsset(true);
  } else loadAsset(false);
  assetLive();
}
function assetLive() {
  const id = curAssetId(), x = assetOf(id);
  if (!x || $('v-asset').dataset.id !== id) return;
  if (!aScrub) { setPx($('aPx'), x, x.px); $('aChg').innerHTML = aHead(x, x.px); }
  $('aInfo').innerHTML = x.rows.filter(Boolean).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  $('aSrc').textContent = [x.chartName, x.note].filter(Boolean).join(' · ');
  $('title').textContent = x.short || x.title;
  if (!aScrub && drawKey(x) !== aDrawn) drawAsset(x);   // the chart again only when its price or live time moved
}
// what the drawn chart shows: the holding, period, kind, its prices' fetch, and the live price and its time (coins carry
// the current time as theirs, so to the 30 seconds that decide whether the live price is a point of its own)
const drawKey = (x) => { const c = aCache[curAssetId() + '|' + aPer]; return [curAssetId(), aPer, aType, c && c.at, x.px, x.liveAt && Math.floor(x.liveAt / 30e3), !x.src.reg || marketOpen()].join('|'); };
function drawAsset(x) {
  const el = $('aChart'), c = aCache[curAssetId() + '|' + aPer];
  aDrawn = '';
  if (!el || !c) return;
  const asCandle = aType === 'candle' && (x.src.k === 'cnbc' || x.src.k === 'kraken') && hasOHLC(c.pts);
  const pts = asCandle ? candles(c.pts, aPer) : c.pts.slice();
  // the price now at the end, while its market trades: a new point on the line, the last candle's close
  const liveNow = x.px > 0 && x.liveAt && pts.length && (!x.src.reg || marketOpen());
  if (liveNow && asCandle) { const z = pts[pts.length - 1]; if (x.liveAt > z.t) { z.v = x.px; z.h = Math.max(z.h, x.px); z.l = Math.min(z.l, x.px); } }
  else if (liveNow && x.liveAt > pts[pts.length - 1].t + 30e3) pts.push({ t: x.liveAt, v: x.px, live: true });
  const W = Math.floor(el.clientWidth), H = Math.floor(el.clientHeight);
  if (!W || !H) return;
  aDrawn = drawKey(x);
  if (pts.length < 2) { el.innerHTML = `<div class="empty">${c.err ? '차트를 받지 못했습니다. 잠시 뒤 다시 받습니다' : '이 기간의 가격 기록이 없습니다'}</div>`; return; }
  let lo = Math.min(...pts.map((q) => (asCandle ? q.l : q.v))), hi = Math.max(...pts.map((q) => (asCandle ? q.h : q.v)));
  const span0 = hi - lo || Math.abs(hi) * 0.01 || 1, refs = [];
  // the average price is always on the chart; other lines when they are close to the prices (or must be seen)
  if (x.entry > 0) refs.push({ v: x.entry, l: x.entryL, main: true });
  for (const r of x.lines || []) if (r && r.v > 0 && (r.keep || (r.v > lo - span0 * 1.5 && r.v < hi + span0 * 1.5))) refs.push(r);
  for (const r of refs) { lo = Math.min(lo, r.v); hi = Math.max(hi, r.v); }
  const padV = (hi - lo) * 0.08 || span0 * 0.1; lo -= padV; hi += padV;
  const L = 12, R = 12, T = 22, B = 30, stepC = (W - L - R) / pts.length;
  const X = asCandle ? (i) => L + stepC * (i + 0.5) : (i) => L + (i / (pts.length - 1)) * (W - L - R), Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const col = pts[pts.length - 1].v >= pts[0].v ? 'var(--up)' : 'var(--down)';
  let refsSvg = '';
  const rs = refs.map((r) => ({ r, y: Y(r.v), ty: Y(r.v) - 8 })).sort((a, b) => a.y - b.y), GAP = 22, TOP = 18, BOT = H - B - 6;
  for (let i = 0; i < rs.length; i++) rs[i].ty = Math.max(rs[i].ty, TOP, i ? rs[i - 1].ty + GAP : -Infinity);
  for (let i = rs.length - 1; i >= 0; i--) rs[i].ty = Math.min(rs[i].ty, i < rs.length - 1 ? rs[i + 1].ty - GAP : BOT);
  for (const { r, y, ty } of rs) refsSvg += `<line x1="${L}" x2="${W - R}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="${r.main ? 'ref' : 'ref2'}"/>`;
  let tagsSvg = '';                     // labels go over the prices, the lines under them
  for (const { r, ty } of rs) tagsSvg += `<g class="rlb"><rect rx="6" ry="6"/><text x="${L + 8}" y="${ty.toFixed(1)}" class="rl">${esc(r.l)} ${esc(pxText(x, r.v))}</text></g>`;
  const end = pts.length - 1;
  let body = '';
  if (asCandle) {                       // red when it closed above its open, blue below (Korean convention)
    const bw = Math.max(1, Math.min(14, stepC * 0.62));
    for (let i = 0; i <= end; i++) {
      const q = pts[i], cc = q.v >= q.o ? 'var(--up)' : 'var(--down)', x0 = X(i), top = Y(Math.max(q.o, q.v)), bot = Y(Math.min(q.o, q.v));
      body += `<line x1="${x0.toFixed(1)}" x2="${x0.toFixed(1)}" y1="${Y(q.h).toFixed(1)}" y2="${Y(q.l).toFixed(1)}" stroke="${cc}" stroke-width="1"/><rect x="${(x0 - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, bot - top).toFixed(1)}" fill="${cc}"/>`;
    }
  } else body = `<path d="${pts.map((q, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(q.v).toFixed(1)}`).join('')}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${refsSvg}
    ${body}${tagsSvg}
    <line class="cur" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke-width="1" style="stroke:var(--muted);display:none"/>
    <circle class="dot" cx="${X(end).toFixed(1)}" cy="${Y(pts[end].v).toFixed(1)}" r="4.5" stroke-width="2.5" style="fill:${col};stroke:var(--bg)${asCandle ? ';display:none' : ''}"/>
    <text x="${L}" y="${H - 8}" class="cax">${esc(tLabel(pts[0]))}</text><text x="${W - R}" y="${H - 8}" text-anchor="end" class="cax">${esc(tLabel(pts[end]))}</text></svg>`;
  el.querySelectorAll('.rlb').forEach((g) => { const t = g.querySelector('text'), r = g.querySelector('rect'); try { const b = t.getBBox(); r.setAttribute('x', b.x - 6); r.setAttribute('y', b.y - 3); r.setAttribute('width', b.width + 12); r.setAttribute('height', b.height + 6); } catch (e) { /* not drawn yet */ } });
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${x.name} ${APER.find((q) => q[0] === aPer)[1]} 가격 ${pxText(x, pts[0].v)}에서 ${pxText(x, pts[end].v)}${x.entry > 0 ? `, ${x.entryL} ${pxText(x, x.entry)}` : ''}`);
  const svg = el.querySelector('svg'), cur = svg.querySelector('.cur'), dot = svg.querySelector('.dot');
  const at = (ev) => { const r = svg.getBoundingClientRect(), px = ev.clientX - r.left - L; return Math.max(0, Math.min(end, asCandle ? Math.floor(px / stepC) : Math.round(px / (W - L - R) * end))); };
  const show = (i) => {
    aScrub = true;
    const q = pts[i];
    cur.setAttribute('x1', X(i)); cur.setAttribute('x2', X(i)); cur.style.display = '';
    if (!asCandle) { dot.setAttribute('cx', X(i)); dot.setAttribute('cy', Y(q.v)); }
    setPx($('aPx'), x, q.v);
    $('aChg').innerHTML = (asCandle ? `<span class="muted">시가 ${esc(pxText(x, q.o))} · 고가 ${esc(pxText(x, q.h))} · 저가 ${esc(pxText(x, q.l))}</span>` : aHead(x, q.v, true)) + ` <span class="when">${esc(tLabel(q, true))}</span>`;
  };
  const hide = () => {
    aScrub = false; cur.style.display = 'none';
    dot.setAttribute('cx', X(end)); dot.setAttribute('cy', Y(pts[end].v));
    const y = assetOf(curAssetId()) || x;
    setPx($('aPx'), y, y.px > 0 ? y.px : pts[end].v); $('aChg').innerHTML = aHead(y, y.px > 0 ? y.px : pts[end].v);
  };
  svg.addEventListener('pointerdown', (e) => show(at(e)));
  svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || aScrub) show(at(e)); });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') hide(); });
  svg.addEventListener('pointercancel', hide);
}
window.addEventListener('resize', () => { if (viewKey() === 'asset') { const x = assetOf(curAssetId()); if (x) drawAsset(x); } });

const etDate = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(ms));
