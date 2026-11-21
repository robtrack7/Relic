---
name: Relic
description: A living research desk for creating, exploring, and running fictional worlds.
colors:
  paper-deep: "#EAE7E0"
  paper: "#F7F4EF"
  card: "#FBF9F4"
  card-raised: "#FFFDF9"
  canvas-surface: "#FFFEFA"
  chrome-surface: "#FAF8F4"
  chrome-hover: "#E7E0D8"
  carriage-surface: "#F4EFEA"
  carriage-context: "#F3EEEA"
  ink: "#1C1815"
  ink-quiet: "#57514A"
  ink-faint: "#6A6359"
  rule: "#DDD6C7"
  rule-strong: "#C8C0AE"
  chrome-rule: "#E1DAD1"
  selection-orange: "#E4622A"
  selection-deep: "#AD4318"
  selection-wash: "rgba(228, 98, 42, 0.10)"
  selection-edge: "rgba(228, 98, 42, 0.38)"
  workflow-accent: "#B8702A"
  workflow-ink: "#995A21"
  workflow-ink-hover: "#824817"
  workflow-ink-pressed: "#6F3D15"
  status-ready: "#496640"
  destructive: "#8A3828"
  canvas-note: "#F4EFE2"
  canvas-sage: "#EFF2EA"
  canvas-slate: "#EDF0F1"
  family-tint-warm: "#F2E7DA"
  family-tint-cool: "#E3E5E6"
  family-tint-green: "#E4E6DD"
  family-tint-rose: "#F3EBE6"
  family-wash-warm: "#D8A574"
  family-wash-cool: "#93A9B8"
  family-wash-green: "#A6B184"
  family-wash-rose: "#D29A8E"
typography:
  display:
    fontFamily: "Cormorant Garamond, Georgia, serif"
    fontSize: "36px"
    fontWeight: 500
    lineHeight: 1.06
    letterSpacing: "-0.02em"
  title-large:
    fontFamily: "Cormorant Garamond, Georgia, serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Cormorant Garamond, Georgia, serif"
    fontSize: "23px"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.01em"
  section-title:
    fontFamily: "Cormorant Garamond, Georgia, serif"
    fontSize: "19px"
    fontWeight: 600
    lineHeight: 1.2
  fragment:
    fontFamily: "Cormorant Garamond, Georgia, serif"
    fontSize: "25px"
    fontWeight: 500
    lineHeight: 1.24
  body:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  card-body:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  focus-prose:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  editor-body:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
  ui:
    fontFamily: "Instrument Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  label:
    fontFamily: "Instrument Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.055em"
  meta:
    fontFamily: "Instrument Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.45
  stat-value:
    fontFamily: "Instrument Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.1
    fontFeature: "tnum"
rounded:
  hairline: "2px"
  sm: "6px"
  control: "8px"
  inset: "12px"
  card: "14px"
  surface: "24px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
  workspace-edge: "20px"
  touch-target: "44px"
motion:
  feedback: "120ms"
  disclosure: "240ms"
  spatial: "320ms"
  attention: "480ms"
  stagger: "24ms"
  ease-standard: "cubic-bezier(.16, 1, .3, 1)"
  ease-exit: "cubic-bezier(.3, 0, .8, .15)"
components:
  button-primary:
    backgroundColor: "{colors.workflow-ink}"
    textColor: "{colors.card-raised}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.chrome-surface}"
    textColor: "{colors.ink}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink-quiet}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "44px"
  button-destructive:
    backgroundColor: "transparent"
    textColor: "{colors.destructive}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    height: "44px"
  icon-button:
    backgroundColor: "{colors.chrome-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "44px"
  search-trigger:
    backgroundColor: "{colors.chrome-surface}"
    textColor: "{colors.ink-quiet}"
    typography: "{typography.ui}"
    rounded: "{rounded.inset}"
    padding: "0 16px"
    height: "44px"
  text-field:
    backgroundColor: "{colors.card-raised}"
    textColor: "{colors.ink}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "10px 12px"
  object-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
  carriage:
    backgroundColor: "{colors.carriage-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.surface}"
  focus-surface:
    backgroundColor: "{colors.card-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.surface}"
  builder-surface:
    backgroundColor: "{colors.card-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.surface}"
  floating-surface:
    backgroundColor: "{colors.chrome-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.surface}"
  tooltip:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.card-raised}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "8px 10px"
  nav-destination:
    backgroundColor: "{colors.chrome-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "48px"
---

# Design System: Relic

## Overview

**Creative North Star: The Living Research Desk.** Relic is a contemporary spatial workbench holding an accumulated fictional world: portraits, field notes, places, fragments, sources, relationships and unfinished ideas. It feels editorial, tactile, personal and quietly cinematic—not like a fantasy-themed dashboard or an administrative database.

The archival quality belongs to the world material, while the software remains precise and responsive. A GM should be able to explore slowly during preparation and retrieve important information quickly during play. The design concepts establish composition and ambition; the canonical catalogue governs domain semantics and interaction contracts.

**Key characteristics**
- Warm mineral paper, near-black ink, fine rules and rich world imagery.
- Asymmetric spatial composition and restrained floating controls.
- Literary type for the fictional world; clean sans for the instruments around it.
- Calm, useful information density rather than empty expanses or microtype.
- Continuous transitions between Card, Focus and Builder without losing context.

## Colors

The interface is deliberately quiet. Paper shades define depth; imagery and world material provide atmosphere. Accent colors communicate a small number of specific actions and states.

### Foundation
- **Paper / Canvas** (`paper`, `canvas-surface`): the primary spatial field; a faint dot grid may support orientation.
- **Card Stock** (`card`, `card-raised`): resting and actively handled World Object representations.
- **Chrome Paper** (`chrome-surface`, `chrome-hover`): toolbars, menus, search and floating controls.
- **Carriage Linen** (`carriage-surface`, `carriage-context`): Stage, Prepare and Librarian surfaces.
- **Ink and Rules** (`ink`, `ink-quiet`, `ink-faint`, `rule`, `chrome-rule`): hierarchy through contrast, not more boxes.

### Signals
- **Workflow Amber** (`workflow-accent`, `workflow-ink`): primary actions, workflow identity and restrained emphasis; use the darker ink for text or filled buttons.
- **Selection Orange** (`selection-orange`, `selection-wash`, `selection-edge`): direct selection, active manipulation and focus indicators. Use sparingly.
- **Ready Sage** (`status-ready`): bounded readiness/status contexts, always paired with a noncolor cue.
- **Destructive Rust** (`destructive`): destructive operations, never a decorative accent.
- **Canvas tints** (`canvas-note`, `canvas-sage`, `canvas-slate`): optional Board Section and note treatments chosen by the GM; never implicit narrative facts.
- **Family tints and marks** (`family-tint-warm|cool|green|rose` and matching marks): four shared tonal families behind monograms and emblems. Family identity comes first from composition and the type cue; tint is a secondary, shared cue (Character warm, Place and Faction cool, Artifact green, Event rose). Seven families do not need seven colours.

### Lamplit (low light)
Live play happens in dim rooms. **Lamplit** is the same world by lamplight: warm umber surfaces (`paper` #1a1612, `card` #24201b), parchment ink held near 11:1 (`ink` #e4d9c6) so text does not halate, and a lighter amber (`workflow-ink` #e2a868, hover #ecb67c, pressed #d4955a) that stays the only workflow colour. Text on filled workflow surfaces uses `on-workflow`, which turns dark under Lamplit. Pictures are lowered slightly so they do not glare. Lamplit follows the system dark preference unless the GM chooses Daylight or Lamplit in Settings; it is applied before first paint. Every token pair holds WCAG AA on every Lamplit surface. Components never hard-code daylight literals; they read tokens.

**The Distinct Signals Rule.** Amber indicates a workflow/action; orange indicates selected or actively manipulated context. Do not use either as general decoration. Validate contrast on every surface.

**The Separate States Rule.** Pencil/Ink indicate content maturity; Proposed/Pending/Settled indicate authority and truth workflow; publication is separate again. No color, border or label should silently equate these dimensions. Evidence and provenance retain their own clear presentation.

## Typography

### The two voices

**World voice:** Cormorant Garamond for names, short headings and expressive Fragments; Newsreader, a self-hosted reading serif with optical sizes, for lore, summaries, rules text and longer prose. Cormorant is a display face: never set running prose in it. Both families ship every weight and true italics, so nothing is synthesized by the browser. **Instrument voice:** Instrument Sans for controls, inputs, labels and mechanics keys. Mono appears only where alignment or technical provenance requires it.

The frontmatter defines the default type roles, and their values are intentionally compact. Do not replace the entire interface with oversized text. Use contrast, line height, grouping and progressive disclosure to keep the compact scale functional.

### Type hierarchy
- **Display, 36px:** major Focus/Builder identity; do not use as a repeated section heading.
- **Title Large, 30px:** Expanded Card and Focus header names.
- **Title, 23px:** World Object name on a standard card, and carriage/surface headings (Headline and Card Title were one role and are merged).
- **Section Title, 19px:** meaningful sections within Focus or Builder.
- **Fragment, 25px:** short, expressive captured prose where content invites a display treatment.
- **Body and Card Body, 13px:** compact narrative summaries, descriptive material and supporting details.
- **Focus Prose, 14px:** an exception for Focus, which is read at arm's length during play.
- **Editor Body, 16px:** an exception for sustained authoring in Builder, held to a 62–70ch measure.
- **UI, 13px:** buttons, search, menus and working controls.
- **Label / Meta, 11px:** genuinely subordinate category, provenance and structural labels—not primary instructions. 11px is the legibility floor for functional text; nothing smaller carries meaning.
- **Stat Value, 22px Instrument Sans, tabular:** a limited number of important mechanics figures (AC, HP), not every numeric field. Mechanics are instruments, so they use the Instrument voice; the serif belongs to names and prose.

### Reading rules

**The Scale Rule.** Size tokens are default roles, not a command to make every object fit one fixed height. Use 12px body text where it works; if important text becomes hard to read, change composition or disclosure before shrinking it further. In sustained long-form content, test whether the editor requires a larger user-adjustable reading scale.

**The Canvas Zoom Rule.** At distant zoom levels, hide secondary text or project a simpler representation instead of rendering unreadable detail. Inspect text at actual application size and normal browser zoom—not only in enlarged isolated stories.

**The Mechanics Rule.** Stats and rules text must be quickly scannable. Labels, values, actions and descriptions have distinct typographic roles. Practical grouping and information density outrank decorative number grids or enormous whitespace; the active ruleset determines what is important.

Avoid fantasy display fonts, gratuitous all-caps, and very low contrast metadata. Use tabular numbers for aligned stats and counts.

## Layout

### The Desk and application shell

The Desk is an open plane populated by asymmetric clusters, not a dashboard grid. Global search and the main tool dock remain quiet and viewport-anchored. Canvas state and coordinates do not shift when standard desktop carriages or Focus open.

On regular desktop, carriages are persistent non-modal overlays over the Canvas. On constrained desktop/tablet widths, use the established intentional shared or resizable split arrangements. The global header and search stay stable; Stack scrolls beneath persistent chrome. Controls near an open carriage may avoid occlusion without changing world coordinates.

The bottom-centred Canvas controls are Select/Pan, Create, Compose and Connect. Menus normally anchor to and align with their triggers, with collision handling at viewport edges. The navigation rail offers destinations, not duplicate Canvas actions.

### Three depths of World Object interaction

**Card:** a tactile spatial object providing identity and atmosphere at a glance. **Expanded Card:** a richer on-Canvas representation, not a miniature editor. **Focus:** deep, quickly scannable inspection and contextual editing while keeping the surrounding world perceptible. **Entity Builder:** sustained authoring with flexible structured blocks, rich text and media, without repetitive form chrome.

Preserve identity, context and continuity between these depths. Avoid simply scaling one layout up and down. Family-specific compositions are deliberate: Place is image-led and often full-bleed; Character balances portrait and identity; Fragment privileges quick capture; Source shows evidence and provenance; Thread expresses evolving narrative concerns.

### Hierarchy within Focus and Builder

Focus should put the object's image/identity, immediately useful facts and high-value navigation before supporting metadata and long history. Use meaningful sections, locally persistent navigation or progressive disclosure to keep essentials reachable without an endless scroll.

Builder should be a calm writing environment with sufficient reading width, direct manipulation, contextual formatting, and clear structure. Editing should feel natural, not like expanding successive database forms. Mechanics, references and notes can be deep without constantly crowding the primary writing flow.

## Elevation & Depth

Depth feels like matte material on a desk. Use fine rules, small tonal steps and soft, warm shadows; avoid glass, glossy chrome, dramatic blurs and faux antique paper.

### Depth hierarchy
- **Field:** Canvas/Desk, with minimal texture.
- **World Material:** cards, notes, image stacks and collections; gentle lift signals manipulability.
- **Working Chrome:** floating tools, menus, carriages, Focus and Builder; clearly above the field without appearing to be a separate application.

### Elevation roles (Phase 6)
There are three shadows, chosen by role, never by taste:
- **Lift:** World Material at rest (cards, notes, Story Beat cards) and small floating controls (search, icon and profile buttons, rail destinations, tool buttons, Lens Bar, view controls, zoom readout).
- **Chrome Lift:** floating panels that hold content (carriages, Focus, Builder, sheets, reading strips, format and selection toolbars spanning content).
- **Lift Raised:** transient or active states only (menus, popovers, tooltips, hover lift, and a card being dragged, selected or expanded). Never at rest.

Rules:
- Anything drawn on the Canvas or in the Saga's Current casts no shadow.
- Controls inside a panel are flat.
- The narrative system never uses glows, coloured halos, washes or feathered fields.

**The Motion Rule.** Card selection, drag, lift, stacking, expansion, Focus transitions and closing should preserve a visible sense of origin and destination. Use restrained, interruptible motion. Duration depends on travel distance and component weight; do not mandate one timing for every transition. Honor `prefers-reduced-motion` and the application's reduced-motion setting.

**Motion tokens.** Four roles (DS-FND-MOTION), not one timing: *feedback* 120ms (hover, press, toggles); *disclosure* 240ms (menus, carriages, expand in place); *spatial* 320ms base, scaled about 40ms per 400px of travel and capped at 480ms (card→expanded→Focus morphs, stack fan and collapse); *attention* 480ms (Prepare→Stage handoff, Settlement reveal; never on a Stage-critical path). Group motion staggers 24ms per item for the first eight items. Enter and settle with `ease-standard`; leave attention with the faster `ease-exit`. Under reduced motion, spatial morphs become 120ms cross-fades and nothing travels.

**The Spatial Truth Rule.** Animation cannot disguise a camera reset, change object coordinates, or create apparent semantic relationships from mere spatial arrangement.

## Shapes

Use a small, repeatable radius vocabulary: 6px small, 8px control, 12px inset, 14px card and 24px large surface, with fully rounded circles and carriage capsules. These are starting tokens, not a mandate that all nested panels have identical proportions.

- **Controls:** consistent hit areas and optical icon centering; circular where the tool vocabulary calls for circles.
- **Cards:** family-specific crop, edge, and material treatment, without obligatory header/footer strips.
- **Carriages / Focus:** soft outer geometry with coherent inner spacing and section treatment.
- **Selection:** a precise visible frame or registration marks; no glowing aura.

Pencil and Ink maturity may use legible, differentiated edge treatments, but those cues must not be interpreted as Settled/Pending truth. Use explicitly labeled proposal/authority cues where needed; don't reuse a maturity treatment as a proposal marker.

## Components

### Buttons and controls

Keep buttons, icon controls, toggles, search, menus, tooltips and inputs consistent in scale, optical alignment, focus response and placement. The normal minimum interactive target is 44px where practical, including a hit area around a visually smaller icon. Tooltips should never be the only means of discovering an essential destination.

Primary actions use Workflow Ink, secondary controls use Chrome Paper, destructive actions use Rust, and selection uses Orange. Menus/panels anchor to the originating control with intelligent collision handling. All controls require keyboard focus and meaningful disabled/loading states.

### World Object cards and collections

The shared card system owns identity, selection, maturity treatment, dragging, disclosure and contextual actions; families own their content hierarchy. Favor strong imagery and believable fictional content rather than treating cards as standardized form summaries. A Place image should be full bleed to the top when this best communicates its character; details belong in Expanded Card and Focus.

Stacks, piles, folders and trays are spatial organization, not semantic Relationships. Their layering and transitions should feel tactile, legible and reversible. Avoid creating six parallel abstractions merely because six concept images exist.

### Focus

Focus is an information-rich reading and working surface, not a long field editor. Prioritize identity, current state, important relationships and mechanics, followed by deeper evidence, history and notes. Keep Back/Forward and cross-object navigation accessible; preserve Story Position and the original workspace context where applicable. Use contextual editing rather than rows of permanent Edit/Revise buttons.

### Entity Builder

Use a clean document-first structure: rich writing, structured information, imagery, mechanics and flexible blocks, with contextual tools and unobtrusive save/feedback states. The user and future Librarian should work through the same validated domain operations. Avoid inventing a parallel AI editor or speculative backend requirements.

### Mechanics

Mechanics are functional tabletop reference material, not an abstract statistical illustration. Make the most important values and actions visible; group secondary details clearly. Card summary, Focus, Stage encounter reference and Builder render the same ruleset-aware data through a template's display profiles (summary, full_focus, encounter_reference; the flipped Expanded Card back is deferred). Mechanics read like a well-set stat block: thin rules, bold label with plain value, small-caps section heads. They are not boxed widgets. Do not assume D&D rules are universally applicable.

### Carriages and navigation

Stage, Prepare and Librarian share a visual shell but retain separate identities. Their headers and collapse actions mirror across the Canvas. The Librarian composer stays available at the bottom of its carriage. Opening surfaces does not silently change Canvas state or remove deliberate Focus.

## Standards we borrow

Relic does not reinvent standard controls. Its identity lives in the world material, the spatial behaviours and the type, not in bespoke menus.
- **WAI-ARIA Authoring Practices** for keyboard and semantics: menu, tabs (Focus pages), combobox (search, reference insert), listbox, dialog (only for genuine confirmation), toolbar (canvas dock, format bar, selection toolbar) and tree (Library categories).
- **Material 3 state layers:** hover and pressed are an ink or workflow overlay at 8% and 12% over the resting surface, not new hex colours per component. Focus is a 2px `focus-ring` outline at 2px offset and always meets 3:1.
- **Material 3 easing model** for enter and exit asymmetry (see motion tokens). Its bouncy and spring presets are not used.
- **WCAG 2.2 AA:** 4.5:1 text, 3:1 non-text indicators (selection, focus, edges that carry meaning), 24px minimum target with 44px as the Relic default, and focus never obscured by floating chrome.
- **Icons:** Relic draws its own canvas glyphs; Phosphor (DS-FND-ICON) fills gaps behind one wrapper at a matched 1.5px stroke.

## Phase 2 design decisions (2026-11)

Recorded in the Figma file *Relic Design Direction*, page "Phase 2 · Read Me & Decisions".
- **Tokens consolidated by meaning:** 55→50 colours and 24→22 text styles.
  - `focus-ring` aliases `selection-deep`, as code already does.
  - The three shadow contact layers are one.
  - `note-tint` duplicated `canvas-note`.
  - Place and Faction share the cool tint, and `canvas-selection` is `ink`.
  - `state/*` folded into the surface, signal, status and ink groups.
- **Accessibility value changes (code follow-up):**
  - `ink-faint` #70695F→#6A6359 (it was 4.39:1 on paper-deep).
  - `selection-orange` #ED6C34→#E4622A (3:1 for selection frames on paper).
  - Lamplit primary hover and pressed were hard-coded daylight values at 2.5:1 and are now #ECB67C and #D4955A.
- **Representation ladder:** Far (simplified card) → Card → Expanded Card → Focus → Builder. There is no separate Marker rung (OBJ-001 and DSK-026 over the family wording) and no card flip (deferred).
- **Docked carriages read as docked:** edge-anchored at `workspace-edge`, Chrome lift and a 24px radius, never a modal scrim.

## Phase 4 design decisions (2026-11): the Saga space

Recorded in *Relic Design Direction*, page "Phase 4 · Read Me & Decisions". Proposals for the catalogue are in `docs/design/phase-4-catalogue-proposals.md`. Status: validated candidate, awaiting review.

### The Current
- **The Saga Storyboard is a Current, not a timeline.**
  - Story order is a loose drift that Relic proposes; it never defines columns.
  - Threads are hairline strands computed from membership and Story order. They braid where Threads share a beat.
  - World Objects appear as soft *presences* where they matter.
  - Ink turns to dotted at the Now frontier.
  - Arc headings read like chapter titles.
- **Lenses, not modes.**
  - Cast gathers the story around chosen World Objects.
  - Horizon fans out what lies one to three steps from Now; it is Prepare's default.
  - Sequence shows Story order rows or As-played Session rows.
  - All lenses are projections, sit in one Lens Bar, and Escape returns to the Current.
- **Four layers, four marks.**
  - Sequence: strands.
  - Participation: presences, which are computed.
  - Relationships: straight labelled lines, only in Cast or on hover.
  - Arrangement: position only, no mark. A curve never means a Relationship.
- **Relic proposes; the GM disposes.**
  - Dragging pins a beat. Relax re-flows only unpinned beats and never runs by itself.
  - Order is never inferred from position, and proximity never creates participation.

### Representation
- **State is shape.** One Beat Mark at every zoom rung, never colour:
  - filled: told;
  - ring with core: planned;
  - half: played;
  - ring: possible;
  - dashed ring: revised;
  - dotted ring: set aside;
  - an outer hairline adds "told, unplanned".
- **The Saga ladder follows the 11px floor.** A rung switches at 11 ÷ type size and cross-fades in place:

  | Rung | Zoom |
  |---|---|
  | Constellation | under 15% |
  | Threads (chips) | 15–60% |
  | Cluster (title cards) | 60–85% |
  | Card | 85% and nearer |

- **Ports.** Near the Card rung, strands enter cards at ports aligned to the Beat Mark row, as in a node-wire editor. Strands never pass under a card.
- **Possibility Stack.** Gathered pile → fanned hand (lifted cards are opaque and restorable) → spread along fan curves.
- **Presence washes** use `family/wash-*` with translucency on node opacity, never paint opacity. A paint bound to a variable takes its alpha from the variable, so a Lamplit mode switch would reset it.

### Card craft and density
- **Actions belong to the card.**
  - A selected compact card carries Card Tray · Compact attached beneath it, in the Expanded Card tray's material.
  - Selection is four registration corners around card and tray, not a doubled outline.
  - The floating Rail is retired.
- **Density by subtraction, then aggregation.**
  - At hundreds of elements, the Spine and recently touched Threads are inked and the rest whisper.
  - At thousands, beats aggregate into blooms and Threads into ribbons, binned along Threads and Arc reaches.
- **Tokens.** Four colour variables are added, `family/wash-warm|cool|green|rose`, bringing the total from 37 to 41. Object Ref is now 24px with 11px initials, up from 9px.

## Phase 5 design decisions (2026-11): the Braided Current

Recorded in *Relic Design Direction*, page "Phase 5 · Read Me & Decisions".
- Proposals: `docs/design/phase-5-catalogue-proposals.md`.
- Progress and decision log: `docs/design/phase-5-progress.md`.
- Status: validated candidate, awaiting review. Phase 4 stays as the baseline.

### The Current braids
- **Threads keep stable lanes around a calm, nearly straight Spine.** They touch only at the beats they share (side by side through the beat, a gate when three or more share it). Lanes open out in quiet water and gather where Threads meet.
- **Moments.** Dense shared stretches become lit moments, with their cast hung beneath. A moment is computed, never stored.
- **Selection.** Chosen from three alternatives:
  - Tended Current (too loose);
  - Confluence, Sankey-like (too structured);
  - Braided Delta (selected as the base, with Confluence's discipline and the Tended Current's freedom).

### One meaning per channel
- Position along the flow is Story order (loose drift). Height is arrangement only.
- Strand weight is Thread role only: the Spine is heavy, Threads are fine. It never means quantity. (Amended in Phase 5.1: width counts the Threads sharing a stretch.)
- Line style is planning state: ink told, a dawn of long dashes at Now, dots could be, a whisper hairline for a quiet stretch, ghost dots for set aside.
- Opacity is attention only. Curvature is spent only on change.
- Touching means sharing a beat. An unavoidable crossing gets a paper bridge.
- Beat size is consequence; beat shape is planning state.
- Colour is reserved for World Object families (presence), plus orange for selection and amber for workflow.

### Rules that came from testing
- **Horizontal room is spent where Threads change course.** The maximum slope is about 0.55, so lane changes stay graceful when magnified ten times at the Card rung.
- **Lateral order minimises real crossings.** It cut Ironshore from 17 to 6, and every crossing left is bridged.
- **Now is a dawn in each strand plus a paling field, never a divider line.** The marker lives in the chapter band. Gradients cannot bind variables, so the field is `surface/canvas` at 40% node opacity. (Amended in Phase 6: there is no field; line style and the marker carry Now.)
- **At the Cluster and Card rungs, cards anchor on their Beat Mark.** Threads use ports on the mark row, clamped to half the gap to neighbours. Overlapping neighbours meet at the facing edge. A card that would collide stays a chip.
- **Dotted futures scale more gently than ink.** Otherwise they look heavier than what was told.
- **Presence is emphasis.**
  - At rest, it shows only as moment cast and island washes. (Amended in Phase 6: there are no washes. The moment is a hairline span with its cast, and presence fills the clasps.)
  - Hovering an Object Ref lights its beats and recedes Threads that never touch it.
  - The Cast lens is the deep view.
- **Density.**
  - About 300 elements: subtraction (whisper).
  - About 1,500 beats: blooms per Thread group per story window, sized by real beat count. Threads merge only where they share at least three beats in the window. Never a screen grid.
- **Horizon readiness comes from data:** Next session, Within reach, Further out. There are no invented Session dates.
- **The live canvas avoids large blur filters.** Every camera frame would re-raster them, so it uses opacity tones.

### Phase 5.1: flow geometry (2026-11)
Recorded in Figma on "Explore · Flow geometry" (181:114), "Narrative · Ribbon geometry" (184:261) and the Phase 5.1 row of Screens — Braided Current. Status: validated candidate, awaiting review. It refines geometry only and amends two Phase 5 channel rules.
- **Width is a count.** A Thread is a ribbon one strand wide; the Spine is two. Threads that share a stretch stack flush into one ribbon, separated by paper hairlines so the strands stay countable. Width never measures importance, time or volume. This replaces "strand weight is Thread role only".
- **Beats are clasps.** A clasp spans exactly the strands that share the beat, with a paper keyline. Thickness is consequence; shape is planning state, in the Beat Mark vocabulary. A clasp passes under any strand inside its span that does not share the beat. The Beat Mark stays the glyph inside cards, chips and keys (component: Beat Clasp).
- **Curvature only on change.**
  - Sweeps sit at clasps: a Thread joins just before the clasp and parts just after.
  - They are quintic, flat at both ends, with a slope budget of about 0.5.
  - The Spine never bends to meet anyone.
  - Lanes gather near meetings and open in quiet water. A Thread whose meetings are close never returns to its lane in between.
- **Leave together.** Threads whose next beat is shared leave a ribbon side by side. Crossings happen once, in a free stretch away from clasps. Ironshore needs 2 crossings, where Phase 5 needed 6.
- **Quiet water thins a strand** to a pale line that tapers back at its next beat, replacing the whisper hairline. Past Now, ribbons keep their slots: fine dashes where planned, a stipple with one row per strand where possible.
- **Cards hang from clasps.** At the Card rung a card hangs on a stem from its clasp, alternating sides, with its Beat Mark over the stem. The flow never breaks and never passes under a card. Ports are retired.

## Phase 6 design decisions (2026-11): consolidation for implementation

**Where it is recorded:**
- Figma: "★ Read Me · Handoff (Phase 6)" and "Screens — Saga (final reference)".
- Handoff, Storybook sequence and open decisions: `docs/design/phase-6-handoff.md`.

**Status:** validated candidate, and the authoritative reference for implementation once accepted.

### Strokes and calm
- **Every strand is one native stroke along its centreline.** Weight is strand width. Quiet-water tapers are variable-width profiles. The dawn, planned and could-be stretches are native dash patterns. A clasp is a round-capped stroke over a paper keyline. Geometry is unchanged from Phase 5.1. Component: Strand.
- **No glows, washes or feathered fields.**
  - A moment is a hairline span under the stretch where its Threads meet, with the cast hung from it.
  - Presence fills the clasps of a World Object's beats with its family wash, keylined in ink. Threads that never touch it recede.
  - Now is carried by line style, the Now marker and the notch. There is no field.
  - These replace the Phase 5 "paling field" and "island washes".

### One Saga experience
- **One reference page.** Screens — Saga brings together:
  - the Current and its attention states;
  - the zoom rungs, Focus and a fanned fork;
  - the Cast, Horizon and Sequence lenses;
  - the session loop, World Object Focus and Builder, a narrow viewport, and the motion table.
  - Phase 4 Saga Space and the Phase 5 screens are history.
- **Cast lens.** The Current lifts and a cast rail opens beneath it: one row per World Object, sorted by participation, with clasp-shaped marks aligned to its beats. Hovering a row shows presence on the Current.
- **As played uses clasps.** Weight is consequence, so beats read the same in every projection.
- **Focus yields the Lens Bar.** While the Focus carriage is open the Lens Bar and zoom readout hide. The camera never moves.
- **Narrow viewports never change the world.**
  - The camera zooms to fit, strand weight follows zoom^0.4, and text stays screen-sized.
  - Notes yield to Thread names and Arc headings.
  - The Tool Dock centres in the space left of the Lens Bar.

### Library hygiene
- The Phase 1 Object Card family, Recognition Card, Spatial Collection, and the first Relationship Edge and Label are labelled superseded.
- Presence (soft wash) is labelled superseded.
- The Tool Dock, Lens Bar and Secondary button take Lift; the Tooltip takes Lift Raised.

## Do's and Don'ts

### Do
- Let world imagery and writing carry atmosphere; keep interface chrome quiet.
- Preserve the compact type system, but test actual readability and allow appropriate adaptation.
- Make Cards, Focus and Builder distinctly useful, with consistent identity and motion.
- Ensure mechanics are scan-friendly and editing is immediate and forgiving.
- Maintain clear separate cues for maturity, authority, and publication.
- Verify integrated layout, focus handling, contrast, motion and responsiveness in Storybook and the running application.

### Don't
- Use generic SaaS cards, fantasy ornament, decorative AI sparkles, faux parchment or permanent graph wallpaper.
- Force every World Object into identical header/body/footer geometry.
- Shrink essential information below the intended type roles to satisfy fixed component sizes.
- Treat Pencil as Pending, Ink as Settled, or spatial proximity as a Relationship.
- Fill Focus or Builder with repeated form furniture and redundant action labels.
- Make one rigid animation timing or pixel dimension govern every state.
- Decorate the narrative system with glows, coloured halos, washes or drop shadows. Let geometry, typography and hierarchy carry it.

These rules define the shared visual direction, not complete surface specifications. The catalogue remains authoritative for product semantics. Reconcile token changes with the working UI, then use Impeccable's documentation workflow to record accepted design decisions.
