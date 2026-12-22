# Browser playtest · 2026-12-12

Raw browser snapshots named below are local to `output/playwright/`. Only selected synthetic screenshots are versioned.

This is a manual run against the local development app at `http://127.0.0.1:3000` using the built-in Blank reference world. Supabase was already running on `127.0.0.1:54422`; `pnpm --filter @relic/web world:seed` confirmed Ironshore was seeded and created the empty Blank world. No external campaign data was used.

## Journey exercised

1. Opened the Desk and switched the development world from Ironshore to Blank through the Profile menu.
2. Confirmed the first-desk state exposes `Create`, `Open Librarian`, and `Prepare Session 1`.
3. Created Session 1 from the first-desk prompt.
4. Edited the session title to `The First Bell` and entered a brief.
5. Added the scene `The Watcher's Spire` and the beat `The bell answers from beneath the tide`.
6. Marked the session ready and entered Stage.
7. Captured `The bell answers and the tide pulls back from the stairs.` as a live event.
8. Ended the session and observed the one-minute Undo window.

The intermediate evidence is captured in `blank-home.yml`, `blank-session-prep.yml`, and `blank-session-stage.yml`.

## First run blocker and retest

After the Undo window elapsed, navigating to `/settlement?session=<session-id>` returned HTTP 500. The server error is:

```text
PostgresError: relation "session_reviews" does not exist
    at readReviews (apps/web/lib/narrative/review-store.ts:6)
```

The browser error overlay and the failed route are captured in `settlement-error.yml`. The initial run could not reach review because `session_reviews` had not been applied. After the pending local migrations were installed, the same session reached Settlement successfully. I accepted the captured event, saved revision 1, opened Chronicle, reloaded `/narrative`, and confirmed the settled event remained visible. Evidence is in `settlement-retry.yml`, `chronicle-session1.yml`, and `chronicle-reload.yml`.

During the first retest, a concurrent source edit briefly made `apps/web/lib/world/scoped-repository.ts` invalid UTF-8. That file was subsequently corrected and the Settlement retest passed.

## Repeat and authoring checks

- Opened Sessions after Settlement and prepared Session 2. The route works and shows a fresh planned session in `session2-prep.yml`. The session header repeated the entered name as `Session 2 · Session 2 · The Lower Tide`, which was corrected after this run.
- Opened `/worlds`, created `First Playable Harbor`, confirmed it appeared in `Your worlds`, opened it, then switched back to Ironshore. Evidence is in `worlds-page.yml`, `world-created.yml`, `worlds-after-create.yml`, and `ironshore-after-world-switch.yml`.
- In Ironshore Library, created the Pencil character `Edda Vale`, added a Mechanics section, and applied the authored `Character · core d20` template. The builder saved the `Generic d20` profile with Player character role and populated fields. Evidence is in `character-builder-created.yml`, `character-mechanics-section.yml`, and `character-template-applied.yml`.

## Secondary observation

Next development mode reports React's warning that the inline theme preference `<script>` in `apps/web/app/layout.tsx:30` is encountered during client rendering. It did not block Desk, Prepare, or Stage, but should be cleaned up before treating the browser console as regression-free.
