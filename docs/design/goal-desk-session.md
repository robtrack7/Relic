# Goal: the Desk, at rest and in Session

Status: planned 2026-11-21. Follows increments 1–9 (`implementation-progress.md`, branch `feat/figma-design-implementation`).

## Goal statement

Bring the Desk and the Desk in Session (Prepare and Stage) to a working implementation of Figma `EOiLM01EOGgDKp0rvaud6d`, page 02 Desk & Session, built on the shared components of page 06. Two reference environments make every state testable: **Blank** (a new world with nothing in it) and **Ironshore** (a fully built world and Saga with at 75 fully build entities - locations, npcs, players, factions etc. and 25 fragments - you will need to spawn a haiku agent to flesh out all of the things, blurbs, stats and mechanics etc. to work alongside you in this - you job is the real work - its job is to fill it out as if a user actually built a word with it). Work one increment at a time. For each increment, build the behaviour, components and the data that drives it first, then the presentation, so that when it is done it looks like Figma because the system produces that view. Every increment is visible in Storybook in both environments and in the dev app, and is checked against Figma at in fullscreen.

## Figma targets

| Frame                              | Node    | What it fixes                                                                                                             |
| ---------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------- |
| 01 Desk — Rest                     | 27:2    | Populated Desk: card kinds, Board Section, ties with labels, launchers, status line                                       |
| 07 Desk — Rest · Lamplit           | 28:1876 | The same in Lamplit                                                                                                       |
| 02 Desk — prepare & Librarian open | 28:299  | prepare carriage live beside the world; View Controls placed per D33                                                      |
| 10 Prepare · Session 12            | 64:69   | Prepare carriage, Prep lens on the Canvas, Librarian on the Session                                                       |
| 11 Stage · live · Lamplit          | 65:509  | Stage with Focus centred: live mechanics                                                                                  |
| Board Sections §1–§4               | 57:69   | Section arrangements, states, collapse motion, rules                                                                      |
| 06 Shared Components               | 23:281  | Launcher, Rail, Top Bar widths, Tool Dock, View Controls, Workspace Status, controls, carriages, Focus, Composer, Builder |

Settlement (210:2530) is already built. This goal connects to it but does not rebuild it.

## Where the code stands

- The dev app reads one world (`SOLE_WORLD`) from local Postgres. That world is empty. Integration tests write into the same database: about 10 000 objects across hundreds of throwaway worlds.
- Storybook uses `OBJECT_DESK` / `OBJECT_WORKSPACE` ("The Drowned Coast", Blackwater names). The Saga and Settlement use `IRONSHORE`. These are two separate fictions, and the Figma screens show only Ironshore.
- Prepare exists (`prep-rail.tsx`, `use-prep.ts`). Its model is a flat list of beats, with no scenes, context collection, checklist or readiness.
- Stage on the Desk is a placeholder ("No active session"). `carriage.fixtures.tsx` holds a static Stage that does nothing. Nothing about a live Session is modelled: clock, scene position, encounter, instances, captures, End.
- Shared components that exist: Button, IconButton, ButtonGroup, Toggle, Segmented, SearchField, FloatingSurface, the carriage parts (shell, header, section, launcher, empty), Rail, Top Bar, Tool Cluster, View Controls, Selection Toolbar, Minimap, Mechanics stat block, Builder and Focus.
- Shared components with no standalone component yet: Workspace Status, Status mark, Maturity mark, Kbd, Wordmark, Tooltip, Board Selector, Top Bar width variants, View Controls compact.

## Increments

Each increment ends with Storybook stories in both environments, a check against Figma (Daylight, plus Lamplit where Figma has it), focused tests for the confirmed behaviour, and a log entry in `implementation-progress.md`. Shared components are built when an increment first needs them, never ahead of that.

### 0 · Two environments

1. **World fixtures as data** (`lib/fixtures/worlds/`): `blank` and `ironshore`, each one `WorldFixture`. It holds the objects with their representations, claims and relationships; the Desk composition with its layout, Sections and stacks; Boards; Sessions 1–12 (1–11 played, 12 planned with its prep); the Saga; encounter participants and stat blocks.
   - Ironshore's content comes from the Figma frames above, from the existing `IRONSHORE` Saga and from `ironshore-session-11.ts`, merged into one fiction.
   - The Drowned Coast fixtures are retired as stories move over.
   - The portraits (Kael, Mara, Aldren, Ansel, Oske, Pell), the bell and the ledger are exported from Figma into `public/world/`.
2. **An in-memory `DeskRepository`.** It implements the same port as Postgres, loaded from a fixture, so stories exercise real behaviour instead of per-story mocks. It is also the seed path.
3. **Storybook**: a toolbar global, *World: Ironshore | Blank*, applied by a decorator, so every screen story renders in either world.
4. **Dev app**:
   - Both worlds get fixed IDs, and `pnpm world:seed` / `pnpm world:reset <name>` write them through the repository port.
   - The app opens the world chosen by a dev-only switcher in the Profile menu (a cookie), with Ironshore as the default. `SOLE_WORLD` becomes `currentWorld()`.
   - Integration tests move to their own database, so they stop writing into the dev worlds.

Done when `/` shows Ironshore's Desk from Postgres and switching to Blank shows the empty first Desk. The same two worlds render in Storybook.

### 1 · Desk at rest (27:2, 28:1876)

- One World Card per kind, matching the frame:
  - character, with portrait and PC badge, "played by", fields and relationship faces;
  - faction, with monogram, quote and Members;
  - artifact, with image and holder;
  - source, with thumbnail, page count and confidence;
  - event, with date and place;
  - thread, with state, open question, progress pips and "moved in Session 11";
  - fragment.
- Board Section (BRD-007) as in 57:69 §2–§4. Ties with labels ("sworn to", "records") from real relationships.
- Workspace Status ("9 cards · Saved"). Launchers folded at rest.
- Blank shows the first-Desk empty state (SGA-003, DSK-030, DS-SCN-EMPTY).
- New shared parts: Workspace Status, Status and Maturity marks, Wordmark, Tooltip.

### 2 · The Session model

- Scenes holding beats (PREP-005).
- The Session context collection (PREP-006): objects or whole Sections.
- Checklist (PREP-007).
- Readiness (PREP-010).
- A Session number.
- Lifecycle: planned → ready → in play → played, with End and Undo (STG-015).
- A migration, the repository port and both adapters. No UI beyond the existing rail until increment 3.

### 3 · Prepare (64:69)

- The Prepare carriage (PREP-002) as in Figma:
  - Session brief (PREP-004);
  - Scenes & beats with the current scene opened;
  - In context, with faces and a Section chip;
  - Checklist;
  - Readiness;
  - Mark ready and Enter Stage.
- Prep lens on the Canvas (PREP-003): "9 in Session 12 context · others dimmed", with a dismiss control.
- The Librarian reads the Session (PREP-009).
- Blank: preparing Session 1 (SGA-009).

### 4 · Stage, live (28:299, 65:509)

- The Stage carriage (STG-002):
  - LIVE with the Session clock.
  - Now: scene x of y, beat progress and the current beat (STG-004).
  - Encounter (STG-009, STG-012):
    - initiative order, Acting, HP bars;
    - Next turn, and Flow only;
    - instances such as "Bellringer (b) · instance" (STG-010, STG-010A).
  - In this scene, the entity rail (STG-005).
  - Captured (STG-006).
  - The action bar: Capture, Mark, Roll (STG-008), Rec (STG-007), End.
- Focus centred in Stage with live mechanics (STG-013).
- The Stage Canvas view (STG-003).
- End hands the played Session to Settlement (`/settlement`). The real change set is gathered in a later goal.

### 5 · Finish

- Lamplit across every frame and a 1024 pass.
- Carriage launchers on Prepare and Stage follow D38.
- Catalogue notes for the entries touched, via one Haiku mechanic pass.

## Decisions

1. **How the environments are separated.** Recommended: one local database holding two seeded worlds, plus a dev switcher. 
2. **Recording (Rec).** Recommended: the control, the consent prompt and the elapsed state, with no audio captured in this goal. Real recording means storage and consent work of its own.
3. **One reference fiction.** Recommended: Ironshore everywhere, and the Drowned Coast and Blackwater fixtures retired.
4. **Dice (Roll).** Recommended: local rolls, written to Captured. No ruleset engine.

## Out of scope for this goal

- Gathering a real Settlement change set.
- Narrative persistence.
- Boards beyond what the Desk shows.
- Library.
- Phone widths.
- Weave and Chronicle work.
