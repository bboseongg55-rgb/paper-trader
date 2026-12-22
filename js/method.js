// 자동매매 연습장 — the one locked method (strategy.json `only`): what it does, the market's volume, today's list and
// its record beside the S&P 500. One of the page's scripts (js/core.js … js/main.js), loaded in order.
'use strict';
const soloLock = () => { const c = S && S.alloc && S.alloc.cio; return c && c.lock && c.lock.only ? c.lock : null; };
const times = (v) => `${fmt(v, 2)}배`;
const nextTxt = (n) => (n.in === 0 ? '오늘 장 마감' : `${md(n.date)}(${WD[new Date(n.date + 'T12:00:00Z').getUTCDay()]})`);
// what the next close will change while the account is not yet what the method wants: positions of earlier methods are
// sold, free places are filled (nothing to say when it holds its full list, or may not buy)
function changeTxt() {
  const V = S.dv, a = S.account, has = (f) => new Set(a.open.filter(f).map((p) => p.sym)).size, old = has((p) => p.pb !== 'dv' && p.kind !== 'bond'), free = V.top - has((p) => p.pb === 'dv');
  if (!(old || free > 0) || (a.risk && a.risk.blocked && a.risk.blocked.length) || !S.alloc.cio.items.some((x) => x.book === 'stock' && x.on)) return '';
  const at = '다음 장 마감 직전(뉴욕 시간 15:50)에';
  return old ? `${at} 이전 방법으로 산 ${old}종목을 모두 팔고, 아래 순위의 위에서부터 ${V.top}종목을 삽니다.` : `빈 자리 ${free}개는 ${at} 순위가 높은 종목으로 채웁니다.`;
}
const changeHTML = () => { const t = changeTxt(); return t ? `<p class="note mt-chg"><i aria-hidden="true"></i><span>${esc(t)}</span></p>` : ''; };
// the market's volume against its usual level, one bar a day; a day over 1× is the loud share of that day (G: the
// scale's own strip on the right)
function volumeHTML(V) {
  const M = V.mv.filter((x) => x[1] > 0).slice(-60);
  if (!M.length) return '';
  const W = 344, G = 34, H = 110, top = Math.max(2.1, ...M.map((x) => x[1])), step = (W - G) / M.length, y = (v) => H - (v / top) * (H - 4), last = M[M.length - 1], peak = M.reduce((a, b) => (b[1] > a[1] ? b : a));
  const loud = M.filter((x) => x[1] >= 1.25).length;
  const line = (v, t) => `<line x1="0" x2="${W - G}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${W}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${t}</text>`;
  return `<h3 class="mt-h">시장 전체 거래량</h3><p class="mt-now" id="mvNow" data-base="${esc(`${md(last[0])} 평소의 ${times(last[1])}`)}"><b>${md(last[0])} 평소의 ${times(last[1])}</b></p>
    <svg class="mv" id="mvBars" viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="최근 ${M.length}거래일 시장 거래량. 가장 많았던 날은 ${md(peak[0])} 평소의 ${times(peak[1])}">
      <g class="grid">${line(1, '평소')}${line(2, '두 배')}</g>
      ${M.map((x, k) => `<rect class="${x[1] > 1 ? 'loud' : 'calm'}" style="opacity:${x[1] > 1 ? (0.5 + 0.5 * Math.min(1, x[1] - 1)).toFixed(2) : 1}" x="${(k * step + 0.7).toFixed(1)}" y="${y(x[1]).toFixed(1)}" width="${(step - 1.4).toFixed(1)}" height="${(H - y(x[1])).toFixed(1)}" rx="1"/>`).join('')}
      ${M.map((x, k) => `<rect class="hit" x="${(k * step).toFixed(1)}" y="0" width="${step.toFixed(1)}" height="${H}" data-t="${esc(`${md(x[0])} 평소의 ${times(x[1])}`)}"/>`).join('')}
      <text class="ax" x="0" y="${H + 14}">${md(M[0][0])}</text><text class="ax" x="${W - G}" y="${H + 14}" text-anchor="end">${md(last[0])}</text></svg>
    <p class="mt-note">대형주마다 그날 거래량을 지난 60거래일 보통 거래량과 비교한 값의 중앙값입니다. 최근 ${M.length}거래일 가운데 ${loud}일은 평소보다 25% 넘게 많았습니다.</p>`;
}
// today's list: each name's own move over 200 days (the index's part taken out), split into the quiet and the loud days
function rankHTML(V) {
  const R = V.rank, hi = Math.max(0.02, ...R.map((x) => Math.max(x.q, x.z, 0))), lo = Math.max(0.02, ...R.map((x) => Math.max(-x.q, -x.z, 0))), ax = (lo / (lo + hi)) * 100, w = (v) => (Math.abs(v) / (lo + hi)) * 100;
  const bar = (v, c) => `<i class="${c}" style="${v >= 0 ? `left:${ax.toFixed(1)}%` : `left:${(ax - w(v)).toFixed(1)}%`};width:${Math.max(0.6, w(v)).toFixed(1)}%"></i>`;
  return `<h3 class="mt-h">${V.time ? `지금 순위 <span class="muted">${esc(V.time)} 가격 기준</span>` : `${md(V.date)} 종가 순위`}</h3>
    <p class="mt-note">${V.n.toLocaleString()}종목 가운데 위에서부터입니다. ${V.top}종목을 들고, ${V.every}거래일마다 ${V.keep}위 밖으로 밀린 종목을 바꿉니다.</p>
    <p class="mt-key"><span><i class="q"></i>조용한 날 움직임</span><span><i class="z"></i>거래량이 터진 날 움직임</span><span>200일선 = 지금 값이 200일 평균보다 얼마나 위인지</span></p>
    <ol class="mt-rank">${R.map((x) => `<li><span class="rk">${x.r}</span><div><p class="hd"><b>${esc(x.s)}</b><span>${esc(x.nm)}</span>${x.own ? '<em>보유</em>' : ''}</p>
      <div class="bars" style="--ax:${ax.toFixed(1)}%" aria-hidden="true">${bar(x.q, 'q')}${bar(x.z, 'z')}</div><p class="vl"><span><i class="q"></i><span class="vh">조용한 날 </span><b>${pct(x.q, 1)}</b></span><span><i class="z"></i><span class="vh">터진 날 </span><b>${pct(x.z, 1)}</b></span><span>200일선 <b>${pct(x.dis, 1)}</b></span></p></div></li>`).join('')}</ol>`;
}
function recordHTML(L, c) {
  const R = L.record, it = c.items.find((x) => x.book === 'stock'), st = it && it.stat, r = (v) => (v >= 0 ? '+' : '−') + fmt(Math.abs(v), 2) + 'R', p1 = (v) => fmt(v * 100, 1) + '%';
  let h = '<h3 class="mt-h">백테스트</h3>';
  if (R) h += `<div class="mt-tw"><table class="mt-tb"><thead><tr><th scope="col" rowspan="2">구간</th><th scope="colgroup" colspan="2">한 해 수익</th><th scope="colgroup" colspan="2">최대 낙폭</th></tr><tr><th scope="col">이 방법</th><th scope="col">S&amp;P 500</th><th scope="col">이 방법</th><th scope="col">S&amp;P 500</th></tr></thead><tbody>
    ${R.rows.map((x) => `<tr><th scope="row">${esc(x.name)}<small>${esc(x.span)} · 샤프 ${fmt(x.me.sharpe, 2)} 대 ${fmt(x.spx.sharpe, 2)}</small></th><td><b>${p1(x.me.cagr)}</b></td><td>${p1(x.spx.cagr)}</td><td><b>${p1(x.me.mdd)}</b></td><td>${p1(x.spx.mdd)}</td></tr>`).join('')}</tbody></table></div><p class="mt-note">${esc(R.how)}. 샤프는 출렁임에 비해 얼마나 벌었는지로, 클수록 좋습니다.</p>`;
  if (st) h += `<p class="mt-note"><b class="${it.on ? 'ok' : 'warn'}">${it.on ? '점검 통과' : '점검에 걸려 새 매매를 멈춤'}</b> ${md(c.verifyDay || c.date)}까지 ${st.n.toLocaleString()}건, 매매마다 건 위험 대비 평균 ${r(st.avgR)}(전반 ${r(st.h1.avgR)}, 후반 ${r(st.h2.avgR)}). 매일 밤 다시 점검합니다.</p>`;
  if (L.notes && L.notes.length) h += `<ul class="mt-know">${L.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
  return h;
}
const RULES8 = [
  ['고르는 범위', '시가총액 200억 달러, 주가 5달러 이상이고 200일 기록이 있는 미국 상장 대형주'],
  ['시장 거래량', '평소만큼이면 조용한 날, 두 배 이상이면 완전히 터진 날. 그 사이는 비율대로 나눔'],
  ['지수 영향 제외', '종목이 S&P 500을 따라 움직인 만큼은 빼고 봄(최근 250일 베타)'],
  ['점수', '조용한 날 움직임이 클수록, 터진 날 많이 밀렸을수록 높음. 종목의 평소 흔들림으로 나눠 반반씩 더함'],
  ['보유', '15종목, 한 업종은 최대 4종목. 21거래일마다 30위 밖을 팔고 위에서부터 채움'],
  ['살 금액', '종목마다 보통 하루에 계좌의 약 0.1%가 움직이는 크기, 최대 15%. 흔들림이 큰 때는 덜 삼'],
  ['손절', '산 값에서 하루 변동폭의 6배 아래. 장중 5분마다 확인하고, 손절한 종목은 10거래일 쉼'],
  ['비상 정지', '계좌가 고점보다 15% 내려가면 최대 10거래일, 하루에 3% 내려가면 그날 새로 사지 않음'],
];
function methodHTML() {
  const V = S.dv, L = soloLock(), c = S.alloc.cio, own = S.account.open.filter((p) => p.pb === 'dv'), names = new Set(own.map((p) => p.sym)).size, inv = own.reduce((t, p) => t + p.value, 0) / (totalNow() || 1);
  return `<h2>${esc(L.name)}</h2><p class="mt-lead">200일선에서 벌어진 정도(이격도)를 시장 거래량으로 둘로 나눕니다. 조용한 날 지수보다 꾸준히 강했는데 거래량이 터진 날 유난히 밀린 종목을 삽니다.</p>`
    + kv([['보유', `${names}종목 <small class="muted">목표 ${V.top}</small>`], ['투자한 비중', `${fmt(inv * 100, 0)}%`], ['다음 종목 교체', nextTxt(V.next)]])
    + changeHTML() + volumeHTML(V) + rankHTML(V) + recordHTML(L, c)
    + `<details class="teamlog"><summary>매매 규칙 전체</summary><dl class="mt-rules">${RULES8.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><p class="mt-note">${md(L.locked)}에 고정했고, 다음 검토는 ${md(L.reviewAfter)} 이후입니다.</p></details>`;
}
// the account screen's short version
function methodSummaryHTML() {
  const V = S.dv, L = soloLock(), on = S.alloc.cio.items.some((x) => x.book === 'stock' && x.on);
  return `<div class="band"></div><h2>운용 방식</h2><div class="aisum"><p class="h">${on ? `${esc(L.name)} 하나로 매매합니다` : `${esc(L.name)}: 점검에 걸려 새 매매를 멈췄습니다`}</p>
    <p class="lline">조용한 날 지수보다 강했고 거래량이 터진 날 과하게 밀린 대형주 ${V.top}종목을 삽니다. 다음 종목 교체는 ${nextTxt(V.next)}입니다.</p>${changeTxt() ? `<p class="lline">${esc(changeTxt().replace('아래 순위의', '순위'))}</p>` : ''}<a href="#team">순위와 백테스트 보기</a></div>`;
}
// a finger or a pointer on the volume bars names the day
for (const ev of ['pointerover', 'pointerdown', 'pointerout']) document.addEventListener(ev, (e) => {
  const el = $('mvNow'); if (!el) return;
  const h = e.target.closest && e.target.closest('#mvBars .hit');
  if (h && ev !== 'pointerout') el.firstElementChild.textContent = h.dataset.t; else if (ev === 'pointerout') el.firstElementChild.textContent = el.dataset.base;
});
