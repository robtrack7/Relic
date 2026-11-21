# Figma → production: implementation progress

Source: Figma `EOiLM01EOGgDKp0rvaud6d`, pages 01–09 (decisions D26–D43 in `figma-final-handoff.md`).
This file is the running record. Update it at the end of each increment.

## Roadmap

| # | Increment | Decisions | State |
|---|---|---|---|
| 1 | Navigation Rail: Narrative · Desk · Boards · Library · Sessions; Current per surface; Prepare via Sessions | D26–D28 | Done |
| 2 | Top-bar context label | D29 | Done |
| 3 | Workspace status: one placement rule | §3, §5 | Done |
| 4 | Selection: one tray on every single selected card, Lift Selected, no orange ring | D36, D39 | Done |
| 5 | Tie grammar: side ports, tiers, beads, pills, edge chips, gaps, density | D40, D43 | Done |
| 6 | Stacks: pull-forward; other ties into collapsed stacks held | D41, D42 | Done (overview aggregation < 15% not built) |
| 7 | Narrative route, Temporal View Switcher, Chronicle, Weave, Ripples | D26, D30, D34 | Done (see limitations) |
| 8 | Settlement surface and its preview on the Weave | D31, REV-002 | Done (sample change set; no persistence) |
| 9 | Motion and responsive: carriage open/close, View Controls placement, tablet pass | D38, D33 | Done for 1440 and 1024; phone not started |

## Log

### 2026-11-20/21 · increments 1–7

**Shell**
- `workspace/workspace-navigation.tsx`: five destinations; glyphs on the Figma 21 px grid; Current is an 8% ink press with `--rule-strong` (Figma 364:3135); `aria-current="page"`.
- `lib/desk/context-label.ts`: one `WorkspaceSurface` feeds both the rail Current (D28) and the label (D29). A Board names itself and marks Boards current (D28 does not list Boards; this keeps one rule).
- `desk/world-bar.tsx`: the Sessions chooser holds "+ Prepare a session"; rows read Prepare, Stage or Settlement.
- `desk/desk-surface.tsx`: Desk closes Library or routes to the Desk; Narrative routes to `/narrative`. `?library=<q>` on `/` opens the Library (used by Narrative's search and its Library destination).
- `desk.module.css`: `.workspaceStatus` has one base rule (left 24, bottom 28).
- `SOLE_WORLD` moved from `app/page.tsx` to `lib/world/store.ts`.

**Selection (D36, D39)**
- `CanvasSelectionToolbar` `attach` + `size`. The tray is painted before the world layer so the card overlaps its top 14 px × zoom; band 40 (Compact) or 54 (Regular); width = card width. On narrow cards Connect, then Edit, then Expand step aside (container queries); Focus and More always stay.
- `--lift-selected` token (Daylight and Lamplit). The orange selection ring is gone; keyboard focus keeps a ring.

**Ties (D40–D43)**
- `lib/desk/tie-layout.ts` (pure geometry), `lib/desk/tie-projection.ts` (which ties, which tier, perspective-correct predicates, stacks), `components/world-objects/tie.tsx` (Tie, TieBead, EdgeLabel, TieLayers, TieEdgeChip).
- Lower tiers are cut by an SVG mask where upper wires cross: real gaps, no paper halos on tinted Sections.
- Removed the superseded edge system (`semantic-relationship-edge.*`, `relationship-edge.module.css`, `relationship-layout.ts` and their tests).

**Narrative (D26, D30, D34)**
- Read model: `lib/narrative/model.ts` (Saga, Arc, Thread, Story Beat, Fork, Pressure, Possibility; `carryPossibility`).
- Engines, all pure and unit-tested: `chronicle-layout.ts`, `weave-layout.ts`, `ripples-layout.ts`, and `lanes.ts` (one lane order shared by Chronicle rows and Weave lanes, minimising Event spans).
- Views: `components/narrative/` (surface, Temporal View Switcher, Clock Toggle, Chronicle, Weave, Ripples). Route `/narrative?view=chronicle|weave|ripples`.
- `lib/narrative/project-world.ts`: a world's Threads and placed Events become its Saga. With none, the Ironshore reference saga (`lib/narrative/fixtures/ironshore.ts`, from `docs/design/ironshore-saga.json` plus the J1 possibility field) is shown with a visible "Sample saga" note.

**Verification**
- `tsc` clean. Unit: 442 passed (42 files). Storybook (interaction + axe): 152 passed (21 files).
- Rendered at 1440 × 900 against Figma: rail geometry 20,158,48×296 exactly; tray both sizes; ties with ring ports and pills; Chronicle (F1), Weave (A1) and Ripples (J1) in Daylight; Weave checked in Lamplit.
- Tooling: `vitest.config.ts` pins the browser API port to 51515 (63315 is Windows-reserved on Hyper-V hosts). `.claude/launch.json` has `relic-storybook`.

**Catalogue**: implementation notes appended to APP-001, APP-005, DSK-016, DSK-019, REL-005, CHR-004. Weave and Ripples have no catalogue entries yet.

### 2026-11-21 · increments 8–9

**Settlement (D31, REV-002; Figma 210:2530)**
- `lib/narrative/settlement.ts`: a Session's change set (Events, world changes, Weave reconciliations), `applySettlement(before, set, decisions, mode)`, `settlementDiff`, `describeSettlement`, `reviewProgress`. One rule for the preview and the settle. Reviewed and accepted items settle; pending items stay Pending. The preview shows every item not declined, except revisions, which wait for the GM's wording.
- `lib/narrative/fixtures/ironshore-session-11.ts`: Ironshore just before Session 11 and Session 11's change set. Settling every item reproduces `IRONSHORE` (tested).
- `lib/narrative/settlement-preview.ts`: the Weave after settling, cropped to the touched Threads. It reuses `layoutWeave` through two new options: `gutter` (names above lanes) and `frame` (pins the old and new Now). It adds change rings, ghosts past Now, pills that avoid collisions, and the moving Now.
- `components/settlement/`: carriage body, `ChangeSetView` (accept / not now, set aside / keep, revise / leave, undo), `SettlementPreview`, `SettlementSurface`; route `/settlement`. A played Session in the Sessions chooser opens it. Figma icons (event, check, connect, thread, character, set-aside, history) are in `public/icons` and painted through a CSS mask, so they follow Daylight and Lamplit.
- `CarriageVariant` gains `settlement`. `WorkspaceCarriageDefinition.footer` accepts `false` (no footer).

**Motion (D38)**
- `components/workspace/use-carriage-transition.ts` replaces the slide-and-fade for both carriages. The launcher is the folded carriage: open unfolds width (0–120 ms), then height (80–240 ms), then the content (160–300 ms, 24 ms stagger). Close reverses with ease-exit in ~200 ms. Reduced motion is a 120 ms cross-fade. The rail slides 160 ms with the left carriage, and moves last on close. Tokens `--ease-standard` and `--ease-exit` were added.
- Sampled in the browser: the clip and rail positions follow the specified phases, and the fold lands on the measured launcher box (155 × 46).

**View Controls (D33)**: with a right carriage or Focus open, they sit 20 left of it at bottom 96 (measured at 1440: right edge 1068 against carriage x 1088, bottom 804). Otherwise right 20, bottom 20.

**Tablet 1024 × 768**
- Settlement: the layout answers to its own width (container query): change set, then preview, stacked. The left inset follows the shell (overlay or shared). No horizontal overflow.
- Narrative: Chronicle and Weave hold. Ripples' field steps right of the rail when Now would fall beside it.
- Fixed a hydration mismatch in Ripples: sin/cos output is rounded, since server and browser engines differ in the last digits.

**Verification**: `tsc` clean. Unit 450 passed (43 files). Storybook 156 passed (21 files + 1 skipped), including `Settlement/Session Settlement` with axe. Settlement compared against Figma at 1440 in Daylight and Lamplit; review, undo and settle exercised in the browser.

## Known limitations

- Narrative is read-only apart from Ripples' Carry, which lasts for the visit only. No narrative persistence exists (Threads, Beats, Forks, Possibilities, Pressures). The world projection reads only the Desk composition's Thread and Event objects.
- Narrative shows no Canvas Tool Dock (no authoring actions would back it) and no Librarian carriage; there are no carriage launchers there (the D38 open question is unresolved).
- Chronicle: Compare (H2), Retcon (H3), object history (H1) and corrected marks (I4) are not built. As played shows told-late beats but not Session row label tones.
- Weave: no zoom levels (B, C), no card-level beats, no Focus (D). Edge paths are not animated in Ripples refocus (pills glide; edges jump).
- Ties: no Section aggregation below 15% zoom; Revealed and Ended tiers are styled but no data drives them yet; inverse predicates fall back to the registry's phrasing.
- Settlement: no change set is gathered or stored. `/settlement` always shows Ironshore's Session 11 as a sample, and Settle writes nothing. Not built: REV-005 Settlement Canvas View, REV-007 inline edit, REV-008 evidence inspector, and a real Revise editor (accepting Revise applies the suggested wording). The preview names one Event only when clear room exists; on the sample it has none, so the Figma "Night at the Quay" label does not appear.
- Settlement preview lane order follows the shared `laneOrder` (Mara's Debt on top), not Figma's hand order (Ironshore Incident on top).
- Phone widths (< 768) not addressed for any surface.

## Open questions

- D38: launchers outside Desk.
- D28 lists no Current for a Board; the code marks Boards.
