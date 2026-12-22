# Phase 5 · catalogue proposals (the Braided Current)

These are **proposals only**. The canonical catalogue (`V2 Components/Component Catalogue`) is unchanged.

They amend `phase-4-catalogue-proposals.md`. Where a section here names a Phase 4 section, it replaces that section's contract. Phase 4 sections not named here stand as written.

Evidence is in Figma `EOiLM01EOGgDKp0rvaud6d`:
- Explore · Braided Current (151:112; evaluation 152:112);
- Narrative · Braided System (154:112).

Interaction evidence is in Storybook "Lab/Braided Current (prototype)".

## A. The Storyboard as a Braided Current (amends Phase 4 §1)
- **Contract.** The default projection is a braided Current.
  - Each Thread keeps a stable lateral lane around a calm, near-straight Spine.
  - Strands are computed from Thread membership and Story order.
  - Threads touch only at the Story Beats they share.
  - Lanes open out where little happens and gather where Threads meet.
  - Story order is a loose drift Relic proposes. It is never columns or dates, and order is never read back from position.
- **Layout.** Relic proposes lateral order by minimising real crossings. A crossing between Threads that meet at a beat is not counted.
  - Horizontal room is spent where Threads change course: maximum slope about 0.55 at distance.
  - Futures gather closer than history, without changing Story order.
- **Authority.** Saga-owned presentation (as Phase 4 §1). Positions never become World truth.

## B. One meaning per visual channel (new)

| Channel | Means | Never means |
|---|---|---|
| Position along the flow | Story order (loose drift) | Columns, dates |
| Height / lateral order | Arrangement; stable lane | Relationship, rank |
| Strand | Thread membership (computed) | Anything hand-drawn |
| Strand weight | Thread role (Spine heavy, Threads fine) | Quantity, importance |
| Line style | Planning state: ink told, dawn at Now, dots could be, whisper hairline quiet, ghost dots set aside | Pencil/Ink, authority |
| Opacity | Attention (follow, hover, whisper at density) | State |
| Curvature | Change (gathering, parting, making room) | Decoration |
| Touch, side by side through a beat | The Threads share that beat | Proximity |
| Bridge (paper gap) | Crossing without meeting | Anything |
| Beat size | Consequence (1–3) | State |
| Beat shape | Planning state (Beat Mark) | Consequence |
| Colour | World Object family (presence); orange selection or follow; amber workflow | Thread identity, state |
| Lit moment | ≥3 Threads meet within a story step (computed) | A stored group |

## C. Routing grammar (new)
- **Shared beat.** Strands gather to it, pass through side by side and part again. When three or more Threads share a beat, it is drawn as a **gate**: a capsule whose length counts the Threads.
- **Ribbon.** Two Threads travel tight only between two beats they both share. Elsewhere they keep a lane gap, so proximity never implies co-travel.
- **Bridge.** An unavoidable crossing gets a paper gap on the lesser strand. The Spine is always over.
- **Quiet stretch.** If a Thread has no beat for more than five story steps, it submerges to a whisper hairline and resurfaces with an open tick.
- **Resolved.** An endcap follows the last told beat. A later possibility stays dotted.
- **Set aside.** A ghost pile hangs from the beat that displaced it, and stays restorable.
- **Out of order.** A beat dragged before its predecessor keeps its Story order; the strand loops back to reach it.

## D. Now frontier (amends Phase 4 §10)
- Each strand changes character as it crosses Now: ink, then long dashes, then dots (the dawn). The field beyond Now pales: `surface/canvas` at 40%, with a feathered edge.
- There is no divider line.
- The Now marker sits in the chapter band above the dawn, with a caret and a notch on the Spine.
- Dotted futures thin as speculation grows. Line style carries this, never opacity.

## E. Layout ownership (amends Phase 4 §2)
- **Proposing a new beat.** It goes between its Story-order neighbours on its Threads, nudged to a clear spot. No established position moves, and the strand re-routes through it. Prototype and Figma §4 show this.
- **Pins.** Any beat can be dragged; a drag pins it.
- **Relax.**
  - It is explicit: a preview with ghosts, then apply or cancel, all undoable.
  - It only moves unpinned beats crowding a pin. "Relax · include pinned" returns everything to proposed positions.
- **Moments.** A moment can be dragged as one unit; its beats pin together. Relax works within a moment.
- **Scale.** Re-layout must be incremental at scale: about 183ms at 300 elements and 1.4s at 1,500 beats when recomputed whole.

## F. Moments (new)
- A moment is computed: three or more shared beats within a story step of each other that share Threads.
- It is drawn as a lit island, with its cast hung beneath (Object Refs for World Objects in two or more of its beats) and a computed name ("4 Threads meet").
- Moments are landmarks and the unit of aggregation. They are never stored groups or Relationships.
- **Open question:** may the GM name a moment, and would the name persist?

## G. Presence (amends Phase 4 §9)
- **At rest,** presence appears only inside moments: the cast row, plus family washes in the island.
- **On hover or selection of an Object Ref,** every beat the World Object takes part in lights in its family wash, and Threads that never touch it recede to 30%.
- **The Cast lens** is the deep view. It adopts the cast rail from Explore B: one row per World Object, with a dot where it takes part, aligned to the Current.
- Presence is computed. It is never a Relationship or a second record.

## H. Representation ladder (amends Phase 4 §5 and §11)
- **Thresholds are unchanged:** <15%, 15–60%, 60–85%, ≥85%. Proposal: widen Cluster to 55–85%, because the prototype crosses it in one wheel notch.
- **Geometry.** World geometry never moves between rungs. Strand weight scales with (zoom/10%)^0.4, and dotted futures with ^0.2.
- **Cards.** At the Cluster and Card rungs, a card is anchored on its Beat Mark (mark centre at 24, 25 on a 264px card).
  - Its Thread enters and leaves at ports on the mark row, clamped to half the gap to the Thread's neighbours.
  - When cards overlap horizontally, the facing edge (top or bottom) is the port.
  - Other Threads dodge the card.
  - A card that would collide stays a chip until there is room.
- **Furniture.** Moment glows and cast rows give way to cards.

## I. Possibility Stack with strands (amends Phase 4 §8)
- **Gathered.** Incoming strands meet the stack. The stack shows paper edges and a count.
- **Fanned.** Dotted tines run from the stack to each alternative card, with the fork question above and a Gather control.
- **After Settlement.** The realised way inks, and the alternatives fold into a ghost pile hanging from the realised beat.

## J. Density (amends Phase 4 §15)
- **About 300 elements.** Subtraction: the Spine and Threads touched in the last three Sessions keep their ink; the rest whisper; moments still light.
- **About 1,500 beats.** Aggregation along topology:
  - story windows of about 30 steps;
  - a bloom per Thread group per window, sized by its real beat count;
  - Threads merge into one bloom only where they share ≥3 beats in that window;
  - seven Threads inked, the rest whispered with their blooms.
- Zooming in opens blooms. There is never a screen grid.
- **Open issue.** The whisper texture is still busy at 1,500 beats. Proposal: hide whispered marks below 10% and keep only their strands.

## K. Horizon (amends Phase 4 §4, Horizon)
- **Readiness from real data:**
  - **Next session:** planned, or revised for Session 12.
  - **Within reach:** a possibility within three story steps of a told, planned or revised beat on the same Thread.
  - **Further out:** described qualitatively, never given an invented Session date.
- The camera opens on Now at the Threads rung. The past dims to 30%, and Further out sits at 55%.

## M. Phase 5.1 · Width is a count (amends B, strand weight)
- A Thread is a ribbon one strand wide; the Spine is two.
- Threads that share a stretch stack flush into one ribbon whose width is the sum of its strands. Paper hairlines keep the strands countable.
- Width never measures importance, time or volume.
- The channel table row "Strand weight" now reads:
  - Means: the count of Threads sharing the stretch (the Spine counts two).
  - Never means: quantity, importance, time.
- Evidence: Explore · Flow geometry (181:114), decision A; Narrative §9.2 (184:969).

## N. Phase 5.1 · Clasps (amends C, Shared beat and gate)
- A beat is a clasp across exactly the strands that share it, with a paper keyline. Thickness is consequence; shape is planning state, in the Beat Mark vocabulary.
- A clasp passes under any strand inside its span that does not share the beat, so membership stays exact without bending the braid.
- The gate capsule for three or more Threads is subsumed: every shared beat is a clasp.
- Component: Beat Clasp (189:407). The Beat Mark remains the glyph inside cards, chips and keys.

## O. Phase 5.1 · Routing (amends C and A, Layout)
- Ride: Threads stay one ribbon between beats they both share. Threads that keep meeting within about three story steps braid for the moment, and a solo beat close behind a ribbon is taken in place.
- Leave: a Thread parts soon after its last shared clasp. Threads that share their next beat leave together.
- Sweeps are quintic and flat at both ends, with a slope budget of about 0.5. They sit at clasps.
- The Spine never bends to meet another Thread.
- Lanes gather near meetings and open in quiet water.
- A forced crossing happens once, in a free stretch away from clasps; the strand then joins from its own side, under a paper bridge.
- Quiet stretch: with no beat for more than six story steps a strand thins to a pale line and tapers back (replaces the whisper hairline).

## P. Phase 5.1 · Futures (amends D)
- Past Now a ribbon keeps its width and count.
- The dawn breaks the ink into shortening dashes. A planned stretch is fine dashes; a possible stretch is a stipple with one row per strand.
- Possibility Stacks collect the ribbons they would continue.

## Q. Phase 5.1 · Cards hang from clasps (amends H, Cards)
- At the Cluster and Card rungs a card hangs on a stem from its clasp, alternating sides, with its Beat Mark over the stem.
- The flow never breaks and never passes under a card. Ports and dodging are retired.
- At the Threads rung, chips hang on short stems the same way.
- Evidence: Narrative §9.5 (186:284), Screens 03 (187:1273).

## L. Sequence (Phase 4 §4, Sequence, unchanged)
The prototype confirms the transition: the same beats travel into Story-order rows (spatial 360ms; a cross-fade under reduced motion). Selection and the camera are kept.
