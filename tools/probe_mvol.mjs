// Checks that the nightly volume update works against the live source: takes the last stored days out of this checkout's
// data/mvol.json, lets tools/mvol.mjs fetch them again and compares. Run it with the "probe" workflow (it saves nothing).
//   node tools/probe_mvol.mjs [days=3]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const FILE = 'data/mvol.json', n = +process.argv[2] || 3, was = JSON.parse(fs.readFileSync(FILE, 'utf8')), text = fs.readFileSync(FILE, 'utf8');
const days = Object.keys(was.d).sort().slice(-n), cut = structuredClone(was);
for (const d of days) delete cut.d[d];
try {
  fs.writeFileSync(FILE, JSON.stringify(cut));
  console.log(execFileSync('node', ['tools/mvol.mjs', 'update'], { encoding: 'utf8' }).trim());
  const now = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  let bad = 0;
  for (const d of days) { const a = was.d[d], b = now.d[d], off = b > 0 ? Math.abs(b / a - 1) : null; if (off == null || off > 0.03) bad++; console.log(d, 'stored', a, 'fetched', b ?? 'none', off == null ? 'MISSING' : `off by ${(off * 100).toFixed(2)}%`); }
  console.log(bad ? `NOT OK: ${bad} of ${n} days differ` : `ok: ${n} of ${n} days match`); process.exitCode = bad ? 1 : 0;
} finally { fs.writeFileSync(FILE, text); }
