# Campaign authoring checkpoint

This is an implementation checkpoint. The complete campaign journey still needs independent verification.

## Browser evidence

In a disposable Chrome profile against local test Postgres, create a world and open Narrative. Choose Create, give the first beat the title “The Missing King” and save at position 1. Reload Chronicle. The planned beat appears under Unassigned. Choose Threads and create “The crown fades”. Save two possible consequences, “The court forgets” and “The guard remembers”. Reopen Ripples. Both names appear on separate branches and the thread shows revision 1.

[1280px view](evidence/narrative-threads-1280.png) · [900px view](evidence/narrative-threads-900.png)

## Integration evidence

- The isolated database tests in `tests/librarian-tasks.test.ts` use the real task tools with synthetic inputs. They check persisted Builder sections, rejected invalid writes, duplicate tasks, Collaborative approval, world isolation, undo, later changes and session readiness. These tests do not exercise a paid model.
- `tests/story-author.test.ts` checks cycle prevention, stale writes, revision restore and two sessions following a story source. A started session keeps its snapshot and a future session keeps its GM wording.
- `tests/budget.test.ts` checks concurrent reservations, recovery and campaign limits. Unconfirmed costs stay reserved.
- `tests/calculations.test.ts` covers six edition and role combinations. See [2014 ability checks](https://www.dndbeyond.com/sources/dnd/basic-rules-2014/using-ability-scores), [2024 playing the game](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game) and [Pathfinder Player Core](https://2e.aonprd.com/Rules.aspx?ID=2263). These starter sheets do not cover every class or situational modifier.
- The application suite passed 567 tests with one skipped, canvas passed 172, and Chrome Storybook passed 169 with one skipped file. TypeScript and production build passed. Narrative legend spacing, Library bounds and Settlement margins received a subsequent CSS pass.

## Remaining evidence

Exercise a complete short-prompt campaign with an actual provider, interruption and recovery, mixed-operation undo, saved reusable mechanics and media, consented voice and budget exhaustion, and historical impact review. Verify the full manual and assisted routes independently before release.
