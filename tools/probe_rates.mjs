// One-off: checks the New York Fed EFFR history call that macro_hist.mjs uses for the policy rate (FRED times out on
// GitHub's runners). Log only; writes nothing.
import * as S from './sources.mjs';
const end = new Date().toISOString().slice(0, 10);
try {
  const j = JSON.parse(await S.getText(`https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json?startDate=2024-01-01&endDate=${end}`, { timeout: 20000, tries: 2 }));
  const r = (j && j.refRates) || [];
  const ds = r.map((x) => x.effectiveDate).sort();
  console.log(JSON.stringify({ rows: r.length, first: ds[0], last: ds[ds.length - 1], sample: r[0] }));
} catch (e) { console.log(JSON.stringify({ error: String(e.message || e) })); }
