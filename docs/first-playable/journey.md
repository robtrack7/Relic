# First Playable journey · 2026-12-12

Raw browser snapshots named below are local to `output/playwright/`. Only selected synthetic screenshots are versioned.

This was an independent browser run in a fresh Playwright context against `http://127.0.0.1:3000`. It used a newly created local world named `Journey Coast 2026`. No microphone, recording, paid model, or existing campaign data was used.

## Build and author

1. Opened `/worlds` and created `Journey Coast 2026`.
2. Opened Library, created the Pencil character `Tidewarden Rowan`, added a Mechanics section, and applied the authored `Character · core d20` template. The saved profile showed `Generic d20` and `Player character`.
3. Returned to the Desk and prepared Session 1.

Evidence is in `journey-worlds-fresh.yml`, `journey-desk-created.yml`, `journey-character-created.yml`, `journey-character-template-applied.yml`, and `journey-session1-initial.yml`.

## Prepare, play, and settle

1. Named Session 1 `The Bell Under Salt` and wrote the brief `Find the drowned bell beneath the salt road and learn who woke it.`
2. Added scene `Salt Road Crypt` and beat `The bell opens a door in the salt`.
3. Marked the session ready, entered Stage, and captured `The salt door opens and Rowan hears a second bell below.`
4. Ended the session and waited through the undo window.
5. In Settlement, edited the GM recap manually to `The salt door opened. Rowan heard a second bell and the crypt remains unresolved.`, accepted the event, and saved revision 1.

Evidence is in `journey-stage.yml`, `journey-settlement.yml`, `journey-settlement-saved.yml`, and `journey-settlement-final.yml`.

## Chronicle, Thread, Ripple, and Weave

1. Opened Chronicle and confirmed the settled event.
2. Opened Threads, created `Who woke the bell beneath the salt road?`, linked the settled event, added the ripple `The drowned bellringer follows the sound into the harbor.`, checked `Plan in Weave`, and saved the thread.
3. Chronicle then showed both the settled event and the planned consequence under the thread.
4. Opened Weave and confirmed the thread, settled story beat, and planned story beat. Selecting the planned beat opened its detail region.

The Chronicle screenshot after saving the thread is `journey-thread-editor.png`. Text evidence is in `journey-narrative-initial.yml`, `journey-thread-created.yml`, `journey-thread-selected.yml`, `journey-thread-saved.yml`, and `journey-weave.yml`.

## Repeat and carry-forward

1. Prepared Session 2 as `The Bell Opens`.
2. Expanded `From Session 1` and confirmed the saved GM recap and original settled capture were carried into the new preparation context.
3. Expanded `From the Weave (1)`, clicked `Add to beats`, and confirmed the planned consequence moved into the running order as `Not in a scene · 1 beat`; the control changed to disabled `Added to beats`.

Evidence is in `journey-session2-prep.yml`, `journey-session2-from-weave.yml`, `journey-session2-prep.png`, and `journey-session2-prep.yml`.

## Findings

- The full Build → Prepare → Play → Update → Repeat journey completed in one fresh world.
- Recap text is separate from settled Events and carries into the next Prepare session.
- A planned Ripple can be carried from the Weave into the next session's beats without creating a scene automatically.
- Browser console still reports the existing missing `favicon.ico` request as one error in development. It did not affect the journey.

## Library responsive check

Rechecked the same disposable world at 1280×900 and 900×900. The 1280 layout kept the Library heading, search, filters, records, and row actions aligned. At 900px, records previously squeezed their identity and action controls into one line, causing names to wrap one word at a time and controls to collide. A Library-only container rule now moves row actions below the identity when the available Library region is narrow; the fixed 900px view keeps all controls readable and separated. Filtering to no matches also produced a clear `0 records` empty state with explanatory text. Evidence is in `library-journey-1280.png`, `library-journey-900.png`, `library-journey-900-fixed.png`, and `library-journey-empty.yml`.


See the [Session 2 carry-forward](evidence/journey-session2-prep.png) and [narrow Library](evidence/library-journey-900-fixed.png) captures. Both precede the final empty-state and scene-count copy changes.
