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

RESOLVED (task 20.2 follow-up): `backyard_west` now starts at y 29.4 (depth 2.6, x unchanged) in `src/fixtures/myYard.ts`, `docs/my-yard.design.json`, Req 8.7, the task 20.1 text (also updated to pool y 25.4 to 29.4, fence y 25.3 to 29.5, palms y = 31.5) and `src/fixtures/myYard.export.test.ts`. `backend/evals.md` already said 29.4. The mismatch entry above is closed.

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
