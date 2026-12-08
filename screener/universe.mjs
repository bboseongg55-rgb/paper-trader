// Builds screener/data/universe.json: the stocks the screener watches in four markets.
//   US: S&P 500 (Wikipedia)               KR: KOSPI 200 (Wikipedia)
//   JP: Nikkei 225 (Wikipedia)             TW: top 100 listed stocks by trading value (TWSE official open API)
// Run monthly by .github/workflows/screener.yml; a market whose source fails keeps its previous list.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const UA = 'paper-trader-screener/1.0 (+https://github.com/bboseongg55-rgb/paper-trader)';
const OUT = process.env.SCREENER_DATA ? new URL('file://' + process.env.SCREENER_DATA.replace(/\/?$/, '/') + 'universe.json') : new URL('./data/universe.json', import.meta.url);

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.text();
      console.log(`HTTP ${r.status} ${url}`);
    } catch (e) { console.log(`${e.message} ${url}`); }
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
  throw new Error('failed ' + url);
}
const wiki = (t) => get(`https://en.wikipedia.org/w/index.php?title=${t}&action=render`);
const text = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim();
const rows = (h) => [...h.matchAll(/<tr[\s\S]*?<\/tr>/g)].map((m) => [...m[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => text(c[1])));

async function us() {
  const out = new Map();
  for (const r of rows(await wiki('List_of_S%26P_500_companies'))) {
    if (r.length >= 4 && /^[A-Z][A-Z.]{0,5}$/.test(r[0])) out.set(r[0], { n: r[1], s: r[2] });
    if (out.size >= 503) break;
  }
  return [...out].map(([t, v]) => ({ y: t.replace('.', '-'), t, n: v.n, s: v.s }));
}

async function kr() {
  const out = [];
  for (const r of rows(await wiki('KOSPI_200'))) if (r.length >= 2 && /^\d{6}$/.test(r[1])) out.push({ y: r[1] + '.KS', t: r[1], n: r[0], s: r[2] || '' });
  return out;
}

async function jp() {
  const h = await wiki('Nikkei_225');
  const out = new Map();
  for (const li of h.matchAll(/<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/g)) {
    const m = li[1].match(/"wt":"tyo2"[\s\S]{0,120}?"wt":"(\d{4})"/);
    if (!m) continue;
    const name = text(li[1].split(/\(\s*<a[^>]*>\s*TYO/)[0]).replace(/\s*\($/, '');
    if (name) out.set(m[1], name);
  }
  return [...out].map(([c, n]) => ({ y: c + '.T', t: c, n, s: '' }));
}

async function tw() {
  const all = JSON.parse(await get('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL'));
  return all.filter((r) => /^[1-9]\d{3}$/.test(r.Code)) // ordinary shares; ETFs start with 00
    .sort((a, b) => +b.TradeValue - +a.TradeValue).slice(0, 100)
    .map((r) => ({ y: r.Code + '.TW', t: r.Code, n: r.Name, s: '' }));
}

const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { markets: {} };
const markets = {};
for (const [k, fn, min] of [['US', us, 450], ['KR', kr, 150], ['JP', jp, 200], ['TW', tw, 80]]) {
  try {
    const list = await fn();
    if (list.length < min) throw new Error(`only ${list.length} names`);
    markets[k] = list;
    console.log(`${k}: ${list.length}`);
  } catch (e) {
    markets[k] = prev.markets[k] || [];
    console.log(`${k}: kept previous list (${markets[k].length}) — ${e.message}`);
  }
}
writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), markets }));
