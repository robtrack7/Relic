# Goal: campaigns worth running, and a tidier Desk and Story

## Context

The full loop works. Two things need attention next: a set of rough edges you found on the Desk, Story canvas and Library, and the quality of the campaigns themselves. You noticed they all feel eerily alike, "always a bell".

**You're right about the sameness.** I counted across the worlds on this computer:

| Found | Where |
|---|---|
| Bells | 5 of 6 Greenmarch worlds. No opening request mentioned one |
| A character called Mara | 3 of 6 Greenmarch worlds |
| "The Bellwater Gallery" | Invented separately in 2 worlds, once each with Luna and Terra |
| "Sister Caldris" | 2 worlds |
| Drowned, sunken or flooded places | Every Greenmarch world |

**It probably isn't watermarking.** Text watermarks nudge individual word choices in patterns too faint to notice; they don't add bells. The better explanation is that models trained in similar ways settle on the same favourite answers. A [Cornell study](https://news.cornell.edu/stories/2026/10/who-elias-lighthouse-keeper-ai-fiction-tells-same-old-story) of 20,000 AI stories found the same 11 words in 88% of them, and "Mara" in 16.7%. The cause isn't proven.

**Relic makes it worse, and that part is my doing:**
- Its instructions to the Librarian mention "Mara", "The Drowned Gate, a flooded entrance hall", "a rising flood" and "something waking" (`playbooks.ts`, `job.ts`, `after-play.ts`).
- Each world has one endless conversation. The last 40 messages are resent with every request, so old images keep feeding new work.
- `build_saga` writes a whole campaign in one reply at one size. The premise mostly repeated the request, and "the last run" has no history events at all.

**Done when** the same request gives clearly different campaigns, a full campaign has real history and secrets that pay off, a one-shot fits one evening, and Luna does it for cents.

## My view on the campaign skill

Yes to a method, no to example campaigns: a small model copies examples, which is how Mara got in. Telling it to "be original" or "no bells" is also weak. So Relic should do what models are bad at (chance, names, remembering what was used, checking), and Luna should do what it is good at (writing one well-described piece at a time).

You didn't pick answers to my four questions, so this plan uses my recommendations. **Change any of these:**

| Choice | Planned |
|---|---|
| How much is written up front | Whole arc in outline, opening chapter in full, later chapters written as play reaches them |
| Check-in | Up to three clickable questions, then three pitches to choose from. "Just build it" skips both |
| Open shelf | A slim bar in the bottom row, the height of the zoom pill (52px) |
| Desk shelf | One shelf shared by Story, Desk and Boards |
| Librarian memory | A chat menu, automatic summaries, and one short notes page you can edit |

## Increments

Work starts on a new branch from `main`, `feat/campaign-method`. Each increment ends with tests, a check in the app, a commit and a push.

### 1 · Desk, Story and Library fixes
- **Card toolbar:** lines up with the card's outer edges again. The 10px inset is in `CanvasSelectionToolbar` (`canvas-controls.tsx`).
- **Zoomed out:** the toolbar has a 124px minimum, so it outgrows small cards. It will match the card's width, dropping buttons in order. When a card is too small, it becomes a small separate pill centred beneath it.
- **Resize handle:** sits on the card's bottom-right corner instead of floating outside it (`world-placement.module.css`). Hidden when cards are too small to resize.
- **Orbit, opening:** clicking a picture **or its name** opens that person or place in the Focus panel beside the story. Today the name isn't clickable and closes the orbit, and "Open" only runs a Library search. The panel is the Desk's own (`EntityFocusVisit`, `WorkspaceShell` `focusPanel`), with "Show on Desk". Follow, "Why are they here?" and remove move to right-click and a small "…" button.
- **Orbit, creating:** "+" can already create someone, but only shows it once you type. "New" will always be visible, with kind, name and one optional line about them. They are saved to the Library and linked to the scene. A prompt then offers **Put on the Desk**, with suggested connections to the scene's place and people for you to confirm.
- **Library gap:** the list stops at 1040px while the details panel stays at the far right (`library.module.css`). The list will fill the space up to the panel.

### 2 · One shelf
- The Shelf button stretches into the slim bar. Ideas become chips, and pictures become thumbnails that enlarge on hover. It scrolls sideways when full and never covers the tools or minimap.
- It appears on the Desk and Boards with the same contents. "23 cards · Saved" moves to make room.
- An idea dropped on the Desk becomes a note card; on the Story canvas it becomes a scene, as now. A Desk card can be set aside on the shelf: it leaves that board but stays in the world. Dropped on a scene, it is linked to it.
- Reuses the Story canvas's saved layout and merging (`lib/story/canvas.ts`, `store.ts`).

### 3 · Librarian chats and memory
Your chat menu is the right idea, and Relic's own rule (LBR-005) already asks for it: chats you can start, reopen and search, with summaries that never count as world facts. None of that is built yet.

- **Chat menu** at the top of the Librarian: New chat, recent chats, search, rename and archive. Chats name themselves from your first request. They belong to the world, so the same chat follows you between Desk, Story and Prepare. Today's conversation becomes the first one.
- **New chat starts clean.** It knows the world, the campaign plan and your notes, but nothing said in other chats. "Continue in a new chat" carries over a short summary instead.
- **Summaries are automatic.** In a long chat, recent messages stay word for word and older ones are condensed for the model. You can still read all of it, and there is no button to manage.
- **Notes for the Librarian**, the lightweight memory document: one short page for how you like to work, such as "no undead" or "we play three hours". One list for this world and one for all your worlds. The Librarian can suggest a line, and you approve it.
- **Where things are remembered:** facts go into the world, story intentions into the campaign plan, and preferences into the notes. A hidden memory would drift away from what your cards say.
- **Big jobs skip the chat.** Each piece gets the plan and what it needs, not the conversation around it.
- A running job carries on if you switch chats, and Undo still works. Needs a migration: `librarian_chats`, a chat for each message, and the notes.

### 4 · Break the sameness
This applies to **everything** the Librarian invents, not only campaigns.
- **Clean instructions:** remove every story image and name from what the model is sent. A test keeps them out.
- **Relic draws the ingredients:** for whatever you left open, Relic picks at random from decks I'll write: how people live, what is scarce, what kind of power rules, what sort of problem it is, where wonder comes from, the mood. Your own words always win.
- **Relic makes the names:** each culture gets its own sound rules, and names used in your other worlds are skipped. The model picks from that list.
- **Several ideas before one:** Luna writes six pitches, including unlikely ones, and Relic keeps the three least alike. Asking for a spread like this made creative writing 1.6 to 2.1 times more varied in [one study](https://arxiv.org/abs/2510.01171v3).
- **A check afterwards:** Relic compares new work with common AI habits and with your other worlds. A repeated name or image you didn't ask for sends that piece back once, with a different ingredient. It happens after writing because naming a trope in the instructions invites it.

### 5 · The campaign method
New `lib/librarian/campaign/`, replacing `build_saga`. Each step sends Luna only the instructions it needs.

1. **Brief:** keeps your words, and settles the size: one evening, a short arc, or a full campaign.
2. **Pitches:** three, each with what is really going on, who wants what, and what the players will do. Pick one, mix them, or ask for more.
3. **Foundation:** the private plan everything else is written from.
   - **The truth** behind events, and three to five turning points in history, each leaving something players can find today.
   - **Powers:** what each wants, how it acts, and its next move if nobody interferes.
   - **Secrets:** each with at least three clues in different places.
   - **Chapters:** a question, a change and at least two ways through. Situations, never a fixed ending.
4. **Check:** Relic, not the model, tests that list and asks only for what is missing.
5. **Build:** the existing checklist runner (`job.ts`) makes it real with `build_place`, `build_character`, `connect`, pressures, scenes and preparation. Progress, Stop, Continue and one Undo work as they do now.

| | One evening | Full campaign |
|---|---|---|
| History | One past event that matters tonight | Three to five turning points |
| Powers | One or two | Three to five, each building on its own |
| Story | Four or five scenes with an ending in reach | Three to six chapters, the first in full |
| Ready to play | All of it | Session one |

History is saved as pencil events, tied to where it left its mark and gathered in a "Before the story" stack on the Story canvas. The plan can be opened and edited from the Story canvas.

### 6 · A campaign that keeps moving
- When a session is settled, the Librarian proposes how the plan changes: powers make their next move, found clues are ticked off, and a chapter the players bypassed is reshaped rather than forced. You accept or decline each, as you do now.
- "Prepare the next session" writes the next chapter in full from what really happened. Extends `after-play.ts` and `prepare.ts`.

### 7 · Prove it
- **Before and after:** four different requests plus one repeated four times, on the current version and the new one. Scored on shared names, repeated images, history, clue coverage and connections.
- **Luna alone, or with Terra** writing only the foundation. If Terra is clearly better there, I'll show you both and the price.
- **Your eyes:** unlabelled pitches from old and new, for you to judge. Numbers can show variety but not whether it's good.
- One full campaign and one one-shot built in the app, played through to a second session.

## Limits
- **Spending:** at most $3, from the $7.94 left of your earlier $10. My estimate is 5 to 15 cents for a full campaign, plus about 1.4 cents a picture.
- **Existing worlds** are left as they are.
- **One product rule changes:** SGA-004 says to build "the smallest useful starting world". I'd change it to the size you ask for, with small as the default.
- **Not included:** phone layouts, importing published adventures, copying a named author or setting.

## Verification
- **Tests:** toolbar and handle at 25% to 200% zoom, orbit click and keyboard use, creating and connecting from the orbit, shelf moves between views, prompt cleanliness, name lists, the sameness check, the foundation check, undo of a whole campaign, a new chat carrying nothing over, summaries, and chats staying within their own world.
- **Each increment:** typecheck, app tests and Storybook, run side by side (790 and 215 passing now).
- **In the app:** your four screenshots before and after, in light and dark, at 1024 and full width.
- **Real-model tests:** extend `tests/librarian-evals.test.ts` with sameness and structure scores.
- **Catalogue:** update only entries whose behaviour changes. Progress is logged in `docs/design/goal-campaign-method.md`.

## Progress log

### 1. Desk, Story and Library fixes (done)
- The card toolbar is exactly the card's width. Below 124px on screen it becomes a centred pill beneath the card, and the resize handle hides. The handle now sits in the card's corner.
- Orbit pictures and names open Focus beside the story. "…" and right-click hold everything else. The canvas, its controls and the pressure note give way to the panel.
- "Show on Desk" goes to `/?show=<id>`, which brings the card in if the Desk doesn't hold it.
- "New" is always offered from a scene. A newcomer is saved with one line, then offered the Desk and connections to the scene's cast (`lib/story/newcomer.ts`, `ties.ts`). A recorded location is never replaced.
- The Library list fills the space up to Focus.
- 795 app tests and 217 Storybook tests pass.

### 2. One shelf (done)
- `components/shelf/shelf.tsx` is the bar: 52px, chips and thumbnails, pictures enlarge on hover, sideways scroll. With no room beside the tools it stands just above them. The Desk's card count sits on top of it.
- Contents are kept with the Story canvas: `layout.shelf` for scenes, and the new `layout.kept` for world records. Boards read and change it through `lib/story/shelf-store.ts`.
- An idea becomes a note card exactly where it is dropped. A whole scene (with beats, people or choices) is refused, because a note would lose them.
- Threads, and events with a place in time, can't be set aside.
- Found in the app: removing a record's last card archived it, even when a scene used it. The shelf and the story now count as places a record lives.
- A note card with a title and no text used to look blank. It now shows its title.
- 805 app tests and 222 Storybook tests pass.

### 3. Librarian chats and memory (done)
- **Chats:** `lib/librarian/chats.ts`, `api/librarian/chats`, and the menu in `components/librarian/chats.tsx`. The migration makes each world's conversation its first chat.
- **Summaries:** once 12 messages (or 12,000 characters) are older than the last 8, Luna folds them into the chat's summary after the answer is sent. If that fails, the older messages are still sent whole.
- **Continue in a new chat:** the summary is shown at the top of the new chat. Without the model, it falls back to the GM's last five requests.
- **Notes:** `lib/librarian/notes.ts`. Every request and after-play reading follows them. `suggest_note` can only suggest.
- **Big jobs:** the checklist now comes with a `brief` of what was settled. Pieces get that and no chat history.
- **In the app with Luna:** told "I never want undead in any of my games", it suggested the note itself. The summary it wrote for the next chat was accurate.
- 814 app tests and 225 Storybook tests pass.

### 4. Break the sameness (done)
- **Where it lives:** `lib/librarian/invention/`: `chance` (repeatable draws), `names` (sound rules for 14 peoples), `decks` (nine decks of situations), `habits` (what models overuse; only for checking, never sent) and `invention` (dealing and reading).
- **Clean instructions:** every story image and name is gone from the prompts and tool descriptions. A test reads all of them.
- **Dealt with each request:** names in the world's own two styles, a few wants, habits and finds, and a starting situation while the world is nearly empty. Each round of a checklist is dealt new ones.
- **Read before saving:** a common AI name, a name from the GM's other worlds, or an image the piece leans on goes back once. Anything the GM or the world already said is left alone, and so is everything on Stage. Checklists are read too.
- **Before and after, on Luna:** "Make me a small town with three people in it who don't get on", four times each. Before, Mara Venn was in all four, and three towns were called Brackenford. After, there were no repeats. The cost was 0.9 and 1.1 cents a town.
- Picking the three least alike of six pitches is written and tested, and is used by the campaign method.
- 827 app tests and 225 Storybook tests pass. The microphone story needs the machine to itself, so it runs alone.

### 5. The campaign method (done)
- **Where it lives:** `lib/librarian/campaign/`: `plan` (the private plan and what is missing from it), `steps` (what the model is told at each step), `store`, `lay` (putting it in the world) and `run`. One row in `campaigns` holds the brief, the ideas and the plan.
- **Asking:** up to three questions with clickable answers, then three ideas of the six Luna wrote. "Just build it" skips both. A size nobody mentioned is asked about, and one evening is the default.
- **Checking:** Relic asks again only for what the plan lacks: history that left something behind, three clues in different places, a real choice of ways. Something renamed takes the old one's place everywhere.
- **Building:** the checklist writes up only cards the campaign made itself. Anything already in the world stays as it was. One Undo takes it all back, and the ideas are still there to choose from.
- **In the app:** the ideas are cards in the conversation. History is a "Before the story" stack, chapters ahead are open questions, and "Campaign plan" opens beside the story to read and edit. The session is prepared with a brief.
- **Luna, eleven campaigns:** one evening costs 2 to 3 cents and takes about two minutes. A full campaign costs 4 to 6 cents and takes three to five. New places and people also get a picture each, about 1.4 cents.
- **Found by reading them:** contracts, ledgers and debts had become the new bell, in five of the first seven. A dozen dealt cards pointed that way, and so did asking for clues that are "read". Those are changed, most clues are now things noticed by being there, and leaning on paperwork is sent back. The next three mentioned it 1 to 3 times in a thousand words, down from 13 to 31 in the worst ones.
- **Also found:** writing up a place counted as a change to the people in it, which left some of them waiting in Review.
- `build_saga` is no longer offered. Old ones can still be read and undone.
- 849 app tests and 228 Storybook tests pass.

### 6. A campaign that keeps moving (done)
- **After play:** once the session has been read, it is held against the plan (`campaign/after`). Clues found, moves made, new plans, a finished power, a finished chapter and a reshaped one are each their own change in Settlement, under "Your campaign plan". Each can be accepted, set aside or reverted, and none becomes an event.
- **What comes next:** `campaign/next` writes the next session from what was accepted, recapped or noted. "Write the next session" in Settlement starts it, and so does asking in words, such as "plan what comes next, they want to chase him". It adds only what its scenes need, and one Undo takes it all back.
- **In the app with Luna:** a one-shot about a wedding was built, played (from a written transcript that skipped a planned scene and let the villain get away), settled and carried on. The next session took about 40 seconds and a cent. It opened where the players left off, with a fork down the road they had chosen.
- **Found by playing it:**
  - Luna copied the reference numbers in an example, and ticked off a clue nobody had found, five times out of five. The examples hold no real ones now, and five out of five were right.
  - Someone who fled was given the players' plans as his own. His moves are now his.
  - A planned scene was kept although its villain had left. The model now says where everyone in it is before it decides.
  - "The smugglers' road" and "Smugglers’ Road" became two places.
  - Undo compared rows by the order of their keys, and refused.
  - Writing up a card the campaign had just made was never read for habits, which is how bells came back. A single uninvited bell is now sent back, in any piece.
- 861 app tests and 233 Storybook tests pass.

### 7. Proof (done)
- **Before and after, eight requests each on Luna:** the same "fantasy one-shot for tonight", four times, plus four different requests.

| | Before | Now |
|---|---|---|
| The four identical requests | All four were "The Bell Beneath…", three with a Mara Venn | No person or place in common |
| Names in more than one of the eight worlds | Mara in 5, Venn in 6, Caldus in 2 | Two minor names, in 2 each |
| History | None | One past event for an evening, three or four otherwise |
| Secrets with three or more clues | None | All of them |
| Connections | 7 to 12 | 11 to 31 |
| Time | 21 to 42 seconds | 2 to 3½ minutes |
| Cost, without pictures | Half a cent | 3 cents |

- **A full campaign, played to a second session:** built, prepared, run and settled from a transcript that skipped a whole chapter. The skipped chapter counted as played, a dead man's part ended, and the next chapter was rewritten around what the players had taken.
- **Luna or Terra:** Terra's private plans hold together better, at 11 to 18 cents instead of 3 to 4. Luna stays the choice here. Samples of both, and unlabelled openings from before and after, are in `campaign-samples.md`.
- **Found by reading and playing them:**
  - One heist had left the birthday for a road, and openings mentioned "the GM". Every idea now keeps the occasion, place, kind and mood that were asked for, and an opening says what is wrong and what is asked of the players.
  - A chapter still to come was left standing before the Now line. It moves after the new scenes.
  - After Undo, asking again forgot the chapter's card, and sent a card to Review that nobody had touched.
- **Still weak:** a "bit scary" request can come out as intrigue, and records and ledgers turn up more than they should.
- 863 app tests and 233 Storybook tests pass.

### 8. The interview and the story brief (done)
- **Why:** the worst result is being given something you didn't want, with no way to steer it. Relic now finds out what the GM wants before it makes anything.
- **Where it lives:** `lib/librarian/campaign/`: `brief` (the checklist of what a story needs, and who each line came from), `interview` (what is asked next), `sparks` (what was brought) and `step` (one question to the model, answered by one tool). The brief is one column on `campaigns`, so there is no second place to keep in step.
- **Who does what:** Relic keeps the checklist and the count. Luna words the questions and writes the lines. The model chosen for building gets the finished brief, not the chat.
- **Sparks:** words, pictures, maps and notes, selected or on the Desk. From a test map Luna read all five place names, the road between them and a warning in the water, then asked what could join them to a portrait and two half-sentences.
- **Cost, on Luna:** 1 to 3 cents and five to fifteen seconds a round. Looking at pictures adds a few seconds, once.
- **Found by using it:**
  - Luna said the GM had asked to "just build it" when nobody had. Skipping the questions now takes the GM's own words.
  - Asked to pass on what the GM had said earlier, it passed on Relic's own dealt inspiration, and that was marked "You said". Relic now copies the GM's messages itself.
  - "Her sister was the last payment" was dropped, and a correction pointing that out was ignored. Relic now looks for every sentence the GM wrote, and asks again for what is missing.
  - Told what was missing, the model sometimes simply stopped. Every step is now asked afresh, once.
  - A scene with no request in it became a single card. It now begins a story.
- **Built from it, on Luna:** a portrait, a map and two half-sentences became 17 connected cards and a first session, in about four minutes and 8 cents with five rounds of talking. The sister, the brooch and every named place were in the plan. A map Relic painted itself worked as a start too.
- **Not done:** building waits for the story to be approved, but not for the plan. Nothing yet checks the finished campaign against the brief line by line.
- 905 app tests and 234 Storybook tests pass.
