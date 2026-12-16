// One-off: which free, keyless sources answer from GitHub's runners for the high-yield credit spread and the policy
// rate (FRED times out there). Log only; writes nothing.
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', Accept: 'text/csv,text/plain,application/json,*/*' };
const tries = [
  ['fred csv, node UA', 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=BAMLH0A0HYM2', {}],
  ['fred csv, browser UA', 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=BAMLH0A0HYM2', UA],
  ['fred csv cosd, browser UA', 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=BAMLH0A0HYM2&cosd=2026-09-01', UA],
  ['fred txt, browser UA', 'https://fred.stlouisfed.org/data/BAMLH0A0HYM2.txt', UA],
  ['fred dff csv, browser UA', 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFF&cosd=2026-11-01', UA],
  ['nyfed effr', 'https://markets.newyorkfed.org/api/rates/unsecured/effr/last/5.json', UA],
];
for (const [name, url, headers] of tries) {
  const t0 = Date.now(), ac = new AbortController(), tm = setTimeout(() => ac.abort(), 60000);
  try {
    const r = await fetch(url, { headers, signal: ac.signal });
    const t = await r.text();
    console.log(JSON.stringify({ name, status: r.status, ms: Date.now() - t0, bytes: t.length, head: t.slice(0, 120), tail: t.slice(-80) }));
  } catch (e) { console.log(JSON.stringify({ name, error: String(e.message || e), ms: Date.now() - t0 })); }
  finally { clearTimeout(tm); }
}
