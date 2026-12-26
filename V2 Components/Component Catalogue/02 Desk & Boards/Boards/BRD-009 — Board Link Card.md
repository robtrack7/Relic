---
id: BRD-009
status: active
kind: component
authority: current
system: SYS-02
family: boards
storybook: component
depends_on:
- BRD-002
- BRD-005
- BRD-011
- DS-CAN
platforms:
- web
---

# BRD-009 — Board Link Card

Parent: [[DSK-009 — Composition Tool Menu]]

## Purpose

Places a navigational reference to another Board directly inside the current composition.

It allows large worlds to form spatial pathways between remembered working contexts without making Boards own or embed one another.

## Context & placement

Created from Compose by selecting a target Board and placing the resulting link card on the current Board.

It behaves as a Board composition object, not as a World Object.

## Anatomy

- target Board name;
- miniature Board preview;
- optional one-line Board description/context if available;
- subtle navigation affordance.

The preview can reuse [[BRD-002 — Board Preview Tile]] visual logic at Canvas-card scale.

## Appearance & behaviour

Should read immediately as a doorway/link to another workspace.

A World Object card can also be a doorway. A place, faction or other named object may have one Board of its own; its cards then carry the Boards button's own four-tile mark on every Board, and double-click or Enter goes inside. Open Focus stays in the card menu and on `F`. The object's card is still a reference: going inside changes neither the object nor the Board it was opened from.

A Thread is the exception: it has no Board. Going inside a named Thread opens the Story canvas on that Thread alone, with a way back to the Board it was opened from. A Thread made on an object's own Board is linked to that object as involved with it.

A Scene is a board too, reached from the Story canvas or from the board of anyone or anything in it. Its Beats run left to right along lines that can branch and meet again. A Beat can lead to another Scene, whose card stands at the edge. The Scenes on either side can be moved like anything else on the board. People, places and pictures stand wherever the GM puts them, and those positions are layout: they never change the story. Choosing several, zooming, panning, dragging and going in or out work as they do on every board.

A Scene made from a board asks for its Thread and the Scene it follows, and shows where that puts it. A planned Scene can be deleted from a board or the Story canvas. It asks first, and the Scene waits under Deleted on the canvas until it is restored or deleted for good. A Scene recorded at Settlement can't be deleted from here.

Pressing a card once opens Focus. Pressing it twice opens its Board, when it has one, and Focus then offers Open board.

The board of a place, person or thing lists the Scenes it is in, with their Thread and whether they were played. Choosing one opens that Scene with this board as the way back. A Scene begun from the list has the board's subject in it from the start.

Single selection allows normal Board composition movement.

Explicit open/double-click navigates to the target Board using Board Open & Restore.

Zooming in on a doorway does the same, and takes deliberate effort: from where the cue appears, each turn of the wheel counts for a third, in and out, and turning back is never held up. The cue names the Board ahead, the surroundings fade, and the GM lands inside. Zooming out past the whole Board goes back up one, pulling away from the card they entered by. The Desk is the top. With reduced motion the change is immediate. Returning through browser/back or recent context should preserve the source Board/view. The way back is the route the GM took, not a fixed parent, because Boards overlap and don't own one another.

The first opening of an object's Board lays out what is linked to it, grouped by kind, up to 24 cards. Links made later are offered and never placed on their own.

## States & variants

- normal;
- selected;
- target Board unavailable/deleted;
- preview loading.

## Relationships

- [[BRD-002 — Board Preview Tile]] — shared preview language.
- [[BRD-005 — Board Open & Restore]] — navigation behavior.
- [[BRD-011 — Board Preview Renderer]] — preview generation.
- [[BRD-012 — Picture Pins]] — doorways placed on a map.
- [[DSK-009 — Composition Tool Menu]] — creation entry.

## Data / utility relationship

Stores only a Board-to-Board navigational reference and Placement geometry. It does not create a semantic World relationship.

## Handoff

Build **BRD-009 — Board Link Card** as the spatial navigational doorway to another remembered Board composition.
