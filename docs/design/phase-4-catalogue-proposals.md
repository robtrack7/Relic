# Phase 4 · catalogue proposals (Saga space)

> Phase 5 amends §1, §2, §4 (Horizon), §5, §8, §9, §10, §11 and §15 in `phase-5-catalogue-proposals.md`. Every other section stands as written.

These are **proposals only**. The canonical catalogue (`V2 Components/Component Catalogue`) is unchanged. Each proposal names its evidence in the Figma file `EOiLM01EOGgDKp0rvaud6d` and the contract a catalogue entry would hold. IDs are placeholders until accepted.

They build on the Phase 3 narrative model, which still stands (Narrative · Architecture):
- World owns objects and Relationships; Saga owns its Storyboard; Story Beat is Saga-local.
- A Beat is realised by an Event at Settlement and never becomes truth.
- Planning states are separate from Pencil/Ink and from Proposed/Pending/Settled.

The Phase 3 proposals that were never written up are included at the end.

## 1. Storyboard as the Current (supersedes the Phase 3 "Weave" storyboard)
- **Contract.** The Saga Storyboard is a spatial composition of the Saga's Story Beats.
  - Default projection is the *Current*: Story order influences position as a loose drift but never defines columns.
  - Threads are drawn as strands computed from Thread membership and Story order.
  - World Objects appear as presences computed from participation.
  - Planned and possible material is dotted beyond the Now frontier.
- **Authority.** Saga-owned presentation, like Board placement. Positions never become World truth and never travel to another Saga.
- **Evidence.** Explore · Saga Space §3; Narrative · Space System §1; Screens — Saga Space 01.

## 2. Storyboard layout ownership, pinning and Relax
- A new beat receives a **proposed position**: near its Threads, inside its Arc's reach, in Story-order drift.
- Dragging a beat **pins** it. Pinned beats never move unless the GM runs *Relax ▸ Include pinned*, which is undoable.
- **Relax** re-flows unpinned beats only. It never runs automatically.
- Moving a beat never changes Story order, Thread membership, participation or Relationships. Order is never inferred from position; a strand loops back visibly instead.
- Board Sections may gather beats inside the Storyboard and carry no meaning (BRD-007 unchanged).
- **Evidence.** Narrative · Space System §3, "How much Relic organises".

## 3. Arc reach
- An Arc (Phase 3 proposal) is drawn as a *reach* of the Current with a chapter-style heading.
- Dragging the heading moves the reach's beats together. Reaches may overlap.
- The heading pins to the top-left of the viewport while panning inside it.
- **Evidence.** Screens 01, 03; Narrative · Space System §2.

## 4. Lenses (Lens Bar)
A single Lens Bar holds four lenses, and Escape returns to the Current. All are projections; switching never alters pinned or proposed positions.
- **Current** is the default.
- **Cast** gathers the story around chosen World Objects. It is temporary.
- **Horizon** fans out what lies 1–3 Session steps beyond Now. It is Prepare's default lens.
- **Sequence** lays the same beats out in one of two orders:
  - Story order: one row per Thread. The Phase 3 Weave survives here.
  - As played: one row per Session, circles sized by consequence. This is also the Chronicle's rhythm view.
- **Evidence.** Lens Bar component 119:453; Screens 05, 07, 08; motion strips in §5.

## 5. Representation ladder for Story Beats (extends DSK-026 to the Storyboard)
Rungs switch at **11 ÷ type size**, so no text renders below the 11px floor. Switches cross-fade in place over 240ms, with 5% hysteresis.

| Rung | Zoom | What a beat shows |
|---|---|---|
| Constellation | below 15% | Beat dot sized by consequence |
| Threads | 15–60% | Story Beat · Chip at screen size |
| Cluster | 60–85% | Story Beat title card (status, summary and footer off) |
| Card | 85% and above | Full Story Beat |

**Evidence.** Narrative · Space System §2.

## 6. Beat Mark
- One glyph encodes planning state at every rung:
  - told (filled);
  - planned (ring + core);
  - played (half);
  - possible (ring);
  - revised (dashed ring);
  - set aside (dotted ring).
- An outer hairline marks a told beat that was never planned.
- State is never carried by colour.
- **Evidence.** Component 116:229.

## 7. Story Beat card (supersedes the Phase 3 Story Beat)
- 264px wide, with a hanging Beat Mark gutter. It shares the World Card's body and full-width footer rule.
- Material encodes state: told is card stock with lift, planned and played are raised, possible and revised are recessed with a dashed edge, set aside is a dotted ghost.
- Boolean rung switches: Show status, Show summary, Show footer.
- **Evidence.** Component 118:418.

## 8. Possibility Stack (supersedes the Phase 3 Fork)
- **Gathered:** a pile of the top beat, paper edges and a count, under the Fork question.
- **Fanned:** a readable hand, centre card on top. Lifted cards are opaque even when set aside, and can be restored (R).
- **Spread:** laid into the Current along fan curves.
- After Settlement the realised way becomes ink and the others fold into a ghost pile.
- **Evidence.** Component 119:387; Screen 03; motion strip "Fan".

## 9. Presence
- A translucent wash centred on a run of beats a World Object takes part in.
- A run breaks after a gap of more than three story steps; this value is an open question.
- Computed, never placed, never a Relationship.
- New tokens: `family/wash-warm|cool|green|rose`. Translucency is node opacity.
- **Evidence.** Component 119:400; variables 107:112–115.

## 10. Now frontier
- Where ink turns to dotted. Drawn as a soft curve with the Story Position Marker.
- Avoids occlusion by carriages without moving world coordinates.
- Advances at Settlement.
- **Evidence.** Screens 01–05.

## 11. Ports
At the Cluster and Card rungs, strands enter cards at ports on the facing edge, aligned to the Beat Mark row. A filled port means told; a ring means could be.

## 12. Compact-card actions (update to DSK-016)
- **Card Tray · Compact** attaches under a selected card. The card overlaps it by 14px, in the Expanded Card tray's material.
- Focus keeps its label and key F; Builder (B) and Connect (C) are icons.
- Selection is four registration corners around card and tray.
- Replaces the floating Rail recommended in Phase 3.
- **Evidence.** Explore · Cards §6b; components 119:454 and 119:474.

## 13. Story Beat Focus
Sections in this order:
- Realised by (Event, Settled);
- Threads it turned;
- Taking part;
- What it changed in the World (Relationships begun or ended, Thread state);
- Set aside because of it, restorable.

Footer actions: Open in Builder (B), Show in Chronicle.

**Evidence.** Screen 04.

## 14. Settlement preview (update to REV-004)
- The "after settling" preview is a crop of the Current with numbered changes:
  - inks in;
  - folds to ghosts;
  - revise;
  - Now moves.
- The Storyboard plays the reshape once when next opened (attention 480ms; reduced motion is a 120ms cross-fade with a toast and Undo).
- **Evidence.** Screen 06; motion strip "Settlement".

## 15. Density behaviour
- **About 300 elements.** Inked: the Spine plus Threads touched in the last three Sessions. The rest whisper at about 14% and ink on hover or filter.
- **About 1,500 beats.**
  - Beats aggregate into density blooms per Thread × Arc reach.
  - Threads that travel together bundle into ribbons.
  - Zooming in opens blooms in place.
- Implementation note: bin along Threads and reaches. Screen-grid binning reads as a dot matrix (Narrative · Space System §4).

## Phase 3 proposals still pending
These come from Narrative · Architecture §1 and still stand:
- **Storyboard** (as amended by §1 above).
- **Arc.** A Saga-local span of the story.
- **Story Beat.** A Saga-local possible development.
- **Fork** (renamed Possibility Stack in §8).
- **Spine.** A role a Thread plays in a Saga, not a new family.
- **Event → Beat "realises" link.**
- **Scene "drawn from" Story Beat link** (PREP-005).
- **Rail order for Saga destinations.**
- **The "Focus follows selection" setting** (Explore · Cards §8).
