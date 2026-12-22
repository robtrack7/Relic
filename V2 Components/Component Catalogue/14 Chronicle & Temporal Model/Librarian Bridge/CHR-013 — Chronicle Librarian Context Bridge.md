---
id: CHR-013
status: active
kind: behavior
authority: current
system: SYS-14
family: librarian-bridge
storybook: none
depends_on:
- CHR-003
- LBR-013
- LBR-003
---

# CHR-013 — Chronicle Librarian Context Bridge

Parent: [[CHR-004 — Chronicle Workspace State]]

## Purpose

Supplies Chronicle/as-of context to the core Librarian operating layer without triggering AI simply because the GM moves through history.

## Context supplied

Where relevant/authorized:
- active Story Position;
- selected Event/Story Change;
- selected historical World Object projection;
- as-of state;
- compare positions;
- truth-layer mode;
- originating Session/evidence;
- current Chronicle selection.

## Natural capabilities

On explicit request the GM can ask:
- `What did Mara believe about Seraphine here?`
- `When did they become enemies?`
- `What changed between Session 8 and 14?`
- `Who controlled Brassgate before the siege?`
- `Why does Mara know about the Iron Deed here?`
- `This is wrong—Mara left one Session earlier.`

## Resolver rule

Librarian temporal answers use [[CHR-003 — Temporal Resolver & Now Projection]] / temporal evidence rather than searching stale prose and guessing historical state.

## Human-initiation boundary

No model call merely because the GM:
- scrolls Chronicle;
- changes Story Position;
- opens historical Focus;
- selects an Event;
- performs deterministic state comparison.

AI begins only under [[LBR-013 — Human-Initiated Agentic Work]].

## Implementation latitude

This bridge may simply extend the shared Librarian context snapshot rather than exist as a standalone runtime module. Preserve the documented context fields and invocation boundary, not file-to-class symmetry.

## Relationships

- [[LBR-003 — Context Scope & Inspector]]
- [[LBR-007 — Retrieval & Temporal Reasoning]]
- [[LBR-013 — Human-Initiated Agentic Work]]
- [[CHR-003 — Temporal Resolver & Now Projection]]

## Handoff

Implement **CHR-013** as Chronicle's contribution to the shared Librarian context contract with zero passive model invocation.

## Implementation note (2026-12-20)

On the Story canvas the bridge supplies the selected scene in full, the names and joins of the rest, pressures, loose ideas and any sketch still waiting. It never supplies positions.

Asked to build, the Librarian may first ask one or two questions with suggested answers, then calls `sketch_story`. The sketch stands on the canvas as dotted places, laid out exactly as it would be saved, and waits for the GM's Build it. It is saved in pencil in one step, carries a maker's mark until the GM edits it, and is undone as a whole while nothing has been built on it. One sketch waits at a time. "Just do it" and Autonomous mode skip the wait, never the pencil. Code: `apps/web/lib/librarian/sketch.ts`, `apps/web/lib/story/sketch.ts`, `apps/web/lib/story/sketch-store.ts`.
