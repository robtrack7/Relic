# Relic V2 · Design Phase 5 · The Braided Current · progress record

Figma file `EOiLM01EOGgDKp0rvaud6d` (Relic Design Direction). To resume:
1. Read this file.
2. Read the Figma page "Phase 5 · Read Me & Decisions".
3. Read the plan at `C:\Users\jones\.claude\plans\pasted-content-id-5994-we-re-beginning-serialized-spark.md` (P0–P9).

## Rules
- No production app code changes. The only code is the isolated lab prototype in `apps/web/stories/lab/braided-current/`.
- Catalogue changes are proposals only, in `phase-5-catalogue-proposals.md`.
- Phase 4 pages, components and screens stay untouched as the comparison baseline. They are not superseded until the user accepts Phase 5.
- Status tags:
  - Exploration;
  - Validated candidate;
  - Design complete (only after user review);
  - Superseded.
- No commits unless the user asks.

## Goal
Refine the Current into the **Braided Current**: an organic narrative composition with enough underlying structure to show continuity, divergence, convergence and chronology. It draws on:
- Sankey;
- braided-timeline references (Música Visual);
- architectural-flow references (Book Tower).

Validate it in Figma and in an isolated Storybook prototype.

## Checklist
- [x] P0 Setup and study:
  - record, pages, engine, proof loop;
  - Study page 162:4351: three references with principles, and the Phase 4 critique as a text list. There is no screenshot strip.
- [x] P1 Three alternatives: A, B and C, each with distant, Threads rung, four interaction panels and a 294-element density view (Explore 151:112).
- [x] P2 Evaluation and selection (152:112). C was selected as the base.
- [~] P3 Spatial grammar (Narrative · Braided System 154:112):
  - done: composed Current (Daylight and Lamplit), channel table, 10 routing specimens, layout ownership, presence emphasis, follow, Threads rung;
  - pending: kit components (deferred to P8).
- [~] P4 Stacks and consequences:
  - done: the Possibility Stack fan and gather, with tines and question, in the prototype; Session 11 consequences in the prototype; set-aside ghost piles in every composition.
  - not done: motion storyboards in Figma. Motion is validated live in the prototype; the Phase 4 storyboards 130:548 still apply.
- [x] P5 Semantic zoom and density:
  - ladder §7 (159:379): Threads, Cluster and Card rungs with Story Beat instances;
  - density §8 (159:892): 300 by subtraction, 1,500 by topology aggregation;
  - the small Saga is a prototype story.
- [~] P6 Lenses:
  - done in the prototype: Sequence (travel) and Horizon (readiness).
  - Cast rail proposed (from B).
  - not done: Figma Horizon, Sequence and Cast screens in the new grammar.
- [x] P7 Storybook prototype: 14 stories, validated with Playwright. Findings are in Prototype notes and were fed back to the engine and docs.
- [~] P8 Screens — Braided Current: 01 162:1712, 02 162:2278, 03 162:2842, 04 162:3141, 05 Lamplit 162:3686.
  - not done: kit components, Figma narrow and tablet layouts, the Prepare and Settlement screens.
- [x] P9 Docs:
  - `phase-5-catalogue-proposals.md`, plus a pointer at the top of the Phase 4 proposals;
  - DESIGN.md "Phase 5 design decisions";
  - Figma Read Me 163:112;
  - memory.

## Decision log
(newest first)
- **D10 · The future field is a solid token (`surface/canvas`) at 40% node opacity with a feathered left edge.** It replaces a gradient. Gradients cannot bind to variables, so the old field stayed daylight-pale in Lamplit.
- **D9 · Presence is emphasis, not furniture.**
  - At rest, moments carry their cast: Object Refs hang beneath, and family washes sit inside the lit island.
  - Hovering or selecting an Object Ref lights every beat that World Object takes part in (family wash) and recedes Threads that never touch it.
  - The Cast lens is the deep view.
- **D8 · Notes at distance.** Only told or planned consequence-3 beats and unplanned beats get a note.
  - Notes are placed on rings of increasing distance, with hairline leaders.
  - Strands are near-hard obstacles: 14 per sample against 1,000 for another label.
- **D7 · Now lives in the chapter band.** A pill sits above the dawn with a caret, plus a notch on the Spine. The dawn in each strand and the paling field carry the frontier, so there is no line down the canvas. Placed beside the Spine, the pill drifted onto long leaders that read as a divider.
- **D6 · Moments are named by what they are.** The label reads "4 Threads meet" (computed), not a repeat of a beat title. GM naming is an open question.
- **D5 · Selected: the Braided Current = C + B's discipline + A's freedom** (Explore §Evaluation 152:112). Totals: Phase 4 28, A 31, B 38, C 41 of 55.
  - Kept from B: a calm, nearly straight Spine; ribbons only between shared ends; gates for three or more Threads; the cast rail, moved to the Cast lens.
  - Kept from A: drag and pin any beat; Relax only for unpinned beats; presence blots on hover.
  - Kept from C: lit moments with their cast; lateral order chosen by real crossings; the slope budget; local proposals.
- **D4 · Horizontal room is spent where Threads change course.** The gap between story steps widens with the largest vertical change (capped slope ~1.1). Lane changes become long, calm curves instead of risers. Found in the medium view, where single-gap lane changes became near-vertical walls.
- **D3 · Ribbons only where two Threads share both ends.** Strands run tight side by side only between two beats they both share. Elsewhere Threads keep a lane gap, so proximity never implies co-travel.
- **D2 · Lateral order is optimised for real crossings.** Every base order is tried with "elastic" and "evolve" gathering, and the lowest real crossing count wins. Inversions between Threads that meet at a beat are excluded. Ironshore: 17 → 6 crossings. Beyond 9 Threads a local search replaces the brute force.
- **D1 · The pipeline is SVG → upload_assets → token-binding pass.** It replaces pasting specs into use_figma calls.
  - Each composition is computed by the scratch engine (`scratchpad/braid/`) and exported as a layered SVG with layer ids.
  - It is uploaded as editable vectors, then bound to Color variables and text styles. Translucency goes on node opacity; the whisper tone is `ink/faint` at 55%.
  - Result: every paint and text layer is bound (6,872 paints, 624 text layers in the batch).

## Unresolved
- The 300-element case tangles in all three alternatives (83–92 crossings). Aggregation (P5) is required, not optional.
- Label placement is greedy. Some notes still sit on strands in the denser views.

## Figma ledger
- Phase 4 baseline (do not edit):
  - Read Me 138:112;
  - composed Current 112:124;
  - ladder 120:116;
  - screens 131:112 (01 131:122, 02 132:250, 03 133:360, 04 134:768, 05 135:1073, 06 136:1312, 07 137:1234, 08 137:1433);
  - components: Beat Mark 116:229, Story Beat 118:418, Chip 117:381, Possibility Stack 119:387, Presence 119:400, Lens Bar 119:453, Card Tray · Compact 119:454, Selection · Registration 119:474.

- Phase 5 pages:
  - Read Me 146:112;
  - Study 146:113;
  - Explore 146:114;
  - Narrative · Braided System 146:115;
  - Screens 146:116.
- Explore · Braided Current root 151:112. Rows: A 151:119, B 151:148, C 151:177.
  - A: distant 148:112, Threads rung 149:723, panels 149:1586/1831/2082/2309, density 149:4553.
  - B: distant 149:112, Threads rung 149:1002, panels 149:2569/2894/3149/3404, density 149:5484.
  - C: distant 149:446, Threads rung 149:1320, panels 149:3661/3886/4116/4323, density 149:6479.

- Explore evaluation and decision: 152:112.
- Narrative · Braided System root 154:112:
  - §1 composed Current: Daylight 153:112, Lamplit 154:125.
  - §2 channel table.
  - §3 specimens: 153:1169, 2326, 1191, 1221, 1243, 1271, 1300, 1329, 1365, 1389.
  - §4 ownership: 153:1403, 1635, 1860, 2104.
  - §5 presence 153:902 and follow 153:655.
  - §6 Threads rung 153:388.

## Engine (scratch, not app code)
`C:\Users\jones\AppData\Local\Temp\claude\44023b8c3d9be984\c2de597d-8b05-497b-b8b3-6e8057f677e3\scratchpad\braid\`:
- `engine.mjs`: topology, storyline layout (order search, relaxation solver, ribbons, slope budget, moments, pins), hand layout, geometry (Hermite strands, dawn and quiet cuts, bridges, diagnostics).
- `render.mjs`: layered SVG.
- `run.mjs`: distant views.
- `views.mjs`: Threads rung and interaction panels.
- `density.mjs` and `synth.mjs`: seeded synthetic Saga.
- `bind.js`: the Figma binding pass.

Proofs are served from `scratchpad/proof` (`python -m http.server 8765`).

## Prototype notes
`apps/web/stories/lab/braided-current/` is Storybook "Lab/Braided Current (prototype)", tagged `!test`.
- **Isolation.** It reuses `lib/desk/viewport.ts` and `components/canvas/use-spatial-camera.ts` read-only. The engine is a verbatim port of `scratchpad/braid` (`engine.ts`, `synth.ts`, `agg.ts`, `// @ts-nocheck`). No production file changed. tsc passes.
- **Stories:**
  - Overview;
  - Close at the turn (100%);
  - Threads rung;
  - Follow a Thread;
  - Presence (Kael);
  - Possibility Stack (fanned);
  - Session 11 consequences;
  - Sequence lens;
  - Horizon lens;
  - Small Saga (Arc I);
  - Density 300;
  - Density 1,500;
  - Narrow 1024;
  - Tablet 834.
- **Validated** (Playwright on Storybook, Daylight and Lamplit):
  - Zoom from 9% to 400% passes Constellation → Threads (16%) → Cluster (75%) → Card (90%), with 5% hysteresis.
  - Beats drift 0 in world space across all rungs, so spatial memory holds.
  - Drag pins a beat: it moved exactly 140px at 100%, is flagged pinned, keeps Story order, and announces "Story order unchanged". Strands re-route live.
  - Relax shows a preview, then Apply or Cancel; Undo works; "Relax · include pinned" works.
  - The Sequence lens moves the same beats into Story-order rows in 360ms (cross-fade under reduced motion). Escape returns.
  - Horizon puts the camera on Now at 22%. Futures carry readiness: Next session, Within reach, Further out.
  - The Possibility Stack fans (three cards, tines, question) and gathers.
  - Panning render cost (JS, timers): Ironshore 6ms, Card rung 7ms (16 max), ~300 elements 23ms, 1,500 beats 27ms (56 max).
- **Findings fed back to the design:**
  - **Re-layout cost.** Ironshore takes 33–48ms, fine for live drags. ~300 elements take 183ms and 1,500 beats 1.4s, so drags at scale need incremental re-layout (only the pinned beat's neighbouring layers) or a worker.
  - **The Cluster band (60–85%) is crossed in one wheel notch.** Consider widening it to 55–85%, or an eased snap.
  - **Pinning a Spine beat far from its lane sweeps the whole trunk.** Honest, but heavy. Consider a gentle warning, or "pin bends only local strands".
  - **Ports must clamp to half the gap to the Thread's neighbours.** Otherwise two beats in one story step spike. Fixed in the engine.
  - **Cards that would collide stay chips until there is room**, following the chip rule.
  - **The future cluster is still crowded at the Cluster rung.** `futureGap` 0.6 is good at distance but too tight close up; ease it back toward 1.0 as zoom grows.
  - **Dotted futures must scale more gently than ink** (exponent 0.2 against 0.4), or they look heavier than told strands.
  - **Large CSS blur filters on territory shapes cost a re-raster per camera frame.** Use opacity-only tones on the live canvas; Figma keeps the soft blur.
  - **Headless Playwright throttles rAF to about 1fps.** Frame timing must be measured with timers.
- **Untested or not built:**
  - bridges (paper gaps) in the live renderer;
  - strand dodging around cards (Figma ladder only);
  - presence washes at the Card rung;
  - touch and pinch on a real tablet;
  - screen-reader traversal beyond the live region;
  - incremental re-layout;
  - Settlement reshape motion;
  - Cast lens rail.

## Phase 5.1 · Flow geometry (2026-11-12)
A refinement of geometry only: flow, ribbon widths and junctions. Semantics, lenses, interactions and D1–D10 stand. Phase 5 pages stay as the baseline. Status: validated candidate, awaiting review.

### Checklist
- [x] Review: the Book Tower and petroleum Sankey references read for geometry; the Phase 5 Current critiqued in seven places (Explore 181:114, "Before").
- [x] Three alternatives computed by one ribbon engine from Ironshore:
  - A · Cable (countable strands);
  - B · Confluence (fused Sankey mass);
  - C · Trunk and fibres (Book Tower).
  - Each has a distant view and three magnified junctions: moment, weave, futures.
- [x] Evaluation: Phase 5 28, A 45, B 34, C 37 of 50. A was selected and refined.
- [x] Narrative §9 (184:261): composed Current in Daylight and Lamplit, width rules, nine computed specimens, geometry rules, and the ladder with Story Beat cards hung from clasps.
- [x] Screens, Phase 5.1 row: 01 187:658, 02 187:966, 03 187:1273, 04 187:1809, 05 Lamplit 187:2100.
- [x] Component: Beat Clasp 189:407 (seven states) beside Beat Mark on the Narrative page.
- [x] Study addendum 190:112; Read Me addendum 190:148; DESIGN.md "Phase 5.1"; proposals M–Q.
- [ ] Not done:
  - the Storybook lab prototype still runs the Phase 5 engine;
  - density views (300 and 1,500 elements) are not recomputed in ribbons;
  - the Threads-rung chip still carries a round Beat Mark.

### Decision log
- **D16 · Cards hang from clasps.** At the Card rung a card hangs on a stem from its clasp, alternating sides, with its Beat Mark over the stem. Ports are retired; the flow never breaks.
- **D15 · Quiet water thins a strand.** A thin pale strand that tapers back at the next beat replaces the whisper hairline. Futures keep their slots: fine dashes where planned, a stipple with one row per strand where possible.
- **D14 · Leave together.** Threads whose next beat is shared leave a ribbon side by side. In Ironshore, Mara and Kael leave the braid together at Now, which removes the dawn crossing. Kael travels above Mara's Debt and lands outermost at b23.
- **D13 · Curvature only on change.**
  - Sweeps are quintic, flat at both ends, with a slope budget of about 0.5. They sit at clasps.
  - The Spine never bends to meet anyone.
  - Lanes gather near meetings. A Thread whose meetings are close never returns to its lane in between, so there are no V-dips.
  - A forced crossing happens once, in a free stretch: the Blank Line crosses the bare Spine before the Sable Fleet exists. Ironshore needs 2 crossings, down from 6.
- **D12 · Beats are clasps.** A clasp spans exactly the strands that share the beat and passes under any strand in its span that does not, so membership never needs the braid to bend. Thickness is consequence; shape is state.
- **D11 · Width is a count.** One strand per Thread and two for the Spine, stacked flush and separated by paper hairlines. Width never means importance, time or volume. B (fused) was rejected because a fused mass reads as volume.

### Figma ledger
- Study 190:112.
- Explore root 181:114:
  - before 181:121 (Phase 5 canvas clone with markers);
  - rows A 181:387, B 181:407, C 181:427;
  - evaluation 182:114.
- Narrative root 184:261: §9.1 184:269 (Lamplit clone 184:278), §9.2 184:969, §9.3 184:1014, §9.4 186:261, §9.5 186:284.
- Screens header 187:655.
- Read Me addendum 190:148.

### Engine (scratch, not app code)
`C:\Users\jones\AppData\Local\Temp\claude\44023b8c3d9be984\b4da6312-1bb9-43cc-bcc4-2c65058eb073\scratchpad\ribbon\`
- `engine.mjs`: holds, sweeps, slots, rides, handoffs, crossings.
- `render.mjs`: true-offset ribbon outlines, dawn, dashes, stipple, bridges, clasps.
- `compose.mjs`: furniture and label placement.
- `config.mjs`: the Ironshore lane plan and A/B/C.
- `assets.mjs`: every Figma asset, specimens and rungs.
- `shot.mjs`: Playwright proofs.

The pipeline is unchanged (D1): SVG → upload_assets → binding pass. 9,791 paints and 348 text layers are bound.

### Findings
- The lane plan is art-directed per Thread (track keyframes) on top of computed holds. A product layout solver still has to infer the same plan: order by real crossings, and lanes that gather toward the next meeting.
- Label placement at distance needed art direction in the moment (Sessions 10–11). The greedy placer alone collides there.
- Thread names moved to Reading/Card Body Italic to match the Phase 5 binding; the Spine name stays Cormorant SemiBold Italic 17.

## Log
- 2026-11-12 Phase 5.1 (flow geometry) closed at the validated-candidate stage. Resume from the Read Me addendum 190:148.
- 2026-11-12 Phase 6 (consolidation) continues in `docs/design/phase-6-handoff.md`. The ribbons are redrawn as native strokes, and glows are removed. Screens — Saga (201:943) is now the reference. The Phase 5.1 screens are history.
- 2026-11-11 Sprint closed at the validated-candidate stage.
  - **Resume:** read the Figma Read Me 163:112, its Open questions and its Not done list.
  - **Lessons:**
    - Gradients cannot bind variables, so they break Lamplit; use a token fill plus node opacity.
    - A `remove()` on text inside instances throws; restrict removals to your own groups.
    - Commas in `curl -F` filenames make the upload fail.
    - The order search must be memoised; brute force over 8! orders is about 3s.
- 2026-11-11 Plan approved. Review done:
  - Phase 4 Read Me 138:112, Current 112:124, ladder 120:116, screens 133:360, 135:1073 and 137:1234;
  - DESIGN.md, PRODUCT.md, Product Laws, OBJ-THREAD;
  - the Phase 4 progress record and proposals, and ironshore-saga.json;
  - three new references: Book Tower flow, Petroleum Sankey, Música Visual.
