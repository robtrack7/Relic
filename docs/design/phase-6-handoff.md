# Phase 6 · consolidation and handoff (2026-11-12)

Figma file `EOiLM01EOGgDKp0rvaud6d` (Relic Design Direction).

**Status:** validated candidate. It becomes the authoritative implementation reference once you accept it. No production code was changed.

## Where to start

| What | Figma |
|---|---|
| Read me, handoff and open decisions | page "★ Read Me · Handoff (Phase 6)" |
| The whole Saga experience | page "Screens — Saga (final reference)" (`201:943`) |
| Current geometry spec | "Narrative · Braided System" §9 (`184:261`) |
| Narrative model | "Narrative · Architecture (model · still current)" |
| Components | Design system pages, Foundations → Narrative (components) |
| History | everything under "——— History" (labelled superseded or decided) |

## What changed

### 1. The Braided Current is drawn as native strokes
- Every Thread is one stroked centreline:
  - stroke weight = strand width;
  - quiet-water tapers are variable-width profiles;
  - the dawn, planned and could-be stretches are native dash patterns;
  - clasps are round-capped strokes over a paper keyline.
- The engine output shrank by about 10×. The overview is now 46 paths.
- The geometry is identical to Phase 5.1.

### 2. Calm
The following are gone from the narrative system:
- territory washes;
- the moment glow;
- presence halos;
- the feathered future field.

What replaces them:
- **Moment:** a hairline span with its cast hung from it.
- **Presence:** the beat's own clasp takes the family wash, keylined in ink.
- **Now:** carried by line style, the marker and the notch.

### 3. Elevation by role
Three shadows, chosen by role (also recorded in DESIGN.md):
- **Lift:** World Material at rest and small controls.
- **Chrome Lift:** panels.
- **Lift Raised:** transient states only.

Changes this phase:
- **Moved to Lift:** Tool Dock, Tool Button, Lens Bar and the Secondary button.
- **Moved to Lift Raised:** the Tooltip.
- **Documented:** each effect style's description now states its role.

### 4. One Saga page
Screens — Saga brings together 20 screens in 6 sections, with a journey map and a motion table:

| Section | Screens |
|---|---|
| Current | S1.1–S1.4 |
| Closer | S2.1–S2.4 |
| Lenses | S3.1–S3.4 |
| Session loop | S4.1–S4.4 |
| World Objects and narrow | S5.1–S5.3 |
| Motion | table |

New designs:
- **Cast lens (S3.1):** the lifted Current with a cast rail beneath.
- **Fork fanned (S2.4).**
- **Saga at 1024 × 768 (S5.3).**
- **As played with clasps (S3.4).**
- **Settlement preview** redrawn with the ribbon Current.
- **Focus on a Story Beat** using the stroke canvas.

### 5. Hygiene
- **Pages** regrouped: Reference, Design system, Product screens, History.
- **History banners** added to the superseded and decided pages.
- **Cover** updated.
- **Components labelled superseded:** the Phase 1 Object Card family, Recognition Card, Spatial Collection, Relationship Label and Edge v1, and Presence (wash).
- **Renamed:** Relationship Edge · v2 is now Relationship Edge.
- **New components:**
  - Strand (10 kinds), with native stroke settings to inspect;
  - Beat Clasp gains a Presence variant.

## Decisions (continuing Phase 5.1's D16)

- **D17** Strands are native strokes; geometry unchanged.
- **D18** The narrative system has no glows, washes, halos or feathered fields:
  - moment = span;
  - presence = clasp fill;
  - Now = line style.
- **D19** Elevation has three roles (above). Nothing on the Canvas or the Current casts a shadow.
- **D20** Screens — Saga is the single Saga reference. Saga Space (Phase 4) and the Braided Current screens (Phase 5–5.1) are history.
- **D21** The Cast lens is the lifted Current plus a cast rail:
  - rows are sorted by participation, with 8 shown and "N more";
  - marks are clasp-shaped (told filled with the family wash, futures dashed);
  - hovering a row shows presence.
- **D22** As played draws beats as clasps; weight is consequence (12, 18, 26 px tall).
- **D23** While Focus is open, the Lens Bar and zoom readout yield. The camera never moves.
- **D24** On narrow viewports, the world never changes:
  - the camera zooms to fit;
  - text stays screen-sized;
  - notes yield;
  - the Tool Dock centres in the space left of the Lens Bar.
- **D25** The Settlement preview uses the real Current with amber workflow rings. Orange stays reserved for selection.

## Catalogue proposals (amend `phase-5-catalogue-proposals.md`)

The canonical catalogue is unchanged. It has no entries yet for the Storyboard, Story Beat, Fork or lenses: they are all proposals. The relevant existing entries are:
- CHR-001 Story Time & Position Model;
- CHR-004 Chronicle Workspace State;
- CHR-006 Story position;
- REV-002 Session Settlement Workspace;
- PREP-003 Prep Canvas Lens;
- OBJ-THREAD Thread Representation Family;
- DS-FND-MOTION motion tokens.

**R · Strands are strokes** (amends M, P).
- A Thread renders as one stroked path. The Strand kinds are told, Spine, taper, quiet, dawn, planned, could be, followed and bridge.
- Unit 3.6 px at 12%, × (zoom/12%)^0.4. The Spine is 2 units. The hairline gap is 1 px.
- Dashes:
  - dawn [9 2.6 6 2.6 4 2.6], drawn once at Now;
  - planned 0.55× weight, [5 2.6], butt caps;
  - could be 1.9 px round dots [0.1 4.4], one row per strand.

**S · No glows** (amends F, G, D).
- The moment is a hairline span with its cast.
- Presence is a clasp fill (Beat Clasp, State=Presence).
- There is no future field.

**T · Elevation roles** (new, design system): Lift, Chrome Lift and Lift Raised, as above.

**U · Cast lens** (amends G, Cast lens): D21.

**V · Sequence, As played** (amends L): D22.

**W · Narrow Saga** (new): D24.

**X · Focus over the Saga** (amends H): D23.

**Y · Possibility Stack, fanned at the Card rung** (amends I):
- the possibilities lift into a fan above the stack;
- dotted tines (1.6 px, [0.1 4.4]) run from the stack to each card;
- Gather sits beside the stack.

## Implementation readiness

| Area | State | Notes |
|---|---|---|
| Tokens | Ready | Color 41 (Daylight/Lamplit), Dimension 29 and Motion 7 variables; 22 text styles; 3 effect styles. Two shadow alphas drift from code (see "Code drift" below). |
| Chrome components | Ready | Top Bar (3 widths), Navigation Rail · Saga, Canvas Tool Dock, Lens Bar (4 lenses), View Controls, Carriage, Focus Panel, Card Tray, Selection · Registration. |
| Narrative primitives | Ready with notes | The Strand, Beat Clasp, Beat Mark, Object Ref, Story Beat (6 states), Chip and Possibility Stack (gathered, fanned) components all exist. Clasp consequence widths are documented, not yet variants. |
| The Current | Ready with notes | Fully specified by §9 and by the scratch engine: lanes, holds, quintic sweeps, crossings, clasps, notes. A production layout solver still has to reproduce the hand-tuned Ironshore lane plan from rules. |
| Screens | Ready | 20 reference screens with realistic Ironshore content and component lists in the captions. |
| Interaction states | Mostly ready | Hover presence, follow, select, Focus, fork fan, lens switch, Settlement preview. Missing: drag/pin/relax on the Current (Phase 5 §4 has them, in old geometry) and the Story Beat Builder. |
| Responsive | Partial | Desk at 1024 and 768 (Screens — Narrow) and the Saga at 1024 (S5.3). The Saga at 768 portrait and the Lens Bar compact variant are not designed. |
| Motion | Ready | Motion table on Screens — Saga §6, using the DS-FND-MOTION tokens. |
| Accessibility | Needs work in code | Clasps are 2–6 px wide, so hit targets must be 44 px invisible regions. Keyboard traversal of the Current (Thread → beat) needs specifying in Storybook. Quiet strands are decorative; their text labels carry meaning. |
| Density | Not redrawn | The 300 and 1,500 views are still in the Phase 5 geometry (Narrative §8). |

## Recommended Storybook and component sequence

Each step is the smallest manually testable increment. Stories first, then app integration.

1. **Tokens and elevation** (`apps/web/app/globals.css`).
   - Parity check against the Figma variables.
   - Apply the elevation role map.
   - Add narrative stroke tokens as custom properties: strand unit, hairline, clasp widths, dash arrays.
   - Story: `Foundations/Elevation` (three roles, Daylight and Lamplit).
2. **Chrome for the Saga.**
   - Lens Bar (new, 4 lenses plus filter) and Navigation Rail · Saga (Storyboard first).
   - Stories: `Chrome/Lens Bar`, `Chrome/Navigation Rail · Saga`.
   - Reuse Top Bar, Tool Dock and View Controls.
3. **Narrative primitives** (pure SVG/React, no layout).
   - Components: Strand, Beat Clasp (states × consequence + presence), Beat Mark, Object Ref, Now marker, Arc heading.
   - Stories: `Saga/Strand`, `Saga/Beat Clasp`, and so on, each with Lamplit.
4. **Story Beat family.**
   - Components: Story Beat · Chip, Story Beat card (6 states), Card Tray · Compact, Selection · Registration, Possibility Stack (gathered, fanned with tines).
   - Stories mirror Figma S2.2–S2.4.
5. **The Current renderer.**
   - Port the scratch engine to `apps/web/lib/saga/current/`: topology, x layout, holds and lanes, solve, crossings, then a stroke render.
   - Add an Ironshore fixture (`ironshore-saga.json`).
   - Stories: `Saga/Current` with Constellation, Threads rung, Card rung, Presence, Follow, Lamplit and 1024.
   - Done when the positions are within 1 px of Figma S1.1 and the snapshots are stable. This replaces the `Lab/Braided Current` prototype, which still uses Phase 5 geometry.
6. **Attention states and reading strip.** Hover presence, follow with the reading strip, select with tray, and the Focus carriage for a Story Beat (S1.3, S1.4, S2.3).
7. **Lenses.** Cast rail (S3.1), Horizon (S3.2), Sequence Story order and As played (S3.3, S3.4), with the lens transitions from the motion table.
8. **Session loop hooks.** The Settlement "After settling" preview (S4.3) and the Prepare Horizon handoff (S3.2 → S4.1). These connect to the existing REV, PREP and CHR surfaces.
9. **Integration.** The Saga route in the workspace shell. Rail destination Storyboard opens S1.1. Then manual testing at 1440, 1024 and Lamplit.

## Handoff checklist

- [ ] Each Figma variable has a CSS custom property with the same Daylight and Lamplit values (export the Color, Dimension and Motion collections).
- [ ] Elevation roles applied in code. Shadow alphas reconciled (see "Code drift").
- [ ] Each component story covers every Figma variant, plus Lamplit and reduced motion where it moves.
- [ ] Story names use the Figma component names. Screen stories carry their S-numbers.
- [ ] Current engine is deterministic: snapshot tests on the Ironshore fixture, and a visual diff against S1.1, S2.1 and S2.2.
- [ ] Clasp and chip hit targets are at least 44 px. There is a keyboard path through Threads and beats. Focus rings follow the DS focus style.
- [ ] Text floor 11 px. Thread names and notes stay screen-sized at every zoom.
- [ ] Reduced motion: no travel; 120 ms cross-fades.
- [ ] Performance budget agreed for re-layout. Phase 5 measured 183 ms for 300 elements recomputed whole, so incremental layout is needed.
- [ ] Open decisions below answered or explicitly deferred.

## Code drift found (not changed)

**`--lift-raised` on cards at rest.**
- `object-cards.module.css` gives cards `--lift-raised` at rest.
- The role map says Lift at rest and Lift Raised for hover, drag or selected.

**Small chrome using `--chrome-lift`.**
- `.destination` (rail) and `.toolButton` (dock) use `--chrome-lift`.
- The role map says Lift for small controls.

**Token alphas.**
- `--chrome-lift` uses 4% / 25% alphas and `--lift-raised` uses 6%.
- Figma's shared shadow tokens are 5% / 22% / 32%. Proposal: code adopts the shared tokens.

**Lab prototype.** `Lab/Braided Current (prototype)` uses Phase 5 geometry, with glows and a field.

**PRODUCT.md** does not name the Saga/Storyboard view. It also still calls low-light treatment undecided, though Lamplit shipped. Proposed edits on acceptance:
- Positioning: add "Saga (Storyboard)" to the list of views.
- Accessibility: "Lamplit is the low-light treatment."

## Open decisions for you

1. **Spine width.** Two strands (current, reads first at distance), or one strand in a stronger tone (a purer count)?
2. **Riding window.** How many story steps may a Thread ride along after a shared beat before it must part? Currently about 3.
3. **Glyph in chips and cards.** Keep the round Beat Mark (current), or adopt the clasp?
4. **Story Beat Builder.** "Open in Builder" from Story Beat Focus has no designed destination. Should it reuse the Entity Builder with Story Beat blocks?
5. **Saga at 768 portrait and a compact Lens Bar.** Design now, or defer with the narrow work?
6. **Cluster threshold.** Widen to 55–85% (from Phase 5 H)?
7. **Moments.** May the GM name a moment, and does the name persist (Phase 5 F)?
8. **Density.** Redraw the 300 and 1,500 views in strokes before implementation, or after the renderer exists?

## Figma ledger (Phase 6)

**Master page (`201:943`)**
- Sections:
  - 0 Read me & journey `214:3126` (journey map `215:3122`);
  - 1 Current `212:2878`;
  - 2 Closer `212:2897`;
  - 3 Lenses `212:2912`;
  - 4 Session loop `212:2931`;
  - 5 World Objects & narrow `212:2950`;
  - 6 Motion `216:3568` (table `216:3571`).
- Screens:
  - S1.1 `204:112`; S1.2 `204:2603`; S1.3 `204:892`; S1.4 `204:1624`;
  - S2.1 `204:2864`; S2.2 `204:2349`; S2.3 `208:1981`; S2.4 `213:2929`;
  - S3.1 `209:1238`; S3.2 `210:1015`; S3.3 `210:1251`; S3.4 `210:1446`;
  - S4.1 `210:1651`; S4.2 `210:2162`; S4.3 `210:2530`; S4.4 `210:2919`;
  - S5.1 `210:3113`; S5.2 `210:3523`; S5.3 `216:3459`.

**Narrative §9 (strokes)**
- Root `184:261`.
- Daylight `207:980`; Lamplit `208:356`.
- Specimens are swapped in place in §9.3.
- Rungs §9.5: `208:790`, `208:1116`, `208:1306`.

**Components**
- Strand `217:405`.
- Beat Clasp `189:407` (Presence variant `217:406`).

**Engine:** the scratch engine is the session scratchpad `…/scratchpad/ribbon/`. Stroke mode is `strokes: true, calm: true` (config `S`). Outputs are in `up-s/`.
