// One-off (owner 2026-12-06 "국장·해외주식도 매매"): which non-US stocks, indexes and FX rates CNBC serves, live and as long daily history
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:128.0) Gecko/20100101 Firefox/128.0';
const bars = async (sym) => {
  try {
    const r = await fetch(`https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(sym)}/1D/20070101000000/20261205235959/adjusted/EST5EDT.json`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    const t = await r.text(); if (!r.ok) return `${sym} HTTP ${r.status}`;
    const p = (JSON.parse(t).barData || {}).priceBars || [], f = p[0], l = p[p.length - 1];
    return `${sym} n=${p.length} first=${f && f.tradeTime} last=${l && l.tradeTime} ${l && l.close}`;
  } catch (e) { return `${sym} error ${String(e.message || e).slice(0, 80)}`; }
};
const quote = async (syms) => {
  try {
    const r = await fetch(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(syms.join('|'))}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1`, { headers: { 'User-Agent': UA } });
    const j = await r.json(); const q = j.FormattedQuoteResult.FormattedQuote;
    return q.map((x) => `${x.symbol} ${x.name || ''} last=${x.last} cur=${x.currencyCode || ''} ex=${x.exchange || ''} t=${x.last_time || ''}`).join('\n');
  } catch (e) { return 'quote error ' + String(e.message || e).slice(0, 80); }
};
const S = ['005930-KR', '000660-KR', '035420-KR', '373220-KR', '.KS11', '.KQ11', 'KRW=', '7203-JP', '6758-JP', '.N225', 'JPY=', 'SAP-DE', 'ASML-NL', 'MC-FR', '.GDAXI', '.FTSE', 'SHEL-GB', 'EUR=', 'GBP=', 'RY-CA', 'SHOP-CA', '.GSPTSE', 'CAD=', '2330-TW', '0700-HK', 'EWY', 'EWJ', 'VGK', 'EWC'];
for (const s of S) console.log(await bars(s));
console.log(await quote(S.slice(0, 14)));
console.log(await quote(S.slice(14)));
// Nasdaq screener for non-US listings is US-only; check whether KRX publishes a free JSON list
try { const r = await fetch('https://data.krx.co.kr/comm/bldAttendant/getJsonData.cmd', { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'bld=dbms/MDC/STAT/standard/MDCSTAT01501&locale=ko_KR&mktId=STK&trdDd=20261204' }); const t = await r.text(); console.log('KRX', r.status, t.slice(0, 200)); } catch (e) { console.log('KRX error', e.message); }
