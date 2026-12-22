// @ts-nocheck
// Lab prototype only: a verbatim port of the Phase 5 design engine (docs/design/phase-5-progress.md).
// Not production code; nothing outside stories/lab imports it.
// Aggregation along narrative topology (never a screen grid).
// Story steps fold into windows; inside a window, Threads that genuinely share a beat merge into one bloom.
export function aggregate(data, win = 30, tie = 3) {
  const beats = data.beats.filter(b => b.state !== 'set-aside');
  const maxSo = Math.max(...beats.map(b => b.so));
  const out = [];
  for (let w0 = 1, k = 0; w0 <= maxSo; w0 += win, k++) {
    const bs = beats.filter(b => b.so >= w0 && b.so < w0 + win);
    if (!bs.length) continue;
    // union-find over Threads sharing a beat in this window
    const par = {}; const f = x => (par[x] === x ? x : (par[x] = f(par[x])));
    bs.forEach(b => b.t.forEach(t => (par[t] ??= t)));
    // Threads merge only where they genuinely travel together: at least `tie` shared beats in the window
    const pairs = {}; bs.forEach(b => { for (let i = 0; i < b.t.length; i++) for (let j = i + 1; j < b.t.length; j++) { const k = [b.t[i], b.t[j]].sort().join('|'); pairs[k] = (pairs[k] || 0) + 1; } });
    Object.entries(pairs).filter(([, c]) => c >= tie).forEach(([k]) => { const [a, c] = k.split('|'); par[f(a)] = f(c); });
    const groups = {};
    // each beat counts toward the bloom of every Thread group it touches (a beat shared across groups is a thin tie, not a merge)
    bs.forEach(b => { const roots = [...new Set(b.t.map(f))]; roots.forEach(r => (groups[r] ||= []).push(b)); });
    Object.values(groups).forEach((g, j) => {
      const root = Object.keys(groups).find(r => groups[r] === g); const th = [...new Set(g.flatMap(b => b.t))].filter(t => f(t) === root);
      const told = g.filter(b => b.state === 'established').length;
      out.push({ id: `w${k}g${j}`, so: Math.round(g.reduce((s, b) => s + b.so, 0) / g.length * 10) / 10, arc: g[0].arc, state: told === g.length ? 'established' : told ? 'established' : g.some(b => b.state === 'planned') ? 'planned' : 'possible',
        w: Math.max(...g.map(b => b.w)), t: th, o: [...new Set(g.flatMap(b => b.o))].slice(0, 6), title: `${g.length} beats`, count: g.length, partial: told > 0 && told < g.length });
    });
  }
  return { ...data, beats: out, forks: [] };
}
