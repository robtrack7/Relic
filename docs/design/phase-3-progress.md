# Relic V2 · Design Phase 3 · progress record

Figma file `EOiLM01EOGgDKp0rvaud6d` (Relic Design Direction). Resume by reading this file, then the Figma page "Phase 3 · Read Me & Decisions".
Rules: no app code changes; catalogue changes are proposals only (see `phase-3-catalogue-proposals.md`); preserve Phase 1/2 work and the user's manual edits on Explore · Groupings.

## Plan (priority order)

### A. Refinement (sprint Phase 1)
- [x] A1 Colour tokens: 50 → ~37. State colours become state layers / opacity; merge near-duplicates.
- [x] A2 Radius audit; document the concentric rule; bind stray radii.
- [x] A3 Board Section: neutral translucent default surface; tint optional.
- [x] A4 Icons: Saga, Chronicle, Storyboard.
- [x] A5 Explore · Cards: remove stray selection mark; compact-card action treatments A/B; group selection toolbar; "Focus follows selection" preference + settings.
- [x] A6 World Objects: Far cards for long text / Fragment; presentation variants (full-art, editorial, compact).
- [x] A7 Thread indicators: pressure vs progression vs prep depth vs revision.
- [x] A8 Relationships at density: medium and dense boards, filtering, zoom.
- [x] A9a Blocks page overlaps fixed.
- [ ] A9b Mechanics / Surfaces: review for redundancy (do with A11).
- [x] A10 Screens: Library Focus carriage shadow + bottom edge; Desktop and Narrow updated to Phase 2 direction.
- [ ] A11 Status: "Design Complete" state; file organisation.

### B. Narrative architecture (sprint Phase 2): page "Narrative · Architecture"
- [x] B1 Model reconciled with catalogue; B2 surface responsibilities and flow; B3 planning states; B4 two chronologies.

### C. Storyboard exploration (sprint Phase 3): page "Explore · Storyboard"
- [x] Three directions (Wall, Reel, Weave), comparison, selection. Chosen: Weave + Wall inside an Arc + Reel inside a Session.

### D. Narrative system (sprint Phase 4): page "Narrative · System"
- [x] Components: Beat, Arc, Thread Lane, Fork, Milestone, Object Ref, Session marker / Now line; zoom ladder; motion.

### E. Workflows (sprint Phase 5): page "Screens — Saga & Storyboard"
- [x] Saga overview, Storyboard, Beat detail, Prepare, Stage, Settlement (unexpected decision), Chronicle, narrow.

### F. Validation and docs (sprint Phase 6)
- [ ] Figma decision log page; DESIGN.md; catalogue proposals; final report.

## Narrative model (decided before building)
- World owns persistent objects and Relationships. Saga owns its Storyboard.
- Storyboard = Saga-owned planning composition and lens. It is not truth.
- Lanes are Threads (existing World Objects). One Thread per Saga is its Spine (a role, not a new family).
- Arc = Saga-local span of the story (new, like Scene is Session-local). Minor arcs are Threads.
- Story Beat = Saga-local possible development (new). Pulled into a Session it feeds PREP-005 Scenes/Beats.
- Established history on the Storyboard is a projection of Events (existing). A Beat is realised by an Event at Settlement; the Beat never becomes truth itself.
- Planning states: Possible, Planned (in a Session), Played (Pending), Established (Event, Settled), Set aside, Revised. These are separate from Pencil/Ink and from Proposed/Pending/Settled.
- Two orders: Story order (Story Position, CHR-001) and As played (Session sequence).
- Example Saga: Ironshore. Session 11 twist: Kael gives the Tide Bell to the Sable Fleet.

## Log
- 2026-11-11 STOPPED HERE (usage limit). Screens 14-22 built on page 90:117: 14 95:332, 15 95:1053, 16 97:4566, 17 97:5232, 18 98:2859, 19 98:3169, 20 99:3915, 21 99:4258, 22 99:4431. Navigation Rail · Saga 95:295 (Chrome page).
  REMAINING, in order:
  1. A9b: Phase 1 components with zero instances anywhere: Object Card · Expanded, Recognition Card, Spatial Collection, Relationship Label, Relationship Edge (v1), Selection Toolbar (22:xxx/21:401). Object Card is used only on its own page. Proposal: move these into a labelled "Retired · Phase 1 baseline" section, do not delete. Move Encounter Reference (63:260) from Explore · Mechanics to the Mechanics page. Surfaces page is Phase 1 baseline (Carriage, Focus Panel, Entity Builder still used by Desktop screens): keep.
  2. A11: change header status tags on accepted pages (Cards, Groupings, Relationships, Focus & Builder, Mechanics) to "Design complete" plus a separate build-status tag "Not built"; reorder/rename pages into Foundations & components / Design complete / Explorations / Screens. Do not alter the user's content on Explore · Groupings.
  3. Fill page "Phase 3 · Read Me & Decisions" (90:112, currently empty): status legend, file map, decisions, code follow-ups, open questions.
  4. Foundations page: add a short Phase 3 note (37 colours, state layers, radius concentric rule). Story Position Marker default label for Now variant reads "Session 11"; set a sensible default.
  5. DESIGN.md: add "Phase 3 design decisions"; update colour frontmatter (retired tokens, state-hover/pressed, canvas-region). Not yet touched this session.
  6. Write docs/design/phase-3-catalogue-proposals.md from Narrative · Architecture §1 (Storyboard, Arc, Story Beat, Fork, Milestone, Spine role, Event→beat link, Scene drawn-from link, rail order, Focus-follows-selection setting).
  7. Final visual sweep of every new page for clipping/overlap; Screens — Product Areas 10-13 predate the Ironshore Saga example (different Session 11/12 content) and should be noted or aligned.
- 2026-11-11 Narrative components, rendered Ironshore canvases, Architecture page, Explore · Storyboard page and Narrative · System page built. Next: workflow screens (E), then docs (F) and A9b/A11.
- 2026-11-11 Refinement A1-A8, A9a, A10 done. Colours 50→37: hover/pressed are state layers; wash/edge/disabled are opacity; merged carriage-context, rule/chrome, shadow/chrome, family marks; added canvas/region. Radius scale kept (9 values, concentric rule), 193 raw radii bound. Board Section default is neutral canvas/region. Card Placement resize handle pinned to corner. Thread card footer now shows progress beads. Screens 01-09 rebuilt on Phase 2 components; Library Focus carriage fixed.
- 2026-11-11 Review done (file, DESIGN.md, PRODUCT.md, catalogue SYS-07/10/11/12/14/15). Plan written.

## State ledger (Figma IDs)
- New colour vars: state/hover 81:92, state/pressed 81:93, canvas/region 81:94. 16 retired (see Log).
- Icons (Icons page, set 18:3): saga 83:95, chronicle 83:102, storyboard 83:106, beat 83:110, milestone 83:113, fork 83:118, tidy 83:123, tint 83:126, ungroup 83:130, set-aside 83:135, filter 83:138, sliders 83:143.
- Chrome page: Card Action · Round 84:251; Card Actions set 84:286 (Rail 84:254, Tray 84:268); Selection Toolbar · Section 84:287.
- World Objects page: Thread · Pressure set 86:779 (Dormant 86:754, Active 86:761, Escalating 86:768, Resolved 86:775); Thread · Progress 86:780; Prep Mark 86:829; Revision Mark 86:836; World Card · Presentation set 86:891 (Full-art 86:864, Editorial 86:874, Compact 86:886; props Name#86:3 Meta#86:7 Lead#86:11).
- Explore · Cards (root 49:69): §6 85:863, §7 85:1084, §8 85:1321, §9 87:1295, §10 87:1340, §11 87:1444.
- Explore · Relationships (root 59:69): §5 Density 88:671.
- Existing ids: World Card set 45:584 (Thread Ink 45:459, Character 45:142, PC 45:209, Place 45:276, Artifact 45:330, Faction 45:367, Event 45:422, Fragment 45:514, Source 45:539); Far set 46:237; Expanded set 47:572 (Thread 47:459, Character 47:196); Board Section set 55:746 (Loose 55:259, Selected 55:351); Edge Label set 58:703.

- Pages: Phase 3 Read Me 90:112 (empty so far), Narrative (components) 90:113, Narrative · Architecture 90:114 (root 92:112), Explore · Storyboard 90:115 (root 93:432), Narrative · System 90:116 (root 94:1160), Screens — Saga & Storyboard 90:117 (empty so far).
- Narrative components: Object Ref 90:118 (Initials#90:0); Story Beat set 90:199 (Possible 90:120, Planned 90:134, Played 90:148, Established 90:162, Set aside 90:177, Revised 90:184; props Title#90:1 Session#90:8 Was#90:22; Cue is a plain text layer named Cue); Story Beat · Far set 90:218 (90:200, :203, :206, :209, :212, :215; Title#90:29); Thread Lane Header set 90:276 (Spine 90:219, Thread 90:248; Name#90:36); Arc Header set 90:292 (Past 90:277, Current 90:282, Ahead 90:287; Name#90:39 Numeral#90:43 Span#90:47); Milestone set 90:299 (Established 90:293, Ahead 90:296; Label#90:51); Fork set 90:364 (Collapsed 90:300, Open 90:313); Story Position Marker set 90:370 (Now 90:365, Session 90:368; Label#90:54).
- Rendered canvases (Narrative · System page, right of the doc): Arc zoom before S11 91:112; Arc zoom after S11 91:693; Weave after 91:1283; Overview after 91:1455. Column x = 250 + col*236 at Arc zoom; Now is at col 11 (before) / 12 (after). Screens clone and crop these.

## Plugin lessons (this session)
- Paint opacity set before binding a variable is dropped; re-assign `{...paint, opacity}` after the paint is on the node, or use node opacity.
- Empty auto-layout frames default to 100px; use a plain frame resized to 8x1 with layoutGrow=1 as a spacer.
- Card Placement (22:460) forces a 260px card; do not use it for World Cards wider than 260.
- Collect node lists before removing nodes; nested instance ids die with their parent.
