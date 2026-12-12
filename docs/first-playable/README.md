# First Playable

The release gate is open work. Start with the relevant row and its evidence. Keep catalogue amendments here as proposals only. Record actual runs separately from source inspection.

## Baseline and dependencies

Clean commit 4a50478940395dd8fa37fb99c43e2b80f6a779b8 matched the live GitHub feat/figma-design-implementation ref. Tracked filenames and common key signatures checked. No attachment images accompanied the brief. Local review-output is historical evidence.

| Priority | Journey and owner boundary | Baseline by inspection | Acceptance and verification |
| --- | --- | --- | --- |
| P0 A | Build a world | currentWorld selects pinned or fixture worlds. Postgres required. | Create a private empty world, switch away and back. Reject cross-world reads and writes. |
| P0 B after A | Populate and retrieve | Desk, Library, entity documents and mechanics wired. Inspect card legibility, image controls and templates. | Author PCs, enemies and places. Reload, zoom, search and reuse without changing originals. |
| P0 C after B | Prepare and play | Prep scenes, beats, context, encounters, captures and undo implemented. | Start with and without prep, roll, capture, resume, end and undo. Test save failure and keyboard. |
| P0 D after C | Review and repeat | /settlement?session=… ignores ID. Sample decisions lost. Narrative substitutes Ironshore. | Correct evidence, settle selected events, reload Chronicle, revise, prepare next session. Check stale and foreign requests. |
| P1 E after D | Narrative | Desk projection requires linked placed Events. Sample has forks, pressures and possibilities. | Author threads, plan, trace causes and override escalation. Revisit each view. |
| P1 F after C,D | Session intelligence | Rec tracks consent and segments only. | Consent, denial, interruption, transcript, evidence, review, deletion and manual fallback. |
| P1 G after A,D | Librarian | Provider adapters, tool loop, history and spend exist. | Verify generation, arrangement, contextual retrieval, secret boundaries, proposed changes, undo and offline use. |
| Release after A–G | Whole campaign | Unverified | Two uninterrupted sessions manually and with assistance. Run regression, accessibility, failure recovery and isolation checks. |

## Architecture and decisions

Next App Router → server actions → domain operations → Postgres. The memory store supports isolated scenarios. The world owns objects. Desk and boards reference identities. Session owns prep, Stage and captured evidence. Project Saga from settled records. Never infer story time from wall time or publish on settlement. Preserve raw captures separately from corrections. Keep fixture previews in Storybook.

## Proposed amendments

None accepted. Track proposed deltas here with contract IDs, rationale and evidence. Preserve Product Laws. Do not edit authoritative files.


## Verification log

- D, Chrome Storybook, session-review.stories.tsx. Both stories passed including accept → preview → simulated save and empty state.
- D, dedicated Postgres database relic_playable_review_test. session-review.test.ts passed both cases, including create → start → capture → roll → end → refuse during undo → accept → reject stale revision → reload → retract. Foreign world rejected. The test advances fixture timestamps to avoid waiting. No full browser campaign claim.
- D, app project with RELIC_TEST_REPOSITORY=memory. 22 tests passed across session-review, settlement, mechanics-templates and mechanics-stat-block. TypeScript passed.
- Review entries are anchored to session fragment IDs. A single display lane collects accepted events. Manual ordinal edits set story time. Rolls and marks remain evidence. A later revision can retract events. No automatic claims, relationship edits or publication. Unsaved drafts are lost on navigation. A session without fragments has no events to edit. Apply the new migration before using the routes.
