# Figma final consistency pass (2026-11-17)

Figma file `EOiLM01EOGgDKp0rvaud6d` (Relic Design Direction).

**Status:** validated candidate. Final consistency pass, 2026-11-17. Figma becomes the implementation reference once accepted. No production code changed.

**Purpose:** one shell, one rail, one context-label rule across every page, plus a map from Figma components to the code that must change.

Continues `phase-6-handoff.md` (decisions D17 to D25).

## 1. Page map

| Page | ID | Use |
|---|---|---|
| 01 Start Here | `216:3702` | Entry point, reading order |
| 02 Desk & Session | `17:3` | Desk, card states, Prepare, Stage, Settlement, Library |
| 03 World Objects & Authoring | `39:849` | Focus, Builder, object screens |
| 04 Narrative | `245:112` | Chronicle, Weave, and Ripples (Wake & Field). Narrative Lamplit. Reading rules. |
| 05 Foundations | `23:278` | Tokens, type, elevation |
| 06 Shared Components | `23:281` | Shell and navigation, carriage, dock, controls |
| 07 World Object & Authoring Components | `23:282` | Cards, Focus, Builder parts |
| 08 Narrative Components | `90:113` | Weave and Chronicle parts, Temporal View Switcher |
| 09 Responsive & Motion | `23:285` | Tablet, narrow, motion |
| 10 Archive, Narrative | `201:943` | Historical Saga screens. Rail and label only. |
| 11 Archive, Product & Decisions | `90:112` | Historical. Rail and label only. |

Page 04 now holds Chronicle, Weave and Ripples. The Ripples reference moved there from page 10: reading rules `300:4172`, J0 `300:4174`, J `300:4175`, K `300:4176`, L `300:4177`. Page 04 runs in three bands (headers `376:4038` Chronicle, `376:4040` Weave, `376:4042` Ripples).

## 2. Component-to-code map

Code root: `apps/web/components/`.

| Figma component (ID) | Code today | Gap |
|---|---|---|
| Navigation Rail (set `364:3279`: Narrative `95:295`, Desk `364:3135`, Boards `364:3165`, Library `364:3196`, Sessions `364:3224`, None `364:3253`; old rail `21:102` archived on page 11) | `workspace/workspace-navigation.tsx` (`WorkspaceNavigation`, `WorkspaceDestination`, `WorkspaceDestinationIcon`), `workspace-navigation.module.css` | Destinations are prepare/boards/library/sessions. Need narrative/desk/boards/library/sessions, `Current` incl. `None`, braid icon. No Desk destination today. |
| Nav Destination (`20:169`) | `.destination` in `workspace-navigation.module.css` | Matches Default/Hover/Current. Shadow role drift (D19 note in phase 6). |
| Top Bar (`21:207`; Desktop `21:130`) | `canvas/canvas-controls.tsx` `WorkspaceTopbar`, `ProfileControl` | Tablet and Narrow variants: check. Geometry 28,18,w1384 is the reference. |
| Board Selector (`21:123`) | `desk/world-bar.tsx` `WorldBar` | Context label text per D29 is not implemented. |
| Search Field | `ui/search-field.tsx` `SearchField` | None expected. |
| Carriage (`25:104`: Stage `25:24` (live session content), Librarian `25:60`, Prepare `345:9557`, Settlement `379:5004`) | `carriage/carriage.tsx` (`CarriageShell`, `CarriageHeader`, `CarriageSection`, `CarriageFooter`); Prepare content `desk/prep-rail.tsx`; Librarian content `desk/librarian.tsx` | Verify widths: Prepare 336, Stage 312, Librarian 352. |
| Carriage Launcher (`21:99`) | `carriage/carriage.tsx` `CarriageLauncher` (`compact` prop) | None expected. |
| Canvas Tool Dock (`21:211`) | `canvas/canvas-controls.tsx` `CanvasToolCluster` | Dock centres in the centre column between carriages (verify). |
| View Controls (`21:276`) | `canvas/canvas-controls.tsx` `CanvasViewControls`, `ContextualMinimap` | Bottom 96 with an overlay right carriage (verify). |
| Workspace Status (`21:413`) | `desk/desk-surface.tsx` `<footer className={styles.workspaceStatus}>` (~line 410); `desk/desk.module.css` `.workspaceStatus` (~2911, overridden at ~2954) | Two conflicting base rules; the later one (left 24, bottom 28) wins. Remove the dead bottom-right rule. |
| Focus Panel (`25:216`) | `entities/entity-focus.tsx` `EntityFocus`, `entities/entity-chrome.tsx`; hosted by `workspace/workspace-shell.tsx` `focusPanel` | Pairing: Focus w 420, 12 left of Librarian. Verify. |
| Librarian Composer (`25:6`) | `librarian/librarian-composer.tsx` `LibrarianComposer` | None expected. |
| Temporal View Switcher (`265:1505`) | New | Chronicle, Weave, Ripples. |
| Weave: Event Node `265:1443`, Weave Label `265:1452`, Thread Name `265:1468`, Event Title `265:1469` (page 08) | New | No narrative code exists. |
| Chronicle: Chronicle Mark `280:2973`, Event Tie `280:2977`, Position Cursor `280:2987`, Session Row Label `280:3000`, Clock Toggle `280:3013`, Chronicle Entry `280:3014`, Compare Row `280:3038` (page 08) | New. Domain refs only in `lib/world/model.ts`. | No surface or route. |
| Ripples: Possibility Node `300:4209`, Pressure Mark `300:4210`, Now Stone `300:4221`, Wake Stone `300:4227`, Order Label `300:4230`, Edge Condition `300:4233`, Edge Excludes `300:4235` (page 08, section `364:12399`) | New | Wake & Field only. |
| Settlement screen (`210:2530` "14 Settlement · Session 11 · 1440", page 02; Weave preview `381:3973`) | New | REV-002 surface not in code. |

## 3. Shell spec

1440x900 frame. Taken from the shipped code. Code wins where Figma differed.

| Element | Rule |
|---|---|
| Top Bar (Desktop) | x 28, y 18, w 1384. Order: wordmark, context selector, centred search, arrangement toggle, profile |
| Navigation Rail | 48px circular buttons, gap 14, total height 296, y 158. x = 20 at rest; x = left carriage right edge + 16 when a left carriage is open |
| Left carriages | y 76, bottom inset 20 (height 804), x 20. Prepare w 336, Stage w 312. Closed: launcher pill at 20,76 (min-height 46) |
| Right carriages | y 76, bottom inset 20, right 20. Librarian w 352 (x 1068). Focus w 420, 12 left of the Librarian when both show |
| Tool Dock | bottom 20 (y = 900-20-h), centred in the canvas centre column |
| View Controls | bottom 20, right 20. Bottom 96 with an overlay right carriage |
| Workspace status | left 24, bottom 28 |
| Builder | y 76, bottom 20; left = 20 + 64 at rest. Left carriage folds to its 48px launcher when the Builder would be < 720 wide. Right panels that cannot pair fold to 48px lane marks |
| Tablet 1024x768 | Top Bar Tablet variant. Same rail and carriage rules. Split when the centre falls < 720 |

Code citations:
- Rail size, gap, circular buttons: `workspace/workspace-navigation.module.css` (`.rail`, `.destination`).
- Pairing, split, Builder minimum 720: `workspace/workspace-shell.tsx` (`BUILDER_MIN_WIDTH`, `resolveWorkspaceGeometry`, `canPairFocus`).
- Carriage widths and launcher: `carriage/carriage.tsx` (`clampCarriageWidth`, `CarriageLauncher`).
- Top Bar and dock: `canvas/canvas-controls.tsx` (`WorkspaceTopbar`, `CanvasToolCluster`, `CanvasViewControls`).
- Workspace status left 24 / bottom 28: `desk/desk.module.css` `.workspaceStatus` (~line 2954).

## 4. Decisions (continuing D25)

- **D26** One Navigation Rail: Narrative (braid icon), Desk, Boards, Library, Sessions.
  - Variant `Current = Narrative | Desk | Boards | Library | Sessions | None`.
  - Prepare leaves the rail. It opens from the left launcher and from Sessions.
  - Chronicle is not a rail destination. It opens from the Temporal View Switcher (Chronicle, Weave, Ripples).
  - The label is "Narrative", never "Storyboard". This supersedes the Saga rail (`95:295`).
- **D27** The rail always owns its column. With a left carriage open, it sits at carriage right edge + 16 and never overlaps it. Screens that showed a carriage with no rail are fixed.
- **D28** Current per surface:

  | Surface | Current |
  |---|---|
  | Desk, card states, Focus, Builder, Lamplit Desk, tablet Desk | Desk |
  | Library | Library |
  | Prepare, Stage, Settlement, Sessions | Sessions |
  | Chronicle, Weave, Ripples, archive Saga screens | Narrative |

- **D29** Top-bar context label (Board Selector text):

  | Surface | Label |
  |---|---|
  | Desk | `Desk` |
  | Prepare | `Session 12 · Prepare` |
  | Stage | `Session 12 · Stage` |
  | Settlement | `Session 11 · Settlement` |
  | Library | `Library` |
  | Narrative views | `Ironshore · Narrative` |

- **D30** Wake & Field is the current Ripples reference (page 04). Radial Lineage (R1 to R5) is missing from the file. It is recorded as a missing alternative, not designed here.
- **D31** The Settlement preview (S4.3) shows the Weave, not the Braided Current. This amends D25: the amber workflow rings stay, the underlying view changes.
- **D32** Where Figma geometry drifted from shipped code, the code wins (section 3). Archive pages 10 and 11 get the rail and label only; their content stays historical.
- **D33** With a right carriage or panel open (Librarian or Focus), View Controls and the Temporal View Switcher sit 20 left of it at bottom 96; otherwise right 20, bottom 20.
- **D34** Document views (the editorial Chronicle stream) carry the Temporal View Switcher but no Canvas Tool Dock.
- **D35** The Librarian's scope label follows where the GM stands: "Desk", "Session 12", "Chronicle".
- **D36** (2026-11-18) Selection is the attached tray plus the effect style `Elevation/Lift Selected`, on both the card and its tray. That style is shadow/contact y1 r2 plus shadow/raised y6 r16 spread −8, so the object looks slightly pulled up. The card's position never changes.
  - The orange registration corners (`Selection · Registration · superseded`, 119:474) are retired; only archive instances on page 10 remain.
  - Multi-selection has no tray: every member carries Lift Selected, and the count shows in the workspace status.
  - `Card Placement` Selected=True loses its orange outline.
  - Edge selection keeps its orange stroke.
- **D37** The grammar for wires and labels: page 03, Explore · Relationships §5, plus its "Wire & label grammar" block.
  - **Path:** one cubic curve, perpendicular to its port. Ports sharing a card side fan out 14 px apart. Wires run beneath cards.
  - **Crossings:** the wire on top is cased with a 3 px paper gap.
  - **Labels:** predicates, horizontal, never on a card, port or crossing.
  - **Off-screen neighbours:** they dock as chips at the viewport edge where the wire leaves.
  - **Zoom rule** (supersedes the conflicting §3 and old §5 text):
    - ≥ 60%: labels always.
    - 45–60%: labels earned.
    - 15–45%: lines only.
    - < 15%: Section bundles with counts.
  - **Proposal:** perspective reading, where a selected card's labels use inverse predicates ("kept by"). This needs an inverse form for each predicate.
  - The old §5 density diagrams moved to page 11 as superseded. Three real screens replace them: 10% Overview, 50% Neighbourhood, 100% One cluster.
- **D38** Carriage open and close: page 09, §5.
  - The launcher is the folded carriage, one object.
  - **Open** uses `ease-standard`: width 0–120 ms, height 80–240 ms, content 160–300 ms with a 24 ms stagger. The rail slides 0–160 ms.
  - **Close** uses `ease-exit`, about 200 ms, in the reverse order.
  - **Reduced motion:** a 120 ms cross-fade.
  - **Librarian:** mirrored. The rail does not move.
- **Open:** carriage launchers appear only on Desk surfaces. Narrative and Library screens show none, though a Librarian can be open there. Decide whether to record "no launchers outside Desk" or to move the Narrative headers down and add them.

## 5. What the implementation phase changes in code

Keep to what D26 to D32 imply.

- [ ] `components/workspace/workspace-navigation.tsx`
  - `WorkspaceDestination` becomes `"narrative" | "desk" | "boards" | "library" | "sessions"`.
  - Remove `prepare`. Add a braid icon for `narrative` in `WorkspaceDestinationIcon`. Add a Desk icon.
  - `aria-haspopup` logic stays for boards and sessions.
  - Update `workspace-navigation.stories.tsx` for every `Current` value, including none.
- [ ] `components/desk/desk-surface.tsx`
  - Line ~348: the `active` mapping. Today it picks `library`, `prepare`, or the world-navigation destination. Map per D28: Desk when on the Desk, Sessions when Prepare is open, Library when Library is open.
  - Prepare opens from the launcher and from Sessions, not from the rail.
- [ ] `components/desk/world-bar.tsx`: context label per D29 (`Desk`, `Session N · Prepare|Stage|Settlement`, `Library`, `World · Narrative`).
- [ ] Narrative surface and route: none exist (`app/c/[compositionId]` is the only route). Add the surface and route that the Narrative destination opens, defaulting to Chronicle.
- [ ] Temporal View Switcher: new component. Chronicle, Weave, Ripples. It is the only entry to Chronicle.
- [ ] Weave, Chronicle and Ripples components: new, built Storybook-first from page 08 and page 04. Ripples ships Wake & Field only.
- [ ] Settlement preview: new, uses the Weave (D31). Connects to REV-002.
- [ ] Shell geometry check against section 3 in `workspace-shell.tsx` and `canvas-controls.tsx`. Fix code only if it disagrees with the shipped intent, since the code wins.
- [ ] `components/desk/desk.module.css`: drop the dead bottom-right `.workspaceStatus` rule (~2911) so left 24 / bottom 28 is the only one.

## 6. Catalogue proposals

The canonical catalogue is not edited. Propose to the catalogue owner:

1. **APP navigation amendment.** The rail has five destinations (Narrative, Desk, Boards, Library, Sessions). Prepare is reached from the launcher and Sessions. Chronicle is reached from the Temporal View Switcher. The catalogue search found no navigation entry to amend (FOC-001 Focus Host is not the owner); a new APP entry is likely needed.
2. **Ripples (new).** Wake & Field view, with components Possibility Node, Pressure Mark, Now Stone, Wake Stone, Order Label, Edge Condition, Edge Excludes. The catalogue has no Ripples or Weave entry. Closest existing: CHR-001 Story Time & Position Model, CHR-004 Chronicle Workspace State.
3. **Settlement preview.** The preview shows the Weave. Amends REV-002 Session Settlement Workspace.
4. **Context label convention (D29).** An implementation-authority note on the top bar, not an invariant.
5. Carry forward the open phase 6 proposals R to Y (`phase-6-handoff.md`).

## 7. Relationship and tray pass, and handoff cleanup (2026-11-20)

**Status:** Design complete (accepted by the user 2026-11-20). Pages 01–09 are the current reference; pages 10–11 are history only. Start at page 01 › Current reference index (`340:3299`).

### 7.1 Page map deltas

| Where | Change |
|---|---|
| Page 03 › Relationships · reference (`59:69`, was "Explore · Relationships") | §5 is now "§5 · Relationships at three distances" (`425:7119`): 5A 10% (`425:7121`), 5B 50% (`425:7272`), pull-forward specimen (`434:7979`), 5C 100% (`425:7391`), tie specimens (`435:7976`), development handoff note (`436:8083`). |
| Pages 02 and 03 | "Explore · X" frames renamed "X · reference". Every status tag reads Design complete (page 01 inventory: Complete; Blockout areas unchanged). |
| Page 06 › Card & selection actions (`338:3043`) | Now holds Selection Toolbar (`21:401`) beside Selection Toolbar · Section (`84:287`). |
| Page 07 › Relationships & Thread indicators (`338:2851`) | New `Tie` spec set (`448:1441`) and `Tie Bead` (`425:1319`) beside Edge Label (`58:703`). |
| Page 11 › Superseded · 2026-11-20 relationship & tray pass (`448:4195`) | Original §5 first pass (`404:5797`), Card Tray · Compact (`119:454`), Card Actions (`84:286`), Card Action · Round (`84:251`), Relationship Edge (`58:748`), Edge Port (`58:704`), Selection · Registration (`119:474`). All renamed "· superseded"; archive instances stay linked. |
| Page 10 | Ripples · J0 · Approaches considered (`300:4174`) moved from page 04. |

Hidden layers on page 04 (Chronicle labels and stems, told-late arrows, Now markers) are intentional hover and state alternates.

### 7.2 Component-to-code map (additions)

| Figma component (ID) | Code today | Gap |
|---|---|---|
| Selection Toolbar (`21:401`): Placement Floating/Tray × Disclosure Card/Expanded × Size Regular/Compact (`442:3376`) | `canvas/canvas-controls.tsx` `CanvasSelectionToolbar` (`attach` prop), driven from `desk/desk-canvas.tsx` (`toolbarVisible`, `trayCardId`, ~line 713) | Tray today attaches only to expanded cards. Design: every selected card wears the tray, Compact on Desk cards, Regular on expanded cards. Geometry: card overlaps the tray's top 14 px, visible band 40 (Compact) or 54 (Regular), buttons centred, content clipped, tray width = card width. |
| World Card · Expanded (`47:572`) tray | `desk/desk-card.tsx` (`trayed`) | The tray is now a Selection Toolbar instance; Builder and Connect are icon buttons with tooltips. |
| Tie (`448:1441`) tiers: Selected, Hover, Neighbour, Background, Proposal, Aggregated, Ended, Revealed, Decorative | `world-objects/semantic-relationship-edge.tsx` `SemanticRelationshipEdge`, `world-objects/relationship-edge.module.css`; label placement `lib/desk/relationship-layout.ts` `relationshipLabelPosition` | Side-port columns, tier styling and aggregation are new. Procedural rules: Figma note `436:8083`. |
| Tie Bead (`425:1319`): Dot, Dot · Active, Count, Proposal | None | New. Ports, hover bead, aggregate count, proposal marker. |
| Board Section State=Stack (`55:746`) as overview token | `desk/desk-stack.tsx` `DeskStack`, `lib/desk/collections.ts` | At < 15% zoom a Section renders as its collapsed Stack at a constant screen size; selected ties pull a member forward from a collapsed stack. |

### 7.3 Decisions (continuing D38)

- **D39 One card tray.** Selection Toolbar (page 06) is the only card-action toolbar. Card Tray · Compact, Card Actions (Rail/Tray) and the hand-drawn Expanded-card trays are superseded. This amends D36: the tray is the Selection Toolbar Tray variant.
- **D40 Side-port tie grammar.** Supersedes the path and port rules of D37. Ports sit on card sides in ordered columns (22 px at 100%, 14 px at 50%, 12 px between stacks at overview), ordered by the far end so ties never cross at the card. Ties leave horizontally as S-curves, or swing back as a C-curve into a facing side; top or bottom ports only when the two objects overlap horizontally by more than half. Ring ports show on both ends of the selection's ties and of a hovered tie. No arrowheads; predicates read outward from the focused card.
- **D41 Never tie to a Section as a whole while a card is selected.** Ties run card to card: to a visible card, to a card pulled forward from a collapsed stack, or to an edge chip. Other ties into collapsed stacks are not drawn while a card is selected. With nothing selected at overview, Sections are the objects and exchange one aggregated thread per pair.
- **D42 Pull-forward.** When the selection ties to a member of a collapsed stack, that card slides out from under the top card toward the tie (about half its width, 240 ms, lift shadow) without changing membership; deselect reverses it.
- **D43 Label disclosure.** Thread at rest → bead on hover → compact pill when selected or filtered. Only the selection's off-screen ties earn an edge chip. Background ties never pass beneath the selected card. This replaces the D37 zoom rule with the tiers in the `Tie` set.

### 7.4 Implementation checklist (additions)

- [ ] `canvas/canvas-controls.tsx` `CanvasSelectionToolbar`: Compact size and the tuck geometry; attach to every single selected card (D39).
- [ ] `world-objects/semantic-relationship-edge.tsx` and `lib/desk/relationship-layout.ts`: side-port columns, tiers and label candidates per the Figma handoff note `436:8083` (D40, D43). Build Storybook-first from the `Tie` set.
- [ ] `desk/desk-stack.tsx`: pull-forward state for a member tied to the selection (D42); overview token rendering (D41).
- [ ] Tie Bead: new component for ports, beads and counts.

### 7.5 Catalogue proposals

Not edited. Propose:

1. **Relationship rendering contract.** Tie tiers, side-port grammar, label disclosure and pull-forward (D40–D43) as the canonical Canvas relationship presentation.
2. **Card selection tray.** A single selection toolbar with attached tray geometry (D39); amends the card-selection entry that D36 introduced.
