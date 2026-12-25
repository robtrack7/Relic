---
id: BRD-012
status: prototype
kind: component
authority: current
system: SYS-02
family: boards
storybook: component
depends_on:
- BRD-006
- BRD-009
- DS-CAN
platforms:
- web
---

# BRD-012 — Picture Pins

Parent: [[BRD-006 — Placement Host]]

## Purpose

Marks where something is on a picture, so a map leads to the places on it.

## Interaction

- **Add pin** in a picture card's menu, then a spot, then an existing object or a new place. Arrow keys and Enter do the same from the keyboard; Escape stops.
- Click previews the object. Double-click goes inside its Board, making the Board the first time.
- Drag, or **Move pin**, changes the spot.

## Boundaries

- A pin belongs to the picture, so it appears wherever that picture is placed. One object has at most one pin on a picture.
- Its position is a fraction of the whole picture. It stays on the same feature when the card is moved, resized or cropped, and is hidden while that part is cropped away.
- A pin says nothing about the World. It creates no relationship; the preview can offer one (“Norandell is in Astalia”) for the GM to accept.

## Appearance & behaviour

Pins keep their size on screen. Names show when the picture is large enough to hold them, and pins hide when it is too small to aim at. A filled pin has a Board of its own.

## Handoff

Build **BRD-012 — Picture Pins** as doorways on a picture that never write canon by themselves.
