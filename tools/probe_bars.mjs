// One-off (owner 2026-12-21 "트뷰차트처럼"): prints real bars of the traded symbols, for testing the chart screen offline
import fs from 'fs';
const S = JSON.parse(fs.readFileSync('data/state.json')), UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:128.0) Gecko/20100101 Firefox/128.0';
const day = (n) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10).replace(/-/g, '');
const syms = [...new Set([...S.orders.map((o) => o.sym), ...S.account.open.map((p) => p.sym)])].slice(0, 40).concat('@ND.1', '@TU.1');
for (const sym of syms) for (const [iv, n] of [['1D', 800]].concat(['MPC', 'ROP'].includes(sym) ? [['5M', 30], ['30M', 40], ['1H', 100]] : [])) {
  try {
    const r = await fetch(`https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(sym.replace('/', '.'))}/${iv}/${day(n)}000000/${day(-1)}235959/adjusted/EST5EDT.json`, { headers: { 'User-Agent': UA } });
    const p = ((await r.json()).barData || {}).priceBars || [];
    console.log('BARS ' + JSON.stringify([sym, iv, p.map((b) => [b.tradeTime, +b.open, +b.high, +b.low, +b.close, b.volume, b.tradeTimeinMills])]));
  } catch (e) { console.log('BARERR', sym, iv, e.message); }
}
