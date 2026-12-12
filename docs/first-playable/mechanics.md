# Mechanics vertical slice

## Implemented

The mechanics builder now exposes three Relic-authored starter templates for a character, an adversary, and a rules-neutral threat. The picker is searchable by name, description, ruleset, or tag. Applying a template maps values by stable field id or label and keeps unmatched fields under a `Previous · …` group. Existing resources, features, equipment, and notes remain on the profile. When data cannot map automatically, the UI asks the GM to confirm before applying the change.

The templates are deliberately original prompts and structures. They do not ship copied stat blocks, creature names, rules prose, art, or setting material. This keeps the first-playable path usable while licensing decisions remain explicit.

The builder also has two bounded authoring sources. “Reuse a GM-authored entity” searches the current world index, loads only matching entities that already carry a mechanics profile, and projects those profiles into transient templates; no second template record or global storage is created. “Original Relic entries” searches a small rules-neutral compendium of bestiary prompts, equipment, and spells. A bestiary entry applies a profile through the same mapping path, equipment inserts an equipment reference, and a spell inserts a feature entry. Repeated inserts are idempotent, and unmatched authored fields remain recoverable.

## Licensing findings

These are product-planning findings, not legal advice.

- Wizards of the Coast publishes SRD 5.1 and SRD 5.2 under CC-BY-4.0 and says SRD content can be used in VTTs when the required attribution is included. See [D&D Beyond SRD](https://www.dndbeyond.com/srd) and the [SRD 5.1 CC-BY license](https://www.dndbeyond.com/attachments/39j2li89/SRD5.1-CCBY4.0License.pdf).
- Paizo distinguishes ORC/OGL rules content from Reserved Material and trademarks. Its licensing page says ORC permits licensed rules material but does not grant settings, characters, art, maps, or trademarks. See [Paizo licenses](https://paizo.com/licenses).
- Paizo's compatibility FAQ says its Compatibility License applies to printed/electronic books and freely available websites, and is not available for apps. It also says the license does not grant the Pathfinder rules themselves. See [Compatibility License FAQ](https://paizo.com/licenses/compatibility/faq).
- The Compatibility License restricts trademark references and compatibility logos to products meeting its terms. Relic should avoid presenting an in-app imported bestiary as Paizo-compatible until counsel and a commercial license path are confirmed. See [Compatibility License](https://paizo.com/licenses/compatibility).

- Generic d20 is a field layout. No branded system logo or rulebook text is included. For an SRD import, pin the exact edition, include its attribution statement and license link, identify changes, and check each asset separately against the [CC BY terms](https://creativecommons.org/licenses/by/4.0/).
- Evil Hat identifies open SRDs for Fate Core, Accelerated, Condensed and the Toolkit. Use the applicable attribution text and review branding separately under the [publisher’s licensing guide](https://evilhat.com/wp-content/uploads/2022/04/Fate-Version-Guide-Spheres-Differences-Licensing-Selections-2021.pdf#page=3).

## Product decision

Keep first-party seed content system-neutral and authored in Relic. Treat licensed SRD packs as separately versioned content packages with an attribution record, provenance, import policy, and a review gate. Do not bundle third-party bestiary text or art in the application source. A future Pathfinder or D&D package needs an explicit licensing owner, a content manifest, and automated checks that every imported item carries its source and license metadata.

## Verification

- `tests/mechanics-templates.test.ts` covers search, unmapped-data warnings, value mapping, and retention of authored mechanics.
- `tests/mechanics-compendium.test.ts` covers original bestiary/equipment/spell search and profile insertion.
- `tests/mechanics-stat-block.test.tsx` covers the builder's first-party, GM-authored, and original-entry flows. Full Vitest initialization currently needs the local test backend at `127.0.0.1:54422`.
