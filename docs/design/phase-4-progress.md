# Relic V2 · Design Phase 4 · progress record

Figma file `EOiLM01EOGgDKp0rvaud6d` (Relic Design Direction). To resume, read this file first, then the Figma page "Phase 4 · Read Me & Decisions".

Rules:
- No app code changes.
- Catalogue changes are proposals only, in `phase-4-catalogue-proposals.md`.
- Preserve Phase 1/2 accepted work and the user's manual edits on Explore · Groupings (57:69).
- Phase 3 Saga screens are marked Superseded and never deleted.

Approved plan: `C:\Users\jones\.claude\plans\pasted-content-id-bef4-i-want-melodic-nova.md` (P0–P8).

## Goal
- Turn the Saga Storyboard from lanes and columns into an organic, spatial narrative environment.
- Give it a representation ladder, interactions and motion.
- Validate it on Ironshore.
- Raise the recent work (compact-card actions, Story Beat cards, Saga screens) to the quality of the Phase 2 Expanded Cards (47:572).

## Checklist
- [x] P0 Setup: progress record, dataset (`ironshore-saga.json`), pages, references study, critique strip
- [x] P1 Four spatial directions (A Constellation, B Current, C Archipelago, D Tide from Now): comparison and selection. Distant views only; a medium view was rendered for the winner in P3, since the losing directions became lenses rather than candidates.
- [x] P2 Grammar: the composed Current in Daylight and Lamplit (§1), the grammar of four layers and the spatial-freedom rules (§3), density at 300 and 1,500 (§4).
- [x] P3 Representation ladder: four rungs (§2). Rung transitions are specified in P5.
- [x] P5 Motion: seven storyboards with timing and reduced-motion specs (Narrative · Space System §5, 130:548).
- [x] P6 Screens (Screens — Saga Space, root 131:112):
  - 01 overview 131:122
  - 02 following a Thread 132:250
  - 03 close at the turn 133:360
  - 04 Focus 134:768
  - 05 Prepare with Horizon 135:1073
  - 06 Settlement 136:1312
  - 07 Sequence · Story order 137:1234
  - 08 As played 137:1433
  - Not built: Builder, Stage, Session 12 onward, narrow layouts.
- [x] P7 Sweep:
  - Phase 3 pages renamed superseded, with banners.
  - Narrative page tidied: stray spacer removed, Phase 3 sets renamed, overlap fixed.
  - Settlement preview replaced. Focus rebuilt for beats.
  - Not done: A9b, A11, the Chronicle list refresh.
- [x] P8 Docs:
  - Figma Read Me 138:112.
  - `phase-4-catalogue-proposals.md`.
  - DESIGN.md "Phase 4 design decisions" section and wash colours.
  - Memory updated.
- [x] P4 Components:
  - Story Beat and Far refined;
  - Possibility Stack;
  - Beat Node, Hub Disc, Junction, Now Frontier, Arc Wash, Cluster Label, Lens bar, Reading Key;
  - compact-card actions recovered
- [ ] P5 Interactions and motion specs: follow thread, gather, fan, zoom, beat → Focus → Builder, Sequence lens, Settlement reshape
- [ ] P6 Ironshore workflow screens (11)
- [ ] P7 Quality sweep of the Settlement, Chronicle, Focus and chrome
- [ ] P8 Docs: status tags, file organisation (Phase 3 A9b/A11), Read Me, DESIGN.md, catalogue proposals, memory, summary

## Decision log
(newest first)
- **D9 · Compact-card actions recovered** (Explore · Cards §6b 119:1818). The floating Rail is replaced by Card Tray · Compact, attached under the card (the card overlaps it by 14px, in the Expanded tray's material). Selection is now four registration corners around card and tray together. The §6 recommendation is marked superseded.
- **D8 · Ports.** At the Cluster and Card rungs, strands enter cards at ports on the edge facing their neighbour (like node-wire editors), aligned to the Beat Mark row. A filled port means told; a ring means could be.
- **D7 · Saga rung thresholds follow the 11px floor** (switch zoom = 11 ÷ type size): Constellation <15%, Threads 15–60% (chips), Cluster 60–85% (title cards: Show status/summary/footer off), Card ≥85%. The Desk uses the same rule (DSK-026, Explore · Cards §5).
- **D6 · Story Beat rebuilt as a new set (118:418)** rather than in place. The Phase 3 sets are renamed "· Phase 3 (superseded)" so the Phase 3 screens keep their record.
  - New card: 264px wide with a hanging Beat Mark gutter.
  - It has a World Card body and a full-width footer rule.
  - State is shown by shape and edge: told = lift, possible = dashed, set aside = dotted ghost.
  - Booleans for rung switching.
- **D5 · Beat Mark (116:229)** is the single state glyph used at every rung. State is shape, never colour.
- **D4 · Object Ref 22→24px with 11px initials**, changed in place (accessibility floor; this updates Phase 3 instances).
- **D3 · Lenses replace modes.** The three losing directions survive as projections over the same nodes:
  - Cast lens (from A): gathers the story around chosen World Objects; temporary.
  - Horizon lens (from D, for Prepare): a fan of what lies 1–3 steps from Now.
  - Sequence lens: Story-order rows or As-played Session rows; this is where the Phase 3 Weave and the fire-chart rows live.
  - Behaviour (from C): pinning and Board Sections inside the Storyboard.
  - None of these stores anything new.
- **D2 · Default composition is B, the Current** (Explore · Saga Space §3, 111:208).
  - Story order is a loose drift that Relic proposes; it is not columns.
  - Strands are computed from Thread membership plus Story order.
  - Presence washes show where in the story a World Object matters, computed from participation runs.
  - The Now frontier is where ink turns to dotted.
  - Chronology influences the space but does not grid it.
- **D1 · Four family wash colours added** (37 → 41 colour variables): `family/wash-warm|cool|green|rose`, IDs 107:112–115, Daylight and Lamplit.
  - Reason: the existing tints (#F2E7DA…) disappear as discs at distance.
  - Washes are used only at 20–45% opacity, as presences on the Saga space, never as card fills.

## Figma ledger
- Pages:
  - Phase 4 · Read Me & Decisions 104:112
  - Study · Narrative Space 104:113 (root 105:112)
  - Explore · Saga Space 104:114 (root 107:116)
  - Narrative · Space System 104:115
  - Screens — Saga Space 104:116
- Explore · Saga Space:
  - canvases A 107:132, B 107:138, C 107:144, D 107:150
  - §2 matrix 111:132, §3 decision 111:208
- Narrative · Space System (root 112:112):
  - §1 composed Current: Daylight canvas 112:124, Lamplit column 113:637
  - §2 ladder 120:116: viewports R1 120:121, R2 120:126, R3 120:131, R4 120:136
- Narrative page (90:113), new components:
  - Beat Mark 116:229; Story Beat 118:418; Story Beat · Chip 117:381
  - Possibility Stack 119:387; Presence 119:400; Lens Bar 119:453
  - Card Tray · Compact 119:454; Selection · Registration 119:474
  - Story Beat props: Title#118:0, Summary#118:7, Threads#118:14, Was#118:21, Show status#121:0, Show summary#121:7, Show footer#121:14. Chip prop: Title#117:35.
- Wash variables: 107:112 (warm), 107:113 (cool), 107:114 (green), 107:115 (rose).
- Hand-composed Current: `scratchpad/gen/current_hand.mjs`. Args: dataset, out, scale, ox, oy. Positions are art-directed; curves are computed.
- Generator (scratchpad, not app code): `scratchpad/gen/gen.mjs` turns the dataset into compact specs. The renderer is inlined in each use_figma call.

## Log
- 2026-11-11 Sprint complete to the validated-candidate stage. Nothing is marked Design complete; that waits for review.
  - **Resume:** Figma "Phase 4 · Read Me & Decisions": open questions, not-done list, next priorities.
  - **Lessons:**
    - A paint bound to a variable takes its alpha from the variable, so use node opacity for translucency.
    - Seed bound paints with the variable's resolved colour. A placeholder black can stick on instance overrides.
    - `findAll` on a frame also returns texts inside instances. Skip instance children before removing anything.
    - `resize()` on an auto-layout frame fixes both axes, so reset the sizing mode afterwards.
- 2026-11-11 Plan approved. Review done:
  - Phase 3 Saga screens 95:332, 95:1053, 97:4566, 97:5232, 98:2859, 98:3169, 99:3915, 99:4258;
  - Explore · Storyboard 93:432;
  - Expanded Cards 47:572;
  - Explore · Cards §6 85:863;
  - Explore · Groupings 57:69;
  - DESIGN.md and PRODUCT.md.
- 2026-11-11 Extra references found in the reference folder beyond the six attached:
  - node-wire editors: ports on card edges, soft bezier wires; relevant to the Card rung;
  - "Air pollution sources": one accent through a fan, rotated serif labels on an arc.
