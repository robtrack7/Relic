// @ts-nocheck
// Lab prototype only: a verbatim port of the Phase 5 design engine (docs/design/phase-5-progress.md).
// Not production code; nothing outside stories/lab imports it.
// Braided Current engine (design scratch). Topology → layout (hand | lanes | braid) → geometry → diagnostics.
// Units: the distant composition, 1440×900 at the Constellation rung.

// ---------- small math ----------
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
const r1 = v => Math.round(v * 10) / 10;

// Monotone cubic Hermite (Fritsch–Carlson); `flat` marks indices that must have zero slope.
export function hermite(pts, flat = new Set(), mode = 'fc') {
  const n = pts.length;
  if (n < 2) return [];
  const d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / Math.max(1e-6, pts[i + 1][0] - pts[i][0]));
  if (mode === 'flat') { /* all zero: Sankey links */ }
  else {
    m[0] = 0; m[n - 1] = 0;
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) m[i] = 0;
      else { const h0 = pts[i][0] - pts[i - 1][0], h1 = pts[i + 1][0] - pts[i][0]; const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
    }
  }
  for (const i of flat) if (i >= 0 && i < n) m[i] = 0;
  const segs = [];
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = x1 - x0;
    segs.push([[x0, y0], [x0 + h / 3, y0 + m[i] * h / 3], [x1 - h / 3, y1 - m[i + 1] * h / 3], [x1, y1]]);
  }
  return segs;
}
export function bez(s, t) {
  const u = 1 - t;
  return [u * u * u * s[0][0] + 3 * u * u * t * s[1][0] + 3 * u * t * t * s[2][0] + t * t * t * s[3][0],
          u * u * u * s[0][1] + 3 * u * u * t * s[1][1] + 3 * u * t * t * s[2][1] + t * t * t * s[3][1]];
}
export function splitBez(s, t) {
  const L = (a, b) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  const a = L(s[0], s[1]), b = L(s[1], s[2]), c = L(s[2], s[3]), d = L(a, b), e = L(b, c), f = L(d, e);
  return [[s[0], a, d, f], [f, e, c, s[3]]];
}
function tAtX(s, x) { let lo = 0, hi = 1; for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (bez(s, mid)[0] < x) lo = mid; else hi = mid; } return (lo + hi) / 2; }
// Cut a list of segments (monotone in x) into pieces at the given x positions.
export function cutAtX(segs, xs) {
  const cuts = [...xs].sort((a, b) => a - b);
  const pieces = [[]];
  for (let s of segs) {
    for (const x of cuts) {
      if (x > s[0][0] + 0.01 && x < s[3][0] - 0.01) { const [a, b] = splitBez(s, tAtX(s, x)); pieces[pieces.length - 1].push(a); pieces.push([]); s = b; }
    }
    pieces[pieces.length - 1].push(s);
    // a cut that lands exactly on a segment end
    for (const x of cuts) if (Math.abs(s[3][0] - x) < 0.01) pieces.push([]);
  }
  return pieces.filter(p => p.length);
}
export const pathD = segs => segs.length ? `M ${r1(segs[0][0][0])} ${r1(segs[0][0][1])} ` + segs.map(s => `C ${r1(s[1][0])} ${r1(s[1][1])} ${r1(s[2][0])} ${r1(s[2][1])} ${r1(s[3][0])} ${r1(s[3][1])}`).join(' ') : '';
export function sampleY(segs, x) { for (const s of segs) if (x >= s[0][0] - 1e-6 && x <= s[3][0] + 1e-6) return bez(s, tAtX(s, x))[1]; return null; }
export function polyline(segs, step = 3) { const out = []; for (const s of segs) { const n = Math.max(2, Math.ceil((s[3][0] - s[0][0]) / step)); for (let i = 0; i < n; i++) out.push(bez(s, i / n)); } if (segs.length) out.push(segs[segs.length - 1][3]); return out; }

// ---------- topology ----------
export function topology(data, o = {}) {
  const QUIET = o.quietGap ?? 5;
  const order = Object.fromEntries(data.beats.map((b, i) => [b.id, i]));
  const beats = data.beats.map(b => ({ ...b, told: b.state === 'established' }));
  const forks = data.forks || [];
  const stackOf = {};
  const stacks = forks.filter(f => f.state === 'open').map(f => {
    const ms = beats.filter(b => b.fork === f.id);
    ms.forEach(m => (stackOf[m.id] = f.id));
    return { id: f.id, so: Math.min(...ms.map(m => m.so)), t: [...new Set(ms.flatMap(m => m.t))], o: [...new Set(ms.flatMap(m => m.o))], state: 'possible', w: Math.max(...ms.map(m => m.w)), stack: ms.map(m => m.id), title: f.question, arc: ms[0].arc, told: false, isStack: true };
  });
  const nodes = [...beats.filter(b => b.state !== 'set-aside' && !stackOf[b.id]), ...stacks]
    .sort((a, b) => a.so - b.so || (order[a.id] ?? 999) - (order[b.id] ?? 999));
  const node = Object.fromEntries(nodes.map(n => [n.id, n]));
  const threads = data.threads.map(t => ({ ...t, spine: t.role === 'spine', route: nodes.filter(n => n.t.includes(t.id)).map(n => n.id) }));
  const ghosts = beats.filter(b => b.state === 'set-aside').map(b => {
    let anchor = b.fork ? forks.find(f => f.id === b.fork)?.resolvedBy : null;
    if (!anchor) { const c = nodes.filter(n => n.so <= b.so && n.t.some(t => b.t.includes(t))); anchor = c[c.length - 1]?.id; }
    return { ...b, anchor };
  });
  const toldSo = nodes.filter(n => n.told).map(n => n.so);
  const nowSo = Math.max(...toldSo) + 0.5;
  // quiet stretches: consecutive route nodes further apart than QUIET story steps
  for (const t of threads) {
    t.quiet = [];
    for (let i = 0; i < t.route.length - 1; i++) { const a = node[t.route[i]], b = node[t.route[i + 1]]; if (b.so - a.so > QUIET) t.quiet.push([a.id, b.id]); }
  }
  // participation runs per object (story-step gap ≤ 3)
  const objects = data.objects.map(ob => {
    const bs = nodes.filter(n => n.o.includes(ob.id));
    const runs = []; let cur = [];
    for (const b of bs) { if (cur.length && b.so - node[cur[cur.length - 1]].so > 3) { runs.push(cur); cur = []; } cur.push(b.id); }
    if (cur.length) runs.push(cur);
    return { ...ob, beats: bs.map(b => b.id), runs };
  });
  return { data, nodes, node, threads, thread: Object.fromEntries(threads.map(t => [t.id, t])), ghosts, stacks, nowSo, objects, arcs: data.arcs, QUIET };
}

// ---------- layout: layers ----------
function layering(topo) {
  // layers keyed by story order; a Thread can sit on only one node per layer, so equal-order nodes may split into sub-layers
  const layers = []; // {so, nodes:[], used:Set}
  for (const n of topo.nodes) {
    let L = layers.find(l => l.so === n.so && !n.t.some(t => l.used.has(t)));
    if (!L) { L = { so: n.so, nodes: [], used: new Set() }; layers.push(L); }
    L.nodes.push(n.id); n.t.forEach(t => L.used.add(t));
  }
  layers.sort((a, b) => a.so - b.so);
  layers.forEach((L, i) => { L.i = i; L.nodes.forEach(id => (topo.node[id].layer = i)); });
  for (const t of topo.threads) { t.first = topo.node[t.route[0]].layer; t.last = topo.node[t.route[t.route.length - 1]].layer; }
  return layers;
}

function permutations(a) { if (a.length <= 1) return [a]; const out = []; a.forEach((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).forEach(p => out.push([x, ...p]))); return out; }

// Global lateral order minimising interlopers at shared beats (only Threads present at that layer count).
export function globalOrder(topo, layers) {
  const ids = topo.threads.map(t => t.id);
  const shared = topo.nodes.filter(n => n.t.length > 1);
  let best = null, bestCost = Infinity;
  for (const p of permutations(ids)) {
    const idx = Object.fromEntries(p.map((id, i) => [id, i]));
    let cost = Math.abs(idx[topo.threads.find(t => t.spine).id] - (ids.length - 1) / 2) * 2.2;
    for (const n of shared) {
      const pos = n.t.map(t => idx[t]); const lo = Math.min(...pos), hi = Math.max(...pos);
      for (let k = lo + 1; k < hi; k++) { const th = topo.thread[p[k]]; if (!n.t.includes(p[k]) && th.first <= n.layer && th.last >= n.layer) cost += 1 + n.w * 0.5; }
    }
    if (cost < bestCost) { bestCost = cost; best = p; }
  }
  return { order: best, cost: bestCost };
}

// Per-layer order. 'fixed' keeps the global order; 'evolve' lets groups pull members together and keeps the result.
function layerOrders(topo, layers, base, mode) {
  // `full` holds every Thread's slot, present or not, so absent Threads keep their place relative to the rest
  const out = []; let full = [...base];
  for (const L of layers) {
    const isPresent = id => { const t = topo.thread[id]; return t.first <= L.i && t.last >= L.i; };
    let ord = full.filter(isPresent);
    if (mode !== 'fixed') {
      for (const nid of L.nodes) {
        const n = topo.node[nid]; if (n.t.length < 2) continue;
        const members = ord.filter(id => n.t.includes(id));
        const idx = members.map(id => ord.indexOf(id)).sort((a, b) => a - b);
        // anchor the group on the Spine when it takes part, else on its median member
        const sp = members.find(id => topo.thread[id].spine);
        const med = sp ? ord.indexOf(sp) : idx[Math.floor((idx.length - 1) / 2)];
        const rest = ord.filter(id => !n.t.includes(id));
        const at = rest.filter(id => ord.indexOf(id) < med).length;
        ord = [...rest.slice(0, at), ...members, ...rest.slice(at)];
      }
      // evolve: the gathered order persists; elastic: Threads return to their home slots after the beat
      if (mode === 'evolve') { let k = 0; full = full.map(id => (isPresent(id) ? ord[k++] : id)); }
    }
    out.push(ord);
  }
  return out;
}

// Real crossings between consecutive layers: order inversions, ignoring pairs that meet at a beat in either layer.
function countCrossings(topo, layers, orders) {
  let c = 0;
  const together = (L, a, b) => L.nodes.some(id => { const t = topo.node[id].t; return t.includes(a) && t.includes(b); });
  for (let i = 0; i < orders.length - 1; i++) {
    const A = orders[i], B = orders[i + 1];
    const common = A.filter(id => B.includes(id));
    for (let p = 0; p < common.length; p++) for (let q = p + 1; q < common.length; q++) {
      const a = common[p], b = common[q];
      if ((B.indexOf(a) - B.indexOf(b)) * (A.indexOf(a) - A.indexOf(b)) < 0 && !together(layers[i], a, b) && !together(layers[i + 1], a, b)) c++;
    }
  }
  return c;
}
// Choose the base order (and gathering model) with the fewest real crossings; Spine kept central as a tie-break.
export function bestOrder(topo, layers, modes, bw = 1.5) {
  const ids = topo.threads.map(t => t.id), spine = topo.threads.find(t => t.spine).id;
  if (ids.length > 9) {
    let best = null;
    for (const m of modes) {
      let p = [...ids].sort((a, b) => topo.thread[a].first - topo.thread[b].first);
      p = p.filter(x => x !== spine); p.splice(Math.floor(p.length / 2), 0, spine);
      let c = countCrossings(topo, layers, layerOrders(topo, layers, p, m));
      for (let pass = 0; pass < 6; pass++) { let improved = false;
        for (let i = 0; i < p.length - 1; i++) { const q = [...p]; [q[i], q[i + 1]] = [q[i + 1], q[i]]; const cq = countCrossings(topo, layers, layerOrders(topo, layers, q, m)); if (cq < c) { p = q; c = cq; improved = true; } }
        if (!improved) break; }
      if (!best || c < best.c) best = { c, order: p, mode: m, orders: layerOrders(topo, layers, p, m) };
    }
    return best;
  }
  let best = null;
  for (const p of permutations(ids)) {
    const off = Math.abs(p.indexOf(spine) - (ids.length - 1) / 2);
    if (off > 1.5) continue;
    for (const m of modes) {
      const orders = layerOrders(topo, layers, p, m);
      // balance: Threads present above vs below the Spine, averaged over the story
      let imb = 0; for (const ord of orders) { const si = ord.indexOf(spine); if (si >= 0) imb += Math.abs(si - (ord.length - 1 - si)); }
      const c = countCrossings(topo, layers, orders) + off * 0.3 + imb / orders.length * bw;
      if (!best || c < best.c) best = { c, order: p, mode: m, orders };
    }
  }
  return best;
}

const ORDER_MEMO = new Map();
// ---------- layout: lanes (B) and braid (C) ----------
export function storyline(topo, o) {
  const layers = layering(topo);
  const memoKey = JSON.stringify([topo.nodes.map(n => n.id + ':' + n.so + ':' + n.t.join('.')), o.orderModes, o.balanceW]);
  let best = ORDER_MEMO.get(memoKey);
  if (!best) { best = bestOrder(topo, layers, o.orderModes || ['evolve', 'elastic'], o.balanceW ?? 1.5); ORDER_MEMO.set(memoKey, { order: best.order, mode: best.mode, c: best.c }); }
  best = { ...best, orders: layerOrders(topo, layers, best.order, best.mode) };
  const g = { order: best.order, cost: Math.round(best.c), mode: best.mode };
  const orders = best.orders;
  // x: gaps breathe with content, Arc boundaries and the Now frontier
  const xs = [0];
  for (let i = 1; i < layers.length; i++) {
    const a = layers[i - 1], b = layers[i];
    let gap = a.so === b.so ? o.subGap : o.gap;
    const arcA = topo.node[a.nodes[0]].arc, arcB = topo.node[b.nodes[0]].arc;
    if (arcA !== arcB) gap += o.arcGap;
    if (b.nodes.some(id => topo.node[id].t.length > 1) || b.nodes.length > 1) gap += o.busyGap;
    if (a.so < topo.nowSo && b.so > topo.nowSo) gap += o.nowGap;
    if (a.so > topo.nowSo) gap *= (o.futureXGap ?? 1);
    xs.push(xs[i - 1] + gap);
  }
  const span = xs[xs.length - 1];
  const X = xs.map(x => o.x0 + (x / span) * (o.x1 - o.x0));
  layers.forEach((L, i) => (L.x = X[i]));
  let nowX = (() => { const i = layers.findIndex(L => L.so > topo.nowSo); return (X[i - 1] + X[i]) / 2; })();
  // moments (C): clusters of shared beats close in story order that share Threads
  const moments = o.moments ? findMoments(topo) : [];
  const inMoment = so => moments.some(m => so >= m.so0 - 0.5 && so <= m.so1 + 0.5);
  const centre = x => o.centre(x);
  const active = (tid, L) => {
    const t = topo.thread[tid];
    for (const [a, b] of t.quiet) { const sa = topo.node[a].so, sb = topo.node[b].so; if (L.so > sa + 1.5 && L.so < sb - 1.5) return 0.42; }
    return 1;
  };
  const group = (L, tid) => L.nodes.find(id => topo.node[id].t.includes(tid) && topo.node[id].t.length > 1);
  // ribbon: two Threads between the same two shared beats travel together (and only then)
  const spanOf = (tid, i) => { const r = topo.thread[tid].route.map(id => topo.node[id]); let p = null, n = null; for (const x of r) { if (x.layer <= i) p = x.id; if (x.layer >= i && n == null) n = x.id; } return [p, n]; };
  const ribbon = (L, a, b) => { const [pa, na] = spanOf(a, L.i), [pb, nb] = spanOf(b, L.i); return pa && pa === pb && na && na === nb && pa !== na; };
  const Y = Object.fromEntries(topo.threads.map(t => [t.id, {}]));
  const gapAt = (L, a, b) => {
    const ga = group(L, a), gb = group(L, b);
    if (ga && ga === gb) return { d: o.knotGap, eq: true };
    if (ribbon(L, a, b)) return { d: o.knotGap + (o.ribbonExtra ?? 0.6), eq: true };
    let f = o.moments ? (inMoment(L.so) ? o.momentGap : o.openGap) : 1;
    if (L.so > topo.nowSo) f *= (o.futureGap ?? 1);
    return { d: o.laneGap * f * (active(a, L) + active(b, L)) / 2, eq: false };
  };
  const spine = topo.threads.find(t => t.spine).id;
  // initial stack: Spine on the centre line, others by order
  layers.forEach((L, i) => {
    const ord = orders[i], si = Math.max(0, ord.indexOf(spine)), c = centre(L.x);
    Y[ord[si]][i] = c;
    for (let k = si - 1; k >= 0; k--) Y[ord[k]][i] = Y[ord[k + 1]][i] - gapAt(L, ord[k], ord[k + 1]).d;
    for (let k = si + 1; k < ord.length; k++) Y[ord[k]][i] = Y[ord[k - 1]][i] + gapAt(L, ord[k - 1], ord[k]).d;
  });
  const home = JSON.parse(JSON.stringify(Y));
  const gaps = layers.map((L, i) => orders[i].slice(1).map((b, k) => gapAt(L, orders[i][k], b)));
  // relaxation: straightness + Spine to centre line + weak home; symmetric projection of gap and knot constraints
  const spineW = o.spineRigid ? 0 : (o.spineGive ?? 0.3);
  for (let it = 0; it < (o.iters ?? 260); it++) {
    for (const t of topo.threads) {
      const y = Y[t.id], ny = {};
      for (let i = t.first; i <= t.last; i++) {
        const nb = [y[i - 1], y[i + 1]].filter(v => v != null);
        const tgt = nb.length ? nb.reduce((s, v) => s + v, 0) / nb.length : y[i];
        let v = y[i] + 0.5 * (tgt - y[i]) + (o.homePull ?? 0.02) * (home[t.id][i] - y[i]);
        if (t.id === spine) v += (o.spineRigid ? 1 : (o.spinePull ?? 0.08)) * (centre(layers[i].x) - v);
        ny[i] = v;
      }
      Object.assign(y, ny);
    }
    for (let pass = 0; pass < 4; pass++) layers.forEach((L, i) => {
      const ord = orders[i];
      ord.slice(1).forEach((b, k) => {
        const a = ord[k], g = gaps[i][k]; const d = Y[b][i] - Y[a][i];
        if (!g.eq && d >= g.d) return;
        const corr = g.d - d;
        let wa = 0.5, wb = 0.5;
        if (a === spine) { wa = spineW * 0.5; wb = 1 - wa; } else if (b === spine) { wb = spineW * 0.5; wa = 1 - wb; }
        Y[a][i] -= corr * wa; Y[b][i] += corr * wb;
      });
    });
  }
  // node positions
  if (o.maxSlope) {
    const gx = [0];
    for (let i = 1; i < layers.length; i++) {
      let dy = 0; for (const t of topo.threads) if (Y[t.id][i] != null && Y[t.id][i - 1] != null) dy = Math.max(dy, Math.abs(Y[t.id][i] - Y[t.id][i - 1]));
      const base = layers[i].x - layers[i - 1].x;
      gx.push(gx[i - 1] + Math.max(base, dy / o.maxSlope));
    }
    const span2 = gx[gx.length - 1];
    layers.forEach((L, i) => (L.x = o.x0 + (gx[i] / span2) * (o.x1 - o.x0)));
    const i2 = layers.findIndex(L => L.so > topo.nowSo); if (i2 > 0) nowX = (layers[i2 - 1].x + layers[i2].x) / 2;
  }
  const off = { ...(o.pins || {}) };
  for (const [key, d] of Object.entries(o.pinMoments || {})) { const m = moments.find(m => m.key === key); if (m) m.nodes.forEach(id => (off[id] = d)); }
  for (const n of topo.nodes) { const i = n.layer; const d = off[n.id] || [0, 0]; n.x = layers[i].x + d[0]; n.y = n.t.reduce((s, id) => s + Y[id][i], 0) / n.t.length + d[1]; n.pinned = !!off[n.id]; }
  const nodeAt = (tid, i) => layers[i].nodes.find(id => topo.node[id].t.includes(tid));
  // strand control points
  const strands = topo.threads.map(t => {
    const pts = [], flat = new Set();
    for (let i = t.first; i <= t.last; i++) {
      const L = layers[i], g0 = group(L, t.id), nid = nodeAt(t.id, i), d = (nid && off[nid]) || [0, 0];
      const y = Y[t.id][i] + d[1], x = L.x + d[0];
      if (o.cardPorts && nid) {
        // ports never reach past half the gap to the Thread's neighbouring beats
        const r = t.route.map(id => topo.node[id]); const k = r.findIndex(q => q.id === nid);
        const px = k > 0 ? layers[r[k - 1].layer].x : -Infinity, nx = k < r.length - 1 ? layers[r[k + 1].layer].x : Infinity;
        const L = Math.min(o.cardPorts[0], (x - px) * 0.45), R = Math.min(o.cardPorts[1], (nx - x) * 0.45);
        flat.add(pts.length); pts.push([x - L, y]); flat.add(pts.length); pts.push([x, y]); flat.add(pts.length); pts.push([x + R, y]);
      }
      else if (g0) { flat.add(pts.length); pts.push([x - o.shoulder, y]); flat.add(pts.length); pts.push([x, y]); flat.add(pts.length); pts.push([x + o.shoulder, y]); }
      else pts.push([x, y]);
    }
    // a beat dragged out of Story order: the strand loops back rather than reordering
    for (let k = 1; k < pts.length; k++) if (pts[k][0] <= pts[k - 1][0]) pts[k][0] = pts[k - 1][0] + 0.5;
    if (t.first === t.last) { pts.unshift([pts[0][0] - 30, pts[0][1]]); }
    return { tid: t.id, pts, flat };
  });
  return { layers, orders, Y, nowX, strands, moments, globalCost: g.cost, order: g.order, orderMode: g.mode };
}

export function findMoments(topo, maxGap = 1) {
  const shared = topo.nodes.filter(n => n.t.length > 1);
  const parent = Object.fromEntries(shared.map(n => [n.id, n.id]));
  const find = x => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (let i = 0; i < shared.length; i++) for (let j = i + 1; j < shared.length; j++) {
    const a = shared[i], b = shared[j];
    if (Math.abs(a.so - b.so) <= maxGap && a.t.some(t => b.t.includes(t))) parent[find(a.id)] = find(b.id);
  }
  const groups = {};
  shared.forEach(n => (groups[find(n.id)] ||= []).push(n.id));
  return Object.values(groups).filter(g => g.length >= 3).map(g => {
    const ns = g.map(id => topo.node[id]);
    const th = new Set(ns.flatMap(n => n.t));
    const key = [...ns].sort((a, b) => b.w - a.w || b.t.length - a.t.length)[0];
    return { nodes: g, so0: Math.min(...ns.map(n => n.so)), so1: Math.max(...ns.map(n => n.so)), threads: [...th], key: key.id, label: `${th.size} Threads meet` };
  });
}

// ---------- layout: hand (A) ----------
export function handLayout(topo, P, o) {
  const PX = x => 190 + (x - 150) * 0.955; // Phase 4 transform
  for (const n of topo.nodes) {
    const src = n.isStack ? P[n.stack[0]] : P[n.id];
    if (!src) continue;
    n.x = PX(src[0]); n.y = src[1];
  }
  // a beat without a position gets a proposed one: between its Story-order neighbours on its Threads, nudged to a free spot
  for (const n of topo.nodes.filter(n => n.x == null)) {
    const nb = [];
    for (const tid of n.t) { const r = topo.thread[tid].route; const k = r.indexOf(n.id); [r[k - 1], r[k + 1]].filter(Boolean).forEach(id => topo.node[id].x != null && nb.push(topo.node[id])); }
    let x = nb.reduce((s, m) => s + m.x, 0) / nb.length, y = nb.reduce((s, m) => s + m.y, 0) / nb.length;
    const free = (px, py) => topo.nodes.every(m => m === n || m.x == null || Math.hypot(m.x - px, m.y - py) > 30);
    outer: for (let r = 0; r < 120; r += 6) for (let a = 0; a < 12; a++) { const px = x + Math.cos(a / 12 * 6.283) * r, py = y + Math.sin(a / 12 * 6.283) * r; if (free(px, py)) { x = px; y = py; break outer; } }
    n.x = x; n.y = y; n.proposed = true;
  }
  for (const [id, d] of Object.entries(o.pins || {})) { const n = topo.node[id]; if (n) { n.x += d[0]; n.y += d[1]; n.pinned = true; } }
  const nowX = o.nowX;
  // ports: participants of a shared beat pass side by side, ordered by where they arrive from
  const strands = topo.threads.map(t => {
    const pts = [], flat = new Set();
    t.route.forEach((id, k) => {
      const n = topo.node[id];
      let dy = 0;
      if (n.t.length > 1) {
        const prevY = tid => { const r = topo.thread[tid].route; const j = r.indexOf(id); return j > 0 ? topo.node[r[j - 1]].y : n.y; };
        const ord = [...n.t].sort((a, b) => prevY(a) - prevY(b));
        dy = (ord.indexOf(t.id) - (ord.length - 1) / 2) * o.knotGap;
        flat.add(pts.length); pts.push([n.x - o.shoulder, n.y + dy]); flat.add(pts.length); pts.push([n.x, n.y + dy]); flat.add(pts.length); pts.push([n.x + o.shoulder, n.y + dy]);
      } else { if (o.flatAll) flat.add(pts.length); pts.push([n.x, n.y]); }
    });
    if (pts.length === 1) pts.unshift([pts[0][0] - 30, pts[0][1]]);
    return { tid: t.id, pts, flat };
  });
  return { nowX, strands, moments: [] };
}

export function scaleLayout(topo, lay, S, ox, oy) {
  const T = ([x, y]) => [(x - ox) * S, (y - oy) * S];
  for (const n of topo.nodes) [n.x, n.y] = T([n.x, n.y]);
  for (const s of lay.strands) s.pts = s.pts.map(T);
  if (lay.nowX != null) lay.nowX = (lay.nowX - ox) * S;
  if (lay.layers) lay.layers.forEach(L => (L.x = (L.x - ox) * S));
  return lay;
}

// ---------- geometry ----------
// Style kinds: told | quiet | future | quiet-future ; spine flag carried separately.
export function geometry(topo, lay, o) {
  const { node, thread } = topo;
  const out = { strands: [], bridges: [], diag: {} };
  const curves = {};
  for (const s of lay.strands) {
    const segs = hermite(s.pts, s.flat, o.tangent || 'fc');
    curves[s.tid] = segs;
    const t = thread[s.tid];
    // classify intervals between route nodes
    const cuts = [], ranges = [];
    for (let i = 0; i < t.route.length - 1; i++) {
      const a = node[t.route[i]], b = node[t.route[i + 1]];
      const xa = a.x + (a.t.length > 1 ? o.shoulder : 0), xb = b.x - (b.t.length > 1 ? o.shoulder : 0);
      const quiet = b.so - a.so > topo.QUIET;
      const fut = !b.told, front = a.told && !b.told;
      if (quiet) { const q0 = xa + o.surface, q1 = xb - o.surface; if (q1 > q0) { cuts.push(q0, q1); ranges.push([q0, q1, fut ? 'quiet-future' : 'quiet']); } }
      if (front) {
        const fx = clamp(lay.nowX, xa + 6, xb - 6), dw = Math.min(o.dawn ?? 16, (xb - xa) / 4);
        if (quiet) { cuts.push(fx); ranges.push([fx, xb - o.surface, 'quiet-future']); ranges.push([fx, xb + o.shoulder, 'future']); }
        else { cuts.push(fx - dw, fx + dw); ranges.push([fx - dw, fx + dw, 'dawn']); ranges.push([fx + dw, xb + o.shoulder, 'future']); }
      }
      else if (fut) ranges.push([xa - (a.t.length > 1 ? o.shoulder : 0), xb + (b.t.length > 1 ? o.shoulder : 0), 'future']);
    }
    // the far side of a stack (none) and the lead before the first node
    const pieces = cutAtX(segs, cuts);
    for (const p of pieces) {
      const mx = (p[0][0][0] + p[p.length - 1][3][0]) / 2;
      let kind = 'told';
      const hit = ranges.filter(r => mx >= r[0] - 0.01 && mx <= r[1] + 0.01).map(r => r[2]);
      if (hit.includes('quiet-future')) kind = 'quiet-future';
      else if (hit.includes('quiet')) kind = 'quiet';
      else if (hit.includes('dawn')) kind = 'dawn';
      else if (hit.includes('future')) kind = 'future';
      out.strands.push({ tid: s.tid, spine: t.spine, kind, d: pathD(p), x0: p[0][0][0], x1: p[p.length - 1][3][0], segs: p });
    }
  }
  // crossings → bridges (over = higher priority)
  const prio = (tid, x) => (thread[tid].spine ? 3 : 1) + (isQuietAt(topo, tid, x, o) ? -0.5 : 0);
  const ids = Object.keys(curves);
  let crossings = 0, touches = 0, minGap = Infinity;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const A = curves[ids[i]], Bc = curves[ids[j]];
    if (!A.length || !Bc.length) continue;
    const x0 = Math.max(A[0][0][0], Bc[0][0][0]), x1 = Math.min(A[A.length - 1][3][0], Bc[Bc.length - 1][3][0]);
    if (x1 <= x0) continue;
    const sharedXs = topo.nodes.filter(n => n.t.includes(ids[i]) && n.t.includes(ids[j])).map(n => n.x);
    const nearShared = x => sharedXs.some(sx => Math.abs(sx - x) < o.shoulder + 22);
    let prev = null; const samp = [], cx = [];
    for (let x = x0; x <= x1; x += 1.5) {
      const ya = sampleY(A, x), yb = sampleY(Bc, x); if (ya == null || yb == null) continue;
      const dy = ya - yb;
      if (!nearShared(x)) samp.push([x, Math.abs(dy)]);
      if (prev != null && Math.sign(dy) !== Math.sign(prev) && Math.sign(prev) !== 0 && !nearShared(x)) {
        crossings++; cx.push(x);
        const over = prio(ids[i], x) >= prio(ids[j], x) ? ids[i] : ids[j];
        const under = over === ids[i] ? ids[j] : ids[i];
        out.bridges.push({ x, y: (ya + yb) / 2, over, under, segs: curves[over] });
      }
      prev = dy;
    }
    for (const [x, g] of samp) if (!cx.some(c => Math.abs(c - x) < 16)) minGap = Math.min(minGap, g);
  }
  // near-touches between strands that do not share a beat there (false-junction risk)
  out.diag = { crossings, minGap: Math.round(minGap * 10) / 10 };
  out.curves = curves;
  return out;
}
function isQuietAt(topo, tid, x, o) { const t = topo.thread[tid]; return t.quiet.some(([a, b]) => x > topo.node[a].x + o.surface && x < topo.node[b].x - o.surface); }

// ---------- shapes ----------
export function hull(points, pad = 24) {
  // convex hull + padding as a smooth closed path
  const ps = []; for (const [x, y] of points) for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; ps.push([x + Math.cos(a) * pad, y + Math.sin(a) * pad]); }
  ps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of ps) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...ps].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  const h = lower.slice(0, -1).concat(upper.slice(0, -1));
  return 'M ' + h.map(p => `${r1(p[0])} ${r1(p[1])}`).join(' L ') + ' Z';
}
export function closedSmooth(h) {
  const n = h.length; let d = '';
  for (let i = 0; i < n; i++) {
    const p0 = h[(i - 1 + n) % n], p1 = h[i], p2 = h[(i + 1) % n], p3 = h[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    if (i === 0) d += `M ${r1(p1[0])} ${r1(p1[1])} `;
    d += `C ${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(p2[0])} ${r1(p2[1])} `;
  }
  return d + 'Z';
}

// ---------- text metrics (approximate, for collision) ----------
const CW = { news: 0.5, corm: 0.44, inst: 0.54 };
export const textW = (s, size, face = 'news') => Math.max(...String(s).split('\n').map(l => l.length)) * size * CW[face];
export const textH = (s, size, lh = 1.3) => String(s).split('\n').length * size * lh;

// Greedy label placement around anchors; avoids labels, beat marks and (softly) strands.
export function placeLabels(items, obstacles, strandPts, bounds) {
  const placed = [];
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const it of items) {
    let best = null, bestScore = Infinity;
    for (const c of it.cands) {
      const r = { x: c.x, y: c.y, w: it.w, h: it.h };
      if (r.x < bounds.x0 || r.x + r.w > bounds.x1 || r.y < bounds.y0 || r.y + r.h > bounds.y1) continue;
      let score = c.pref || 0;
      for (const p of placed) if (overlap(r, p)) score += 1000;
      for (const ob of obstacles) if (overlap(r, ob)) score += 300;
      for (const [x, y] of strandPts) if (x > r.x - 3 && x < r.x + r.w + 3 && y > r.y - 3 && y < r.y + r.h + 3) score += (it.strandW ?? 3);
      if (score < bestScore) { bestScore = score; best = { ...r, align: c.align, lead: c.lead }; }
    }
    if (best && (bestScore < 1000 || it.must)) { placed.push(best); it.at = best; it.score = bestScore; }
  }
  return placed;
}
