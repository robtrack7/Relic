// @ts-nocheck
// Lab prototype only: a verbatim port of the Phase 5 design engine (docs/design/phase-5-progress.md).
// Not production code; nothing outside stories/lab imports it.
// Seeded synthetic Saga for density tests. Same shape as ironshore-saga.json.
export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const WORDS = ['bell', 'tide', 'ledger', 'harbour', 'spire', 'fleet', 'oath', 'letters', 'debt', 'archive', 'quay', 'chapel', 'storm', 'crown', 'lantern', 'reef', 'seal', 'map', 'ash', 'salt'];
const VERBS = ['is found', 'is lost', 'returns', 'is sworn', 'is broken', 'is named', 'burns', 'is sealed', 'is opened', 'is traded', 'is stolen', 'is kept'];
export function synth({ threads = 14, beats = 220, objects = 60, arcs = 6, seed = 7, nowFrac = 0.72 } = {}) {
  const r = rng(seed);
  const T = Array.from({ length: threads }, (_, i) => {
    const start = i === 0 ? 1 : Math.floor(r() * beats * 0.7) + 1;
    const len = i === 0 ? beats : Math.floor(beats * (0.15 + r() * 0.6));
    return { id: 'T' + (i + 1), name: i === 0 ? 'The Long Current' : `The ${WORDS[i % WORDS.length][0].toUpperCase() + WORDS[i % WORDS.length].slice(1)} ${['Question', 'Debt', 'Oath', 'Feud', 'Secret', 'Voyage'][i % 6]}`, role: i === 0 ? 'spine' : undefined, start, end: Math.min(beats, start + len), pressure: r() < 0.2 ? 'dormant' : 'active' };
  });
  const O = Array.from({ length: objects }, (_, i) => ({ id: 'O' + i, name: 'Object ' + i, family: ['character', 'place', 'artifact', 'faction'][i % 4], tint: ['warm', 'cool', 'green', 'cool'][i % 4], centre: Math.floor(r() * beats), spread: 10 + r() * 50 }));
  // narrative locality: each Thread recurs with two or three partners
  T.forEach((t, i) => (t.partners = [0, ...Array.from({ length: 2 + Math.floor(r() * 2) }, () => Math.floor(r() * threads))].filter(j => j !== i).map(j => T[j].id)));
  const B = []; const now = Math.floor(beats * nowFrac);
  const arcLen = beats / arcs;
  for (let so = 1; so <= beats; so++) {
    const live = T.filter(t => so >= t.start && so <= t.end);
    const k = Math.min(live.length, r() < 0.62 ? 1 : r() < 0.8 ? 2 : 3);
    // the Spine takes part in about a third of beats; quiet stretches come from Threads skipping turns
    const lead = live[Math.floor(r() * live.length)];
    const partners = live.filter(t => t !== lead && lead.partners.includes(t.id)).sort(() => r() - 0.5);
    let ts = [lead, ...partners].slice(0, k).map(t => t.id);
    if (r() < 0.3 && !ts.includes('T1')) ts = ['T1', ...ts.slice(0, k - 1)];
    if (!ts.length) ts = ['T1'];
    const os = O.filter(o => Math.abs(o.centre - so) < o.spread && r() < 0.06).slice(0, 4).map(o => o.id);
    const state = so <= now ? 'established' : so <= now + 4 ? (r() < 0.5 ? 'planned' : 'possible') : 'possible';
    B.push({ id: 'x' + so, so, arc: 'A' + Math.min(arcs, Math.floor((so - 1) / arcLen) + 1), state, session: Math.ceil(so / 9), w: r() < 0.12 ? 3 : r() < 0.5 ? 2 : 1, t: ts, o: os.length ? os : [O[Math.floor(r() * objects)].id], title: `The ${WORDS[Math.floor(r() * WORDS.length)]} ${VERBS[Math.floor(r() * VERBS.length)]}` });
  }
  return {
    saga: { name: 'Synthetic', now: 'after Session ' + Math.ceil(now / 9) },
    arcs: Array.from({ length: arcs }, (_, i) => ({ id: 'A' + (i + 1), numeral: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][i], name: 'Arc ' + (i + 1), span: '', state: (i + 1) * arcLen < now ? 'past' : i * arcLen < now ? 'current' : 'ahead' })),
    threads: T.map(({ id, name, role, pressure }) => ({ id, name, role, pressure })), objects: O.map(({ id, name, family, tint }) => ({ id, name, family, tint })), beats: B, forks: [], relationships: [],
  };
}
