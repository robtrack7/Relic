---
id: CHR-004
status: active
kind: surface
authority: current
system: SYS-14
family: chronicle-interface
storybook: scene
depends_on:
- APP-005
- CHR-006
- CHR-005
- DS-TRUST
platforms:
- web
---

# CHR-004 — Chronicle Workspace State

Parent: [[SYS-14 — Chronicle & Temporal Model]]

## Purpose

Defines Chronicle as the human-facing temporal lens over the living world.

## Entry

Entered through [[APP-005 — Current Context Control]], Event/Object history, Recent Change Trace, temporal deep links, or Librarian navigation.

Story is a destination in the Navigation Rail. History is not a separate one: it is the left of the same canvas.

## Workspace composition

Primary:
`Chronicle workspace | Librarian Carriage`

Chronicle may use the normal central Desk/workspace host and global shell. It does not need a permanent left carriage merely for symmetry.

## Viewport chrome

Top-left/upper frame: normal Relic shell + Current Context.

Chronicle-local: [[CHR-006 — Story Position Control]], stream/filter/jump affordances as needed.

Right: normal Librarian Carriage when open.

## Use

Chronicle lets the GM:
- move through meaningful story history;
- inspect Events/Story Changes;
- select affected World Objects;
- open an object as-of a story position;
- compare positions;
- return cleanly to Now/prior Desk context.

## State continuity

Entering Chronicle should preserve the originating Board/view. Historical Focus opens over/in the Chronicle context and returns to it rather than destroying navigation history.

## Appearance & behaviour

Editorial narrative history, not a project-management timeline or Git log. Favor readable sections, Sessions/Events, whitespace, typography, and restrained temporal marks.

## Implementation latitude

Chronicle renders as a spatial surface: the Story canvas. Preserve the information hierarchy and navigation contracts rather than freezing an early pixel layout.

## Relationships

- [[CHR-005 — Chronicle Stream]]
- [[CHR-006 — Story Position Control]]
- [[CHR-012 — Temporal Deep Links & Return Context]]
- [[LBR-001 — Librarian Carriage]]

## Future player projection

Future [[PUB-007 — Player Chronicle Projection]] filters this same Chronicle/Temporal model through publication permissions rather than creating a separate player chronology.

## Handoff

Build **CHR-004** on the existing workspace shell; avoid creating a separate application shell or persistence model for Chronicle.

## Implementation note (2026-12-20)

The Story canvas (`/narrative`, navigation label Story) is the one temporal workspace. It replaces Chronicle, Weave and Ripples as three destinations, by GM decision; the behaviour is in `docs/design/story-canvas.md`. This contract's history duties live on that canvas:

- What happened sits left of Now, drawn solid; plans are dashed and possibilities dotted. Played scenes can fold into one block per session. Events with no story position wait on the shelf; placing one on the canvas is arrangement only and never dates it.
- Right of Now, the GM can mark where each coming session might end and say in a line what it is for. This is a sketch: it creates no session. Prepare shows what was planned for the session it opens, and the Librarian is told.
- Looking back is dragging Now left. It settles on the end of a session, veils everything later, changes nothing and offers Return to now.
- A settled record keeps its words until it is corrected through [[CHR-011 — Historical Editing, Correction & Retcon]], whose carriage opens beside the canvas with its consequences shown.
- Scenes, their lines and their beats are the world's `story_items` and `story_links`. Position, colour, folds, sagas (named groups of threads), the shelf and What if belong to `story_canvas`, one row per world, so arranging never changes what is true. Edits save by revision; two open canvases merge, and a stale save never overwrites newer work.
- The earlier views' data is kept. Consequences planned on a Thread appear as scenes and become items of their own the first time they are edited or joined to.

Code: `apps/web/components/story/`, `apps/web/lib/story/`, route `apps/web/app/narrative/`.
