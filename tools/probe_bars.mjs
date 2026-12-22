// One-off (owner 2026-12-21 "트뷰차트처럼"): how far back CNBC serves each bar size, whether bars carry volume, and whether a browser may read them
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:128.0) Gecko/20100101 Firefox/128.0';
const day = (n) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10).replace(/-/g, '');
for (const sym of ['MPC', '@ND.1', '.SPX']) for (const [iv, n] of [['5M', 5], ['5M', 12], ['5M', 30], ['15M', 30], ['30M', 9], ['30M', 40], ['1H', 33], ['1H', 100], ['1H', 190], ['1D', 800], ['1D', 2600]]) {
  try {
    const r = await fetch(`https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(sym)}/${iv}/${day(n)}000000/${day(-1)}235959/adjusted/EST5EDT.json`, { headers: { 'User-Agent': UA, Origin: 'https://bboseongg55-rgb.github.io' } });
    const p = r.ok ? ((await r.json()).barData || {}).priceBars || [] : [];
    console.log('BAR', sym, iv, n, r.status, 'cors=' + r.headers.get('access-control-allow-origin'), 'n=' + p.length, p[0] && p[0].tradeTime, JSON.stringify(p[p.length - 1] || null));
  } catch (e) { console.log('BAR', sym, iv, n, 'err', String(e.message).slice(0, 80)); }
}
