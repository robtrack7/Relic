# First Playable · 12 December 2026

**Ready for a local single-GM campaign with manual notes.** An independent operator completed [Journey Coast](journey.md) in Chrome through preparing Session 2. The assisted loop passed against a live model at the service boundary. Unassisted real-table speech transcription and public hosting remain unverified.

## Run a game

Start at [/worlds](http://127.0.0.1:3000/worlds) on the running local app. Create a world. Return to Your worlds from the workspace switcher to save a recovery key somewhere private before clearing cookies. Redeeming it transfers access from the previous browser. Download any local recordings on that device first.

1. In Library, create a character. Open Builder, add Mechanics, select a starter or reuse a profile. Bring the character onto the Desk. Objects can exist without cards.
2. Prepare Session 1. Write a brief and add a scene and a beat. A loose beat can stand alone. Enter Stage and capture notes as events unfold. Recording is optional.
3. End the session. Undo is available for one minute. In Settlement, correct wording, choose story positions, optionally link an affected object, accept or exclude events and save the review. Rolls and marks stay with the evidence.
4. Open Chronicle. Create a thread, link an event and plan a possible consequence in Weave. Prepare the next session. Expand the previous recap and add chosen plans to beats.
5. For help, ask the Librarian about a selection. Auto saves new drafts and protects continuity. Choose Collaborative to review changes before saving or Autonomous to delegate eligible edits. In Settlement, choose whether to send original notes for a draft. Review each suggestion before saving.

## Workplan and acceptance matrix

The baseline was clean at `4a50478940395dd8fa37fb99c43e2b80f6a779b8`. The live GitHub branch `feat/figma-design-implementation` already pointed there. Tracked filenames and common credential signatures were checked. Automatic review declined a redundant checkpoint branch push. No new commits were published. No review images accompanied the brief. Historical review output was reference material only.

| Priority and dependency | Initial audit | Acceptance and evidence |
| --- | --- | --- |
| P0 A · Access | Pinned or fixture worlds only | Create, switch and recover in separate Chrome contexts. Original browser loses access. Concurrent redemption and cross-world checks pass in Postgres. |
| P0 B · Build after A | Library and documents integrated. Narrow cards and row actions collided. | [Canvas](canvas.md) and [mechanics](mechanics.md) cover zoom, card faces, focal point, original compendium, reuse and preservation. [Browser run](journey.md) created a character with d20 mechanics and checked 900/1280px Library views. |
| P0 C · Prepare and play after B | Working scenes, rolls, live notes and undo. Recording tracked metadata only. | [Independent campaign](journey.md) played a prepared scene, captured a fragment and waited through undo. [Fixture run](playtest.md) exercised reload. Repository tests also cover rolls and transition guards. |
| P0 D · Update and repeat after C | Settlement ignored the requested session. Sample decisions vanished. Narrative could substitute Ironshore. | Saved review, Chronicle and next preparation passed in Chrome. `session-review.test.ts` checks original evidence, wrong world, concurrent versions, history links and retraction. |
| P1 E · Narrative after D | Sample forks and pressure lacked a durable authoring flow | Thread, linked event, Ripple, Weave and next beat passed in Chrome. `thread-plan.test.ts` covers branching and pressure. |
| P1 F · Recording after C | Consent and segment records only | [Audio](audio.md) covers synthetic browser recording, deletion, mocked recognition, denial and manual fallback. Physical speech quality remains open. |
| P1 G · Assistance after A and D | Tool loop existed without a per-request write choice or settled context | `librarian-live.test.ts` used synthetic ferry data, OpenAI and isolated Postgres. Created a Pencil character and beat, played, drafted a source-linked recap, explicitly accepted, reloaded and prepared Session 2. The test advances the undo timestamp. No browser AI run claimed. |
| Release after A–G | No complete journey demonstrated | Local manual and assisted loops passed at the levels above. Public multi-user access and unattended transcription are outside verified readiness. |

## Architecture and decisions

Next App Router actions call domain operations and Postgres. `lib/world/scoped-repository.ts` checks the active world at the repository boundary. The server holds privileged database access. Browser ownership uses a random HTTP-only cookie with digests stored in Postgres. Recovery is single-use. Development fixture selection and an explicitly pinned installation bypass normal world selection. Neither provides tenant isolation. Keep development local.

Canvas placements reference world identities. Templates project existing profiles without sharing mutable state. Session captures remain evidence. `lib/narrative/review-store.ts` locks the played session, verifies the revision, fragment set and subject ownership, then appends a review. Only accepted entries from the latest revision feed history. Previous reviews can be loaded as drafts. The recap stays separate. Editing a review neither publishes it nor changes an Ink claim.

Thread plans attach to world entities. Links to accepted events determine automatic pressure against a GM threshold. Manual overrides take precedence. Each possible consequence starts at the present or an earlier branch. Carrying a possibility creates a plan. Adding it to Prepare is an explicit copy, so later changes cannot silently rewrite a session.

The Librarian receives GM context, including recent settled events. Provider instructions are separate from untrusted evidence. The server withholds write tools by default. Placement changes participate in undo and redo. The recap request is tool-free and validates source references. It can include secrets in original notes. Audio remains local. Use [Relic writing guidance](../../.claude/skills/relic-writing/SKILL.md) for future interface and model copy. The editorial pass covered session headings, empty states, consent, review, errors and generated summaries.

Librarian proposals wait in the Librarian's Review tab for Accept or Reject. The GM's Accept is the deliberate act Ink requires: by default it marks the objects a proposal creates as Ink. Cited sources keep their state. A per-world AI setting turns this off. Accept then saves in Pencil, and Accept as Ink is offered beside it. The Librarian still never inks on its own. Focus and Builder carry a Pencil/Ink switch. Spoken replies are off by default and are set per device in Settings.

## Proposed catalogue amendments

These proposals leave authoritative files unchanged.

- REV-002 — Document append-only review revisions, optional subject links and corrections. A GM needs a reversible route from raw captures to Chronicle and entity history.
- STG-007 — Permit optional local recognition during consented recording. Installed language support varies, so a manual review path remains necessary.
- SGA-002 and PLT-002 — Specify a single-GM browser workspace and transfer key as a local deployment option. Require independent account and tenancy review before shared hosting.
- Narrative — Document evidence-count thresholds as one configurable pressure rule. Keep hypothetical branches separate from settled events so planning cannot establish a consequence.

## Verification and outstanding work

Apply the five ordered `20261212*` migrations in `supabase/migrations` before running the app. The first fixture run reproduced a missing-table error at Settlement before migration. Local development and disposable test Postgres were exercised. No remote schema was changed.

From `apps/web`, run `pnpm exec vitest run --project app --maxWorkers=3` with `RELIC_TEST_DATABASE_URL` pointing only to a disposable test database. The opt-in live test requires `RELIC_LIVE_TEST=1` and incurs provider charges. Run `pnpm exec vitest run --project storybook --maxWorkers=2` with `PLAYWRIGHT_CHANNEL=chrome`, then `pnpm build`. Results were 554 app tests plus one separately run live test, 167 Storybook tests with one file skipped, successful type checking and production build. Storybook emitted a React act warning.

1. Before relying on transcription, record a consented multilingual table on target hardware, interrupt and resume it, and compare speech to reviewed notes. Installed en-US recognition is optional. Use short segments. One capture allows 12,000 characters. Draft generation supports up to 100 notes and 32,000 characters total, with at most one suggestion per note. Draft calls are outside the normal turn cost display.
2. Before wider hosting, test account recovery, revocation, abuse controls and provider budgets in the intended deployment. A lost browser and lost key leave no self-service recovery. Do not expose development worlds.
3. For long campaigns, exercise hundreds of placements, touch zoom and long object lists. The subject selector currently lists active representations. Reopen a review after archiving its subject and clear or replace the unavailable link before resaving. A tab close warns about unsaved review edits. Save before in-app navigation.
4. Track the development theme script warning and favicon request in [playtest notes](playtest.md). Validate any future third-party content pack against its own license and attribution before import.
