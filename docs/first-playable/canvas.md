# Canvas vertical slice

## Current contract

The Desk camera is cursor anchored and the viewport owns pan and zoom state. `DSK-026` is implemented as a stable far/normal projection switch with 5% hysteresis. Far cards use the same world identity with a simplified image, mark, or name face. Deliberate expansion stays expanded while the camera moves away. Placement coordinates remain unchanged.

The current thresholds are 0.40 to enter the far tier and 0.50 to leave it. The normal card remains readable through close zoom. `DSK-021` still owns intentional resize and disclosure, so camera movement never opens Focus or promotes a card into Expanded Card.

## Narrow-placement audit

The allowed placement minimum is 180×120. Before this slice, fixed 124px character portraits and 84px source scans left too little width for names and facts at the minimum. World Card faces now use container queries below 280px, switch character portraits to a proportional column, reduce source thumbnails, and turn the character split into a stacked layout below 210px. Cue labels yield to their glyph at that width while the object name remains visible.

Entity Builder now exposes the existing representation fields for image URL, alt text, focal point, and card face preference. Horizontal and vertical focal sliders save `imagePosition` as a percentage pair. The face selector saves `composition` as `editorial`, `full-art`, `compact`, or the existing Place-only `cinematic` preference. World Card projections carry that choice into the rendered face, so the preview and every Desk placement read the same authored preference. No schema change was needed because these are validated representation fields already stored in the representation JSON document.

## Verification

- `tests/zoom.test.ts` covers threshold hysteresis, large camera jumps, stability, and invalid scales.
- `tests/world-objects.test.tsx` covers far identity preservation, deliberate expansion, maturity cues, and family projections.
- Storybook `World Objects/Cards/NarrowPlacementFaces` checks that names remain inside the card bounds at the minimum placement width.
- Storybook `World Objects/Cards` passed in Chrome with 32 tests, including the existing face and far-tier stories.
- Storybook `Entities/Focus and Builder` passed in Chrome with 15 tests. The new media controls render through the existing Builder path.
- Browser-backed Storybook and the full application suite still require the local test backend at `127.0.0.1:54422` for suites that use global setup.

## Remaining evidence

Real-device touch pinch and a full campaign board with hundreds of placements remain unverified. The next manual pass should inspect far-tier transitions at 0.40/0.50 and verify that selected-card trays retain their screen-space hit targets while the world layer changes scale.
