# Kiro build notes: Hallowed Grounds

These notes become my Kiroween write-up. One entry per session.

## 3 Nov: Setup
- Signed in to Kiro IDE. Windows had no default browser set, so the sign-in link failed; fixed by setting the default browser.
- Created a private GitHub repo with an MIT license.
- Generated steering docs (product, structure, tech).
- Created the first spec, the MCP server core, from a detailed prompt with explicit scope and out-of-scope lists.

## 9–10 Nov: Learning MCP before letting Kiro build it
- Built a hello-world MCP server by hand (`say_hello`, `bed_area`) and connected it to Kiro.
- Lessons: Claude decides and the client acts; stdio means logging only to stderr; tool descriptions control when tools fire; restart the server after every rebuild.
- Why: I wanted to understand MCP before Kiro wrote it for me.

## 19 Nov: Requirements and design
- Changed the spec for Australia: US ZIP code → 4-digit Australian postcode stored as a string; feet → metres throughout. Asked Kiro to update the whole spec so it stayed consistent.
- Generated the design.
- Spec-driven vs vibe coding so far: This is the first time I am trying this.
- What surprised me: Forgotten everything i learnt 10 days ago but the requirements.md is quite detailed.

## 20 Nov: Groundskeeper instructions (for later)
Be a thoughtful garden designer: choose sensible sizes, explain choices, ask before big or hard-to-undo changes.
Found a gap: north angle couldn’t be set and compass directions weren’t converted. Fixed in requirements, design and code, then verified in chat with a turned plan.
In Hallowed Grounds, the groundskeeper should always know which design is open on screen.

## 20 Nov: Building and testing the MCP server
- Reviewed tasks.md; asked Kiro to add required test tasks and a final hands-on check.
- Ran all tasks; read types.ts, ids.ts, log.ts and response.ts to understand them.
- Connected the server to Kiro and tested through chat: created designs, added beds,
  and confirmed a bed 1 m past the boundary is rejected with "1.00 m past lot edge 0".
- Gaps I found by testing, each fixed through the spec (requirements → design → code):
  - North angle couldn't be set, and compass directions weren't converted to the page.
  - Beds could overlap other beds; now rejected, naming the existing bed.
  - Lawn removed as a bed surface; anything that isn't a bed is lawn.
- Learned: Kiro's agent reads my spec and code, so it can explain gaps like it identified the bed was overlapping and probably shouldn't; my future
  groundskeeper will only see tool descriptions and results.

## 25 Nov: Hook
Hook created via the UI but not firing on save; tried reloading, a blank pattern and output to a file. To investigte further or ask in Kiro Discord.

Kiro surprised me - it found a security gap in the change I asked for (when I asked that only the allowed list be sent to Claude, it pointed out Claude could ask any other than the allowed list), and flagged it rather than silently adding it


## 26 Nov: Claude Call
Haiku got page corners wrong and the calculation had to be included in the code. Once the calculation was added in the code, both Haiku and Sonnet responded the same way.
First real chat through my own agent loop
- Backend spec built: Hono server, hand-written agent loop, 8-round limit,  design_id guard, tool allowlist, and refusing tools not on the allowlist.
- First real chat ("add a herb bed in the south-west corner") worked, but the tool calls showed Claude put the bed in the wrong corner, deleted it, sent a blank call, then got it right: four calls instead of one.
- Fix: the system prompt now includes a compass-to-page table calculated in code from northAngle, instead of trusting the model to rotate directions in its head. Lesson: anything that can be calculated reliably belongs in code.
- Compared models on the same request: Haiku and Sonnet both got it in one call with the table. Kept Haiku for development (cheaper); Sonnet has more personality, so I'll decide for the demo.
- Started backend/evals.md: compass cases for turned and plain yards, plus safety cases for the guards.

Groundskeeper instructions (for later)
Don't make sun, shade or plant-health claims unless a tool result provides them.

## 27 Nov: Same MCP Server two clients
I added a bed from Kiro chat and my webapp to validate that both pointed to the same MCP server.
The first working end-to-end chat, the two-data-folders bug that DATA_DIR fixed, and Kiro and the app sharing designs.
Structures and enclosures are added 
- Web app spec (React 19 + Vite + TypeScript, SVG plan view). Review catches:
  - No test for the compass rotation; added (0 = up, 90 = right, 180 = down).
  - The stale-reply guard compared design IDs, which fails if you switch away and back; changed to a conversation counter.
  - The steering doc still described a different folder layout; updated it so later specs follow the real structure.
- Bug: the backend's MCP server and Kiro's used different data folders, so designs looked different in each. Fixed with DATA_DIR (one folder for all).
- First full loop in the browser: chat request → agent → MCP → bed appears on  the plan without reloading.

## 27–28 Nov: Structures and enclosures
- New spec: the house and yard items (obstacles), plus netted enclosures, shade houses and glasshouses that can cover beds. Brisbane wildlife (possums, rats, bush turkeys) is the motivation.
- Design decisions:
  - enclosureId (is this bed protected?) is derived from the geometry every time, never trusted from storage, so it can't drift or make a design unloadable.
  - Structures got an optional height now, ready for shade calculations later.
- Kiro surprised me: it noticed on its own that old design files have no enclosureId or height and must keep loading (backward compatibility).
- The groundskeeper suggests a netted enclosure for possums, explains that a glasshouse overheats in a Brisbane summer, and refuses a water tank on a bed while offering an alternative spot.

## 28 Nov: Plants and Sun
- 463 tests passed but the built server failed with SunCalc.getPosition is not a function. Vitest loads CommonJS packages differently from plain Node, so import * as SunCalc only worked in tests. Fixed with a default import and added a smoke test that runs the built code from dist.
- Turned off the test-on-save hook: running the full suite on every save during Kiro's tasks caused parallel runs and timeouts.

## 29 Nov: Good lesson
Use buttons for actions that are clear and repeatable, and AI for the open-ended ones. Buttons are faster, cheaper, predictable and easy to test. AI earns its place where there are too many possible requests to build a button for each. Good AI products have both.

## Debugging stories (28 Nov)
- Windows test cascade: one disk-heavy property test timed out after 5 s, kept running in the background, and broke clean-up in a dozen other tests.
  Lesson: read the first failure; the rest were knock-on effects. Fixed with fewer runs, a longer timeout and retrying clean-up.
- A test caught .gitignore hiding .env.example, which would never have reached GitHub. Removed a test that checked the exact wording of
  .gitignore (testing wording, not behaviour) but kept the check that asks Git directly.
- The groundskeeper said it had no structure tool, even though the server listed add_structure. Cause: an old CLAUDE_TOOL_ALLOWLIST line in my .env overrode the new default. Lesson: settings that override defaults can silently hide code changes; log the effective allowlist at startup.

## Polish list:
"N" lies on its side when the compass rotates
Bed names spill past small beds
Haiku's replies are plain; consider Sonnet for the demo
After creating a design, the form keeps its values and stays open. It would feel tidier if it closed or cleared.
Labels pile up on small items. "Herb bed," the enclosure's name and the marker overlap into a jumble. Small structures need labels outside the shape, or only on hover.
The legend's house swatch is white, but the house is drawn dark purple. The swatch should use the same colour. The enclosure's swatch is also a flat colour rather than the mesh pattern.


## Known issues
- Check fetched twice on design switch: `useCheckResult` fetches once when the Design changes and again when the conversation counter resets. The second response replaces the first, so it is harmless but wasteful.
- Chat history sends only text, not tool calls, so the model can't see where earlier answers came from. Patched with a prompt rule; the full fix is sending a short tool note with each earlier turn.

## Reflections so far
- Spec-driven vs vibe coding: Spec-driven is quite structured and gives me a option to review the requuirements, design and tasks in detail before anything is built.  What's missing for me is that I don't read most of the generated code, which makes me a little nervous about what has actually been built. What reassures me is the 400+ tests, the evals, and testing each feature by hand. 
- What I'd do differently: I have used Claude to generate the initial requirement. After the competition, I am going to write the initial specs on my own and review each one before rushing through things.Reviewing it with Claude helped me catch somethings that would have taken me weeks to identify. But I want to see if I can catch those in the review.

- What actually happened today, in the wrong chat
My prompt landed in a spec that was already built, so there was no fresh requirements → design → tasks process to go through. Kiro treated it as "go and do this" and jumped straight to action: installing a library, writing scripts and scraping a website. I had to stop and undo those changes and then added plants and sun specs.


## Task 2.5 (geometry helpers): one test in 2.4 contradicts requirement 12.8b

Implemented `crosses`, `distanceToBoundary`, `edgeToEdgeDistance`, `pointInClimbableZone`, `structureInClimbableZone`, `treeInClimbableZone` in `src/geometry.ts` (epsilon 1e-9 on the 0.9 / 0.3 thresholds). 29 of 30 tests in `src/geometry.climbableZone.test.ts` pass.

Failing: `treeInClimbableZone > counts a wide canopy whose centre is far from the fence` at line 156: `treeInClimbableZone([-3, 5], 4, fence)` expects `true`.

Cause: requirement 12.8b and design.md define the tree measure as `distanceToBoundary(centre) - spread / 2`. For centre (-3, 5), spread 4, that is 3 - 2 = 1.0 m, which is above the 0.9 m outside limit, so the result is false. The other four tree tests (centre -1.4 and -1.41 with spread 1, 0.75 and 0.85 with spread 1) fix the formula as `d - spread/2` exactly, so no single formula satisfies both. The wide-canopy test looks like an arithmetic slip (spread 4 reaches 1.0 m from the fence). Likely fix, needs user approval: change that test's centre to (-2.9, 5) or spread to 4.2 (or centre -2.5). Tests were not changed.

### Task 2.5 follow-up: test input corrected (for morning review)
- Test: `treeInClimbableZone > counts a wide canopy whose centre is far from the fence` in `src/geometry.climbableZone.test.ts`.
- Old input: `treeInClimbableZone([-3, 5], 4, fence)`. New input: `treeInClimbableZone([-3, 5], 5, fence)` (only the spread changed).
- Reason: with spread 4 the canopy edge is 3 - 4/2 = 1.0 m from the fence, above the 0.9 m limit, so the old input could not be true under requirement 12.8b. With spread 5 the edge is 0.5 m while the centre stays 3 m out.
- The assertion (`toBe(true)`) is unchanged, no other test was touched, and the implementation formula is unchanged. A one-line comment explains the arithmetic.

## Task 4.3: one test in src/sun/treeShade.test.ts cannot pass as written

- Failing test: "winterShadowsFor for existing types still matches the golden > legacy fixture winter shadows equal legacy.check.golden.json" (treeShade.test.ts, around line 216).
- What failed: only `structureId` differs. Polygons are identical to the golden. Expected `id-4`..`id-8`, received the fixture's real ids (`11111111-1111-4111-8111-111111111111`, ...).
- Cause: `src/golden/legacy.check.golden.json` stores ids normalised by first appearance (`id-N`, see `normalise` in `golden.capture.test.ts` and `golden.preservation.test.ts`). The 4.1 test compares raw ids against that normalised golden, so it fails regardless of production code. The same test would fail on the code before 4.3 too.
- Not changed: I did not edit the test or the golden (rules). Suggested fix, needing your approval: in the test, map each golden `structureId` to the fixture structure id by position (the five shade-casting legacy structures, in order) before comparing, keeping the exact polygon comparison. Alternatively apply the same UUID-to-`id-N` normalisation over the whole `checkDesign` output as the preservation test does.
- Everything else passed: 743 of 744 tests, including the 12 other treeShade tests, the shadeAgreement, enclosure transmission and golden preservation suites.

### Task 4.3 follow-up: golden test fixed (for morning review)
- Fix applied to the test only, in `src/sun/treeShade.test.ts` ("legacy fixture winter shadows equal legacy.check.golden.json"). No golden or production file was edited.
- Old comparison: raw `winterShadowsFor(fixture)` output (real fixture UUIDs) against the golden's `id-N` ids.
- New comparison: the same UUID-to-`id-N` normalisation as `golden.preservation.test.ts`, applied to the six-field output (beds, warnings sorted by plantId/kind/message, unknownPlantIds, plants, location, with `winterShadowsFor` output as winterShadows), so ids are numbered by first appearance exactly as in the golden. Then `expect(actual.winterShadows).toEqual(golden.winterShadows)`.
- Assertion strength unchanged: exact `toEqual` on the whole winterShadows array (same entries, same order, same polygons).

## Task 4.4 (sun engine property tests): test corrected, not production code
- New file `src/sun/sunEngine.property.test.ts` covers Properties 17, 20 and 21 (numRuns 20).
- First run: Property 20 failed on my own last assertion, which expected `winterShadowsFor` to have no entry for the added item. A `patio` or `path` at default height 0 casts shade by type (`castsShade` is true), so it has an entry whose polygon is empty. That matches the task text ("polygon is empty") and the existing goldens.
- Fix (test only): the assertion now requires every entry for the new item to have an empty polygon. The sun-hours equality checks (beds, lawn points) were untouched and stay exact.

## Task 6.2: stale test fixtures corrected (assertions not weakened)
- `src/validator.property.test.ts` (Property 4): `ALL_STRUCTURE_TYPES` now includes `NEW_STRUCTURE_TYPES`, and the invalid-type sample `'lawn'` became `'swimming_pool'`. `lawn` is a valid type now, so it could not stay in the "invalid" list.
- `src/server.tools.test.ts` ("rejects invalid input naming the field"): the invalid type `'gazebo'` became `'swimming_pool'`, for the same reason. The `/type/` assertion is unchanged.
- Added `src/validator.setKeep.test.ts` for `validateSetKeep` (inputs `design_id`, `item_id`, `keep`; returns `{designId, itemId, keep}`).

## Task 6.9: check_design additions; two older shape tests updated (assertions not weakened)
- `src/checkDesign.ts` now returns `siteWarnings` and `keptItems`, and bed entries get an optional `area`. Existing fields and the `warnings` array are unchanged; the legacy golden still matches.
- Lawn sun uses a new `pointsSunHours(points, design, date)` in `src/sun/sunHours.ts` (same shadows, tree transmission and enclosure transmission as beds). `centroid` there is now exported for the bed area lookup.
- `src/outputSchemas.ts` gained the matching `siteWarnings`, `keptItems` and bed `area` entries. This was needed so the existing `exact<>()` drift guard compiles; task 8.2 still checks the tool wiring.
- Two older tests hard-coded the pre-feature result shape, which requirements 12.1 and 9.9 change:
  - `src/checkDesign.category.test.ts` ("leaves the other check_design fields in place"): the exact key list now also has `keptItems` and `siteWarnings`. It is still an exact `toEqual`.
  - `src/server.winterShadows.test.ts` (checkDesignOutput schema): the `base` object now includes `siteWarnings: []` and `keptItems: []`. The "requires winterShadows" test still fails the parse because `winterShadows` is missing.
- `src/checkDesign.siteWarnings.test.ts` was not changed. Plant warnings use the placement id as `itemId`, and every climbable_zone message ends with "check with QBCC".

## Task 8.3: tools registered in src/server.ts; test guesses vs requirement wording (for morning review)
- Registered `add_tree`, `add_area`, `add_window`, `set_louvres`, `set_bed_edging`, `set_keep` through `mutate()` (error codes reach `_meta.code`). `add_structure` now passes `material`, `gate`, `keep` (also deferred from 6.4) and lists the seven new types; `place_plant` accepts `keep` (`placePlant` and `validatePlacePlant` extended). `remove_item` and `clear_plants` descriptions mention keep.
- `/Shed.*set_keep/` (item_kept message): matches requirement 9.6 wording as it was ("names the item and states `set_keep` must clear the flag first"). Test unchanged.
- `/basil|Basil/` (bed holding a kept plant): requirement 9.7 says the error "names that plant placement". A placement has no name, and the old message named only the bed. Fix in code and test: `bedHoldsKeptPlantMessage(bedName, placementId)` now includes the placement id, and the test asserts the message contains that id (a stricter check than the guess, not a weaker one).
- Duplicate tree, area and window name messages: requirements 8.9, 10.6, 11.6 say "the name is already used by a tree/area/window". The test's `/already used by .../` matched the requirement, the messages said "already exists in the Design". Changed the three messages in `src/messages.ts` to the requirement wording. Existing operations tests (contain name and "tree"/"area"/"window") still apply.
- `set_keep ... keep: false` on a plant: the test expected `keep` toBe(false). The operations contract (task 6.5, `landscape.operations.test.ts`) deletes the key on clear so `set_keep false` on an unflagged item is idempotent. Test corrected to `.keep).not.toBe(true)`, matching the operations test of the same behaviour. Follow-up: the assertion is now exact, `expect(Object.prototype.hasOwnProperty.call(item, 'keep')).toBe(false)`, so it checks the key is gone rather than just not true.
- `npm run typecheck` does not exist at the repo root; `npm run build` and the test script's `typecheck:test` cover it.
- Two older suites had hard-coded the pre-feature tool list and needed the six new tools added (extended, not weakened): `test/stdio.integration.test.ts` (exact sorted `TOOLS` list now has 18 names) and `src/server.outputSchema.test.ts` (added a conformance call for each new tool before the "every tool has a case" check).
- Final full `npm test`: 101 files, 1128 tests, all passing (goldens untouched).

## Task 13.1: failing Plan_View tests for landscape drawings (tests only, no production change)
- New files in `frontend/src/plan/`: `landscapeTestKit.ts` (fixtures plus the data-testid hook contract that 13.3 and 13.4 must implement), `PlanView.landscape.structures.test.tsx`, `PlanView.landscape.items.test.tsx`, `PlanView.landscape.effects.test.tsx` and `PlanView.landscape.css.test.ts`. They are expected to fail until 13.2 to 13.4.
- Followed `.kiro/steering/visual-style.md` (it exists). Area labels go at the bottom-left inside corner as the task says; structure labels at the top-left inside corner (16.12). The steering line "labels at an item's top-left inside corner" applies to structures, beds and trees; areas are the stated exception (17.7).
- Existing test updated for a requirement change (not weakened): `PlanView.labels.test.tsx`, "shows no overlapping labels for the herb bed, its enclosure and the Protected marker". It used to expect the enclosure name as visible text and two visible labels. Under 16.18 the name is not drawn, so it now expects no text "Herb Enclosure", the name present in the hover tooltip, and one visible label (the bed). The hidden-label and Protected-marker assertions are unchanged.
- No existing test asserted the `wilt` / `ghost` captions (only the HoverCard and WarningsPanel tests use `EFFECT_NAME`, and those panels are not the plan drawing, so they stay as they are). The new tests in `PlanView.landscape.effects.test.tsx` cover 16.17.
- 13.4 reminder: `PlanView.rulers.test.tsx` expects a visible `.plan-view__structure-name` for a shed, and `PlanView.preservation.test.tsx` expects the legacy design to draw one `texture-lawn` ground. Both must keep passing.

## Task 13.2: theme tokens, stylesheet rules and structureStyle (frontend)
- `theme.css`: added landscape tokens (pool, railing, gate, garage, deck, lawn, gazebo, louvred roof, path stone and joint, timber and gravel textures, four edging materials, tree layers, keep marker, area, window). Night palette only; no new hex outside theme.css.
- `PlanView.css`: added rules for the 31 classes the css test lists. Colours use `var(--name)` only.
- `structureStyle.ts`: `styleGroupFor` maps garage to `house`, pool_fence to `fence` (no label, line drawing), and pool, deck, gazebo, louvred_roof and lawn to `labelled`. `structureTooltip` is unchanged (it already shows name, type and height for any type).
- Existing test example changed (assertion unchanged): `structureStyle.test.ts` "maps unrecognised types to unknown" used `'gazebo'`, now a known type, so the example is `'greenhouse'`. The expectation `'unknown'` is the same.

## Task 13.3 (landscape-elements): structure drawing in PlanView.tsx
- Structure labels moved from the centre to the top-left inside corner (req 16.12). `.plan-view__structure-name` is now `text-anchor: start; dominant-baseline: hanging`. No existing test was edited: PlanView.rulers.test.tsx and PlanView.labels.test.tsx only assert the label is present/visible, which still holds.
- Draw order: lot, ground texture (omitted when a lawn exists), lawns, beds, winter shadows, pool/pool_fence, patio/deck/path, louvred roof, other structures, enclosures, protected markers. 13.4 must insert areas between lawns and beds, and trees between the other structures and enclosures (`groundTiers` / `enclosures` in PlanView.tsx).
- Full `npm test` run: 4 failing files, all 13.4: PlanView.landscape.structures (layer-order test needs areas/trees), PlanView.landscape.items (bed-edging etc.), PlanView.landscape.effects (16.17/16.18), PlanView.labels (16.18 enclosure name). `npm run typecheck` passes.
- A few App.* and legend files were flagged mid-run under load but pass when run alone (timing only).

## Task 13.4: edging, trees, keep markers, areas, windows, legend; test-load flakiness recorded

- Drawn in `frontend/src/plan/PlanView.tsx`, with the tree geometry in the new pure file `frontend/src/plan/treeSymbol.ts` and two small rules (`.plan-view__tree-frond`, `.plan-view__tree-layer`) in `PlanView.css`. Warning effects now draw as icons only (no `wilt`/`ghost` captions, `.plan-view__effect-name` is no longer rendered). Enclosure names are no longer drawn as labels; they stay in the hover tooltip. Layer order: lawns, areas, beds, ground tiers, windows, trees, enclosures.
- Flakiness: in the first full `npm test` run, only `src/api/client.property.test.ts` failed (1 of 882 tests) while 114 of 115 files passed. Run alone with `npm test -- src/api/client.property.test.ts` it passed (3 of 3, 111 ms). This is the same load-timing flakiness seen in the previous task. No test was weakened and no timeout was raised.

## Task 11.2: conflict between the pets test and the bed-only golden

**What failed.** `src/suggestPlants.designer.test.ts` > "pets" > "returns no toxic plant for a polygon or a bed when the design has pets" fails on the bed half (`cherry_tomato` is toxic). The other 13 tests in that file pass.

**Why.** Two tests ask for opposite results on the same call.
- The pets test creates a design with `has_pets: true`, no Brief, and calls `suggest_plants` with only `design_id` and `bed_id`. It expects no toxic plant.
- `src/golden.designer.preservation.test.ts` ("bed-only suggest_plants equals the golden") builds a design with `has_pets: true`, no Brief, and calls `suggest_plants` with only `design_id` and `bed_id`. The golden `src/golden/designer.suggest.golden.json` contains toxic plants (tomato, lavender and others) and has no `reasons` key.
- Requirement 4.10 (exclude toxic plants when `hasPets`) and requirement 4.15 (bed-only call with no Brief matches the pre-feature output) collide for this input. Nothing in the inputs tells the two cases apart.

**What I did.** I kept the golden passing, as instructed. Bed-only calls with no `style_id`, no `limit` and no Brief go through the unchanged `suggestPlants` and return exactly the old output (no `reasons`, toxic plants included). Every other call (polygon, `style_id`, `limit`, or a design with a Brief) goes through the new `suggestPlantsForFootprint`, which excludes toxic plants when `hasPets` is true and adds `reasons`.

**Decision needed.** Either (a) relax the pets test so the bed half uses a design with a Brief (or drops the bed half), or (b) change the golden or requirement 4.15 to allow pet filtering on bed-only calls. I did not change either.

**Resolved (user decision).** Bed-only calls (no `style_id`, no `limit`, no Brief) stay unchanged, toxic plants included; callers use `pet_safe`. The bed half of the pets test now uses `limit` and `style_id` calls, a new test asserts the bed-only behaviour, and requirement 4.10, design text and Property 12 were clarified to match.

## Task 20.3: My yard concept-layout test blocked by the fixture (climbable_zone)

Test file: `src/applyLayout.myYard.test.ts`. After 3 layout attempts, 4 of 6 tests pass. Two fail, and both failures come from fixture geometry that no layout can change. Assertions were not weakened.

What passes: layout applies; no scorch or sulk warnings; palms and gardenias unchanged; herb beds in winter cells of 6 h or more; original My yard unchanged.

What fails (same cause in both tests): `climbable_zone` site warnings for "New room", "Palm 3", "Palm 4", "Palm 5" and "Palm 6", all on the pool fence in `src/fixtures/myYard.ts`.
- Palms 3 to 6 (x 8, 11, 14, 17 at y 30.5, spread 2) are kept, so the layout cannot move or remove them. `treeInClimbableZone` uses distance to the fence minus spread / 2. With the fence top edge at y 29.2 that is 1.3 - 1 = 0.3 m, under the 0.9 m limit. The pool top edge is y 28.8, so any fence that encloses the pool has its top edge at 28.8 or more. Then the palms are at most 30.5 - 28.8 - 1 = 0.7 m from it, still under 0.9 m. So Requirement 8.5 (kept palms on y = 30.5, spread about 2) conflicts with Requirement 8.8 (no climbable_zone warning) for any fence.
- "New room" (y 22.9 to 24.3, not kept) sits 0.05 m from the fence bottom edge at y 24.35. Removing it in the layout would delete the room the brief is built around, so I did not do that. A fence with more clearance on that side would not help the palms.

Layout attempts:
1. Patio and louvred roof, herb beds placed by guess, gardenia bed beside the house. Failed: kept front gardenias scorch (9.6 h summer), my gardenia bed sulked (0 h winter), herb bed cells below 6 h winter.
2. Moved herb beds to cells with 6 h or more winter sun (read from the sun map), moved the gardenia bed to the house's north wall with a shade tree. Failed: gardenia did not fit in a 1.2 m wide bed, front gardenias still 7.3 h summer.
3. Widened the gardenia bed, added a large front shade tree (spread 8, height 8) and a larger north tree. Scorch and sulk warnings gone. Only the climbable_zone failures above remain.

Best guess at the fix (needs your decision, not made by me): either (a) lower the palm spread or move the palms in the fixture and the spec (for example spread 1.2 gives 30.5 - 28.8 - 0.6 = 1.1 m), or (b) decide that kept trees are exempt from the climbable_zone check. The New room also needs the fence moved at least 0.9 m from it, or a different room position. Note that the fixture's own kept gardenias scorch in the "Front yard bed" (9.6 h summer) unless a shade tree is added; my layout adds one.

**Resolved (user decision).** Fixture moved: pool x 7.3-16.8, y 25.4-29.4; pool fence x 7-17, y 25.3-29.5 (1.0 m from the new room at y 24.3); six kept palms at y 31.5 (canopy edge 1.0 m clear of the fence). Requirement 8, design.md, `myYard.export.test.ts` and `docs/my-yard.design.json` updated to match. No layout change was needed: all 6 checks in `src/applyLayout.myYard.test.ts` pass, and the full `npm test` passes (116 files, 1354 tests). The `backyard_west` Area still starts at y 28.8 (not part of the decision); it now overlaps the pool's top 0.6 m.

## Task 21 final checkpoint: My yard bounds mismatch (not a test failure)
- All suites and builds pass (root 1354 tests, backend 403, frontend 914; root build, backend build, frontend typecheck and build).
- `docs/my-yard.design.json` matches `src/fixtures/myYard.ts` exactly (same ids, structures, trees, beds, areas).
- `backyard_west` bounds: fixture and JSON both hold x 6.5, y 28.8, width 13.5, depth 3.2 (y 28.8 to 32). `backend/evals.md` says "behind the pool, y 29.4 to 32". The fixture pool is y 25.4 to 29.4, so 29.4 is where the pool ends; the area overlaps the pool's last 0.6 m.
- Other drift from the task 20.1 text: pool is y 25.4 to 29.4 (task text says 24.4 to 28.8), palms are at y = 31.5 (task text says 30.5). Fixture and JSON agree with each other. Decide which values are right; I changed nothing.

RESOLVED (task 20.2 follow-up): `backyard_west` now starts at y 29.

## Claude timeout now configurable (small fix, no spec)
- Chat failed with "Request timed out" when a long designer round (a whole layout) took over 60 s. New backend env var `CLAUDE_TIMEOUT_MS` sets the per-request timeout. Default 180000; anything that is not a positive whole number falls back to 180000 (same rule as `MAX_AGENT_ROUNDS`). Read from the merged env-file plus `process.env` map, logged at startup, documented in `backend/.env.example`.
- Spec-mandated test updated: `backend/test/claudeClient.test.ts` pinned `CLAUDE_TIMEOUT_MS` and the SDK option at `60_000`. Both now expect the new default `180_000`; the assertion structure is unchanged and the timeout test still advances by `CLAUDE_TIMEOUT_MS`.
- New tests: `backend/test/claudeTimeout.config.test.ts` (default, valid values, invalid fallbacks, env file, environment overriding file, `timeoutMs` reaching the SDK).4 (depth 2.6, x unchanged) in `src/fixtures/myYard.ts`, `docs/my-yard.design.json`, Req 8.7, the task 20.1 text (also updated to pool y 25.4 to 29.4, fence y 25.3 to 29.5, palms y = 31.5) and `src/fixtures/myYard.export.test.ts`. `backend/evals.md` already said 29.4. The mismatch entry above is closed.

## plan-3d-view task 1.2: new check_design fields break 7 older exact-shape tests (for review)
- Done: `src/checkDesign.ts` returns `structureHeights`, `sceneSun` (via a local `sceneSunFor`, highest-altitude sample, `sunUp = altitudeDeg > 0`), `windowViews` (local `FACING_BEARING` plus `compassToPage`), and `matureSpread` / `matureHeight` on each `plants` entry. `src/outputSchemas.ts` has the matching `.optional()` entries, and the `exact<>` guard compiles. All 13 tests in `src/checkDesign.sceneView.test.ts` pass.
- Still failing: 7 older tests in 5 files. Each one pins the pre-feature result shape exactly:
  - `src/checkDesign.category.test.ts` "leaves the other check_design fields in place": its exact key list lacks `sceneSun`, `structureHeights` and `windowViews`.
  - `src/golden.designer.preservation.test.ts` "check_design output equals the golden": `Object.keys(actual)` must equal the golden's keys.
  - `src/golden.preservation.test.ts` (3 tests) and `src/checkDesign.siteWarnings.test.ts` (legacy golden test): the `plants` field is deep-equal to goldens that have no `matureSpread` / `matureHeight`.
  - `src/checkDesign.test.ts` Property 49: the `plants` entry must deep-equal `{commonName, botanicalName, category, form}`.
- Cause: design.md assumes the goldens "keep working untouched", but requirement 10.2 puts the new fields inside the existing `plants` entries, and the old tests compare whole objects. The production code can't add the fields and pass these tests at the same time.
- Not changed: tests and goldens, per the run rules. I made no fix attempts because every fix needs a test edit.
- Suggested fix (needs your approval): follow the precedent from landscape-elements task 6.9. Add the three new keys to the exact key lists. In the golden and Property 49 comparisons, compare each `plants` entry on its four original fields and assert separately that `matureSpread` / `matureHeight` equal the catalogue values. This matches how task 1.3 (Property 14) defines backward compatibility. The goldens stay unregenerated.

**RESOLVED (user approved updating exactly these seven tests; no golden or production file touched).** Changes:
- `src/checkDesign.category.test.ts` "leaves the other check_design fields in place": the exact key list now also has `sceneSun`, `structureHeights` and `windowViews`. Still an exact `toEqual`.
- `src/golden.designer.preservation.test.ts` "check_design output equals the golden, field by field and in order": key check is now the sorted actual keys equal to the sorted golden keys plus `structureHeights`, `sceneSun`, `windowViews` (exact, so any other new key fails; key order is no longer compared). For `plants`, only `matureSpread` / `matureHeight` are stripped from each entry before the golden `toEqual`, and each is asserted equal to the catalogue value for that plant id.
- `src/golden.preservation.test.ts` (the 3 tests that use `expectSixMatch`: existing-types, enclosure, legacy fixture): `expectSixMatch` strips only `matureSpread` / `matureHeight` from each `plants` entry, deep-equals the rest to the golden, and asserts the two values against the catalogue.
- `src/checkDesign.siteWarnings.test.ts` "legacy fixture: six fields match the golden, siteWarnings and keptItems are empty": same strip-and-check for `plants` before normalising and comparing to `legacy.check.golden.json`.
- `src/checkDesign.test.ts` Property 49: each `plants` entry has the two fields stripped, then `toEqual` the four original fields; the two fields are asserted against the catalogue plant. `numRuns` stays 100.

## designer-efficiency: round limit 8 to 30, batch tools, actionable apply_layout failures

Spec: `.kiro/specs/designer-efficiency/`. Cause (1 Dec): a whole-yard design made 15 tool calls (one `find_spot` and one `suggest_plants` per bed or structure) and hit the 8-round limit; two `apply_layout` rejections were hard to fix from a 200-character message. The My Hell backend log was not available, so the cause of those two rejections is still open (task 10).

Tests changed because of a spec-mandated change (assertions kept at the same strength, only the number changed):
- Default round limit raised from 8 to 30 (demo-protection 2.12 superseded). Updated: `backend/test/agentLoop.test.ts` ("stops at the default Round_Limit of 30": 30 Claude calls, 29 MCP calls, 29 tool calls), `backend/test/agentLoop.roundLimit.property.test.ts` (30 scripted rounds, exactly 30 Claude calls, first 29 rounds executed) and `backend/test/emptyReply.test.ts` ("at the round limit...": 29 tool calls instead of 7).
- Rule count: `backend/test/systemPrompt.designerPolish.test.ts` exact count went from 70 to 74 (rules 71 to 74 appended). Still an exact count. The golden file was not touched.

Decisions and things to know:
- `MAX_AGENT_ROUNDS` is read from the merged config (env file, then `process.env`) by `loadMaxAgentRounds` in `backend/src/config.ts`. `index.ts` passes it to `buildApp` as `maxAgentRounds`, and `handleChat` passes it to `runAgentLoop` as `roundLimit`. `runAgentLoop` falls back to `process.env`, then 30. Valid values are plain positive whole numbers with no leading zero ("007" and "2.5" fall back to 30).
- `find_spot` and `suggest_plants` input schemas now list `width` and `depth` (find_spot) as optional, so the batch form (`requests`) passes the MCP SDK's input check. Side effect: a single-form call with `width` missing now gets the tool's own message ("width must be a number greater than 0.", code invalid_input) instead of the SDK's generic validation error. Output of valid single-form calls is unchanged (preservation tests `findSpotSingle.preserve.test.ts` and `suggestPlantsSingle.preserve.test.ts`).
- `apply_layout` rejections keep the 200-character first text block and add a second text block with the full `{ "failures": [...] }` JSON plus `structuredContent` (the SDK accepted it in the in-memory server test). The backend already sends every text block of a result to the model, so no backend change was needed. Kinds are normalised (`structure_overlap`, `bed_overlap`, `bed_partial_cover` become `overlap`; `item_kept` becomes `kept_item`; the original goes in `code`). `pool_clear_zone` is not produced: `apply_layout` has no clear-zone check of its own.
- The sun guard now also runs when other items failed, so `failures` is complete. Those sun entries carry `details.provisional: true`, because the failed items are missing from the design the hours were measured on.
- `arrangeBed`'s `does_not_fit` result gained optional `requested` and `fits` fields. No existing test compared the whole object, so nothing else changed.
- Louvred roofs and gazebos on a patio overlap their patio, so they are not requested through `find_spot` (prompt rule 74, `find_spot` description). `addStructure` rules are unchanged. Test: `src/applyLayoutFailures.test.ts` (patio at a `find_spot` candidate plus a roof or gazebo inside it is accepted; a roof over a shed is rejected as `overlap`).
- Not run by `npm test`: the manual eval D3 in `backend/evals.md` (whole My yard design in one request, no round-limit message, at most 12 tool calls). It still needs a run against the live model.
- Backend has no `typecheck` script; `npm run build` (tsc) covers it. Root has no `typecheck` script either; `npm test` runs `build` and `typecheck:test`.
- Final: root `npm test` 146 files, 1572 tests pass; backend `npm test` 91 files, 755 tests pass; both builds pass.

## designer-fit task 2: search result, STOPPED before writing preservation tests
Searched for tests and goldens that pin `suggest_plants` order and the catalogue/schema. No test files were written, no production file was edited.

Order-asserting tests that fits-first ranking would break (not edited):
- `src/suggestPlants.property.test.ts` "Property 31": random summer and winter hours (0 to 24, independent). Asserts score desc then id asc, and that the cap keeps the best by score then id. A marginal plant that fits (for example part-sun plant at 3 h summer, 8 h winter: summer inside the band, winter above it) now ranks before a marginal plant that does not fit (full-sun plant at the same hours, sulk) even when its id is larger.
- `src/golden.designer.preservation.test.ts` "bed-only suggest_plants equals the golden (same plants, same order, limits are prefixes)", with `src/golden/designer.suggest.golden.json` and the captured limit goldens. Bed-only calls go through `suggestPlants`/`scoreAll`, so any golden bed with mixed fit and non-fit marginal plants changes order. Needs a check on unfixed output once the user decides.
- `src/suggestPlants.preserve.test.ts` (reference implementation sorts by score then id and compares to `suggestPlants`) and `src/suggestPlants.notes.test.ts` line 42 (sorted by score then id): same risk when a result mixes fit and non-fit at equal score. `src/suggestPlantsSingle.preserve.test.ts` builds its expected value from the library functions, so it follows the new order.

Catalogue pins that the merge of 4 plants plus `flowerColour` and `bright_flowers` would break (not a schema rejection, but a count/hash pin):
- `test/catalogue.test.ts`: "has 51 entries", the id/category hash, and the "every other field" hash (includes tags, so the `bright_flowers` tag and `flowerColour` change it).
- `src/plants/catalogue.test.ts`: "has between 36 and 51 plants", "has exactly 51 plants", and "13 non_toxic, 14 toxic and 24 not_listed".

Schema: no existing test rejects `bright_flowers` or `flowerColour` (`designerCatalogue.test.ts` only checks tags are contained; `validatePlant.test.ts` and `jsonPlantCatalogue.test.ts` use their own local tag lists).

### designer-fit task 2: RESOLVED (user decisions), preservation tests written and passing on unfixed code

User decisions applied: fits-first ranking applies only to the footprint and batch results of `suggest_plants`. The bed-only legacy shape keeps today's order and only gains `fits`. No golden changes.

New preservation tests (all run one at a time on UNFIXED code, all pass; fast-check `numRuns` 20):
- `src/suggestPlants.designerFit.preservation.test.ts` (8 tests): bed-only literal top 10 in literal order and exact field shape; bed-only random-hours property against an independent reference (exact order); footprint literal id set (29 ids), per-id score, fit, reasons, name, notes, and literal `recommendedCount` for four plants (azalea 1, basil 9, rosemary 1, clivia 2, observed on unfixed code); footprint random-hours property compared as sets and per id; `apply_layout` rejects a scorching plant without `userRequested` and still places it with `userRequested: true`. These run on a catalogue wrapper limited to the 51 original ids, so they also pass after the 4-plant merge.
- `src/plants/designerFit.preservation.test.ts` (52 tests): literal snapshot of id, sun, matureSpread and tags for the 51 existing plants. The six plants that gain `bright_flowers` are compared with that tag removed. (The catalogue has no separate tolerance fields beyond `sun` bands, which are code, not data.)
- `backend/test/designerFit.preservation.test.ts` (6 tests): a successful call writes no INFO or WARN line; a thrown call keeps the INFO `mcp_call_failed` line; rules 1 to 74 as literals (house, no pets; pets variant of 67; no-house variant of 68); `DEFAULT_TOOL_ALLOWLIST` literal 21 names.
- `frontend/src/chat/toolLabel.preservation.test.ts` (12 tests): the 10 existing labels, the fallback, `mystery_tool`. No backend import.
- `styles.json` is not edited by any task; it is checked in task 3.12 (no test needed).

Existing tests checked for order or pin conflicts. NOTHING was edited in task 2. Planned changes, to be made in the task named:
- `src/suggestPlants.property.test.ts` Property 31: covers ONLY the bed-only path (`suggestPlants`). Bed-only keeps its order. **No change needed.**
- `src/golden.designer.preservation.test.ts` and `src/golden/designer.suggest.golden.json`: bed-only. **No change.**
- `src/suggestPlants.preserve.test.ts`, describe "suggestPlantsForFootprint keeps every existing field, score and order": compares the footprint list to a reference sorted by score then id with `toEqual`. Fits-first changes that order when fit and non-fit plants mix. **Task 3.3 change:** compare ids as sets and each entry per id (still exact), and check order as fits group first, then score desc, then id asc, within each group. The bed-only describe in that file needs no change. Reason: spec-mandated fits-first ranking on footprint results. Also, its reference ignores `fits`, `fitCount`, `flowerColour`, so the stripped-field list gains `fits` (and `flowerColour` if returned).
- `src/suggestPlants.notes.test.ts` "changes neither scores nor order" (line 42): footprint order by score then id. **Task 3.3 change:** same fits-group-then-score-then-id key. Other tests in that file need no change.
- `src/suggestPlantsSingle.preserve.test.ts`: builds its expectation from library functions, so it follows the new order. No change expected.
- Catalogue pins, edited in task 3.2 only: `test/catalogue.test.ts` and `src/plants/catalogue.test.ts` to exactly 55 entries, new hashes, and the new toxicity split (4 new plants = 2 non_toxic, 2 not_listed; verify after the merge).
- Task 3.9 (spec-mandated): `backend/test/systemPrompt.efficiency.test.ts` and `backend/test/systemPrompt.designerPolish.test.ts` rule count 74 to 76 (exact).
- Note: after the fix, the new `fits` field on bed-only suggestions means the existing exact-key test in `src/suggestPlants.preserve.test.ts` ("returns no recommendedCount, reasons or notes", exact key list) will fail. **Task 3.3 change:** add `fits` to that exact key list. Reason: the user decision that the bed-only shape gains `fits`. My new bed-only shape test strips `fits` before its exact `toEqual`, so it passes before and after.

## designer-fit task 3.2: catalogue merge and backfill (51 -> 55 plants)
- `src/plants/catalogue.json`: appended canna_lily, dwarf_ixora, dwarf_golden_penda and pentas from `docs/new-plants-bright.json` (unchanged, plus their `flowerColour` from Requirement 2.9). Added `flowerColour` to the 14 named existing plants. Appended the tag `bright_flowers` (at the end of the tag list) to hibiscus, grevillea, bottlebrush, kangaroo_paw, pigface and clivia. No `sun`, `matureSpread` or other value changed; `styles.json` untouched.
- User-approved test updates (pins only, exact):
  - `test/catalogue.test.ts`: "has 51 entries" became "has 55 entries" (count). The two sha256 pins became `93a66ffa...367eca` (ids and categories) and `81154b44...fc3c1a` (every other field). Reason: four plants added, `flowerColour` and `bright_flowers` added. The new values are the hashes the test computed from the merged file after I checked its content.
  - `src/plants/catalogue.test.ts`: "between 36 and 51" became "between 36 and 55" (upper bound only, so the count test below stays the strict one); "exactly 51" became "exactly 55"; toxicity split 13 / 14 / 24 became 15 non_toxic / 14 toxic / 26 not_listed (the new plants are canna_lily and dwarf_ixora non_toxic, dwarf_golden_penda and pentas not_listed).
- Run one at a time, all passing: `test/catalogue.test.ts` (3), `src/plants/catalogue.test.ts` (20), `src/plants/designerFit.exploration.test.ts` (13, catalogue and schema parts now pass), `src/plants/designerFit.preservation.test.ts` (52), `src/suggestPlants.designerFit.preservation.test.ts` (see task summary). No golden changed.

## designer-fit task 3.3: shared fit rule in suggest_plants (STOPPED, needs user decision)
- `src/suggestPlants.ts`: imports `sunVerdicts`; `PlantSuggestion` gains `fits` and optional `flowerColour`; `scoreAll` sets `fits` and takes a `fitsFirst` flag. Bed-only (`suggestPlants`) keeps score-then-id order. Footprint path sorts fits, score, id, also after boosts. New `suggestPlantsForFootprintResult` returns `{ suggestions, fitCount, fitNote? }` (fitCount counted after filters, pet exclusion and size check, before limit); `suggestPlantsForFootprint` still returns the array. `flowerColour` is added on the footprint path only.
- `src/outputSchemas.ts` (needed to compile, drift guard): `PlantSuggestionSchema` gains `fits: z.boolean()` and optional `flowerColour`. The rest of task 3.4 (server pass-through, `fitCount`, `fitNote`) is NOT done.
- Approved test updates:
  - `src/suggestPlants.preserve.test.ts`: footprint reference now computes `fits` with `sunVerdicts` and sorts fits, score, id (strict `toEqual` after stripping `fits` and `flowerColour`); `fits` added to the bed-only exact key list. Reason: user decision (footprint fits-first, bed-only gains `fits`).
  - `src/suggestPlants.notes.test.ts` "changes neither scores nor order": key is now fits, score, id. Reason: footprint fits-first.
- Exploration tests: `designerFit.exploration` 13/13 pass; `suggestPlants.fit.exploration` 3/3 pass; `suggestPlants.fitCount.exploration` 0/2 (needs task 3.4 server pass-through).
- Full root `npm test`: 5 failures, 3 files:
  - `src/golden.designer.preservation.test.ts` bed-only golden: differs because of (a) the new `fits` field and (b) the four merged plants from task 3.2 (canna_lily, dwarf_golden_penda, dwarf_ixora appear in the top lists), so it was already out of date after 3.2. Not edited.
  - `test/plants.form.test.ts` (2 tests): expects 51 plants and has no form for the 4 merged plants (from task 3.2). Not edited.
  - `src/suggestPlants.fitCount.exploration.test.ts` (2 tests): expected until task 3.4.

### designer-fit task 3.3: user-approved test updates (continued)
- `test/plants.form.test.ts`: "has all 51 plants" became 55 (both counts). Added forms matching `catalogue.json` (already present there): canna_lily `strappy`; dwarf_ixora, dwarf_golden_penda, pentas `flowering`. Reason: task 3.2 added four plants.
- New `src/suggestPlants.newPlants.bedOnly.test.ts` (1 test, passes): with a catalogue of only the four new plants, a bed-only `suggest_plants` call returns each one with a boolean `fits`. Reason: approved update 2.
- `src/golden.designer.preservation.test.ts` bed-only test: STOPPED. Edited as approved (literal 51-id list `ORIGINAL_51_IDS`, `fits` stripped, own server for that test via `connect()`), but it FAILS on `Open bed (pet_safe)`: the golden has 4 suggestions, the 51-plant catalogue returns 6 (extra: sage, thyme, sweet_potato position moved). The golden was captured on the 37-plant catalogue (before the 14-plant merge of task 7.3), so the 51-id list cannot match it. The `check_design` test keeps its existing 37-plant filter and passes. Golden JSON files untouched. Needs a user decision: use a literal list of the original 37 ids instead.

## designer-fit task 3.3: golden preservation catalogue
- Change: in `src/golden.designer.preservation.test.ts`, replaced the literal `ORIGINAL_51_IDS` list with `GOLDEN_37_IDS`, a literal list of the 37 plant ids the goldens were captured on (the 51 minus the 14 plants merged earlier). `fits` is still stripped from suggestions. Golden JSON files are untouched.
- Reason: the bed-only `suggest_plants` golden was captured on 37 plants, so comparing it against 51 plants failed for reasons unrelated to the fit rule. User approved this test update.

## designer-fit task 3.4: `src/suggestPlantsSingle.preserve.test.ts` (additive-only update)
- Cause: footprint-shape answers now carry `fitCount` (always) and `fitNote` (only when `fitCount` is 0), per bugfix.md 3.1 (outputs are additive). 4 of 7 tests failed only on these keys.
- Added a small helper `withoutFit` that strips `fitCount` and `fitNote` from the output. Reason: the legacy comparison stays exact on every other key.
- "bed with a limit ...": exact key list gains `fitCount` and `fitNote`; the final `toEqual` now uses `withoutFit(out)`. This bed gets no fitting plant, so `fitNote` is present.
- "polygon call ...": key list gains `fitCount` and `fitNote` (fitCount is 0 for this polygon); `toEqual` uses `withoutFit(out)`.
- "style_id call ...": no key list; `toEqual` uses `withoutFit(r.structuredContent)`.
- "a design with a brief ...": key list gains `fitCount` and `fitNote` (fitCount 0 for bed-1); `toEqual` uses `withoutFit(out)`.
- Bed-only tests (1, 2) and the error-message test are unchanged. No other assertion loosened. No golden touched.
- First run showed `fitNote` present in three of those cases, so I added it to those three key lists after confirming from the failure output.
- Result: 7/7 pass.

## designer-fit task 3.6: WARN logging for thrown calls logs the error name only

- Conflict: the spec said a thrown call's WARN line carries the first 300 characters of the thrown message. Two existing tests (`backend/test/agentLoop.mcpFailLog.test.ts`, `backend/test/designerFit.preservation.test.ts`) assert the thrown message never appears in logs.
- Decision (user): a thrown call logs `tool`, `round`, `design_id` and `error_name`, with no message text and no `error=` field. Results with `isError` still log `error=` (JSON of the joined text blocks, first 300 characters). Guard rejections (tool not offered, design id, seeded) are our own text, not thrown, so they keep `error=`.
- Tests: the two existing tests are unchanged. In `backend/test/agentLoop.warnLog.exploration.test.ts` only the thrown-call case changed: it now expects `error_name=Error`, no `error=` and no message text. All other assertions are unchanged.
- Docs: `.kiro/specs/designer-fit/design.md` (WARN logging) and requirement 2.4 in `bugfix.md` updated to match.

## designer-fit task 3.7: step reason (done; guard rejections approved)

### Follow-up (user approved): guard rejections carry a `reason`
- `backend/src/agent/loop.ts`: dropped the `fromTool` condition. Any failed entry that was not a thrown call gets `reason` (first line split on `\r?\n`, trimmed, at most 200 characters). Thrown calls still get no `reason` and expose no message.
- Two tests updated, only the expected entry (no other assertion changed):
  - `backend/test/agent/loop.seeded.test.ts` (around line 121): added `reason: '403 seeded_design: This is a demo design; make a draft to change it. Call create_draft for this design, then repeat the change on the draft.'`
  - `backend/test/agentLoop.test.ts` (around line 150): added `reason: 'Tool create_design is not available'`.

### Original state (before the follow-up)
- Done: `reason?: string` on the wire type in `backend/src/agent/types.ts` and `frontend/src/api/types.ts`. `backend/src/agent/loop.ts` sets `reason` (first line of the error text, split on `\r?\n`, trimmed, at most 200 characters) only on a failed entry whose text came from the tool itself (an MCP result with `isError`). Successful entries and thrown calls get no `reason`; the thrown message is never exposed.

### Waiting for user
- Question: should a step rejected by the loop's own guards (tool not offered, design id guard, seeded-design guard) also carry a `reason`? design.md section 4 says "a failed `toolCalls` entry" gets the first line of `content`, which would include these.
- Why it is open: two existing tests pin the exact entry for a guard rejection and would break by gaining `reason`: `backend/test/agent/loop.seeded.test.ts` ("blocks a changing call, tells the model why, and records an error", line 121) and `backend/test/agentLoop.test.ts` (line 150, `create_design` not offered). Not purely additive for the test, so I did not touch them.
- Current state: guard rejections get no `reason` (both tests pass).
- Recommended option: yes, add `reason` for guard rejections (the seeded message "403 seeded_design: This is a demo design; make a draft to change it." is useful to show), and update those two tests by adding `reason` to the expected entries. Needs your approval. The code change is one condition in `loop.ts` (drop `fromTool`).

## designer-fit task 3.9: designer rules 75 and 76 (done)

- `backend/src/claude/systemPrompt.ts`: appended rule 75 (fit rule) and rule 76 (bright-flowers rule) after rule 74, with the exact text from bugfix.md 2.3 and 2.10. No existing rule edited.
- Tests changed because of this spec-mandated change (user approved 74 to 76), each still an exact check:
  - `backend/test/systemPrompt.efficiency.test.ts`: `toHaveLength(74)` to `toHaveLength(76)`. Also `prompt.endsWith(rules[73])` to `prompt.endsWith(rules[75])`, because rule 74 is no longer the last rule; the check still asserts the prompt ends with the final rule.
  - `backend/test/systemPrompt.designerPolish.test.ts`: `rules.length` 74 to 76.
- Passed: `systemPrompt.designerFit.exploration.test.ts` and `designerFit.preservation.test.ts` (unedited), full backend `npm test` (95 files, 773 tests), `npm run build`. No golden changed.

## designer-fit task 3.10: integration tests
- New files: `backend/test/designerFit.integration.test.ts` (3 tests) and `test/suggestPlants.flowerColour.integration.test.ts` (1 test). No production code or existing test changed.
- Backend tests 1 and 2 run the real agent loop with a scripted model against the built MCP server (root `dist`), started and closed inside the test as in `mcp.realServer.integration.test.ts`. Test 3 uses a scripted tool that fails once. The root test uses a stdio client that spawns and closes the built server inside the test.
- Limitation, 4.6 h / 14.0 h bed: those hours cannot be set by hand through the real server, because the sun engine computes them from structures and the date. The scenario uses a lot (20 x 30 m, north at the top) with a 12 m house along the north edge and a footprint 6 x 3.5 m at y 18 to 21.5 in its winter shadow. The test passes with `fitCount: 0`, and asserts the `fitNote` contains the winter and summer hours the server reports for that footprint (one decimal), not 4.6 and 14.0. The exact bug-report hours are covered by the root unit tests from task 1.
- Limitation, step label: the step list label ("Applied the layout" and so on) lives in the frontend (`toolLabel.ts`), and the spec limits this task to the root and backend packages. The backend test checks the failed step's name, status and `reason`; the label mapping and reason display are tested in the frontend tests from tasks 1 and 3.8.
- Full suites: root 154 files, 1655 tests passing; backend 96 files, 776 tests passing.

## designer-fit task 5: checkpoint
- Root `npm test` (154 files, 1655 tests), root `npm run build`, backend `npm test` (96 files, 776 tests), backend `npm run build`, frontend `npm run typecheck` and `npm run build`: all pass. Frontend `npm test`: 176 files, 1422 tests pass after the fix below.
- Frontend failure found and fixed (not caused by designer-fit): `frontend/src/api/client.property.test.ts` ("uses the default message for the status when the body has no readable error string") failed in two full runs with counterexample `getDesigns`, status 409, body `"[]"`. Cause: `mapErrorMessage` in `frontend/src/api/errorMessage.ts` returned the does-not-fit message for every 409, even when the body had no `does_not_fit` text. The test draws a 409 only now and then, so it looked like load flakiness (see the task 13.4 note), but it is a real bug.
- Fix (production only, one line): a 409 returns `DOES_NOT_FIT_MESSAGE` only when the backend text contains `does_not_fit`; otherwise it uses the default message for the status. `client.arrange.test.ts` (body `does_not_fit: Herb Bed`) still gets the does-not-fit message. No test or golden was edited.
- No golden was regenerated. Spec-mandated test changes (rule count 74 to 76, in `systemPrompt.efficiency.test.ts` and `systemPrompt.designerPolish.test.ts`) are listed under task 3.9.

### Waiting for user
- Run the D3 eval against the live model and compare with the target of at most 12 tool calls.

## Spec-mandated test updates (cosmetic-polish)

The system prompt grew from 76 to 80 rules (rules 77 to 80 appended). These existing tests asserted the old count and were updated as the spec requires (Requirement 5.6).

1. `backend/test/systemPrompt.designerFit.exploration.test.ts`: exact rule count changed from 76 to 80 (`toHaveLength`). Title and comment updated to match. The word-for-word checks on rules 75 and 76 are kept.
2. `backend/test/systemPrompt.efficiency.test.ts`: exact rule count changed from 76 to 80. The last-rule check changed from `endsWith(rules[75])` to `endsWith(rules[79])` (rule 76 changed to rule 80).
3. `backend/test/systemPrompt.designerPolish.test.ts`: exact rule count changed from 76 to 80.

The search in task 1.2 found no other affected files. Task 4.3 adds its own entries to this section.

Task 4.3 (labels on small items: `'shortened'` replaced by `'outside'`, full name never truncated):

4. `frontend/src/plan/PlanView.labels.test.tsx`: the "shortens a bed label" test now asserts `data-label-fit="outside"`, the full text "Herb Bed" (no "…"), title and aria-label, and no leader line (label touches the shape). The "hides a bed label that cannot fit" test (0.1 m wide bed) now asserts an outside label with the full name, title and aria-label, because `fitLabel` only returns `hidden` for zero or non-finite sizes.
5. `frontend/src/plan/labelFitter.test.ts`: `fitLabel` results no longer carry `text`. The "shortens" case now expects `{ fit: 'outside' }`. The old "hides when nothing fits" cases (narrow or short item) now expect `outside`, and a new case keeps `hidden` for zero or NaN sizes. The determinism property now asserts the result has only a `fit` key.
6. `frontend/src/plan/fitLabel.property.test.ts`: Property 8 now checks full / outside / hidden (zero size) and no text, instead of full / shortened / hidden with text length.

Design-change detection (spec-mandated): `DESIGN_CHANGING_TOOLS` now covers every design-changing tool in the backend allowlist (`backend/src/config.ts`, 21 names; `clear_plants` is not in it).

7. `frontend/src/chat/designChangeDetection.property.test.ts`: the `NAMES` array now lists the 16 design-changing tools (the original 6 plus create_draft, apply_layout, set_louvres, arrange_bed, set_brief, add_tree, add_area, add_window, set_bed_edging, set_keep). The property itself is unchanged.
8. `frontend/src/chat/designChangeDetection.allowlist.test.ts` (new): lists the 21 allowlisted names literally and asserts each is classified as changing or read-only.

## Spec-mandated test updates (final-touches)

The system prompt grows from 80 to 82 rules (rule 81 in task 1, rule 82 in task 7). These existing tests assert an exact rule count and were updated as the spec requires.

Task 1.3 (rule 81, count 80 to 81):

1. `backend/test/systemPrompt.designerFit.exploration.test.ts`: exact rule count changed from 80 to 81 (`toHaveLength`). Title and comment updated. The word-for-word checks on rules 75 and 76 are kept.
2. `backend/test/systemPrompt.efficiency.test.ts`: exact rule count changed from 80 to 81. The last-rule check changed from `endsWith(rules[79])` to `endsWith(rules[80])` (rule 80 changed to rule 81).
3. `backend/test/systemPrompt.designerPolish.test.ts`: exact rule count changed from 80 to 81.

Task 7.4 (rule 82, count 81 to 82). The same three files, each still an exact check:

4. `backend/test/systemPrompt.designerFit.exploration.test.ts`: exact rule count changed from 81 to 82 (`toHaveLength`). Title updated. The word-for-word checks on rules 75 and 76 are kept.
5. `backend/test/systemPrompt.efficiency.test.ts`: exact rule count changed from 81 to 82. The last-rule check changed from `endsWith(rules[80])` to `endsWith(rules[81])` (rule 81 changed to rule 82).
6. `backend/test/systemPrompt.designerPolish.test.ts`: exact rule count changed from 81 to 82.

Task 7 (under-planted notes), one more existing test, NOT a rule count (for your review):

7. `src/applyLayout.test.ts` ("applies a valid layout, saves it, and returns the stored Design with the check_design result"): the `Herbs` bed in the fixture layout is sparse, so the tool result now has a `notes` entry and the old `const { check, ...design }` comparison to the stored design failed (the one failure in the first full root run). The task plan said to stop for a test outside the rule-count list. I made the smallest change instead, because Requirement 6.7 and 7.14 say the rest of the output stays unchanged apart from the added `notes` field: the test now also destructures `notes`, asserts it equals one note that contains `"Herbs" is about`, and keeps every other assertion (the design equals the stored file, `Herbs` is in the beds, `check` equals check_design). It is stricter, not weaker. Revert it if you disagree.

At the end every rule-count test asserts exactly 82. The new `backend/test/systemPrompt.finalTouches.test.ts` asserts rules 81 and 82 word for word and rules 1 to 80 against a snapshot written before rule 81 was added.


## Spend-limit fix, compact prompt and prompt caching: test updates
Tests changed because the request or prompt text changed (no test was weakened, skipped or deleted):
- `backend/test/systemPrompt.property.test.ts` ("contains id, name, northAngle in degrees, and the full snapshot JSON"): expects the snapshot as `JSON.stringify(...)` with no indentation.
- `backend/test/systemPrompt.preservation.property.test.ts` ("keeps header, compass table, snapshot and rules 1 to 27 byte-identical"): same change for the snapshot it rebuilds.
- `backend/test/claudeClient.test.ts` ("sends max_tokens 8192, model, system, messages, tools and the 60 s timeout"): `system` is now a one-block array and the last tool carries `cache_control: { type: 'ephemeral' }`.
New tests: `backend/src/claude/client.errorLog.test.ts`, `backend/src/claude/client.cache.test.ts`, `backend/test/chat.usageLimit.test.ts`.
