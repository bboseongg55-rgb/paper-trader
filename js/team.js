// 자동매매 연습장 — the AI team screen: verification, evolution lab, research log.
// One of the page's scripts (js/core.js … js/main.js), loaded in order; they share the page's top-level names.
'use strict';
function evoBlock(ev) {
  const R = ev.rules || {}, ls = ev.lastScreen;
  let h = `<div class="band"></div><div class="team-head"><h2 style="padding:0">진화 연구소</h2><p>장 마감 뒤 시험 자리가 비어 있으면 지금 규칙을 조금씩 바꾼 후보 ${R.tries}개를 만들어 지난 1년의 앞뒤 두 기간에서 시험합니다. 두 기간 모두 더 좋은 후보는 그림자 계좌(같은 시세, 실제 체결 없음)에서 함께 매매하고, ${R.fwdMin}거래일 이상 지켜본 뒤 지금 규칙보다 ${Math.round(R.margin * 100)}%p 이상 더 벌고 낙폭이 ${Math.round(R.mddSlack * 100)}%p 넘게 크지 않으면 다음 거래일부터 새 세대 규칙이 됩니다. 1회 위험·손실 한도 같은 위험 한도는 진화 대상이 아닙니다.</p></div>
    <ul class="mix" style="padding-top:10px"><li><span class="name">지금 규칙</span><span class="pnl">${ev.gen}세대</span><span class="stat">${ev.gen ? `${dLabel(ev.since)} 장 마감 뒤 새 세대로 바뀌었습니다` : '아직 처음 규칙(0세대)으로 매매합니다'}</span></li>
    <li><span class="name">최근 후보 시험</span><span class="pnl">${ls ? `${ls.passed}/${ls.tried} 통과` : '-'}</span><span class="stat">${ls ? `${dLabel(ls.date)} 장 마감 뒤 후보 ${ls.tried}개 중 ${ls.passed}개가 두 기간 모두 지금 규칙보다 좋았습니다` : '첫 후보는 장 마감 뒤에 만듭니다'}</span></li></ul>`;
  const se = ev.search;   // the hourly search rounds and the bench
  h += `<ul class="mix"><li><span class="name">매시간 후보 찾기</span><span class="pnl">${se ? `${se.passed}/${se.tried} 통과` : '-'}</span><span class="stat">${se ? `${dLabel(se.date)} 기준 ${se.rounds}번 찾아봄 · 대기 후보 ${ev.bench || 0}개(시험 자리가 비면 바로 투입)` : '장중 매시간 지금 규칙을 조금씩 바꾼 후보를 지난 1년으로 시험합니다'}</span></li></ul>`;
  const lr = (S.alloc && S.alloc.cio && S.alloc.cio.learn) || (S.cio && S.cio.learn);   // what the account's own trades say, in the market phase seen now
  if (lr && lr.rows && lr.rows.length) h += `<h3 class="day">장세별 학습: 지금 ${({ up: '상승장', mixed: '횡보장', down: '하락장' })[lr.phase] || lr.phase}에서의 방법별 성적</h3><ul class="mix">` + lr.rows.map((x) => `<li><span class="name">${esc(PB_LONG[x.k] || x.k)}</span><span class="pnl ${x.f > 1 ? 'up' : x.f < 1 ? 'down' : ''}">위험 ×${fmt(x.f, 2)}</span><span class="stat">${x.n}건(실전 ${x.live}건) · 평균 ${x.avgR >= 0 ? '+' : '−'}${fmt(Math.abs(x.avgR), 2)}R · ${sgnUsd(x.pnl)}</span></li>`).join('') + '</ul><p class="sumline">같은 장세에서 번 방법은 위험을 늘리고 잃은 방법은 줄입니다. 2년 기록을 바탕으로 실전 거래는 3배로 셉니다.</p>';
  const sh = ev.shadows || [];
  h += `<h3 class="day">시험 중인 새 규칙 ${sh.length}개</h3><ul class="mix">` + (sh.length ? sh.map((s) => {
    const f = s.fwd, on = f && f.age > 0;
    const st = !on ? '다음 거래일부터 그림자 계좌에서 매매합니다'
      : `그림자 ${pct(f.ret)} · 지금 규칙 ${pct(f.champRet)} · 매도 ${f.trades}건 · ` + (f.age < R.fwdMin ? `승격 판단까지 ${R.fwdMin - f.age}거래일` : `${Math.max(0, R.fwdMax - f.age)}거래일 안에 ${Math.round(R.margin * 100)}%p 앞서면 승격`);
    return `<li><span class="name">도전자 #${s.id}<span class="flag gray">${KIND[s.kind] || ''}</span></span><span class="pnl ${on ? ppCls(f.excess) : ''}">${on ? pp(f.excess) : '대기'}</span>
      <span class="stat">${diffTxt(s.diff)}</span><span class="stat">${on ? `${f.age}거래일째 · ` : ''}${st}</span></li>`;
  }).join('') : '<li><span class="stat">지금 시험 중인 후보가 없습니다. 장 마감 뒤 새 후보를 만듭니다.</span></li>') + '</ul>';
  if (ev.error) h += `<p class="sumline">연구소가 ${dLabel(ev.error.date)} 시험을 마치지 못했습니다. 다음 장 마감 뒤 다시 시도합니다.</p>`;
  const HT = { born: '시험 시작', retire: '시험 종료', promote: '승격' };
  const fw = (f) => (f ? `${f.age}거래일 동안 그림자 ${pct(f.ret)} · 지금 규칙 ${pct(f.champRet)}` : '');
  const hist = ev.history || [];
  h += `<details class="teamlog"><summary>진화 기록 ${hist.length}건</summary>${hist.length ? hist.map((x) => {
    let p = '';
    if (x.type === 'born') p = x.kind === 'screened' && x.screen ? `지난 1년 앞 기간 ${pct(x.screen.cand[0].ret)}(지금 규칙 ${pct(x.screen.champ[0].ret)}), 뒤 기간 ${pct(x.screen.cand[1].ret)}(지금 규칙 ${pct(x.screen.champ[1].ret)})`
      : x.kind === 'forward' ? '단타 규칙은 과거 시세에 장중 가격이 없어 앞으로의 그림자 매매로만 시험합니다.' : '방금 바뀌기 전 규칙입니다. 새 규칙보다 나으면 같은 방식으로 되돌아갑니다.';
    else if (x.type === 'retire') p = `${esc(x.why || '')}${x.fwd ? ' · ' + fw(x.fwd) : ''}`;
    else p = fw(x.fwd);
    return `<div class="logitem"><span class="d">${dLabel(x.date)}</span><b>도전자 #${x.id} ${HT[x.type] || ''}${x.type === 'promote' ? ` → ${x.gen}세대` : ''}</b><p>${diffTxt(x.diff)}</p><p>${p}</p></div>`;
  }).join('') : '<div class="logitem"><p>아직 기록이 없습니다.</p></div>'}</details>`;
  return h;
}
function renderTeam() {
  if (soloLock() && S.dv) { put($('v-team'), methodHTML() + rdHTML()); return; }   // one locked method: js/method.js
  const T = S.teams;
  if (!T) { $('v-team').innerHTML = '<p class="empty-row">연습 계좌가 아직 시작되지 않았습니다.</p>'; return; }
  let h = `<p class="sumline" style="padding-top:4px">네 팀이 차례로 일합니다. 종목선정팀이 후보를 고르고, 매수팀이 살 때와 수량을 정하고, 매도팀이 팔 때를 정하고, 리스크·헷지팀이 계좌 전체의 위험과 하락 대비를 맡습니다. 각 팀은 결과를 보고 자기 규칙을 스스로 고치고, 진화 연구소는 매일 밤 더 나은 규칙을 찾아 시험합니다.</p>`;
  if (S.evolution) h += evoBlock(S.evolution);
  const w = T.select.watch || [];
  h += teamBlock(T.select, '상승 추세이면서 6개월 상승률이 강한 대형주를 골라 매수팀에 넘깁니다.',
    `<h3 class="day">오늘의 후보 상위 ${w.length}</h3><ul class="list">` + (w.length ? w.map((x) => `<li><div class="row"><span class="l"><b>${esc(x.sym)}${x.held ? '<span class="flag gray">보유 중</span>' : x.bo ? '<span class="flag">돌파 준비</span>' : x.pb ? '<span class="flag">눌림목 준비</span>' : ''}</b><span>${esc(x.name)}</span></span>
      <span class="r"><b class="${cls(x.ret6m)}">${pct(x.ret6m, 1)}</b><span class="muted">6개월 · 상위 ${Math.max(1, 100 - x.rs)}%</span></span></div></li>`).join('') : '<li><p class="empty-row">상승 추세인 후보가 없습니다.</p></li>') + '</ul>');
  const mm = T.entry.mults || {};
  h += teamBlock(T.entry, '후보 중 매수 신호가 난 종목을 사고, 1회 위험에 맞춰 수량을 정합니다. 방법별 위험은 20거래일마다 성적순으로 다시 나눕니다.',
    `<ul class="mix" style="padding-top:10px"><li><span class="name">오늘 매수</span><span class="pnl">${T.entry.buysToday}건</span></li>${['dt', 'bo', 'pb', 'ch', 'bd'].map((k) => `<li><span class="name">${PB_LONG[k]}</span><span class="pnl">${Math.round((mm[k] == null ? 0 : mm[k]) * 100)}%</span><span class="stat">정상 1회 위험 대비${k === 'dt' && T.entry.dtPaused ? ' · 쉬는 중' : ''}</span></li>`).join('')}</ul>`);
  const nr = T.exit.nearest;
  h += teamBlock(T.exit, '보유 종목마다 손절가·추적 손절·기한·목표가를 지키고, 단타는 장 마감 전에 모두 팝니다. 공매도는 이익을 빨리 챙기고(+1.5R이면 장중에도 되사고, +1R부터 추적 손절을 좁힘), 매수는 이익을 길게 가져갑니다(+1R 넘은 종목은 하락장에서도 추적 손절 폭 유지, +2R부터 더 넓게, 눌림목·차트 매수도 이익이 나면 추적 손절로).',
    `<ul class="mix" style="padding-top:10px"><li><span class="name">오늘 매도</span><span class="pnl">${T.exit.sellsToday}건</span></li><li><span class="name">지키는 종목</span><span class="pnl">${T.exit.watching}개</span>${nr && nr.gap != null ? `<span class="stat">손절가에 가장 가까운 종목: ${esc(nr.sym)} (손절가까지 ${pct(-nr.gap, 1).replace('−', '')})</span>` : ''}</li></ul>`);
  const g = T.risk.gate, hg = T.risk.hedge, rk = T.risk.risk || {};
  const hn = T.risk.hedgeNow, HK = { inv: 'S&amp;P 500 인버스', bond: '미국 10년 국채', def: '경기방어주 위주 매수 + 인버스 절반' };
  h += teamBlock(T.risk, '시장이 하락 추세면 다음 날로 넘기는 주식에 대해 헷지를 한 가지만 둡니다: 국채가 주식과 반대로 오르면 국채, 경기방어주가 강하면 경기방어주 위주로 사고 인버스는 절반, 둘 다 아니면 S&amp;P 500 인버스. 낙폭과 연패가 커지면 1회 위험을 줄입니다.',
    `<ul class="mix" style="padding-top:10px"><li><span class="name">시장</span><span class="pnl ${g && g.ok ? '' : 'warn'}">${g && g.ok ? '매수 가능' : '새 매수 멈춤'}</span><span class="stat">${esc(T.risk.regime ? T.risk.regime.text : '')}${g ? ` · S&amp;P 500 ${g.spx.toLocaleString('en-US')} (200일 평균 ${g.spx200.toLocaleString('en-US')})` : ''}</span></li>
      <li><span class="name">헷지${hn ? ` · ${HK[hn.kind] || ''}` : hg ? ` · ${hedgeOf(hg).name}` : ''}</span><span class="pnl">${hg ? usd(hg.value) : '없음'}</span><span class="stat">${hn ? `${esc(hn.why)} · ` : ''}${hg ? `${dLabel(hg.since)}부터, 보유 주식의 ${Math.round((hg.ratio || 0) * 100)}%` : '다음 날로 넘기는 주식이 없거나 시장이 상승 추세일 때는 헷지하지 않습니다'}</span></li>
      <li><span class="name">손실 브레이크</span><span class="pnl">${rk.mult < 1 || (rk.blocked || []).length ? '작동 중' : '정상'}</span>${(rk.why || []).concat(rk.blocked || []).length ? `<span class="stat">${esc((rk.why || []).concat(rk.blocked || []).join(' '))}</span>` : ''}</li></ul>`);
  h += derivTeamHTML() + h24TeamHTML();
  // each team folds; the summary line keeps its name
  const parts = h.split('<div class="band"></div>');
  h = parts[0] + parts.slice(1).map((c) => {
    const m = /<h2[^>]*>([\s\S]*?)<\/h2>/.exec(c);
    if (!m) return '<div class="band"></div>' + c;
    const name = m[1].replace(/<span class="count">([^<]*)<\/span>/, ' · $1').replace(/<[^>]+>/g, '').trim();
    return `<details class="fold"><summary><b>${name}</b><span>자세히</span></summary>${c.replace(m[0], '')}</details>`;
  }).join('');
  put($('v-team'), prioHTML() + learnHTML() + rdHTML() + `<div class="band"></div><h2 style="padding-top:8px">AI 팀</h2>` + h);
}

const SNAME = { arb: '거래소 간 차익거래', trend: '추세(1시간)', scalp: '초단타(1분)', tok: '토큰화 주식', move: '거래소 간 코인 이동', basis: '현·선물 차익(베이시스)', mr: '평균회귀', mm: '시장 조성' };
const VN = (k) => (CV && CV.venues && CV.venues[k] ? CV.venues[k].name : k);
const etTime = (ms) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'America/New_York', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
const COINN = { BTC: '비트코인', ETH: '이더리움', SOL: '솔라나' };
const TOKN = { SPYx: 'S&P 500 ETF', QQQx: '나스닥 100 ETF', IWMx: '러셀 2000 ETF', NVDAx: '엔비디아', TSLAx: '테슬라', AAPLx: '애플', MSFTx: '마이크로소프트', GOOGLx: '알파벳', AMZNx: '아마존', METAx: '메타', AVGOx: '브로드컴', GLDx: '금 ETF' };
const assetName = (c) => COINN[c] || (TOKN[c] ? TOKN[c] + ' 토큰' : c);
// how far each strategy has been tested: the stock and bond engine passed two years of history and runs the lab;
// the newer parts start small until their own record builds up
const MATURE = { dt: 1, bo: 1, pb: 1, bd: 1, hedge: 1 };
// a method with its own line in the latest backtest (data/rd.json) is tagged by that result: losing → under review
const matTag = (k) => {
  if (k === 'rp') return '';
  const b = RD && RD.bt && RD.bt.by && RD.bt.by[k];
  if (b) return b.pnl > 0 ? '<span class="tag ok">검증됨</span>' : '<span class="tag warn">점검 중</span>';
  return MATURE[k] ? '<span class="tag ok">검증됨</span>' : '<span class="tag warn">실험 중</span>';
};
// the daily research log: what the evening run tested and changed in trading or risk rules
const AREA = { 리스크: 'warn', 매매: 'ok' };
// keeps signed amounts like −$8,323 or +0.4%p on one line
const nw = (s) => esc(s).replace(/[−+-]?\$[\d,.]+|[−+-][\d,.]+%p?/g, (m) => `<span class="nw">${m}</span>`);
const ym = (d) => `${d.slice(0, 4)}년 ${+d.slice(5, 7)}월`;
// the trading data → learning: the account's closed trades, grouped by the market phase at entry, set each method's risk now
const PHASE = { up: '상승장', mixed: '횡보장', down: '하락장' };
function learnHTML() {
  const c = S.alloc && S.alloc.cio, lr = c && c.learn, ev = S.evolution || {}, se = ev.search;
  if (!lr) return '';
  const tb = lr.table || {}, all = ['up', 'mixed', 'down'].flatMap((g) => Object.values(tb[g] || {}));
  const nAll = all.reduce((a, x) => a + (x.n || 0), 0), nLive = all.reduce((a, x) => a + (x.live || 0), 0);
  const sells = (S.orders || []).filter((o) => o.R != null && o.side !== 'buy').slice(-5).reverse();
  let h = `<div class="band"></div><h2>매매 데이터 학습 <span class="count">실거래 → 다음 매매</span></h2>
    <p class="sumline" style="padding-top:4px">매매가 끝날 때마다 결과(R: 처음 정한 위험 대비 손익 배수)를 그때의 장세별로 모아, 지금 장세에서 잘 된 방법에는 위험을 더 주고 안 된 방법은 줄입니다. 실거래 1건은 백테스트 3건만큼 셉니다.</p>
    <ol class="lflow"><li><b>${nAll.toLocaleString()}건</b><span>쌓인 매매(실거래 ${nLive}건)</span></li><li><b>장세별 성적표</b><span>상승·횡보·하락</span></li><li><b>지금 ${PHASE[lr.phase] || lr.phase}</b><span>방법별 위험 배수</span></li><li><b>다음 매매</b><span>크기에 반영</span></li></ol>`;
  h += `<ul class="mix">` + ((lr.rows || []).length ? lr.rows.map((x) => `<li><span class="name">${esc(PB_LONG[x.k] || x.k)}</span><span class="pnl ${x.f > 1 ? 'up' : x.f < 1 ? 'down' : ''}">×${fmt(x.f, 2)}</span><span class="stat">${x.ph && x.ph !== lr.phase ? '비트코인 ' : ''}${PHASE[x.ph || lr.phase] || ''}에서 ${x.n}건(실거래 ${x.live}건) · 평균 ${x.avgR >= 0 ? '+' : '−'}${fmt(Math.abs(x.avgR), 2)}R · <span class="nw">${sgnUsd(x.pnl)}</span></span></li>`).join('')
    : `<li><span class="stat">지금 장세에서 끝난 매매가 아직 없어 위험 배수를 바꾸지 않았습니다.</span></li>`) + '</ul>';
  if (sells.length) h += `<h3 class="day">최근 끝난 실거래 → 성적표에 반영</h3><ul class="mix">` + sells.map((o) => `<li><span class="name">${esc(o.sym)} <span class="muted">${esc(PB_LONG[o.pb] || o.pb || '')}</span></span><span class="pnl ${cls(o.R * 100)}">${o.R >= 0 ? '+' : '−'}${fmt(Math.abs(o.R), 2)}R</span><span class="stat">${dLabel(o.date)} ${esc(o.time || '')} · ${o.pnl != null ? sgnUsd(o.pnl) : ''}</span></li>`).join('') + '</ul>';
  if (Object.keys(tb).length) h += `<details class="teamlog"><summary>장세별 성적표 전체</summary>` + ['up', 'mixed', 'down'].filter((g) => tb[g]).map((g) => `<div class="logitem"><b>${PHASE[g]}${g === lr.phase ? ' (지금)' : ''}</b><p>` + Object.entries(tb[g]).map(([k, x]) => `${esc(PB_LONG[k] || k)} ${x.n}건 · ${x.avgR >= 0 ? '+' : '−'}${fmt(Math.abs(x.avgR), 2)}R`).join(' / ') + `</p></div>`).join('') + '</details>';
  h += `<ul class="mix"><li><span class="name">매시간 규칙 후보 찾기</span><span class="pnl">${se ? `${se.passed}/${se.tried}` : '-'}</span><span class="stat">${se ? `오늘 ${se.rounds}번 · 후보 ${se.tried}개 시험, ${se.passed}개 통과 · 대기 ${ev.bench || 0}개 · 그림자 계좌 시험 중 ${(ev.shadows || []).length}개` : '장이 열리면 매시간 찾습니다'}</span></li></ul>`;
  return h;
}
function rdItem(x) {
  return `<div class="logitem"><span class="d">${dLabel(x.date)}</span><b>${esc(x.title)}<span class="tag ${AREA[x.area] || ''}">${esc(x.area)}</span></b><p>${nw(x.what)}</p>${x.why ? `<p>근거: ${nw(x.why)}</p>` : ''}${x.effect ? `<p>결과: ${nw(x.effect)}</p>` : ''}</div>`;
}
function rdHTML() {
  if (!RD || !Array.isArray(RD.log)) return '';
  const log = RD.log, b = RD.bt, nx = RD.next || [];
  let h = `<div class="band"></div><h2>매일 개선 기록 <span class="count">매매·리스크</span></h2><p class="sumline" style="padding-top:4px">매매 방법과 리스크 관리를 저장된 시세로 시험해, 같은 기간 S&amp;P 500 보유와 비교한 뒤 나아진 것만 반영합니다. 채택하지 않은 시험도 남깁니다.</p>`;
  h += `<div class="rdlog">${log.slice(0, 3).map(rdItem).join('') || '<div class="logitem"><p>아직 기록이 없습니다.</p></div>'}</div>`;
  if (log.length > 3) h += `<details class="teamlog"><summary>지난 기록 ${log.length - 3}건</summary>${log.slice(3).map(rdItem).join('')}</details>`;
  const lb = RD.lab, fd = (d) => `${d.slice(0, 4)}.${+d.slice(5, 7)}.${+d.slice(8, 10)}`, sh = (v) => (v < 0 ? '−' : '') + fmt(v, 2);
  if (lb && Array.isArray(lb.rules) && !soloLock()) h += `<h3 class="day">포트폴리오 시험: ${fd(lb.from)}~${fd(lb.to)}, S&amp;P 500 보유와 비교</h3><ul class="mix">`
    + lb.rules.map((r) => `<li><span class="name">${esc(r.name)}${r.k === lb.chosen ? '<span class="tag ok">채택</span>' : r.k === 'hold' ? '<span class="tag">기준</span>' : ''}</span><span class="pnl ${cls(r.ret * 100)}">${pct(r.ret, 1)}</span><span class="stat">최대 낙폭 ${pct(-r.mdd, 1)} · 샤프 ${sh(r.sharpe)} · 급락 구간 ${pct(r.crash, 1)} · 최근 7일 ${pct(r.last7, 1)}</span></li>`).join('') + '</ul>'
    + `<p class="sumline">급락 구간은 ${fd(lb.crash.from)}~${fd(lb.crash.to)}입니다. 모든 규칙은 그날 장 마감까지의 자료로 다음 날 비중을 정합니다(미래 참조 없음). 지수는 배당을 뺀 값이고, 옵션값은 VIX로 추정한 블랙–숄즈 값이라 실제 호가와 다를 수 있습니다(확인필요).</p>`;
  if (b && !soloLock()) h += `<h3 class="day">주식·채권 엔진 2년 백테스트 (${dLabel(b.date)} 측정)</h3><ul class="mix"><li><span class="name">전체</span><span class="pnl ${cls(b.ret * 100)}">${pct(b.ret)}</span><span class="stat">${ym(b.from)}~${ym(b.to)} (${b.days}거래일) · 최대 낙폭 ${pct(-b.mdd)} · ${b.trades}건 · 승률 ${Math.round(b.win * 100)}% · 손익비 ${fmt(b.pf, 2)}</span></li>`
    + Object.entries(b.by || {}).sort((p, q) => p[1].pnl - q[1].pnl).map(([k, x]) => `<li><span class="name">${esc(PB_LONG[k] || k)}</span><span class="pnl ${cls(x.pnl)}">${sgnUsd(x.pnl)}</span><span class="stat">${x.n}건</span></li>`).join('') + '</ul>';
  if (nx.length) h += `<h3 class="day">다음에 시험할 것</h3><ol class="rdnext">${nx.map((t) => `<li>${nw(t)}</li>`).join('')}</ol>`;
  return h;
}
const FUTN = { MES: 'S&P 500', MNQ: '나스닥 100', MYM: '다우', M2K: '러셀 2000', ZT: '미 2년 국채', ZF: '미 5년 국채', ZN: '미 10년 국채', ZB: '미 30년 국채', MCL: 'WTI 원유', MGC: '금', SIL: '은', MHG: '구리', MBT: '비트코인', MET: '이더리움' };
// the derivatives team and the 24-hour team, on the AI team screen
function derivTeamHTML() {
  const dv = S.deriv;
  if (!dv) return '';
  const sig = dv.signals || {}, held = new Map(dv.fut.map((p) => [p.key, p]));
  let h = `<div class="band"></div><h2>파생팀 <span class="count">선물·옵션·ELS</span></h2><p class="sumline" style="padding-top:4px">CME 마이크로 선물 등 14개 시장의 추세를 매일 장 마감 뒤 봅니다. 60일·120일 수익률과 20일·100일 평균이 모두 같은 방향일 때만 새로 들어가고(하락이면 매도), 추세가 꺾이거나 추적 손절에 닿으면 나옵니다. 옵션과 ELS는 AI 운용 방향이 허용할 때만 삽니다.</p>`;
  const ks = Object.keys(FUTN).filter((k) => sig[k]);
  h += '<p class="sumline" style="padding-top:8px">옵션: 옵션값이 실제 흔들림 예측보다 비쌀 때는 팔고(S&amp;P 500 기반층, 콜 스프레드·무담보 콜은 오르는 장이 아닐 때, 풋 스프레드·IWM 휠은 내리는 장이 아닐 때), 쌀 때는 추세 방향으로 삽니다(오르면 콜, 내리면 풋). 파는 옵션 전체는 15% 급변 시 손실이 계좌의 20%를 넘지 않게 묶고, 계좌 전체가 하루 3% 잃으면 그날 새 매매를 멈춥니다.</p>';
  const rk = dv.risk;   // Greeks and the 1-day 99% VaR of the options and index futures
  if (rk && rk.n) {
    const A = rk.acct || 1, pc = (v) => `${fmt((v / A) * 100, 1)}%`;
    h += `<h3 class="day">옵션·지수 선물 리스크 (퀀트)</h3><ul class="mix">
      <li><span class="name">델타</span><span class="pnl ${cls(rk.delta1)}">${sgnUsd(rk.delta1)}</span><span class="stat">S&amp;P 500이 1% 오를 때 손익(지수 선물 ${sgnUsd(rk.futDelta1)} 포함) · 노출 ${pc(rk.delta1 * 100)}, 한도 ±${Math.round(rk.deltaMax * 100)}%</span></li>
      <li><span class="name">감마</span><span class="pnl ${cls(rk.gamma1)}">${sgnUsd(rk.gamma1)}</span><span class="stat">1% 움직일 때 델타가 바뀌어 더해지는 손익(양수면 크게 움직일수록 유리)</span></li>
      <li><span class="name">베가</span><span class="pnl ${cls(rk.vega)}">${sgnUsd(rk.vega)}</span><span class="stat">옵션 변동성이 1%p 오를 때 손익 · 한도 계좌의 ±${Math.round(rk.vegaMax * 100)}%</span></li>
      <li><span class="name">세타</span><span class="pnl ${cls(rk.theta)}">${sgnUsd(rk.theta)}</span><span class="stat">하루가 지날 때 시간가치 변화</span></li>
      <li><span class="name">VaR 99% (하루)</span><span class="pnl">${usd(rk.var99, 0)}</span><span class="stat">계좌의 ${pc(rk.var99)}, 한도 ${Math.round(rk.varMax * 100)}% · 최악 1% 평균(CVaR) ${usd(rk.cvar99, 0)} · 지난 ${rk.n}거래일의 S&amp;P 500 하루 움직임을 그대로 다시 적용해 모든 옵션을 블랙–숄즈로 다시 계산</span></li></ul>${rk.note ? `<p class="sumline">${dLabel(rk.note.date)}: 한도에 걸려 새 ${esc(rk.note.side)} 거래를 건너뜀(VaR ${usd(rk.note.var99, 0)} / 한도 ${usd(rk.note.varCap, 0)})</p>` : ''}`;
  }
  const ss = dv.stress;   // every short option together under a 15% overnight move against it
  if (ss) h += `<ul class="mix" style="padding-top:6px"><li><span class="name">옵션 스트레스 시험</span><span class="pnl">${usd(ss.loss, 0)}</span><span class="stat">S&amp;P 500이 하룻밤에 ${Math.round(ss.move * 100)}% 반대로 움직이면 파는 옵션 전체의 손실 · 한도 계좌의 ${Math.round(ss.max * 100)}%${ss.note ? ` · ${dLabel(ss.note.date)} 한도에 걸려 새 ${esc(ss.note.side)} 매도를 건너뜀` : ''}</span></li></ul>`;
  const bg = dv.base;   // the base layer's last nightly check
  if (bg) h += `<ul class="mix" style="padding-top:6px"><li><span class="name">기반층 판단 (${dLabel(bg.date)} 장 마감)</span><span class="pnl ${bg.open ? 'up' : ''}">${bg.open ? '매도함' : '쉼'}</span><span class="stat">옵션 내재 변동성 ${bg.iv != null ? fmt(bg.iv * 100, 1) + '%' : '-'} · 실제 흔들림 예측 ${bg.rv != null ? fmt(bg.rv * 100, 1) + '%' : '-'} · 최악 손실 한도 계좌의 ${Math.round((bg.budget || 0) * 100)}%${bg.why ? ' · ' + esc(bg.why) : ''}</span></li></ul>`;
  h += '<ul class="mix" style="padding-top:10px">' + ks.map((k) => { const g = sig[k], p = held.get(k), dir = g.s >= 0.99 ? '상승 추세' : g.s <= -0.99 ? '하락 추세' : '혼조';
    return `<li><span class="name">${esc(FUTN[k])}${p ? ` <span class="flag">${p.qty > 0 ? '매수' : '매도'} 보유</span>` : ''}</span><span class="pnl ${g.s >= 0.99 ? 'up' : g.s <= -0.99 ? 'down' : ''}">${dir}</span><span class="stat">60일 ${pct(g.r60)} · 120일 ${pct(g.r120)} · 하루 변동 ${fmt(g.vol * 100, 1)}%</span></li>`; }).join('') + '</ul>';
  h += `<details class="teamlog"><summary>파생팀 기록 ${(dv.log || []).length}건</summary>${(dv.log || []).map((l) => `<div class="logitem"><span class="d">${esc(etTime(l.t))}</span><p>${esc(l.text)}</p></div>`).join('') || '<div class="logitem"><p>아직 기록이 없습니다.</p></div>'}</details>`;
  return h;
}
function h24TeamHTML() {
  if (!funded()) return '';
  const st = CV.stats || {}, w = CV.w || {}, br = CV.brake || {}, tl = CV.tilt || {};
  let h = `<div class="band"></div><h2>24시간팀 <span class="count">코인·토큰화 주식</span></h2><p class="sumline" style="padding-top:4px">서버가 약 15초마다 5개 미국 거래소의 코인 호가와 Kraken의 주식 토큰 호가를 받아 24시간 매매합니다. 장이 닫힌 밤·주말에도 움직입니다.</p>`;
  h += kv([['운용 중인 돈', usd(cryptoLive())], ['AI 배분(추세·초단타·토큰)', `${Math.round((tl.trend || 1) * 100)}% · ${Math.round((tl.scalp || 1) * 100)}% · ${Math.round((tl.tok || 1) * 100)}%`]]);
  if (br.stopNew || br.half < 1) h += `<p class="note"><i aria-hidden="true"></i><span>${br.stopNew ? '손실 브레이크: 새 매매를 잠시 멈췄습니다' : '손실 브레이크: 위험을 절반으로 줄였습니다'} (오늘 ${pct(-(br.dayLoss || 0))}, 고점 대비 ${pct(-(br.dd || 0))})</span></p>`;
  h += '<ul class="mix" style="padding-top:10px">' + ['arb', 'trend', 'scalp', 'tok', 'moves'].map((k) => { const x = st[k] || { n: 0, pnl: 0, fees: 0 }, nm = k === 'moves' ? SNAME.move : SNAME[k];
    return `<li><span class="name">${nm}</span><span class="pnl ${k === 'moves' ? '' : cls(x.pnl)}">${k === 'moves' ? (x.fees > 0 ? '−' : '') + usd(x.fees) : sgnUsd(x.pnl)}</span><span class="stat">${k === 'moves' ? `${x.n}번 이동 · 네트워크 수수료` : `${x.n}건 · 수수료 ${usd(x.fees)}`}${k === 'trend' || k === 'scalp' ? ` · 성적 비중 ${Math.round((w[k] || 0) * 100)}%` : ''}</span></li>`; }).join('') + '</ul>';
  // scalp rules tried side by side as shadows; the best one trades live (crypto.js scalpPick)
  const sv = CV.sv;
  if (sv && Array.isArray(sv.rules) && sv.pick) {
    const lr = sv.live ? sv.rules.find((r) => r.k === sv.live) : null;
    h += `<h3 class="sub-h">초단타 규칙 시험 <span class="count">최근 ${sv.pick.days}일 · 그림자 매매</span></h3><p class="sumline">같은 시세로 규칙 ${sv.rules.length}개를 돈 없이 함께 매매해 봅니다(호가·수수료 포함). ${sv.pick.minN}건 넘게 쌓이고 1건 평균이 +${fmt(sv.pick.minR, 2)}R 이상인 규칙 가운데 가장 좋은 것만 실제로 매매합니다. ${lr ? `지금은 '${esc(lr.name)}' 규칙으로 매매합니다.` : '<b>지금은 조건을 넘는 규칙이 없어 초단타 새 매매를 쉽니다.</b>'} 같은 코인을 추세 매매와 반대 방향으로는 잡지 않습니다.</p><ul class="mix" style="padding-top:10px">`
      + sv.rules.map((r) => `<li><span class="name">${esc(r.name)}${r.k === sv.live ? '<span class="tag ok">매매 중</span>' : ''}</span><span class="pnl ${r.n ? (r.R > 0 ? 'up' : r.R < 0 ? 'down' : '') : ''}">${r.n ? `${r.R >= 0 ? '+' : '−'}${fmt(Math.abs(r.R), 2)}R` : '-'}</span><span class="stat">${r.n}건 · 목표 ${fmt(r.tp * 100, 1)}% · 손절 ${fmt(r.sl * 100, 2)}% · 최대 ${r.maxMin}분</span></li>`).join('') + '</ul>';
  }
  const sp = CV.spreads || {};
  h += `<h3 class="sub-h">거래소 간 가격 차이</h3><p class="sumline">가장 싸게 사서 가장 비싸게 팔 수 있는 조합입니다. 수수료를 빼고도 +${fmt((CV.cfg.arbMinEdge || 0) * 100, 2)}%를 넘으면 차익거래를 합니다.</p><ul class="mix" style="padding-top:10px">` + Object.keys(sp).map((c) => { const x = sp[c];
    return `<li><span class="name">${esc(c)}</span><span class="pnl ${x.net > 0 ? 'up' : ''}">${pct(x.net, 2)}</span><span class="stat">${esc(VN(x.buyAt))}에서 사서 ${esc(VN(x.sellAt))}에 팔면 수수료 전 ${pct(x.gross, 3)}, 수수료 후 ${pct(x.net, 2)}</span></li>`; }).join('') + '</ul>';
  const TQ = CV.tokQ || {};
  if (Object.keys(TQ).length) h += `<h3 class="sub-h">주식 토큰 시세 (Kraken)</h3><div class="sig">${Object.entries(TQ).map(([k, q]) => `<div><span>${esc(k)}</span><b>${usd((q.bid + q.ask) / 2)}</b><small>호가 차이 ${fmt((q.ask / q.bid - 1) * 100, 2)}%</small></div>`).join('')}</div>`;
  const vs = CV.venues || {};
  h += `<details class="teamlog"><summary>거래소별 잔고</summary>${Object.keys(vs).map((k) => { const v = vs[k]; return `<div class="logitem"><b>${esc(v.name)} · 수수료 ${fmt(v.taker * 100, 2)}%</b><p>달러 ${usd(v.usd)} · ${Object.entries(v.coin).map(([c, q]) => `${esc(c)} ${fmt(q, 5)}`).join(' · ')}</p></div>`; }).join('')}${CV.trade ? `<div class="logitem"><b>${esc(CV.trade.venue)} · 추세·초단타·토큰용</b><p>달러 ${usd(CV.trade.usd)} · ${Object.entries(CV.trade.coin).map(([c, q]) => `${esc(c)} ${fmt(q, 5)}`).join(' · ')}</p></div>` : ''}</details>`;
  h += `<details class="teamlog"><summary>24시간팀 기록 ${(CV.log || []).length}건</summary>${(CV.log || []).map((l) => `<div class="logitem"><span class="d">${esc(etTime(l.t))}</span><p>${esc(l.text)}</p></div>`).join('') || '<div class="logitem"><p>아직 기록이 없습니다.</p></div>'}</details>`;
  h += `<footer>코인 수수료(시장가, 2026-11-18 확인): Coinbase 0.90%, Kraken 0.80%, Bitstamp 0.40%, Gemini 1.20%, Binance.US 0.02%. 체결은 받은 호가보다 0.02% 불리하게 잡았습니다. 주식 토큰은 Kraken xStocks 호가로 사고팔며 수수료 0.08%로 가정했습니다(확인필요). 토큰은 실제 주식과 가격이 조금 다를 수 있습니다. 실제 차익거래 로봇은 1초보다 빠르게 움직여, 15초 간격으로는 잡을 수 없는 기회가 많습니다. 거래소 간 코인 이동은 네트워크 수수료(BTC 0.0002, ETH 0.002, SOL 0.01, 확인필요)를 내고 바로 도착한다고 가정했습니다.</footer>`;
  return h;
}
// live prices: a light update of the coin numbers and the account total, at most once a second
let tickT = 0;
const idle = (sel) => { const c = document.querySelector(sel + ' .chart .cur'); return !c || c.style.display === 'none'; };
