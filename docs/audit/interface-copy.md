# Relic interface copy audit

Status: current-checkout review  
Scope: user-facing product copy outside Librarian prompts, model instructions, and generated responses  
Evidence: source inspection across apps/web/app, apps/web/components, and apps/web/lib

## What this audit is looking for

This review treats wording as part of the product's interaction model. It checks whether a GM can tell:

- what will happen after an action;
- what has already persisted;
- whether a statement is a plan, a capture, a proposal, or settled history;
- where an action will take them;
- whether an error preserved their work and what to try next.

It also flags patterns that can make fixed interface copy feel machine-produced. Those patterns include vague subjects, unexplained abstractions, ornamental phrasing, false warmth, inconsistent title case, repeated “could not” failures, and copy that says an object acted “on its own.”

GM-authored names, world prose, scene text, and Librarian output should be audited separately. They are not treated as interface defects in this document.

## Priority findings

### P0 — “Save & settle” collapses two meaningful states

Evidence: apps/web/components/settlement/session-review.tsx:147

The primary action is “Save & settle”. Relic's own product language distinguishes saving a review, recording decisions, settling a session, and publishing history. The ampersand makes the action feel like one ordinary save, while the result has temporal consequences.

Recommended wording:

- Button: “Save decisions”
- Follow-up action after the saved state: “Settle session”
- If one click must do both: “Save decisions and settle”
- Status: “Saved. The accepted events are now part of the story.”

The exact status should reflect the actual persistence result. Avoid saying “settled” after only a draft save.

### P0 — “All as planned” can turn an unreviewed plan into truth

Evidence: apps/web/components/story/around.tsx:81-86

“All as planned” is short, but it silently converts a session into a blanket acceptance. It does not tell the GM whether this means “all scenes happened,” “all beats remain planned,” or “accept every proposed change.”

Recommended wording:

- “Accept all planned changes”
- Confirmation copy: “This accepts every proposed change from Session {n}.”

If the action accepts history rather than plans, use the exact object: “Accept all recorded changes”.

### P1 — The settings page uses conversational and imprecise artwork copy

Evidence: apps/web/app/settings/page.tsx:68-70

“Automatic artwork” and “New cards get a picture on their own” sound casual and anthropomorphic. The second sentence also has an awkward construction: “some of the pictures you added go once too”.

Recommended wording:

- Heading: “Automatic pictures”
- Description: “When this is on, Relic creates a picture for new cards in the selected categories.”
- Data description: “Relic sends the card name, type, and description to OpenAI. It does not send your notes. With ‘From your pictures,’ Relic sends selected reference pictures once to match their visual style. Unused references are deleted after 30 days.”

This is clearer about who acts, what data leaves the device, and when deletion occurs.

### P1 — The main canvas mixes surface names, action names, and implementation terms

Evidence: apps/web/components/desk/desk-canvas.tsx:972-1159, apps/web/components/desk/desk-surface.tsx:580

The same interaction uses “Desk”, “Canvas”, “Stack”, “Collection”, “Section”, “Card”, “Placement”, and “Board”. Several labels use title case while nearby labels use sentence case:

- “Open Focus”
- “Open in Builder”
- “Create Section”
- “Remove from Board”
- “Fit Board”
- “Switch to Stack”
- “Switch to Canvas”

The user-facing nouns are not all interchangeable. “Stack” is a visual arrangement, “Collection” is the stored group, and “Section” is a different grouping action. A GM should not have to infer this from layout.

Recommended decisions:

- Use “Board” for the composition surface.
- Use “Card” for a visible placement.
- Use “Collection” for a stored group.
- Reserve “Stack” for the collapsed visual state.
- Use sentence case for all labels.
- Change “Create Section” to “Create collection” unless Section is a distinct product object.
- Change “Remove from Board” to “Remove from this Board”.
- Change “Fit Board” to “Fit board”.
- Change “Switch to Stack” to “Show collections” or “Show stack view”, whichever matches the actual mode.

### P1 — Relationship actions hide the important temporal meaning

Evidence: apps/web/components/world-objects/object-connections.tsx:58-102

The UI uses “End”, “Still true”, “Not settled yet”, “Checked by”, and “Added by Relic”. Some supporting text is precise, but the button labels are too short to stand alone. “End” could mean deleting, ending the relationship, or ending the current session.

Recommended wording:

- “End relationship”
- “Restore as current”
- “Not settled”
- “Checked by you”
- “Added by Relic” can remain if the provenance is genuinely system-created

Keep the explanatory title, but make the visible action sufficient without hovering.

### P1 — Repeated generic failures hide the object and recovery path

Evidence: apps/web/app/actions.ts:250,984,992-1048; apps/web/app/entity-actions.ts:69-78; apps/web/components/desk/use-prep.ts:154-248

The product has many variants of:

- “That could not be saved.”
- “Could not reach Relic.”
- “That could not be opened.”
- “Try again.”
- “Relic could not save that.”

The better messages name the preserved work, such as “Your writing is still here”. The weaker messages do not say what was kept or whether retrying is safe.

Recommended error template:

“[Object] was not [verb]. [Draft/work] is still here. [Retry action].”

Examples:

- “The board could not be saved. Your card positions are still here. Try again.”
- “The session could not be prepared. The session name is still here. Try again.”
- “The Library could not load. Your current filters are still here. Try again.”
- “The relationship could not be ended. Nothing changed. Check the current relationship and try again.”

Avoid “That” when the interface can name the object.

### P1 — World recovery copy exposes a key without enough state language

Evidence: apps/web/app/worlds/recovery.tsx:17-32

“Save a recovery key”, “Copy key”, and “Your worlds are back” are understandable, but they do not distinguish generating a key, copying it, and completing recovery. “Copied. Save the key before leaving this page.” is a status message stored in the same error state and may receive error styling.

Recommended wording:

- “Generate a recovery key”
- “Copy recovery key”
- “Recovery key copied. Store it before leaving this browser.”
- “Worlds restored on this browser. Generate a new recovery key for next time.”

The warning about takeover is important. Keep it close to the generation action and use “recovery key” consistently rather than alternating with “one-time recovery key” unless one-time semantics are guaranteed.

### P1 — Settings and profile panels disagree on “Help & support”

Evidence: apps/web/components/canvas/canvas-controls.tsx:179-209

Visible text says “Help & support”, while the dialog label says “Help and support”. The product also alternates between “Open profile”, “Workspace profile”, and “Local workspace”. These are minor differences, but they make a small, highly repeated shell feel unedited.

Recommended wording:

- Use “Help and support” everywhere, or “Help & support” everywhere.
- Use one profile name. “Workspace profile” is the clearest of the three.
- Change “Open profile” to “Open workspace profile” if that is the destination.

### P2 — Copy uses vague location words and unexplained time language

Evidence: apps/web/components/canvas/canvas-controls.tsx:191-194,746; apps/web/components/librarian/chats.tsx:68-76

Examples:

- “Select a few cards first, then group them here.”
- “Continue in a new chat”
- “Takes a short summary with it”
- “No chat says that.”
- “Archived · {count}”

“A few”, “here”, and “short” are vague. “Takes a short summary with it” is especially close to generic assistant-product language and sounds like an AI handoff rather than a defined operation.

Recommended wording:

- “Select at least one card to create a collection.”
- “Continue in a new chat with a summary”
- “The new chat includes a summary of this conversation.”
- “No chats match that search.”
- “Archived chats · {count}”

### P2 — Stage uses an awkward confirmation phrase and overloaded “end”

Evidence: apps/web/components/desk/stage-carriage.tsx:385-428

“Session ended · Settlement starts in …”, “Continue to Settlement”, and “You can undo for a minute before Settlement begins” are close, but the confirmation prompt says “End Session {number}?”. The product has both ending a session and ending a relationship, so the action should name the object and consequence.

Recommended wording:

- “End Session {number}?”
- “The Stage will stop and your captures will stay available. You can undo this for 60 seconds before Settlement begins.”
- “Continue to Settlement”
- “Undo ending Session {number}”

The current footer should also say whether captures remain local, queued, or already saved. That state matters at the table.

### P2 — Transcription copy contains a provider-centric sentence fragment

Evidence: apps/web/components/desk/transcripts.tsx:46-72

“OpenAI lists no storage for this transcription endpoint” is awkward, sounds like a copied policy fragment, and makes a claim about a provider rather than telling the GM what Relic does. “Resume with OpenAI” also makes the provider the action subject.

Recommended wording:

“Relic sends one-minute audio clips to OpenAI for transcription and speaker labels. Relic keeps the audio in this browser. OpenAI’s retention for this endpoint is described in the current privacy notice. Choose cloud transcription only with everyone’s consent.”

If the retention policy is guaranteed and product-owned, state the guarantee directly. Otherwise link to the current policy instead of making an unqualified sentence.

### P2 — Shared mechanics uses terse labels that conceal scope

Evidence: apps/web/components/entities/shared-mechanics.tsx:57-91

“New definition”, “Create & link”, and “Edit shared ({count})” are compact but require domain knowledge. A definition is shared across holders, and the link operation affects the current entity.

Recommended wording:

- “Create a shared definition”
- “Create and link to this entity”
- “Edit shared definition ({count} entities)”
- “Save shared definition”

### P2 — History correction language is understandable but not consistent with Settlement

Evidence: apps/web/components/narrative/history-editor.tsx:33-48; apps/web/components/settlement/session-review.tsx:137-196

Settlement says “Leave out”, “Decide later”, and “Not sure”. History correction says “Take it out of the story”. These are different operations, but the copy makes them sound like the same decision made in different places.

Recommended wording:

- Settlement: “Accept”, “Leave out”, “Decide later”, “Needs review”
- History: “Withdraw this settled event”
- Confirmation heading: “Before you withdraw this event”

Keep “Not sure” for conversational tone only if the product defines it as a durable state. “Needs review” communicates a workflow state better.

## Cross-product consistency map

| Concept | Current variants | Recommended canonical term |
|---|---|---|
| Main surface | Desk, Canvas, Board | Board for the saved composition, Desk for the home surface |
| Grouping | Collection, Stack, Section | Collection for the entity, stack for collapsed presentation |
| Open detail | Focus, Preview, Builder | Focus for reading, Builder for editing, Preview only for proposal review |
| Persist | Save, Saved, Apply, Done | Save for persistence, Apply for a proposed change, Done for dismissing a completed step |
| Historical truth | Ink, Settled, In the story | Ink for authored assertion, Settled for accepted session change, In the story for projection |
| Relationship end | End, Still true, Take the ending back | End relationship, Restore as current |
| Search empty | Nothing by that name, No chat says that, No sessions yet | No results match that search |
| Error subject | That, This, Relic, The Library | Name the affected object or operation |

## Interface patterns that can read as AI-generated

These are not proof of generated text. They are useful lint rules for fixed product copy and review prompts.

1. Avoid first-person or autonomous object language: “New cards get a picture on their own”.
2. Avoid vague deictics: “here”, “that”, “something”, and “a short summary” when the object can be named.
3. Avoid ornamental reassurance: “Your worlds are back” is warmer than the state proves. Prefer “Worlds restored on this browser”.
4. Avoid polished but empty transitions: “Before you save”, “Take a short summary with it”, and “Something is building” should name the state or action.
5. Avoid repeated generic failure syntax. The error should name what was preserved and what can be retried.
6. Avoid inconsistent punctuation and case in repeated shell controls. “Help & support” versus “Help and support” is easy to detect in a copy lint.
7. Avoid unexplained product abstractions in primary controls: Ink, Pencil, Collection, Settlement, and Builder need nearby context when first introduced.
8. Keep fiction-specific poetic language out of controls. “Something is building” may be good campaign fiction, but it is weak as a generic empty-state label.

## Recommended copy lint

Add a review-only script or CI check that searches user-facing source for:

- title-case labels in components that use sentence case nearby;
- “That could not”, “Could not”, and “Try again” without a named object;
- “on their own”, “something”, “a few”, “here”, and “short summary”;
- duplicate concepts with different labels, especially “Help & support” / “Help and support”;
- “Save &” labels where the action has a second semantic consequence;
- “End” buttons without an object in their accessible name;
- statuses placed in variables or DOM nodes styled as errors.

This should be a warning report, not an automatic rewrite. The GM's own words and fiction should be excluded by source boundaries.

## Suggested review order

1. Resolve the P0 settlement and session-truth language.
2. Establish the surface glossary and sentence-case rule.
3. Rewrite the settings and recovery data-handling copy.
4. Replace generic error messages with object-preserving messages.
5. Normalize relationship and history correction actions.
6. Run the copy lint against the remaining interface and review any hits manually.

