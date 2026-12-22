---
id: LBR-008
status: active
kind: domain
authority: current
system: SYS-13
family: grounding-memory
storybook: none
depends_on:
- LBR-009
- LBR-010
- PLT-010
---

# LBR-008 — Semantic Capability & Tool Registry

Parent: [[SYS-13 — Librarian]]

## Purpose

Defines product-semantic capabilities the Librarian can invoke without exposing raw infrastructure, pixel coordinates, SQL, credentials, or unrestricted mutation.

## Capability families

**Navigation** — open/Focus object, locate on Canvas, open Source/page, open Session.

**Canvas** — create/move/group/arrange Placements, around one card or by their Relationships, create Board Section, show semantic Relationship, switch Board.

**World** — create/edit/archive allowed World Objects, create/end/edit Relationships. Build a place in full, inside its parent and joined to its neighbours. Join many Records at once in Pencil; a fact already recorded is only replaced through review.

**Story** — sketch new Scenes; on planned Scenes, reword, add and reorder Beats, link cast, set conditions, Threads, Sagas and stacks. Track a pressure that builds while nobody acts. Established history is never changed.

**Artwork** — reuse a picture from the world, or request a generated one. Every generated picture goes through the world's picture style and a framing for its kind (portrait, creature, place, item, emblem, top-down map); the GM can edit the style or turn it off, and the exact words sent are kept with the picture. A requested picture replaces one Relic painted unasked. Replacing one the GM chose, or painting for a Record in Ink, waits for review. Never from the web.

**Session** — prepare planned Scenes from the story in story order, or fill a Session that is only planned from what happened last time, advance to the next Scene, run an Encounter as the GM directs, write live notes into the Session's captures; add/remove prepared references, create/reorder Scene/Beat, create Session Instance, add/remove Encounter Participant, change Encounter Flow, capture Fragment.

**Settlement** — revise Story Change, settle allowed changes, resolve Session Instance, revert/correct settlement.

**Retrieval** — search, retrieve Source, inspect temporal history, retrieve rules reference.

## Capabilities by screen

Each screen (Desk, Prepare, Stage, Story, Settlement) offers only the capabilities that belong to it, with a short playbook on how to use them well there. Search is offered everywhere. Settlement offers no capability that settles.

## Semantic abstraction

The Librarian requests intent-level operations such as `Arrange these Characters by faction.` The application owns geometry, snapping, collision, validation, permissions, and persistence. The model is given a written description of the screen, never a screenshot or coordinates.

## Permissions and authority

Every capability remains subject to RLS/authorization, [[LBR-009 — Intent, Authority & Autonomy Gate]], current scope, temporal/version validation, and protected-action policy.

## Relationships

- [[LBR-009 — Intent, Authority & Autonomy Gate]]
- [[LBR-010 — Action Planning & Change Sets]]
- future backend/tool execution layer

## Platform executor owner

Registered tools are implemented/validated through [[PLT-010 — Librarian Task Runtime & Semantic Tool Executor]]. Models never gain direct SQL/database authority.

## Handoff

Implement **LBR-008 — Semantic Capability & Tool Registry** as the bounded semantic API the model can plan over.
