# Story canvas prototype

Status: finished, 2026-12-20. The GM played the prototype and asked for all five milestones in the app, where the canvas now lives. Kept as the record of the plan. Design: Figma page 13. Behaviour: [story-canvas.md](story-canvas.md).

## Goal

**A GM with a blank canvas and one idea makes a story they want to run, without being told how, and enjoys doing it.**

The prototype exists to answer what still pictures cannot: how it feels. It is finished when the GM has used it for real story work and decided to develop, change or drop the idea.

| Success, in order | How we will know |
|---|---|
| It felt like play | The GM keeps moving and adding things after the task is done |
| One scene became a story | From blank: at least five connected scenes and one named thread, with no help |
| Session one is ready | The first scene has beats and linked people or places, and reads as enough to run |

## The fork

- **Branch** `proto/story-canvas`, taken from `feat/figma-design-implementation`. That branch is 67 commits ahead of `main` and holds the current app; `main` would be the wrong start.
- **Own folder** `F:\Playground\RELIC\RELIC story`, as a git worktree. The working app stays open and untouched beside it. Same GitHub repository, so accepted work merges back normally.
- **Before forking:** commit the two Story canvas documents, or the fork will not contain them.
- **New route** `/story`, on its own port. Chronicle, Weave and Ripples stay as they are until the decision at the end.
- **No database.** Stories save in the browser, with two starting points: blank, and the Ironshore sample. The fork needs no migration, cannot affect a real world, and runs without Docker. Export and import as a file, so nothing made while testing is lost.

A separate GitHub repository is not recommended. It would cut the prototype off from the Desk's canvas code and turn the merge into a port.

## Reuse and build

| Already in Relic | Used for |
|---|---|
| `components/canvas/use-spatial-camera.ts`, `lib/desk/viewport.ts` | Pan, and free zoom from 8% to 400% |
| `lib/desk/zoom.ts` | Zoom tiers that do not flicker at their edges; new thresholds for title and point |
| `CanvasToolCluster`, `CanvasViewControls` | The Desk's toolbar and zoom control, unchanged |
| `ContextualMinimap` | Frame dragging for the story map. Its `auto` mode already appears only when needed |
| `lib/desk/selection.ts`, `manipulation.ts` | Selecting, box selection, snapping |
| `lib/desk/tie-layout.ts` | Reference for curves and hit areas |
| Ironshore fixtures | Sample story and entities |

New: the story model and its undoable actions, scene card, ports and thread lines, beats, the entity constellation, the colour picker, and the point view.

Two rules keep the result usable afterwards. The **story model** is plain data and functions with no React or browser code, so it can move to the database later. **Position and colour are kept apart from story meaning** (Product Laws 1 and 2): moving a card never changes what is true.

## Milestones

Each ends with something to play with. Stop after any of them if the answer is no.

### 1. Does it feel like play?

Double-click and type. Drag cards. Pull a line from either side to make what follows or came before. Drop a card on a line to slot it in. Pull a line off. Delete and undo everything. Pan and zoom. Saves by itself.

**Gate:** the GM builds a story from nothing. If this is not enjoyable, nothing later will rescue it, so it is fixed or stopped here.

### 2. Does it hold together as a story?

Threads appear from connected scenes; name and colour them. Zoom out to titles, then points with beat satellites. Story map. Drag a line to move its whole thread.

**Gate:** load the forty-scene sample. The GM can find a named moment from fully zoomed out, and panning stays smooth on the GM's own computer.

### 3. Is a scene alive?

Beats as connected dots whose titles open in place. Rest on a scene or beat to bring out its linked people, places and things. Drag one to another scene. Link or create from the empty circle. Open a scene in place, and go inside it.

**Gate:** the first scene of a new story becomes ready to run. The wait before the constellation opens is adjustable here, so the right time is chosen by use.

### 4. Does it help when stuck?

Fan out, What if, choices, gaps, anchors, pressures and the shelf. The Librarian asks, shows a plan, then builds in pencil, first with written responses in order to test the shape of the conversation, then with the real Librarian if that shape works.

**Gate:** the GM gets past a real blank with it, and would use it again.

### 5. Does it survive play?

The Now line, folding the past, looking back, Spotlight, and marking how a session went.

**Gate:** one real session prepared from the canvas, played, and settled afterwards.

## The constellation, precisely

- The pointer arriving does nothing. Just before two seconds the card sinks slightly and its entities show at its edges. Then they spring out, one just after another, and settle evenly at one distance from the card. Names arrive last.
- **No lines** join entities to the card or to each other. Coming from behind it and sitting close to it are what show they belong. Anything behind the orbit clears while it is open.
- Starting values, to be tuned by hand: two seconds to open, 35 ms between entities, about 450 ms each with a small overshoot, and 200 ms to slip back together.
- `E`, or a click on the waiting card, opens it at once.
- Moving off, dragging, zooming or scrolling cancels it. It never opens during a drag.
- Pointing at one makes it grow, eases its neighbours aside and says why it is here. The pointer can travel from the card to any of them without it closing.
- A beat fans its own entities out beneath it, so the card and the other beats stay readable.
- Up to seven entities show singly. Beyond that, people stay and the rest gather by kind. The last place is always the empty one that links something new.
- It works without a pointer: arrow keys move between entities, `Enter` opens one, `Escape` closes. With reduced motion it fades in place. On touch, press and hold.
- Entities are the world's own records, never copies. Removing one here unlinks it from the scene and leaves it in the world.

## From prototype to product

Only after the GM accepts the prototype:

| On the canvas | Today | Needed |
|---|---|---|
| Scene | `story_items`, kind `beat` or `event` | A scene level above beats |
| Beat | Not held inside a scene; prepared sessions have their own beats | A parent scene and branch links, reconciled with `session_scenes` and `session_beats` |
| Line | `story_links` exists | Order and choice outcomes |
| Thread | `thread_ids` on each item | Colour, and membership from lines |
| Linked entity | Object ids inside `metadata` | A proper link with the part it plays |
| Position | Nothing | A saved layout, separate from the story |

Then: revise the Chronicle contracts in the catalogue, bring existing stories across, connect the Librarian's tools, and retire the three old views last. The scene and session overlap is the hardest of these and should be settled first.

## Not in the prototype

Accounts, sharing, player views, mobile layout, audio, image generation and migration of existing worlds.

## Risks

- **A crowded canvas.** Tested at milestone 2 with the forty-scene sample, not at the end.
- **The constellation opening when unwanted.** Adjustable wait, and it can be turned off.
- **Prototype code becoming the product by accident.** The model and interaction rules are written to keep and are tested. The browser storage and scripted Librarian are written to throw away and are marked so.
- **Drift from the main app.** The fork adds files and avoids editing shared ones. Any shared fix goes to the main app first.
