---
id: LBR-005
status: active
kind: behavior
authority: current
system: SYS-13
family: interface
storybook: none
depends_on:
- LBR-009
- LBR-012
---

# LBR-005 — Conversation History & Memory Boundary

Parent: [[SYS-13 — Librarian]]

## Purpose

Preserves useful Librarian conversation history while preventing chat from becoming hidden canon or an uncontrolled parallel memory store.

## Conversation persistence

Chats persist and belong to the world. One is open at a time, and it follows the GM between the Desk, Story and Prepare. The GM can start a new one, reopen, search, rename and archive. A chat names itself from its first request. Archiving never deletes.

A new chat knows the world and the GM’s notes, and nothing said in other chats. **Continue in a new chat** takes a short summary with it, which the GM can read.

A large request made in pieces gives each piece what was settled, not the conversation.

## Context provenance

Messages can retain references to the semantic context snapshot used for that turn.

## Long-thread compaction

Recent messages are sent to the model word for word and older ones as a summary, made automatically. Every message stays readable. Compaction must be derived, rebuildable, non-canonical, and unable to override settled world state.

## Memory boundary

Conversation is not canon. `Remember that Seraphine hates roses` becomes explicit world-write intent: update appropriate world material, create a Fragment, or propose according to authority.

## Notes for the Librarian

One short page about how the GM likes to work: one for this world and one for all of theirs. The Librarian reads both before every request. It may suggest a line, and only the GM adds it.

| What | Where it is kept |
|---|---|
| Facts | The world |
| What the story is heading for | The story plan |
| How the GM likes to work | The notes |
| How this world sounds | Its voice, on the same page |

The voice is a few lines: a manner, some everyday words with their meanings, and what would sound wrong. A new campaign suggests one if the world has none. The GM can change it, clear it or ask for another, and it never replaces one they wrote. It colours names, speech and descriptions. Clues, rules, numbers, warnings and records of play stay in plain words.

## Relationships

- [[LBR-009 — Intent, Authority & Autonomy Gate]]
- [[LBR-012 — Execution, Progress, Receipt & Undo]]

## Handoff

Build **LBR-005 — Conversation History & Memory Boundary** so durable memory lives in Relic’s actual semantic structures.
