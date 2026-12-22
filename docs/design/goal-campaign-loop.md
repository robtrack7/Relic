# Goal: one campaign, all the way round

## Context

The Story canvas, Librarian tools and character templates look right, but the full loop has never been run: build a world, plan it, prepare, play, then let the Librarian update the world from what happened. You also found the Librarian gives small or unfinished results.

I checked that against your Drowned Temple world. **It isn't your prompting.**

| What you saw | Cause |
|---|---|
| Small answers | Every request runs at `low` effort with an 8,000-token limit, and the instructions ask for "two or three sentences" (`lib/librarian/openai.ts`, `model.ts`) |
| Unfinished work | Nothing tracks what was asked for. If a reply hits the limit, it is treated as finished |
| Temple lore never appeared | It was written, but the picture in the same job changed the record first, so Relic rejected the text as out of date |
| Fraiser failed twice | The Librarian sent his name along with the record to update. Relic refused the whole sheet and showed you an internal error |
| Thin places | People get a structured builder. Places only get one block of text |
| Cost shows $0.00 | `LIBRARIAN_RATES` is `0/0/0/0`, so Librarian spending limits can't work either |
| World doesn't change after play | Settlement drafts a recap, event titles and beat outcomes. It never proposes changes to people, places, ties or threads, or what could come next |

10 of the 27 steps in that world failed.

**Your decisions:** outline then build · picture style per world, with an off switch · up to $10 of test spending · a new test world with a Kingmaker-style story.

**Done when** a new world goes from one sentence to a played session, a written transcript updates it, and the next session is ready to prepare, all through the app's own screens.

## Increments

Each one ends with focused tests, a check in the running app, and a commit pushed to `feat/figma-design-implementation`. First step: save this as `docs/design/goal-campaign-loop.md`, which also holds the progress log.

### 1 · Work that saves, and real costs
- **Conflicts within one job:** a step fails only if the part it writes was changed by someone else. A picture or sibling step no longer blocks a rewrite (`applyStep` in `lib/librarian/tasks.ts`).
- **Forgiving updates:** a matching name sent with an existing record counts as an update (`builder.ts`).
- **Cut-off replies continue** instead of counting as finished (`openai.ts`, `anthropic.ts`).
- **Plain errors:** you see what happened and what to do, never the model's correction text.
- **Costs:** add confirmed prices per model to `spend.ts` and remove the zero rates from `.env.local`. Published prices found so far, per million tokens in/out: Luna $0.20/$1.20, Terra $2/$12. Sources disagree on Sol, so it stays out of the selector until its price is confirmed.
- **Model selector:** model and effort, in the Librarian panel. Development only, and the server checks both the setting and an allowed list, so it can be restricted later.

### 2 · The UI problems in your screenshots
- **Card action bar:** keeps a constant, usable size at every zoom and no longer reads as a grey slab or covers neighbouring cards.
- **Small cards:** hover buttons don't cover the name.
- **Names:** no breaks inside words ("Reedsku/lk", "Bellwate/r").
- **Placement:** new cards allow for a neighbour's expanded size, so they don't overlap.
- **Fit:** 31% left most of a wide screen empty. Fit should use the space.
- **Mechanics in Focus:** remove the repeated "Edit text". Click the text to edit it, with a keyboard route.
- **Empty sheets:** hide blank rows in Focus, and replace labels like "fortitude rank (0/2/4/6/8)" with words.
- **Librarian panel:** Stop is cut off, the Mode text runs into its arrow, and the status line is truncated. "1 proposal is waiting" gets a button that opens it.
- **Templates once-through:** check the built-in and saved templates for people and monsters in the Builder, Focus, card and encounter views, and that the Librarian can use your saved ones. Fix small gaps and list larger ones for you.

### 3 · Big jobs
- **Outline, then build:** for a request with several parts, the Librarian posts a short checklist and starts. Relic, not the model, tracks each item and keeps going until all are done, you press Stop, or a time or cost limit is reached. Small requests stay quick.
- **Visible progress:** items tick off as cards appear in pencil. An interrupted job offers Continue. One Undo takes back the whole job.
- **Two speeds:** conversation stays brief. Building gets more effort, a larger limit and instructions to write in full.
- **`build_place`:** atmosphere, what makes it unique, things to use in play, dangers, secrets, ways in and out, and who is there. Rooms belong to their parent place and connect to each other.
- **`connect`:** ties many cards in one go. New ties are drawn in pencil; changing an existing fact still waits for review. `arrange` can also lay cards out around a subject or by their ties. It already groups, sorts into columns and places things side by side.

Reuses `taskResponse`, `librarian_tasks`/`librarian_steps`, `reverse.ts` and `lib/desk/arrange.ts`. Needs a migration for the saved checklist.

### 4 · Consistent pictures
- **Style per world** in Settings: presets (painted fantasy, ink and wash, woodcut, storybook, grim realism) with editable wording, palette and things to avoid.
- **Framing by type:** portrait, creature, place, item, faction emblem, top-down map.
- **One template** (`lib/art/template.ts`) combines style, framing and the request. Every route to a picture uses it, and the final prompt is saved with the picture so you can see it.
- **Switch:** "Use the picture template". Off sends your words as written.
- **Inked records:** a picture you ask for becomes a proposal instead of being refused, as your map was.

Not included: copying the look of a reference picture.

### 5 · After play
- **Add a transcript** in Settlement: paste text or upload `.txt`, `.md`, `.vtt` or `.srt`. "Name: words" lines and timestamps are read when present. It uses the existing transcript tables, so search, corrections and citations work. No audio is needed.
- **World updates:** the Librarian proposes what happened as story changes, each quoting its evidence. A change can include an event, a fact or tie that began or ended, a new person or place, and a thread that moved.
- **You decide:** accept, edit or decline each one, or accept all. Nothing becomes history without you. A change saves completely or not at all, and can be reverted.
- **What next:** two to four possible paths, which you can add to the Story canvas as possibilities or to the next session's preparation.
- **Long transcripts** are read in parts. If one part fails, the rest is still shown.

Follows REV-001, REV-004 and REV-012. Extends `session-draft.ts` and `app/settlement/`, and reuses the existing `change-set.tsx` design, which currently shows only sample data. Needs a migration.

### 6 · The full run
A new world, **The Greenmarch Charter**: an original story with Kingmaker's shape (a charter to tame wild land, places to explore, a bandit lord, a settlement to grow, an older power beneath it). No names or text from the published adventure.

1. One sentence to a campaign, with a Desk full of connected people, factions and places.
2. One big job: a full location with rooms, monsters and pictures.
3. Story canvas: scenes, branches and threads.
4. Prepare the first session from those scenes.
5. Stage: move through scenes, run a fight, roll, take notes, end the session.
6. Add a transcript I write, in which the players go off plan, contradict a note and befriend an enemy.
7. Settle it, check the world changed correctly, choose a path and prepare session two.

I'll log every problem, fix it, then repeat the full run. Steps 1 and 2 also compare Luna and Terra, so you can choose a default on quality and cost.

## Limits
- **Spending:** $10 in total across all test runs and pictures, tracked in one ledger. I stop and tell you before passing it. Increment 1 comes first because limits need real prices.
- **Your worlds:** Drowned Temple and Ironshore are only read. Automated tests use their own database.
- **Not in this goal:** live audio and transcription, phone layouts, access control for the model selector.

## Verification
- **Regression tests** for the two failures above, using the same shapes as your real requests, plus cut-off replies, whole-job undo, prompt building, transcript formats, and accepting and reverting a story change.
- **Every increment:** typecheck, app tests and Storybook tests, run side by side. All pass today (702 app, 207 Storybook).
- **Librarian judgment:** extend `tests/librarian-evals.test.ts` with a multi-room place, connecting cards, and a transcript with known right answers.
- **UI:** compare each screenshot problem before and after, in light and dark, at 1024 and full width.
- **Catalogue:** update only the entries whose behaviour changes.
- **Final:** the second full run finishes with no manual database work and no unexplained failures, and the world stays available for you to explore.

Price sources: [OpenAI's price announcement](https://openai.com/blog/advancing-the-price-performance-frontier-with-gpt-5-6), [OpenAI pricing](https://openai.com/api/pricing/)

## Progress log

### 2026-12-21 · Started

Baseline before any change: typecheck clean, 702 app tests and 207 Storybook tests passing.

### 2026-12-21 · Increment 1, work that saves and real costs

- A proposal is out of date only when the part it writes changed. Pictures and sibling changes no longer block it.
- Undo now covers rewrites, facts recorded about an existing record, and several changes to one record accepted in any order.
- A name sent beside a record counts as an update. Facts already recorded are left alone and reported.
- Ink changes only when the GM accepts, in every mode. Accepting used to fail on inked characters.
- Replies cut off by their length limit are picked up again, up to three times, then Relic says so.
- Prices for Sol, Terra and Luna come from OpenAI's pricing page. Cache writes are now counted separately.
- The panel offers a model and effort in development. The server checks both.
- Found in the running app and fixed: Review showed "Subject 1" and cut off the text being accepted, a refused undo gave no visible message, and the Mode text ran into its arrow.
- Checks: typecheck clean, 714 app tests, 207 Storybook tests.

### 2026-12-21 · Increment 2, the UI problems

- The card toolbar uses the plain surface, sits just inside the card, and stays compact until an expanded card is wide enough. Very small cards still get Focus and the menu.
- Hover buttons stay away while cards are small on screen, so they no longer cover names. Selecting a card offers the same actions.
- Far-out names are sized so their longest word fits.
- New cards are placed clear of the space a neighbour opens into.
- Fit, the `0` key and the opening view use the space between the bars and open panels. The opening view follows cards as they reach full height.
- Sheets: click rules text to edit it, blank lines and unanswered prompts stay folded in Focus, and training reads as words.
- Templates once-through: D&D and Pathfinder sheets gained class, ancestry or species, senses, languages, resistances, reactions and similar lines. The encounter view now shows actions, attacks and powers kept as lines. The Librarian can use templates the GM built, by name.
- Larger gaps, not started: spell slots, and separate rows for each strike or skill.
- Checks: typecheck clean, app and Storybook tests passing. Compared in light and dark, at 1024 and wide.

### 2026-12-21 · Increment 3, big jobs

- A request with several parts becomes a checklist that Relic keeps and works through. It ticks off as cards appear, carries on if the page is closed, and can be stopped and continued.
- One Undo takes back a whole job, with its ties and pictures. Work the GM changed since stops it, and nothing is lost.
- New tools: build a place in full, join many cards at once, arrange around a card or by ties. When a job ends, its new cards are laid out by how they are joined.
- Tried in Greenmarch with one casual sentence: a mill with rooms, a monster with a sheet and someone to talk to, in 72 seconds for about $0.03 of writing. Each automatic picture costs about $0.014, so pictures are most of the bill.
- Found while trying it and fixed: rooms dropped after two shared tries, plain location notes blocking the real link, two kinds of "located at", cards overlapping once pictures arrived, Stop putting the request back in the box, and facts saved but logged as "Not applied".
- Records had no index by world, so searches read every world and unrelated worlds could block each other's saves. Added.
- Still open for increment 4: a picture asked for by name should win over the automatic one painted first.
- Checks: typecheck clean, 743 app tests, 209 Storybook tests.

### 2026-12-21 · Increment 4, consistent pictures

- Each world has a picture style in Settings: five presets with editable look, colours and things to leave out. "See what is sent" shows the exact words. "Use the picture template" turns it off.
- Every picture uses one template and a framing for its kind: portrait, creature, place, item, faction emblem or top-down map. The Librarian can pick another framing.
- The words a picture was painted from are kept, and shown under "How this was painted" when changing an image.
- A picture you ask for replaces one Relic painted by itself, even if Relic is still painting. Replacing your own choice, or a picture for an inked record, waits in Review. Undo brings the earlier picture back.
- Three pictures are painted at once instead of one.
- Tried in Greenmarch in ink and wash with one casual sentence: a portrait, a creature, an emblem and a battle map. All four matched and used the right framing.
- Checks: typecheck clean, 745 app tests, 212 Storybook tests.

### 2026-12-21 · Increment 5, after play

- Settlement takes a transcript, pasted or uploaded. The Librarian reads it with the GM's notes and proposes what happened, each change with the lines it came from. The GM accepts, edits or sets aside each one, or accepts all. A change saves whole or not at all, and can be reverted.
- It also offers two to four paths onward, the players' own plan first. Each can go into the next session or onto the Story canvas.
- Preparing a session can take both sides of a branch. Prepare and Stage show what a scene is for, and play opens on the first prepared scene.
- The Story canvas: scenes can be added to a thread as they are made, and one Undo takes back new scenes and changed ones together.
- Tried in Greenmarch, from preparation to session two, with a written transcript of 57 lines in which the players left the plan. Ten changes accepted, two reverted and read again, one path into session two and one onto the Story canvas.
- Found while trying it and fixed: an oath and a promised boat missed, two events joined into one, ties left standing after someone left a group or a place, settled changes proposed again, late finds listed last instead of when they happened, paths drawn over other scenes and hung off the past, the Story canvas asking again about a settled session, imported lines shown with a clock time, and the Librarian tab covering the introduction at 1024.
- The transcript is now a judgment test with 16 known answers. Read four times by Luna, all 64 were right.
- Checks: typecheck clean, 773 app tests, 215 Storybook tests.

### 2026-12-21 · Increment 6, the full run

The loop was walked twice, each time in a new world: one sentence to a campaign, a ruin with rooms, monsters and pictures, the Story canvas, session one, play, a written transcript, and session two. Problems were fixed as they appeared, and the step was repeated. The second run, in "Greenmarch, the last run", needed no manual database work.

What the runs led to:

- **After play:** new people, places and things can be put on the Desk in one step, beside what they are tied to. A reading now looks twice, so quiet facts are not missed. People who change sides with their leader stay loyal to that leader.
- **Preparing:** "prepare session two from what happened" fills the session that is already planned, in order, around the path chosen after play. It used to refuse because the name was taken. Prepared scenes stand in story order instead of at the end.
- **Story canvas:** the Librarian can track a pressure, and knows where each one stands when preparing. Openings go at the start. One line that can't be drawn no longer throws away the rest.
- **Stage:** dice the GM asks for roll at once, also inside a longer message. "6 of 11" sets both numbers. Fighters named on the spot are built first, and only characters can fight. The Librarian is told which scene is on.
- **Undo:** it compares what is there, not how often it was saved. One case could have lost a GM's work and is fixed. Planned beats and filled sessions can be undone. The conversation stays open afterwards.
- **Wording and layout:** the model's own corrections no longer reach the GM, "already here" is left out after real work, and the Story overview keeps names clear of its points.

Luna and Terra, one try each on matching requests:

| Request | Luna | Terra |
|---|---|---|
| One sentence to a campaign | 15 cards, 33 s, $0.006 | 9 cards, 45 s, about $0.06 |
| A ruin with rooms and monsters | 83 s, about $0.02 | 11 items, 2.5 to 3 minutes, about $0.17 |

Pictures cost about $0.014 each with either. Terra's details are slightly sharper. Luna is faster, costs about a tenth as much and is good enough to stay the default.

Known gaps:

- Sessions the Librarian prepares directly do not appear on the Story canvas.
- Accepted events stack in one column beneath the last played scene, which gets tall.
- "Next turn" still gives a turn to someone at 0 hit points.
- A request that started a fight cannot be undone.
- Rewriting the Librarian's own untouched pencil in Auto still waits for one Accept.

Checks: typecheck clean, 790 app tests, 215 Storybook tests, and the judgment tests with the real model. One of those expected play to open before the first scene, which increment 5 changed, so the test was corrected.

## Spending log

The limit is $10 for new test runs. They are measured from Relic's own ledger for the Greenmarch world.

| Date | Work | Cost |
|---|---|---|
| 2026-12-21 | Increment 1: three live requests and one picture | $0.045 |
| 2026-12-21 | Increment 3: three jobs, 13 automatic pictures | $0.215 |
| 2026-12-21 | Increment 4: four pictures and one request | $0.060 |
| 2026-12-21 | Increment 5: Story canvas, preparation and four readings, with $0.058 of judgment tests | $0.110 |
| 2026-12-21 | Increment 6: two full runs, a Luna and Terra comparison, 65 pictures and $0.24 of judgment tests | $1.63 |

Total: about $2.06 of $10.
