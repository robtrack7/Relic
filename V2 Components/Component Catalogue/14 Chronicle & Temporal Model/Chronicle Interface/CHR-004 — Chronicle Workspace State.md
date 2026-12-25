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
- Once a Saga exists, the story opens on its **top level**: a card for each Saga with its Threads faintly inside and who is in them, the Threads that belong to none beside them, and a card for scenes on no Thread. With no Saga it opens straight on the scenes. Threads are gathered by dropping them on a Saga, or by choosing several and naming one. Going in leads from Saga to Thread to Scene, and each way back leads up one. **Story** in the Navigation Rail always leads to the top, and **Desk** always leads to the world's Desk with everything in view. **Show every scene** opens the whole canvas, which is where the Librarian's sketches appear.
- A Scene can be on several Threads. The first gives it its colour and place; a dot for each shows on the card. A line takes the Thread both its Scenes share.
- A named Thread with no scene on the canvas waits in **Open threads**, beside the story, under the names of what it is tied to. It has no place in the order until it has a scene. Dragging it onto the canvas starts its first scene; dragging it onto a scene, or choosing it from a scene's menu, puts that scene on it as well.
- A Thread can be seen on its own: only its scenes and lines, with the people above and the places and things below. Anything tied to it but not in a scene yet has a dashed edge. Zooming out past it, Escape and the button at the top right go back to what it was opened from. Scenes added there join the Thread.
- A plan the story has moved past can be **Set aside**, after a Session or from its menu at any time. It leaves the path whole, with its beats, people and lines, and the path closes up around it. It waits in a **Set aside** group beside the story, or inside its scene for a beat. **Restore plan** puts it back where it was with the lines it had; **Reuse elsewhere** makes a copy on another Thread, in another scene or in the next Session. It is never history, and the Librarian is told it did not happen. The Shelf is separate: it holds loose ideas that have no place yet.
- The earlier views' data is kept. Consequences planned on a Thread appear as scenes and become items of their own the first time they are edited or joined to.

Code: `apps/web/components/story/`, `apps/web/lib/story/`, route `apps/web/app/narrative/`.
