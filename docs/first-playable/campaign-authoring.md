# Campaign authoring checkpoint

This is an implementation checkpoint. The complete campaign journey still needs independent verification.

## Browser evidence

In a disposable Chrome profile against local test Postgres, create a world and open Narrative. Choose Create, give the first beat the title “The Missing King” and save at position 1. Reload Chronicle. The planned beat appears under Unassigned. Choose Threads and create “The crown fades”. Save two possible consequences, “The court forgets” and “The guard remembers”. Reopen Ripples. Both names appear on separate branches and the thread shows revision 1.

[1280px view](evidence/narrative-threads-1280.png) · [900px view](evidence/narrative-threads-900.png)

## Assisted browser rehearsal

In Chrome, a scripted local provider answered “A kingdom slowly forgetting itself.” The application used real task tools and disposable Postgres. Collaborative proposed The Forgetting. The GM changed the opening scene to The sealed registry and applied the proposal. The campaign board, two threads, three planned beats and The final census appeared. After selecting Find June, the GM asked Auto to continue the scene. Ink returns appeared at position 8 after reload.

[Chronicle at 900px](evidence/chronicle-librarian-900.png) · [Compose at 1280px](evidence/compose-librarian-1280.png)

“Start The final census” opened Stage. Choosing The sealed registry exposed the full opening beat and June as an encounter participant. Recall rolled 7 plus 3 from encounter Focus and 3 plus 3 from full Focus. A new Chrome context with the same test workspace access and empty local storage reopened that scene and both captures. The only console error was a missing favicon.

[Live sheet and matching capture at 1600px](evidence/assisted-stage.png)

The manual rehearsal covered a bribed guard, a skipped passage, a burned palace and a later correction. The shared ability rehearsal linked Silver Echo to Nara, changed the holder’s roll to 2d8+2 and rolled it during play.

## Undo a campaign

In a second synthetic world, Auto saved four Desk cards, a campaign board and a ready session from the same prompt. Keep changes left all four cards in place. Undo entire task returned the Desk to zero cards. After reload Recent work showed the undone task. Autonomous then created the campaign again. In Prepare the GM renamed Knock to June closes the registry. Undo preserved the campaign and displayed the original and current scene order. The edit survived a reload.

[Review the campaign and session](evidence/undo-review.png) · [Compare a later edit](evidence/undo-protected.png)

Only requests with a preparation receipt can reverse generated preparation. Old campaigns without a receipt stay intact. Undo removes untouched ready sessions and generated boards, retires planned story items with their revision history, and archives newly created objects. The database tests also cover a moved card, an existing location, a generated ability and a live session. No provider charge is reversed.

## Dense Desk

In Chrome Storybook, Dense Overview steps through 144 cards from 100% to 8%, tabs into a cluster, selects a member with Enter and returns to 100%. All 144 placement transforms matched. With one selected card, 16 of 35 group buttons originally intersected another button at 8%. After sizing the buttons to fit the grouping radius, none intersected. The keyboard jump back to 100% took 335 and 349 ms after the change, previously 687 and 717 ms. Each sample measures key dispatch through three animation frames on the development server. This is a local comparison, not a production latency guarantee.

## Integration evidence

- The isolated database tests in `tests/librarian-tasks.test.ts` use the real task tools with synthetic inputs. They check persisted Builder sections, rejected invalid writes, duplicate tasks, Collaborative approval, world isolation, undo, later changes and session readiness. These tests do not exercise a paid model.
- `tests/story-author.test.ts` checks cycle prevention, stale writes, revision restore and two sessions following a story source. A started session keeps its snapshot and a future session keeps its GM wording.
- `tests/budget.test.ts` checks concurrent reservations, recovery and campaign limits. Unconfirmed costs stay reserved.
- `tests/calculations.test.ts` covers six edition and role combinations. See [2014 ability checks](https://www.dndbeyond.com/sources/dnd/basic-rules-2014/using-ability-scores), [2024 playing the game](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game) and [Pathfinder Player Core](https://2e.aonprd.com/Rules.aspx?ID=2263). These starter sheets do not cover every class or situational modifier.
- The application suite passed 607 tests with one skipped, canvas passed 173, and Chrome Storybook passed 181 with one skipped file. Chrome logged a React act warning. Task tests cover revision zero, multi-step rollback when a later dependency blocks removal, cancellation, disconnected streams and failed setup. TypeScript and the production build passed.

A scripted provider dropped the connection immediately after campaign creation. The exchange retained the saved receipt and the duplicate tool call created no extra session. For a campaign saved as ready, an ambiguous identity, a pending proposal and an invalid campaign, the provider's simulated launch claim was omitted from the answer. The tests read the conversation back from Postgres.

The Resume Campaign story exercises the narrow carriage. A duplicate name leaves the original campaign pending. The GM can reuse the existing record or rename the proposed one and inspect the revised links before saving. Database tests check both routes, stale records, duplicate submissions and a choice that predates 35 completed steps.

The Stage Source Changes story displays a newer title alongside the wording used at launch. A simulated window focus refresh marks the source unavailable while the live wording stays visible. Running order includes empty scenes, loose beats and unscripted play. The database test separately retires the source and checks both session snapshots.

From apps/web, run `node scripts/verify-campaign-upgrade.mjs` against local Supabase. The script creates a separate temporary database, runs 19 baseline migrations, seeds two synthetic worlds, then applies eight upgrades. It compared the seeded rows across 11 tables, checked the carried branch ID and shared accounting identity, and verified active row security for the anonymous role on 15 new tables. Only the workspace table contained new rows during the anonymous read check. The script drops its own database afterward.

## Continuity across two Chrome tabs

Auto used the scripted five-word campaign in a fresh world. Prepare showed June and the Archive on their planned beats. The GM renamed the opening scene to The locked registry, launched Stage and captured three fragments. During the end-of-session undo window a second tab renamed Speak the name to Explore the floodgate and linked the Archive.

The GM accepted all three events and cited the skipped passage when rescheduling Offer a memory. After reopening Settlement, Open Session 2 led to the loose beat Explore the floodgate at version 1. The original session retained its wording. Chronicle identified the rescheduling decision before the GM changed the account to “The party took the ferry instead.” Reloading Prepare showed the correction. Settlement still showed the checked revision 1 account and its original fragment beside the revision 2 account.

Withdrawing June’s bribe listed her scheduled appearance in Session 2. Reopening Prepare showed the ferry and fire, with the linked beat still in place. The impact screenshot shows a second preview left unsaved. This rehearsal also exposed overlapping arc headings at shared positions. The rebuilt 1280px view separated them by 16px.

[Reschedule a changed beat](evidence/settlement-carry.png) · [Updated Prepare](evidence/prepare-corrected.png) · [Pinned evidence](evidence/settlement-earlier.png) · [Impact preview](evidence/chronicle-impact.png)

## Remaining evidence

Verify creative quality in all three modes with an approved live provider, generated art delivery, long consented multi-speaker audio, retention and budget recovery under real service conditions. The scripted provider tests exercise integration only. Repeat the complete journeys independently before release.
