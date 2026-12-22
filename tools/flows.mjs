// Money between the account's three parts (stocks 'core', futures and options 'deriv', coins 'crypto'), for tools/run.mjs.
// o: {target: {core, deriv, h24} shares, core, deriv, h24: values now (h24 with what is on its way), coreCash, derivFree,
//     h24Free: dollars that can leave each part, decided: the allocator decided in this run, pending: a coin transfer is on its way}
// Returns [{from, to, amount}]. A part with a share is topped up or trimmed only on a decision, by 2% of the account or
// more. A part whose methods are all gone (share 0) sends whatever is free, in whole dollars, at every run until it is empty.
const MIN = 10;                                               // dollars: under this it stays where it is
export function planMoves(o) {
  const T = o.target, total = o.core + o.deriv + o.h24, big = Math.max(1000, 0.02 * total), out = [];
  const spare = () => Math.max(0, o.coreCash - 1000 - out.reduce((a, x) => a + (x.from === 'core' ? x.amount : 0), 0));
  if (T.deriv === 0) { const a = Math.floor(o.derivFree); if (a >= MIN) out.push({ from: 'deriv', to: 'core', amount: a }); }
  else if (o.decided) {
    const g = T.deriv * total - o.deriv, a = Math.abs(g) >= big ? (g > 0 ? Math.min(g, spare()) : Math.min(-g, Math.max(0, o.derivFree - 500))) : 0;
    if (a >= 1000) out.push(g > 0 ? { from: 'core', to: 'deriv', amount: a } : { from: 'deriv', to: 'core', amount: a });
  }
  if (o.pending) return out;                                  // one coin transfer at a time
  if (T.h24 === 0) { const a = Math.floor(o.h24Free - 1); if (a >= MIN) out.push({ from: 'crypto', to: 'core', amount: a }); }   // a dollar less: the loop's own cents are rounded
  else if (o.decided) {
    const g = T.h24 * total - o.h24;
    if (Math.abs(g) >= big) { const a = g > 0 ? Math.min(g, spare()) : -g; if (a >= 1000) out.push(g > 0 ? { from: 'core', to: 'crypto', amount: a } : { from: 'crypto', to: 'core', amount: a }); }
  }
  return out;
}
