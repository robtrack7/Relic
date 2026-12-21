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
| 6 | Stacks: pull-forward; other ties into collapsed stacks held | D41, D42 | Done |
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

### 2026-11-21 · Goal: Desk & Session, increment 0 (two environments)

Plan: `goal-desk-session.md`.

**Reference worlds** (`apps/web/lib/fixtures/worlds/`)
- `WorldFixture` is a world written as a GM builds it: entities, fragments, relationships, the Desk arrangement and the Sessions. `blank.ts` is empty. `ironshore/` has:
  - 78 entities: 29 characters (4 PCs; every character and creature has a 5e sheet), 15 places, 8 factions, 7 artifacts, 7 events, 8 threads and 4 sources;
  - 25 fragments and 82 relationships;
  - Sessions 1–11 (played) and Session 12, planned with scenes, context, checklist and the Stage encounter.
- The Figma-visible entities are in `canon.ts`, exactly as drawn. A Haiku agent wrote the rest of the world, with the integrity check in `tests/worlds.test.ts`.
- `seed.ts` builds a world through the `DeskRepository` port: create, write, deepen, assert, settle Ink, connect, arrange the Desk and its Section, draw the ties, plan Session 12. Ids are deterministic (`ids.ts`).
- The Figma portraits and objects are in `public/world/`: Kael, Mara, the Spire, the bell, the ledger.

**In-memory store**
- `lib/world/memory-store.ts` implements the whole port. It passes the full integration suite: `RELIC_TEST_REPOSITORY=memory`, 456 passed.
- The port gains `renameWorld`.

**Storybook**
- A World toolbar switch (Ironshore | Blank). A loader seeds a fresh in-memory world per story (`parameters.world`).
- `@/lib/world/store` is aliased to `.storybook/world-store.ts`, so the app's real server actions run in the browser against that world. Story-level `mockImplementation` still overrides them.
- `Worlds/Desk`: Desk and Prepare follow the toolbar; IronshoreDesk, BlankDesk and IronshorePrepare are pinned.

**Dev app**
- `pnpm world:seed`, and `pnpm world:reset <ironshore|blank|all>`.
- `currentWorld()` replaces `SOLE_WORLD`. A dev-only switch in the Profile menu sets the `relic-world` cookie, defaulting to Ironshore; `RELIC_WORLD` pins the world.
- `/c/[id]` for another world's composition redirects to `/`.
- Integration tests run in the `relic_test` database, which global setup creates and migrates, so they no longer write into the dev worlds.

**Decisions**
- The Ironshore Incident shows "5 of 8" (Figma 27:2) rather than the Saga JSON's 10 of 20.
- Played Sessions 1–11 and Session 12's scene grouping, checklist and encounter are in the fixture, but are not seeded until increment 2 gives the Session model somewhere to hold them. Session 12's beats are seeded as a flat running order of 9 beats, and its context as the 9 cards on its Prep.

**Verification**
- `tsc` clean.
- Unit: 456 passed against Postgres (`relic_test`) and 456 against memory.
- Storybook: 161 passed, 1 file skipped.
- Dev app: `/` shows Ironshore's Desk from Postgres (9 cards, Section, two ties); switching to Blank shows the empty first Desk. Both worlds checked in Storybook.

### 2026-11-21 · Goal: Desk & Session, increment 1 (Desk at rest)

Figma 27:2 (Daylight) and 28:1876 (Lamplit).

**World Card** (OBJ-001, Figma 45:584)
- `lib/world/world-card.ts` is a pure projection from world facts to each family's face:
  - character: portrait, PC seal, "played by", label line, facts (Faction from an affiliation link, else Origin or Location, then Status), relationship faces showing only characters and factions;
  - place: image lead and one sentence;
  - faction: emblem, motto and the characters tied to it as Members;
  - artifact: object plate and the current holder (latest "held by" in story time);
  - source: scan, pages, confidence, and the threads citing it;
  - event: date spine, date and where;
  - thread: pressure ticks, open question, progress beads and "moved in Session N";
  - fragment: its words (and its image, if any) and who it came from.
- `components/world-objects/world-card.tsx` renders the card disclosure for every family; far and expanded faces are unchanged. The old card-level faces (CharacterCard, PlaceCard, ThreadCard, and the Faction, Artifact, Event and Source small cards) are removed.
- `ObjectRef` gains an optional `image` (both stores), so relationship faces show portraits.
- New tokens, Daylight and Lamplit:
  - `--family-tint-warm`, `--family-tint-cool`, `--family-tint-green`;
  - `--maturity-ink`, `--maturity-pencil`;
  - `--canvas-region`, `--over-image`;
  - `--radius-card`, `--radius-emblem`, `--radius-collection`.
- Shared `components/ui/glyph.tsx` (mask-painted Relic glyphs). Settlement now uses it. The place, fragment, faction, artifact, source, canvas and collapse glyphs come from Figma.
- The card shell lift is `--lift`, as in Figma.

**Board Section at rest** (BRD-007)
- A soft `--canvas-region` with a hairline border and radius 20.
- Title row: canvas glyph, title, bare count, collapse control. Browse appears on hover or focus. Selected is the 2 px orange frame.

**First Desk** (SGA-003)
- The world's first Desk (desk kind, no Session) offers "Your Saga begins here." with Create, Open Librarian and Prepare Session 1. Prepare Session 1 creates Session 1 and opens its Prep (checked in the dev app).
- Boards keep the DSK-030 prompt.

**World data**
- Relationships default to Ink.
- The fixture now records that the Bell event took place at the Watcher's Spire and that the Ironshore Incident cites the Ledger.
- The Dockhand fragment is Ink, as Figma draws it.

**Divergences from 27:2, deliberate**
- The Tide Bell reads "Held by Captain Ysolde Marr": the world is after Session 11, and the frame predates that.
- Tie labels follow D43 (pill only when selected or filtered); 27:2 predates D43.
- Relationship faces show who the world actually connects.
- Fit zoom lands at 68%, against Figma's 66%.
- "Bring material" from SGA-003 is not offered until an import path exists.
- The Workspace Status, Wordmark and Tooltip already render as Figma shows them, so none of them was extracted.

**Verification**
- `tsc` clean.
- Unit: 465 passed against Postgres and 465 against memory. `tests/world-card.test.ts` runs the projection on a seeded Ironshore.
- Storybook: 162 passed, including `Worlds/World Card` and `Worlds/Desk` (Blank asserts SGA-003).
- Compared with Figma at 1440 in Daylight and Lamplit in the dev app.

### 2026-11-21 · Goal: Desk & Session, increment 2 (the Session model)

Behaviour and data only; the Prepare and Stage surfaces arrive in increments 3 and 4. Migration `20261121000000_session_model.sql`; the port, Postgres and memory adapters move together.

**Session** (SES-001)
- `number`: the world's next number at creation (the world row is locked to assign it), unique per world, backfilled for existing rows. The context label now reads `Session 12 · Prepare` from it rather than from the title.
- Lifecycle `planned → ready → in_play → played`, via one port method, `moveSession` (ready, unready, start, end, undo_end). The rules live in `lib/world/session.ts`; both stores ask it. `ready_at`, `started_at` and `ended_at` are stamped, and check constraints keep each state consistent with its stamps.
- Ready is not a lock, and `start` works from planned: sparse prep still enters Stage (PREP-010).
- One session in play per world: refused in the store and held by a partial unique index.
- End and Undo (STG-015): Undo restores in play within 60 s of `ended_at`, then refuses. The window is derived from `ended_at`, not stored as a state. Processing after the window belongs to Settlement (later).

**Scenes** (PREP-005)
- `session_scenes`: title, purpose, optional place (a reference, resolved on read), position. `setScene`, `removeScene` (archives its beats with it), `reorderScenes`.
- A beat has an optional `sceneId` and is ordered within its scene. `Prep.beats` is the whole running order: scene by scene, then beats in no scene. `setBeat` takes `sceneId` (a move goes to the end of the new scene); `reorderBeats` reorders one scene. The existing rail's up/down now stays within a beat's scene.

**Context** (PREP-006)
- `session_context`: an object or a whole Board Section (composition and section id). It is resolved on read, so a Section entry lists what the Section holds now. It carries Session-local relevance and never copies canon.
- `setContextEntry` revises an existing entry for the same target rather than adding a twin. `contextObjects` counts distinct objects: Ironshore's Session 12 has 9.

**Checklist** (PREP-007)
- `session_checklist`: body, done, in-Stage reminder flag, position. `setChecklistItem` covers add, reword, complete and reopen; `removeChecklistItem` removes.

**Readiness** (PREP-010)
- `readiness(prep)` gives the state, `readyAt`, the open-item count and soft warnings only (no brief, no scenes or beats, nothing in context, no thread in context). `readinessLine` gives "2 open items, nothing blocking".

**Ironshore**
- The seed creates Sessions 1–11 and moves each through start and end, so they are played. It then prepares Session 12: brief, three scenes holding 3 + 2 + 4 beats, context (the research Section plus five entities), and a checklist with two items done and two open.
- Played recaps in the fixture are not stored. There is no Session field for them yet; Settlement and Chronicle own what happened.
- The dev world was reset to pick this up.

**Not done yet**
- No server actions for the new port methods. They arrive with the surfaces that call them (increments 3 and 4).
- Scenes have no planned-participant roster yet, and Stage's current scene is not modelled yet. Both are increment 4, where the encounter is.

**Verification**
- `tsc` clean.
- `tests/session-model.test.ts` (19 tests) on both stores. `tests/ironshore-sessions.test.ts` reads the seeded Saga back through the port.
- `Worlds/Desk › IronshorePrepare` asserts scenes, context, readiness and played history.

### 2026-11-21 · Goal: Desk & Session, increment 3 (Prepare, 64:69)

**Where Prepare lives** (PREP-001, PREP-003)
- Prepare is a state of the Desk, not a separate composition. `/session/[sessionId]` renders the world's Desk with the Prepare carriage beside it and the Prep lens over it. Figma 64:69 shows the Desk itself, and PREP-003 says Prepare never creates a Session Board.
- Old `/c/{prep composition}` links redirect to the Session. Every Session link now uses `/session/…`: the Sessions list, Prepare a session, Prepare Session 1, and the Stage carriage's list.
- A played Session redirects to Settlement.
- The Session's prep composition still exists in the schema. It is no longer shown, and the seed no longer puts cards on it.
- The top bar names the Session ("Session 12 · Prepare"), not the composition.

**Prepare carriage** (PREP-002, `components/desk/prepare-carriage.tsx`)
- Replaces the old Prep rail. Header: sessions glyph, "Prepare", and "Session 12 · The Bell at Low Tide · Planned".
- **Session brief** (PREP-004): the italic brief. The pencil edits the title and brief, which save on blur, serialised against the confirmed version.
- **Scenes & beats** (PREP-005): a row per scene with its beat count. The open scene shows its beats as "· beat"; click a beat to reword it, move it earlier or later, or remove it. Add beat (it attaches the Canvas selection), Rename, Remove scene, and + for a new scene. Beats in no scene appear under "Not in a scene".
- **In context** (PREP-006): the count of distinct objects, faces (portrait or initials) that bring the object onto the Canvas and select it, and a chip per Section ("Ironshore research · whole section"). + brings the selected cards in.
- **Checklist** (PREP-007): real checkboxes (done items are struck through) and "N open". + adds an item; × removes one on hover or focus.
- **Readiness** (PREP-010): "Readiness · 2 open items, nothing blocking". With no open items, the line names the first soft warning instead. Mark ready toggles Ready. Enter Stage moves the Session to in play and refreshes; it works from planned too, so sparse prep never blocks.
- `use-prep.ts` now holds the whole Prep, optimistic with revert on refusal. `PrepControls.absorb` still takes beats the Librarian writes.
- Glyphs downloaded from Figma: sessions, collapse-left, edit, plus, stage, focus, close. The shared carriage header is sized to the frame for the prepare variant only.

**Prep lens** (PREP-003)
- "Prep lens · 9 in Session 12 context · others dimmed", centred over the Canvas. × turns it off for the visit.
- Cards not in context recede (on Ironshore, the Bell event). Focus and a selection's ties still take precedence.
- No lens when nothing is in context.

**Librarian reads the Session** (PREP-009, by a relic-implementer)
- `Vantage.sessionId`. The server resolves it only among the current world's Sessions.
- The brief's Tonight section gives the Session, brief, scenes and beats, context (Sections with their members) and open checklist items.
- The plan tool can place a beat into a named scene.
- The carriage shows "Reading Session 12" and the composer scope "Session 12".

**Server actions**: setScene, removeScene, reorderScenes, setContextEntry, removeContextEntry, setChecklistItem, removeChecklistItem, and moveSession (revalidates). `setBeatAction` and `reorderBeatsAction` take a scene.

**Blank** (SGA-009): Prepare Session 1 opens a sparse Prepare with no AI generation. Checked in the dev app: added a scene, a beat and a checklist item, marked ready, entered Stage, and everything persisted across a reload. Blank was reset afterwards.

**Divergences from 64:69**
- The first scene opens by default (the frame shows the third). There is no persisted "current scene" in Prepare.
- Faces include initials for objects without a portrait. The frame shows only portraits.
- Checklist has a + (the frame has none). A Blank Session needs a way to add items.
- The Canvas opens at fit, 68% (the frame is at 75%).

**Not done**
- No UI to remove something from context or to bring in a whole Section. The model and actions support both.
- No relevance cues in the UI.
- Scene place and purpose are not editable in the UI.
- After Enter Stage, the carriage stays Prepare with "In Stage" disabled until increment 4 builds Stage.

### 2026-11-21 · Goal: Desk & Session, increment 4 (Stage live, 65:509)

**Model** (migration `20261121010000_stage_runtime.sql`; port, Postgres and memory adapters, the adapters by a relic-implementer)
- **Position:** Stage position is the current scene and beat on the Session (STG-004).
- **Session Instances** (STG-010): name, kind, and an optional template object whose mechanics they run on. Session-scoped; never in the Library.
- **Encounter Flow** (STG-009, STG-012):
  - Ranked flow; Flow only or Essentials (hit points shown). One active encounter per Session.
  - Participants reference an object or an instance, with an initiative and hand-edited hit points.
  - `lib/world/encounter.ts` holds flow order, next turn (wraps into the next round) and HP clamping, shared by both stores.
- **Captures** (STG-006):
  - A Fragment capture creates an unplaced Fragment World Object.
  - A Mark needs an active recording and stores its offset.
  - A Roll stores its result.
  - Each records elapsed Session time and scene. Captures are refused unless the Session is live.
- **Recording** (STG-007):
  - Segments, plus a per-Session consent stamp that the first segment requires.
  - No audio is captured (decision 2).
  - Ending the Session stops any recording.
- `Prep.stage` carries all of it. Server actions cover every operation.

**Dice** (STG-008): `lib/mechanics/dice.ts` handles sums, several terms, keep highest/lowest, advantage/disadvantage, and success counts. Local, reported only (decision 4).

**Stage carriage** (STG-002, `components/desk/stage-carriage.tsx`, Figma 370:535)
- **Header:** "Stage", "Session 12 · 1:42:08" (a live clock), and the LIVE pill.
- **Now:** "scene 3 of 3", the scene title (click it to change scene), beat segments (click to set the beat), "Beat 2 · The bell cage is warm".
- **Encounter:**
  - "round 2 · ranked", with rows in flow order. The acting row is raised and outlined, with ACTING.
  - Hit point bars and "32 / 45" (click to edit). Instances read "Bellringer (b) · instance". Initiative is click-to-edit.
  - Next turn, a Flow only / Track hit points toggle, and End.
  - Without an encounter, the scene's characters can start one.
- **In this scene:** a rail of the scene's place and every object its beats name. Click locates; double-click opens Focus.
- **Captured:** fragment, pin or stack glyph; "Marked: …"; relative time.
- **Live actions:** Capture, Mark (only while recording), Roll (shows the result and keeps it in Captured), Rec (a consent prompt the first time, then "Rec 0:42"), End.
  - End confirms, then shows "Session ended · Settlement starts in 0:58 · Undo". After the minute it goes to `/settlement?session=…`.
  - `/session/…` keeps a played Session on Stage while the undo window is open.

**Workspace**
- The Prepare dock becomes the Stage dock when the Session is live (PREP-010).
- The Stage lens softens what is outside the scene, the encounter and the context (STG-003). Stage shows no pill.
- Primary activation from either carriage now only locates and selects (STG-005); it used to open Focus too. Opening a participant lands Focus on its mechanics (STG-013).

**Reference moment**
- `lib/fixtures/worlds/ironshore/live.ts` plays a seeded Ironshore to 65:509 through the port:
  - Session 12 started, at Night at the Spire, beat 2;
  - a "Bellringer (b)" instance;
  - the encounter at round 2 with Kael acting;
  - recording on, a mark and a capture.
- It is used by `Worlds/Desk › IronshoreStage` (`parameters.moment: "stage"`) and by `pnpm world:reset ironshore --stage`. The base world stays at the Prepare frame.

**Checked in the dev app at 1440 in Lamplit**
- The Stage frame.
- Double-click opening the Bellringer's mechanics in Focus.
- Capture and Roll.
- End, then Undo back to live (recording stopped).
- End, then the window closing and Settlement opening.
- Ironshore was reset to its planned base afterwards.

**Divergences from 65:509**
- The clock reads real elapsed time, not 1:42:08.
- The scene rail shows what the scene's beats name (the Spire, the Bell, the Bellringer, Marr), not the frame's four faces.
- The Bellringer has no portrait, so it shows initials.
- Long names truncate in the 312px dock ("Bellringer (b) · instan…").

**Not done**
- Done since: Focus centred in Stage (65:742), recorded below. The full docked Focus (level 3), reached from its more button, still shows the sheet's hit points rather than the live ones.
- No Follow Encounter.
- No instance creation in the UI. The model and actions support it.
- No closing note at End.
- No pause or resume for recording.
- No Librarian Stage context beyond PREP-009.

### 2026-11-21 · Increment 4 finished: Focus centred in Stage (65:742)

- **Opening it:** double-click a participant in the Encounter (or Shift+Enter on it) to open the Encounter Reference (STG-013 level 2). It sits centred over the Canvas between the carriages, 420 wide.
- **Header:**
  - the current scene to return to;
  - the as-of chip ("Now · after Session 11");
  - Open in Builder (pencil);
  - full Focus on Mechanics (more);
  - close. Escape also closes it.
- **Body:**
  - the name and "CR 3";
  - AC, Speed ("30 / swim 30") and Init;
  - the Hit points track;
  - "On its turn": actions, bonus actions and reactions, with each dice expression a button that rolls into Captured;
  - one line of defences.
- **Live hit points:** the track reads the encounter's live hit points (32 / 45), not the sheet. Click the value to edit it; the encounter row follows. Nothing writes back to the World Object.
- **Where the data comes from:** `lib/world/encounter-reference.ts` projects any mechanics profile plus the live values. `tests/encounter-reference.test.ts` reads the seeded Bellringer exactly as Figma draws it.
- **Where it renders:** the panel portals into a slot over the Canvas (`#stage-focus-slot`), so the Stage carriage keeps owning the live state.
- **Checked:** in the dev app at 1440 in Lamplit, the layout, rolling 1d6 + 3, editing hit points (Focus and row agree) and Escape. `Worlds/Desk › IronshoreStage` covers opening it, the live values and Escape.
- **Not done:** back and forward through Focus history. The Stage Focus has one participant at a time, so the frame's chevrons are omitted.

### 2026-11-21 · Goal: Desk & Session, increment 5 (finish)

**Launchers (D38)**
- Folded Prepare and Stage are each their own launcher at 20,76, 46 tall, with the same unfold and fold motion as before. Each carries its carriage's own mark (Figma 21:53: the launcher is the folded carriage).
- Prepare's mark is now the sessions calendar (Icon/sessions, 18:87) everywhere `CarriageIcon` draws it, in place of the old book. The header and launcher cannot disagree.
- Stage keeps the pulse.
- Neither launcher shows LIVE. Figma's launcher has no live state, so Stage's LIVE and clock are visible only unfolded.

**Lamplit pass** at 1440, checked in the dev app:
- the resting Desk (28:1876, increment 1);
- Prepare (Session 12), both themes;
- Stage (65:509), both themes;
- the centred Focus.

One fix: Rec no longer shows a pressed background while recording. The red dot and its clock carry it, as in 370:350.

**1024 pass**, checked in the dev app in Lamplit:
- **The Desk at rest:** fits at 52%.
- **Prepare:** fits lower, so cards show their marker face (portrait or emblem plus name). The panel scrolls its body; the lens pill and View Controls (compact) fit.
- **Stage:** same, and the centred Focus (420 wide) fits between the carriage and the right edge.
- **Blank's first Desk:** reads cleanly.
- A screenshot taken during the fit can catch the card-to-marker crossfade mid-way. The settled view is clean.

**Catalogue:** one Haiku mechanic pass added a dated "Implementation note" to each entry touched by increments 2–4: PREP-001–007, 009, 010, SES-001, STG-002–010, 012, 013, 015, and SGA-009.

**Goal status:** increments 0–5 are done. What remains, and why, is in the "Not done" lists of increments 2–4 and in the limitations below.

## Known limitations

Corrected 2026-12-20. Chronicle, Weave and Ripples were replaced by the Story canvas (`story-canvas.md`). Settlement now reads and saves real Sessions.

- Ties: inverse predicates fall back to the registry's phrasing.
- Phone and tablet touch: being designed by the GM in Figma (pages 14 and 15). Not started here, on their instruction.
- The dev database still holds ~8,650 throwaway worlds written by test runs before the `relic_test` split. They are unreachable from the app; cleaning them is a manual delete.
- Older stories still use the Drowned Coast fixtures (`object-fixtures.ts`); they move to Ironshore as each increment touches them.

### 2026-12-20 · Desk overview (D41, Figma 425:7121)

Below 15% each Section is a token of constant screen size: name, count, top card. Each pair shares one thread, heavier for more relationships; counts and ports show while an end is pointed at. Proposals never join a count. Double-click or Enter goes in. A Section stays open while the selected card, or one it is tied to, is inside. Tie strokes and hit areas now hold their screen size at every zoom; `non-scaling-stroke` ignored the Canvas's CSS transform.

### 2026-12-20 · Pages 02, 03 and 09 compared frame by frame

Earlier entries checked these pages against the build notes. Comparing the frames themselves showed parts that had never been built to the design. Built now:

- **Library (67:756):** rebuilt as a full surface with its own navigator, list and card views, narrowing chips and Focus beside it.
- **Expanded card (28:921):** one component for every family, with the fact strip and ties. The old per-family faces are deleted.
- **Card faces (49:69 §10):** Full art, Editorial and Compact, chosen per card in the Builder.
- **Far cards (49:69 §9):** keep the card's composition; long names wrap and clamp by line.
- **Focus (28:1214):** full-width picture, sticky tabs, ruled Essentials, then relationships, threads, history and sources, each linking to its tab. A read-only preview while the Builder is open on the same object.
- **Builder (28:1525):** role line, ruled essentials, framed blocks, a grouped add menu, "Ask about selection".
- **Selecting a card (49:69 §8):** in Settings.
- **Overlaps:** view controls stay clear of Focus and the tools; the card's hover actions no longer cover its name while it is in Focus; the scene opens clear of the rail.

Left out at first, built later the same day:

- **"Now · after Session" in Focus:** a quiet pill beside the type label. Every Focus on the Desk is read at Now.
- **Follow the keyboard:** Alt+arrow walks the selection to the nearest card that way, and Focus follows after a 240 ms rest. Plain arrows still move cards. The canvas only pans when the next card is out of view.
- **Pinning Focus:** a pin in the header while "Open in Focus" is on, with "Following paused" while it is pinned or holding unsaved writing. Unpinning catches up with the selection.
- **Card face for a Board:** in the canvas view menu, "Cards on this board". A card's own choice wins; "The board's choice" in the Builder hands it back. Compact cards close up around their one line.
- **Template builder (MEC-004, 62:69 §4):** `/settings/templates`, linked from Settings and the Builder's template panel. Palette, full/half/third grid, and a preview as Card, Focus or Encounter with example values. Sheets copy a template, so editing or deleting one never changes a character.

Both the Board face and saved templates need migration `20261220010000`.

### 2026-12-20 · Ended and Revealed ties (Tie 448:1441, Relationship Row 50:191)

A relationship can now end without being removed (REL-007), and Focus offers to show a tie the Board leaves out (REL-006). Relationship rows follow the Figma row: face, name, predicate; the edit actions appear on hover or focus. Needs migration `20261221000000`.

### 2026-12-20 · Generated pictures

Checked with a real picture: medium quality at 1024 × 1024, about $0.014 each. Quality is fixed, because the service's own choice can cost several times more. `RELIC_ART_MICRODOLLARS_PER_IMAGE` in `apps/web/.env.local` turns pictures on and is what each one reserves; the real cost is what counts afterwards. A picture with no brief from the Librarian is painted from the record's own description, never its notes.

## Open questions

- D38: launchers outside Desk.
- D28 lists no Current for a Board; the code marks Boards.
