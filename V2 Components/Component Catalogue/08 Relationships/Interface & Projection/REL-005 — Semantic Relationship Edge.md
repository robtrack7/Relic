---
id: REL-005
status: active
kind: component
authority: current
system: SYS-08
family: interface-projection
storybook: component
depends_on:
- DSK-015
- REL-003
- DSK-029
platforms:
- web
---

# REL-005 — Semantic Relationship Edge

Parent: [[SYS-08 — Relationships]]

## Purpose

Renders a Board-visible projection of a Semantic Relationship. It must remain clearly distinct from [[DSK-015 — Decorative Connector Edge]].

## Context & placement

Lives in Board/canvas coordinates and visually connects the relevant current Placements. The edge represents a persistent Relationship but is itself only a Board-local projection.

## Anatomy

- edge path;
- relationship label;
- endpoint anchors;
- optional direction indicator;
- selection/hover state;
- optional bundled/multiple-relationship indicator;
- proposal treatment where applicable.

## Appearance

Semantic edges are restrained, precise, and meaning-first: clear relationship label, controlled line geometry, and direction only where meaningful. Decorative connectors remain looser/editorial/annotation-like and have no semantic query meaning. The two systems must never be visually ambiguous.

## Direction

Do not show arrowheads merely because storage is directed. Relationship Type determines whether visual direction is meaningful. `member of` can benefit from direction; `allied with` is symmetric.

## Multiple relationships

Two objects may have several simultaneous Relationships. Do not render parallel spaghetti edges by default. Prefer one bundled edge such as `3 relationships`; selecting/deepening reveals the individual relationships. If one Relationship is foregrounded, show its semantic label directly.

## Interaction

Selecting an edge can expose semantic phrase, edit, history, provenance, and `Hide on this Board`. Editing semantic meaning invokes [[REL-003 — Relationship Composer]]. Routing/label-position edits remain Board-local where supported.

## Proposal state

Librarian/System proposed Relationships render through [[DSK-029 — Canvas Proposal Layer]] using dashed/ghosted treatment until accepted.

## Relationships

- [[REL-006 — Board Relationship Projection]]
- [[REL-003 — Relationship Composer]]
- [[DSK-015 — Decorative Connector Edge]]
- [[DSK-029 — Canvas Proposal Layer]]

## Handoff

Build **REL-005 — Semantic Relationship Edge** as the precise, labelled, optionally bundled Canvas projection of persistent Relationship identity.

## Implementation note (2026-11-21)

- Rendered as Ties (Figma `Tie` 448:1441; D40–D43). Geometry is procedural and never stored: side ports in ordered columns (22 px pitch at 100%, 14 px at 50%, never under 12), one cubic per tie leaving horizontally, top or bottom ports only past half horizontal overlap, C-curves when the facing side points away, no arrowheads.
- Tiers: Selected (the focal card's ties, ink 1.5 px, ring ports, compact pill reading outward from the focal card), Neighbour (ties among its company, 1 px, unlabelled), Background (0.85 px hairline), Proposal (unreviewed Librarian pencil, amber dashed, diamond bead, never hidden). Hover shows a bead and ring ports. Upper tiers cut real gaps in lower wires.
- Labels sample t in [0.35, 0.65], keep 24 px clear of cards, crossings and other labels, else fall back to a bead and tooltip. Off-screen ties of the selection dock an edge chip at the exit point. Background ties are suppressed beneath the selection and its tray; past 24 ties, Neighbour drops to Background; unrelated cards rest at 60%.
- Code: `apps/web/lib/desk/tie-layout.ts`, `apps/web/lib/desk/tie-projection.ts`, `apps/web/components/world-objects/tie.tsx`. Pull-forward is built (D42): the selection's tie to a buried stack member slides that card half its width toward the selection, and other ties into collapsed stacks wait until the selection clears (D41). Section aggregation below 15% zoom is built (D41).
- Added 2026-12-20: **Revealed** (dashed) is a tie of the card open in Focus that this Board does not draw at rest; its pill and its Focus row offer "Show on Board". **Ended** (dotted, "ended Session 11") is drawn only while Focus is on its History page.
