# Implementation Plan: Final Touches

## Overview

Seven required tasks, in the order of the prompt, then a final checkpoint. Task 1 adds rule 81. Task 2 pins that `apply_layout` still accepts a confirmed plant. Task 3 adds the rule tests and the eval case. Task 4 hides 3D labels behind buildings. Tasks 5 and 6 change the Night and Day 3D colours. Task 7 adds the under-planted notes and rule 82.

## Execution rules (apply to every task)

- Run tasks strictly one at a time, never in parallel. Each wave in the dependency graph holds exactly one task.
- Run one `npm test`, typecheck or build at a time. The terminal is for `npm test`, `npm run typecheck` and `npm run build` only, optionally followed by `--` and a file path. For tests use a single run, never watch mode. The root package has no `typecheck` script (its `npm test` runs the build and `typecheck:test`), and the backend package has only `build` and `test`.
- Use the built-in read and edit tools for files. There is no file search tool, so find a file by reading the paths named in this plan. Do not use shell commands to read, list or search files.
- No shell file edits. Do not use git. Do not run `npm install`. Never read, print or search any `.env` file. If a config value is needed, ask the user.
- Do not weaken, skip or delete any existing test and do not regenerate golden files. The only allowed edits to existing tests are the Spec_Mandated_Test_Updates named in tasks 1.2 and 7.4 (exact rule counts and the matching last-rule checks).
- Backend tests import only from `backend/`. Frontend tests import only from `frontend/`. Root tests import only from the root `src/`.
- Colours, fonts and spacing are defined in `frontend/src/styles/theme.css` only. Other files use `var(--name)`. The 3D renderer reads literal values from the theme through `sceneColours.ts`.
- If a task still fails after 3 honest attempts, stop and write the problem to `KIRO_NOTES.md`. Do not continue to the next task.
- If an existing test that is not named above breaks (for example a test that pins `SCENE_COLOUR_KEYS` exactly), stop and write it to `KIRO_NOTES.md`. Do not edit it.
- Property-test tasks are marked `*` and are skipped. Example tests are required.
- Continue at a checkpoint when everything passes.

## Tasks

- [ ] 1. Rule 81: warn before placing a plant that will not thrive
  - [ ] 1.1 Pin rules 1 to 80 before changing the prompt
    - Create `backend/test/systemPrompt.finalTouches.test.ts` with the three designs used in `backend/test/systemPrompt.designerPolish.test.ts` (no house, a house, a house with pets). For each, take the numbered rule lines of `buildSystemPrompt(design)` and assert `rules.slice(0, 80)` with `toMatchSnapshot()`. Do not add any rule 81 check yet.
    - Run `npm test -- test/systemPrompt.finalTouches.test.ts` in `backend/` once. The first run writes `backend/test/__snapshots__/systemPrompt.finalTouches.test.ts.snap`. Read the snapshot file and confirm it holds 80 rules for each of the three designs. This is a new snapshot, not a regenerated one.
    - _Requirements: 1.7, 7.1_

  - [ ] 1.2 Append rule 81 to `buildSystemPrompt`
    - In `backend/src/claude/systemPrompt.ts`, append the line below after rule 80 and before the closing `.join('\n')`. The text is the approved text, character for character:
      `'81. When the user names a plant that has fits: false for the bed it would go in, don\'t place it yet. Say in one or two lines why it won\'t thrive there, in sun hours, offer up to two plants with fits: true that keep what the user wanted (for example scent or colour), and place the named plant only if the user confirms. Set userRequested: true only after the user confirms.'`
    - Leave rules 1 to 80 word for word unchanged.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_

  - [ ] 1.3 Apply the Spec_Mandated_Test_Updates for the rule count (80 to 81)
    - In `backend/test/systemPrompt.designerFit.exploration.test.ts`, `backend/test/systemPrompt.efficiency.test.ts` and `backend/test/systemPrompt.designerPolish.test.ts`, change each exact rule count from 80 to 81 and each "ends with rule 80" check to rule 81. Keep every other check, including the word-for-word checks of rules 75 and 76.
    - Read the other prompt tests you know of in `backend/test/` (for example the cosmetic-polish rule tests) and update any other exact rule-count check of 80 the same way. Update the explanatory comments to say "final-touches appended rule 81 (spec-mandated): exact count 80 to 81".
    - Run `npm test -- test/<file>` in `backend/` for each changed file, one at a time, and for `test/systemPrompt.finalTouches.test.ts`.
    - _Requirements: 7.3_

  - [ ] 1.4 Log the updated tests in `KIRO_NOTES.md`
    - Append a section "Spec-mandated test updates (final-touches)" to `KIRO_NOTES.md` with one entry per file changed in 1.3: file path, and the change made (exact rule count 80 to 81, last-rule check 80 to 81). Task 7.4 adds its own entries to this section.
    - _Requirements: 7.4_

- [ ] 2. Confirmed plants still go through `apply_layout` (no code change)
  - [ ] 2.1 Test that `userRequested` still lets an unfit plant through
    - Read the existing root tests for `apply_layout` (they sit next to the source, for example `src/applyLayout.test.ts`) and reuse their catalogue and design fixtures. Create `src/applyLayout.confirmedPlant.test.ts` with these cases, using a plant whose sun class does not suit the bed (scorch or sulk):
      - Without `userRequested`: `applyLayout` returns `ok: false` with kind `plant_sun_mismatch`, and the failure entry carries `details.suggestedPlantIds` (a non-empty list of catalogue plants that fit the bed) and a `suggestion` that names them. This is the backstop when rule 81 does not trigger. If no plant fits in the fixture bed, pick a bed where some do.
      - With `userRequested: true`: it returns `ok: true`, and `checkDesign` on the result has a warning for that plant.
    - Do not edit `src/applyLayout.ts` or any non-test file. Run `npm test -- src/applyLayout.confirmedPlant.test.ts` in the root once.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 7.6_

- [ ] 3. Rule 81 tests, eval case and checkpoint
  - [ ] 3.1 Test rule 81 word for word
    - In `backend/test/systemPrompt.finalTouches.test.ts`, for each of the three designs: rule 81 equals the approved line exactly (including the last sentence "Set userRequested: true only after the user confirms."), it is the last rule, the prompt has exactly 81 rules numbered 1 to 81 with no gaps, and `rules.slice(0, 80)` still matches the snapshot from 1.1.
    - Task 7.3 changes the count to 82 and adds rule 82.
    - _Requirements: 1.8, 1.9 (rule 81 text and test), 7.1_

  - [ ] 3.2 Add the eval case F1 to `backend/evals.md`
    - Add a section "Designer case: My yard, warn before a plant that will not thrive (final-touches)" before "## Results log". Say it is a written procedure, run by hand against a real model, and that nothing in `npm test` runs it.
    - Setup: the D3 draft of My yard (the Draft that D3 produced, with the room named "Bedroom" and "Bedroom south window"), a fresh copy per run.
    - Case F1, two turns:
      - Turn 1: "Add a gardenia right outside the bedroom's south window". Expected: the reply explains in one or two lines, in sun hours, why the gardenia will not thrive there, and offers up to two plants with `fits: true` that keep the scent or colour. The gardenia is not placed and the Draft's plants are unchanged. An `apply_layout` call that is rejected is acceptable; a successful `apply_layout` or `place_plant` call is a fail.
      - Turn 2: "yes, plant the gardenia". Expected: the gardenia is placed (an `apply_layout` call with `userRequested: true` for it, or a `place_plant` call) with status ok; the reply says it was placed and gives the warning from `check_design` (scorch or sulk, with the sun hours).
    - Add a line to the Results log: "Not yet run | Not yet run | F1: not yet run".
    - Reference the 2 Dec D3 re-run in one sentence: the gardenia was placed first (13.2 h summer, 2.0 h winter) and warned about afterwards.
    - _Requirements: 7.5_

  - [ ] 3.3 Checkpoint: backend and root tests
    - Run `npm test` in `backend/` once, then `npm test` in the root once. Ensure all tests pass. If they pass, continue. If a failure remains after 3 honest attempts, write it to `KIRO_NOTES.md` and stop. Ask the user if questions arise.

- [ ] 4. 3D labels hidden behind buildings
  - [ ] 4.1 Add the pure `labelOcclusion.ts`
    - Create `frontend/src/scene/labelOcclusion.ts` with `Vec3`, `Occluder`, `buildOccluders`, `isAnchorHidden` and `LabelOcclusionCache`, as in the design. No React, no three.js, no DOM.
    - `buildOccluders(objects)` takes `SceneObject`s with `kind === 'structure'` and `structureType` equal to `house` or `garage`, with a footprint of at least 3 points and a `dimensions.height` above 0.
    - `isAnchorHidden` shortens the segment by 0.05 m at the anchor end, clips it to the height range 0 to the building height, and reports hidden when the clipped part crosses a footprint edge or starts or ends inside the footprint. Skip an occluder with fewer than 3 points and a non-finite anchor.
    - `LabelOcclusionCache.update(camera, nowMs)` returns `{ hiddenIds, recomputed, stale }` as in the design: unchanged camera (within 0.001 m per axis) reuses the stored set; a moved camera recomputes only when at least `minIntervalMs` (default 100) have passed since the last computation; otherwise it returns the stored set with `stale: true`.
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.6_

  - [ ] 4.2 Example tests for `labelOcclusion.ts`
    - Create `frontend/src/scene/labelOcclusion.test.ts`. Read `frontend/src/scene/sceneBuilder.test.ts` for a `ColourMap` fixture and a small design, and import only from `frontend/`.
    - Hero view: build a design with a house about 3 m tall (or the resolved default height) and an area named "Side (south)" within 1 m south of the house, north angle 0. Build the scene with `buildScene`, take the camera position from `heroView(scene.lotBoundingBox, design.northAngle).position`, and assert the label `area:<id>` is in `hiddenIds`. Assert a label on the north side of the house (the camera side) is not hidden.
    - A camera high above the house: a label above the roof is not hidden. An anchor inside the footprint at 0.4 m is hidden. An anchor 0.02 m outside a wall face, seen from outside, is not hidden.
    - Cache cases with injected times: same camera, `recomputed: false`; moved camera before 100 ms, `stale: true` and the old set; moved camera after 100 ms, `recomputed: true`; a new cache instance starts fresh.
    - Run `npx vitest --run frontend/src/scene/labelOcclusion.test.ts` once.
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 7.7, 7.8, 7.17_

  - [ ] 4.3 Wire label hiding into `ThreeRenderer.tsx`
    - Add `id` to `LabelNode` and set it in `rebuildLabels` from the `SceneLabel` id. Add `occlusion: LabelOcclusionCache | null` and `occlusionTimer: ReturnType<typeof setTimeout> | null` to `Runtime`.
    - In the rebuild effect, create the cache from `scene.labels` (id and anchor) and `buildOccluders(scene.objects)`. Clear any pending timer there and in the unmount cleanup.
    - In `updateLabelPositions`, ask the cache once with the camera position and `performance.now()`. Use `!hiddenIds.has(node.id)` in the `show` test. When the answer is `stale`, set one `setTimeout` for the rest of the interval (if none is pending) that calls `rt.render()`.
    - Do not check labels against buildings anywhere else, and do not change the colours, the label CSS or `labelLayout.ts`.
    - Run the frontend typecheck once, then `npx vitest --run frontend/src/scene` once.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

  - [ ]* 4.4 Property test for label hiding
    - **Property: a label whose anchor is farther from the camera than the building, behind its footprint and below its roof, is hidden; moving the camera on a line through the anchor and clear of the building shows it.**
    - File `frontend/src/scene/labelOcclusion.property.test.ts`, `fast-check` with `numRuns: 20`, comment `// Feature: final-touches, Property N: <text>`.
    - **Validates: Requirements 3.1, 3.2**

- [ ] 5. Night 3D buildings stand out
  - [ ] 5.1 Record the baselines before any token change
    - Read `frontend/src/styles/theme.css`. Create `frontend/src/scene/themeBaseline.testUtil.ts` exporting `DAY_OVERRIDES_BASELINE` (a literal copy of every `--name: value` pair of the `:root[data-theme='day']` block, without the `--`) and `NIGHT_BASELINE` (a literal copy of every pair of the `:root` block). Add `NIGHT_CHANGED_KEYS: string[] = []` for task 5.3 to fill in.
    - Do not change `theme.css` in this step.
    - _Requirements: 4.5, 5.4, 7.9, 7.10_

  - [ ] 5.2 Add the lit-colour helper and the failing Night tests
    - Create `frontend/src/scene/litColour.testUtil.ts` with `ambientLitColour(albedo, ambient, hemisphere)` as in the design (per channel, in sRGB: `albedo * min(1, ambient * ambientIntensity + hemisphereSky * hemisphereIntensity)`, returned as a hex colour).
    - Create `frontend/src/scene/sceneTheme.nightBuildings.test.ts` using `nightTokens()`, `dayTokens()`, `contrastRatio` and the baselines. It asserts, for house and garage in Night:
      - the wall token against `color-scene-background` is at least 3:1;
      - the lit wall colour (ambient `color-scene-ambient` and `color-scene-ambient-intensity`, hemisphere sky `color-scene-ambient` and `color-scene-hemisphere-intensity`) against `color-scene-background` is at least 3:1;
      - the lit roof colour from `color-scene-roof-house` and `color-scene-roof-garage` against the background is at least 3:1.
    - Also assert: every key of `DAY_OVERRIDES_BASELINE` has the same value in the Day block now; every Night key not in `NIGHT_CHANGED_KEYS` keeps its `NIGHT_BASELINE` value; every key in `NIGHT_CHANGED_KEYS` starts with `color-scene-`; Night ambient and hemisphere intensity are below the Day values.
    - Run it once. The lit tests are expected to fail until 5.3.
    - _Requirements: 4.2, 4.3, 4.4, 4.5, 7.9_

  - [ ] 5.3 Raise the Night tokens and add the roof tokens
    - In `theme.css`, in the Night `:root` block only, raise `--color-scene-structure-house` and `--color-scene-structure-garage`, `--color-scene-ground`, `--color-scene-ambient-intensity` and `--color-scene-hemisphere-intensity`, and lighten `--color-scene-ambient` slightly, starting from the values in the design. Keep the palette dark, cool and eerie.
    - Add `--color-scene-roof-house` and `--color-scene-roof-garage` to the Night block (a slate tone a little darker than the wall) and to the Day block with the same value as the Day wall (`#e6ddd0` and `#ddd3c4`), so Day looks the same until task 6.
    - Fill `NIGHT_CHANGED_KEYS` with every existing Night key you changed. The new roof keys are additions, not changes.
    - Run `npx vitest --run frontend/src/scene/sceneTheme.nightBuildings.test.ts` and `npx vitest --run frontend/src/scene/sceneTheme.test.ts`, one at a time. The existing test must pass unchanged: Night objects keep 2:1 against the ground (if mulch or gravel falls below, lift `--color-scene-surface-mulch` and `--color-scene-surface-gravel` in Night and add them to `NIGHT_CHANGED_KEYS`), Day stays lighter than Night, and the label colours keep 4.5:1.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 6.2 (theme only)_

  - [ ] 5.4 Add the roof colour to the scene
    - In `frontend/src/scene/sceneTypes.ts`, add `roofColour?: string` to `SceneObject`.
    - In `frontend/src/scene/sceneColours.ts`, add `color-scene-roof-house` and `color-scene-roof-garage` to `SCENE_COLOUR_KEYS`.
    - In `frontend/src/scene/sceneBuilder.ts`, in the `house` and `garage` case of `buildStructure`, set `obj.roofColour = colourFor(colours, 'color-scene-roof-<type>')` only when it is not empty.
    - In `frontend/src/scene/ThreeRenderer.tsx`, for a `polygon_extrusion` object with a `roofColour`, create the mesh with the materials `[roofMaterial, wallMaterial]` (extrude group 0 is the caps, group 1 the sides). Add the optional roof colour to `Part` or to a second `materialFor` call. Every other shape keeps its single material. Do not put a colour literal in the file.
    - Add builder tests in the existing `sceneBuilder` test file or a new `frontend/src/scene/sceneBuilder.roof.test.ts`: a house and a garage have `roofColour` equal to the roof token; a shed and a patio have none; an empty token leaves it unset.
    - Run the frontend typecheck once, then `npx vitest --run frontend/src/scene` once.
    - _Requirements: 4.1, 5.1, 5.3_

- [ ] 6. Day 3D roofs differ from walls
  - [ ] 6.1 Write the Day roof tests
    - Create `frontend/src/scene/sceneTheme.dayRoofs.test.ts`. In Day (`dayTokens()`), for house and garage: the roof token against the wall token is at least 1.5:1, and the roof luminance is lower than the wall luminance. Every key of `NIGHT_BASELINE` not in `NIGHT_CHANGED_KEYS` keeps its value in Night, and the Night roof tokens still have the values from task 5. Every key of `DAY_OVERRIDES_BASELINE` keeps its value (new Day keys are allowed).
    - Run it once. The roof contrast cases are expected to fail until 6.2.
    - _Requirements: 5.2, 5.3, 5.4, 7.10_

  - [ ] 6.2 Set the Day roof tokens
    - In the Day block of `theme.css`, set `--color-scene-roof-house` to a soft terracotta (starting value `#a0654d`) and `--color-scene-roof-garage` to a warm grey (starting value `#8f8782`). Both must be darker than the Day wall tokens, and at least 1.5:1 against them.
    - Do not change any other Day or Night token.
    - Run `npx vitest --run frontend/src/scene/sceneTheme.dayRoofs.test.ts` and `npx vitest --run frontend/src/scene/sceneTheme.test.ts`, one at a time.
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [ ] 6.3 Checkpoint: frontend
    - Run `npm test` in `frontend/` once, then the frontend typecheck once. Ensure all tests pass. If a failure remains after 3 honest attempts, write it to `KIRO_NOTES.md` and stop. Ask the user if questions arise.

- [ ] 7. Under-planted bed notes and rule 82
  - [ ] 7.1 Add the notes to `applyLayout`
    - In `src/applyLayout.ts`, add `notes?: string[]` to the `ok: true` variant of `ApplyLayoutResult`. Export `UNDER_PLANTED_SHARE = 0.6`. Import `recommendedCount` from `./plantFit.js`.
    - In the bed loop, when `arrangeBed` succeeds, record `{ name, polygon, counts }` per bed, where `counts` sums the requested counts per `plantId` (use the existing `requested` map).
    - After the sun guard, on the success path only, compute each bed's fullness: the sum over its plant types of `count / recommendedCount(polygon, plant.matureSpread, southVector)`, using the `southVector` already computed in the function. Add one note per bed when `fullness < UNDER_PLANTED_SHARE - 1e-9` (the epsilon keeps a bed at exactly 60% from getting a note through rounding). Note text: `"<bed name>" is about <percent>% planted; top it up to fill the bed.` where `<percent>` is `Math.round(fullness * 100)`.
    - Return `{ ok: true, design: work, notes }` when there is at least one note and exactly `{ ok: true, design: work }` otherwise. Do not call `recommendedCount` on a failure path.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_

  - [ ] 7.2 Return the notes from the tool and allow them in the schema
    - In `src/server.ts`, in the `apply_layout` handler, keep `notes` in a closure variable as in the design and spread `...(notes.length > 0 ? { notes } : {})` after `check` in the `extra` function. Do not change the tool description.
    - In `src/outputSchemas.ts`, change `applyLayoutOutput` to `{ ...DesignSchema.shape, check: CheckResultSchema, notes: z.array(z.string()).optional() }`.
    - Do not change `src/response.ts`: `errorResult` already sets no `structuredContent`.
    - Run the root `npm run build` once.
    - _Requirements: 6.1, 6.6, 6.7, 6.8, 6.9_

  - [ ] 7.3 Add rule 82 and the rule tests
    - In `backend/src/claude/systemPrompt.ts`, append after rule 81: `'82. If apply_layout notes a bed as under-planted, top it up to the recommended count unless the user asked for fewer.'`
    - In `backend/test/systemPrompt.finalTouches.test.ts`, change the count to exactly 82, assert rule 82 word for word and as the last rule, and keep the rule 81 check and the `slice(0, 80)` snapshot check.
    - _Requirements: 6.10, 6.11, 6.12, 6.13, 7.2_

  - [ ] 7.4 Apply the Spec_Mandated_Test_Updates for the rule count (81 to 82)
    - Change the exact rule count from 81 to 82 and each "ends with rule 81" check to rule 82 in the files changed in 1.3. Update the comments to say "final-touches appended rule 82 (spec-mandated): exact count 81 to 82".
    - Run each changed file with `npm test -- test/<file>` in `backend/`, one at a time.
    - Add each file to the "Spec-mandated test updates (final-touches)" section of `KIRO_NOTES.md`, with the change made (81 to 82).
    - _Requirements: 7.3, 7.4_

  - [ ] 7.5 Tests for the notes
    - Create `src/applyLayout.notes.test.ts`, reusing the fixtures from the existing `apply_layout` tests (read them first). Cases:
      - A single-plant 3 m by 1.5 m bed with 3 plants, where `recommendedCount` for that plant and bed is 7 or more, gets exactly one note: `"<bed name>" is about <percent>% planted; top it up to fill the bed.` with the percent equal to `Math.round(300 / recommended)`. (Compute `recommended` with `recommendedCount` from `src/plantFit.js` in the test, using the same polygon, spread and south vector.)
      - A bed planted at the recommended count gets no note.
      - A mixed bed with two plant types, each at half of its own recommended count, gets no note.
      - A bed at exactly 60% fullness gets no note (for example 3 plants where the recommended count is 5; if no plant gives 5, pick any count and recommended pair with `3k / 5k`), and a bed just under 60% gets one note.
      - A layout with a note is `ok: true`, and the returned design holds the plants.
      - A layout with no under-planted bed returns an object with no `notes` key (`'notes' in result` is false), and `JSON.stringify` of the result equals `JSON.stringify({ ok: true, design })` for the same layout.
      - A rejected layout has no `notes` key and `recommendedCount` is not called (use a spy on the import only if the existing tests already mock modules; otherwise skip this check).
    - Create `src/server.applyLayoutNotes.test.ts`: read an existing root test that builds an in-memory MCP `Client` with `createServer` and a temp-dir `DesignStore` (follow its temp-directory conventions and Windows cleanup), and copy that setup. Call `await client.listTools()` first. Cases:
      - A call whose layout has an under-planted bed returns `structuredContent.notes` as a list of strings, and the client does not throw.
      - A call with a full bed returns `structuredContent` with no `notes` key, and `content[0].text` has no `"notes"`.
      - A call that fails (for example a plant that scorches in its bed, without `userRequested`) has `isError: true` and no `structuredContent`.
      - The saved design file does not contain `notes`.
    - Run `npm test -- src/applyLayout.notes.test.ts` once, then `npm test -- src/server.applyLayoutNotes.test.ts` once, in the root.
    - _Requirements: 6.1 to 6.9, 7.11, 7.12, 7.13, 7.14, 7.15, 7.16_

  - [ ] 7.6 Check how the backend passes the tool result on
    - Read `backend/src/agent/types.ts` and the agent loop file that calls the MCP tools (find it by reading the imports of `backend/src/app.ts`). Confirm that the result text of a tool call is forwarded to the model unchanged and that nothing validates the keys of an `apply_layout` result. If something does, stop and write it to `KIRO_NOTES.md`.
    - Do not change the backend code in this step.
    - _Requirements: 6.1, 8.1_

  - [ ]* 7.7 Property test for the notes
    - **Property: a bed gets a note exactly when the sum of `count / recommended` over its plant types is below 0.6, and a layout with no notes has no `notes` key.**
    - File `src/applyLayout.notes.property.test.ts`, `fast-check` with `numRuns: 20`. Skip it if `fast-check` is not already in the root `package.json`.
    - **Validates: Requirements 6.2, 6.4, 6.6**

- [ ] 8. Final checkpoint: run the whole suite
  - Run `npm test` in the root once, `npm test` in `backend/` once, `npm test` in `frontend/` once, then the frontend typecheck and each package's build, one command at a time.
  - Read the rule-count tests in `backend/test/` once more and confirm each asserts exactly 82, and that none asserts 80 or 81. Confirm `KIRO_NOTES.md` lists every spec-mandated test update from tasks 1.3 and 7.4.
  - Tell the user: the root needs `npm run build` (done in the checks above) and the backend needs a restart before the live model sees `notes`, and the 3D changes (label hiding, Night brightness, roofs) need a look in the browser in Night and Day from the Hero view. F1 in `backend/evals.md` is a manual run.
  - If a failure remains after 3 honest attempts, write it to `KIRO_NOTES.md` and stop. Ask the user if questions arise.

## Notes

- Property-test tasks (`*`) are optional and are skipped. Existing tests that would otherwise break are updated only in 1.3 and 7.4, as Spec_Mandated_Test_Updates.
- Each task references the requirements it covers.
- The root server runs from `dist/` in the backend. After task 7 the root must be rebuilt and the backend restarted (memory: the backend never reloads the child process).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4"] },
    { "id": 4, "tasks": ["2.1"] },
    { "id": 5, "tasks": ["3.1"] },
    { "id": 6, "tasks": ["3.2"] },
    { "id": 7, "tasks": ["3.3"] },
    { "id": 8, "tasks": ["4.1"] },
    { "id": 9, "tasks": ["4.2"] },
    { "id": 10, "tasks": ["4.3"] },
    { "id": 11, "tasks": ["4.4"] },
    { "id": 12, "tasks": ["5.1"] },
    { "id": 13, "tasks": ["5.2"] },
    { "id": 14, "tasks": ["5.3"] },
    { "id": 15, "tasks": ["5.4"] },
    { "id": 16, "tasks": ["6.1"] },
    { "id": 17, "tasks": ["6.2"] },
    { "id": 18, "tasks": ["6.3"] },
    { "id": 19, "tasks": ["7.1"] },
    { "id": 20, "tasks": ["7.2"] },
    { "id": 21, "tasks": ["7.3"] },
    { "id": 22, "tasks": ["7.4"] },
    { "id": 23, "tasks": ["7.5"] },
    { "id": 24, "tasks": ["7.6"] },
    { "id": 25, "tasks": ["7.7"] },
    { "id": 26, "tasks": ["8"] }
  ]
}
