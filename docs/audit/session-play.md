# Session and campaign playtest

## Status

Blocked before browser interaction. The Relic development server was unavailable on `http://localhost:3000/worlds` and no process was listening on ports 3000, 3001, or 6018 when this slice began. The task explicitly excluded restarting the dev server, so I did not start one or modify the app.

## Intended isolated test world

`Audit • Lantern Court` was reserved as a separate fictional test world. No existing worlds were opened or changed.

## Test sequence prepared

1. Create the isolated world and verify the empty-world landing state.
2. Add a cast, places, factions, artifacts, threads, events, notes, and source fragments.
3. Grow the world to approximately 100–200 entities while observing creation latency, library filtering, board projection, and reload persistence.
4. Prepare and start a session, capture notes, mark evidence, roll dice, and inspect the Stage carriage at desktop and narrow widths.
5. End play, test Undo, then test immediate Continue to Settlement.
6. Review events, leave one out, accept one, save settlement, prepare the next session, and inspect Chronicle/history.
7. Record exact interface and Librarian wording, visual inconsistencies, accessibility labels, console errors, and timings with screenshots.

## Resume condition

Start the existing dev server at `http://localhost:3000`, then rerun this sequence with a fresh Playwright session and preserve the `Audit • Lantern Court` world as the test fixture.
