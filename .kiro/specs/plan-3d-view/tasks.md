# Implementation Plan: Plan 3D View

> **EXECUTE SEQUENTIALLY. ONE TASK AT A TIME, IN ORDER.**
> Run tasks strictly one after another, in the order they are listed. Do NOT run tasks, waves or sub-agents in parallel. Earlier parallel runs executed test suites at the same time and caused timeouts. Run only one `npm test`, `npm run typecheck` or `npm run build` at any moment, and wait for it to finish before starting anything else.

## Run rules

- Run tasks one at a time, never in parallel.
- Run one `npm test`, `npm run typecheck` or `npm run build` at a time. Wait for it to finish before starting another.
- The terminal is for `npm test`, `npm run typecheck` and `npm run build` only. A command may be followed by `--` and a file path (for example `npm test -- src/scene/sceneMapping.test.ts`) to run one file.
- Read and search with the built-in read and search tools only. Make every file edit with the built-in edit tools only. Do not use scripts to generate or change files.
- Do not run git. Leave all changes uncommitted.
- Never read `.env` files (`backend/.env` or any other).
- Do not start background processes or fetch from the web.
- Do not run `npm install`. The user has already installed `three` and `@types/three` in `frontend/`. Add no other dependency.
- At each checkpoint, if all tests and typecheck pass, continue to the next task without asking the user.
- Stop only if a test still fails after 3 honest fix attempts. Then write what failed, what was tried and the best guess at the cause into `KIRO_NOTES.md`.
- Never weaken, skip or delete a test to make it pass.
- Never regenerate goldens.
- Do not modify `requirements.md` or `design.md`.

## Sequencing note

Do not start task 1 until `landscape-elements` and `designer` are finished and all suites pass: `npm test` and `npm run typecheck` in the repository root, in `backend/` and in `frontend/`, plus `npm run build` in `backend/` and in `frontend/`. Run them one after another.

## Overview

The work is TypeScript throughout. The extra `check_design` fields are in the MCP server (`src/`). Everything else is in `frontend/src/scene/` plus small edits to `frontend/src/App.tsx`, `frontend/src/plan/PlanView.tsx`, `frontend/src/api/types.ts` and `frontend/src/styles/theme.css`. The order is: backend fields, pure mapping, scene types and builder, camera presets, summary and hover text, theme colours and the observer hook, the Three.js renderer, the scene view and lazy wrapper, lifting Season and the View_Toggle, then wiring.

Working rules for every task:
- Write each test first and see it fail for the right reason before writing the code it covers.
- Every property test uses fast-check with `numRuns: 20`, with no exceptions, and carries the tag comment `// Feature: plan-3d-view, Property N: <text>`.
- Test and source files sit next to each other, following the existing layout in `src/` and `frontend/src/`.
- The pure files (`sceneMapping.ts`, `surfaceLifts.ts`, `sceneTypes.ts`, `sceneBuilder.ts`, `cameraPresets.ts`, `sceneSummary.ts`) import neither `three` nor React.
- All colours come from `theme.css` tokens. No colour literal appears in `sceneBuilder.ts` or `ThreeRenderer.tsx`.
- The frontend never imports from outside `frontend/`.

## Notes on scope

- **Required tests (no asterisk):** Property 2, Property 3, Property 10, Property 14, Property 17, the two ThreeRenderer disposal tests (rebuild and unmount), and the two theme-hook tests (data-theme flip and observer disconnect on unmount).
- Property 17 quantifies over a fixed file list, so it runs once and uses no fast-check. Every other property test uses `numRuns: 20`.
- Requirements 16 and 17 (floating labels, moon-glow pulse) are stretch work. They are in the final, clearly marked optional section, task 15.

## Tasks

- [x] 1. Backend: extra `check_design` fields, schema and frontend type mirror
  - [x] 1.1 Write failing `check_design` tests
    - Add `src/checkDesign.sceneView.test.ts` with 2 or 3 concrete Designs. Check that `structureHeights` has one entry per structure equal to `resolveHeight`, `sceneSun.summer` and `sceneSun.winter` hold `altitudeDeg`, `pageAngleDeg` in [0, 360) and `sunUp`, `windowViews` has one entry per Window using the facing bearing table, and each `plants` entry carries `matureSpread` and `matureHeight`.
    - Check that `CheckResultSchema` accepts a result with and without the new fields.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.8, 10.9, 10.10, 10.11, 10.15, 10.16, 10.17_

  - [x] 1.2 Add the fields in `src/checkDesign.ts` and `src/outputSchemas.ts`
    - Add `structureHeights`, `sceneSun`, `windowViews` and per-plant `matureSpread` and `matureHeight` as optional additive fields. Use `sceneSunFor` (highest-altitude sample, `sunUp` is `altitudeDeg > 0`) and a local `FACING_BEARING` table. Add the matching `.optional()` entries to `CheckResultSchema` and keep the compile-time `exact` guard passing.
    - Do not change any existing field's name, type or meaning.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.8, 10.9, 10.10, 10.11, 10.15, 10.16, 10.17_

  - [x] 1.3 Write property test for backward compatibility
    - **Property 14: Backward-compatible `check_design` fields.** For all Designs, the six pre-existing `CheckResult` fields (`beds`, `warnings`, `unknownPlantIds`, `plants`'s `commonName`/`botanicalName`/`category`/`form`, `location`, `winterShadows`) equal those produced before this feature's additive fields were introduced, for the same Design, catalogue and year.
    - Compare against the existing golden-style fixtures in `src/golden.preservation.test.ts`. Do not regenerate any golden.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 14: Backward-compatible check_design fields`.
    - **Validates: Requirements 10.7, 10.8, 10.13**

  - [ ]* 1.4 Write property test for `structureHeights`
    - **Property 11: `structureHeights` is complete and correct.** For all Designs, `structureHeights` has exactly one entry per structure and each value equals `resolveHeight` of that structure.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 11: structureHeights is complete and correct`.
    - **Validates: Requirements 10.1, 10.9, 10.10**

  - [ ]* 1.5 Write property test for `sceneSun`
    - **Property 12: `sceneSun` matches the highest-altitude sample.** For all Designs, postcodes and years, each entry's `altitudeDeg` and `pageAngleDeg` equal the altitude and `compassToPage`-converted azimuth of the highest-altitude sample on that Season's `defaultAnalysisDates` date, and `sunUp` equals `altitudeDeg > 0`.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 12: sceneSun matches the highest-altitude sample`.
    - **Validates: Requirements 10.3, 10.4, 10.5, 10.6, 10.11**

  - [ ]* 1.6 Write property test for `windowViews`
    - **Property 13: `windowViews` is complete and correct.** For all Designs with zero or more windows, `windowViews` has exactly one entry per Window and each value equals `compassToPage` of that Window's `facing` bearing and the Design's `northAngle`, normalised to [0, 360).
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 13: windowViews is complete and correct`.
    - **Validates: Requirements 10.15, 10.16, 10.17**

  - [x] 1.7 Mirror the new fields in `frontend/src/api/types.ts`
    - Add optional `structureHeights`, `sceneSun`, `windowViews` and per-plant `matureSpread` and `matureHeight` to the frontend's own `CheckResult` copy, with a comment naming `src/checkDesign.ts` as the source. Do not import from outside `frontend/`. The backend route already forwards the JSON unchanged, so make no backend code change.
    - _Requirements: 10.13, 15.1, 15.3_

- [x] 2. Checkpoint - Backend done
  - Run `npm test` and `npm run typecheck` in the repository root, then `npm test` and `npm run typecheck` in `backend/`, then `npm run typecheck` in `frontend/`, one at a time. Ensure all tests pass, ask the user if questions arise.

- [x] 3. Pure Scene_Mapping and surface lifts
  - [x] 3.1 Implement `sceneMapping.ts` and `surfaceLifts.ts` with unit tests
    - In `frontend/src/scene/sceneMapping.ts` add `boundingBoxCentre`, `planToScene` (`x - centreX`, `-(y - centreY)`), `sceneToPlan`, `heightToSceneY` and `pageAngleToSceneDirection` (the one formula for a page angle as a scene direction).
    - In `surfaceLifts.ts` add the frozen `SURFACE_LIFTS` table (ground 0, lawn 0.01, poolWater 0.015, flatPatioOrPath 0.02).
    - Add `sceneMapping.test.ts` with hand-computed examples, including the house-at-the-top-of-the-page example.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 6.21, 15.2_

  - [ ]* 3.2 Write property test for the mapping round trip
    - **Property 1: Scene_Mapping round trip.** For all plan points and all lot-boundary bounding boxes, `sceneToPlan(planToScene(point, origin), origin)` equals the original point.
    - File: `sceneMapping.roundTrip.property.test.ts`. `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 1: Scene_Mapping round trip`.
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.5**

- [x] 4. Scene types and Scene_Builder
  - [x] 4.1 Add `sceneTypes.ts`
    - Define `SceneObjectKind`, `SceneShape`, `SceneObject`, `SceneSunDescription`, `SceneSpec`, `ColourMap` and `LotBoundingBox` as plain types with no functions, classes or Three.js types.
    - _Requirements: 5.1, 5.2, 15.2_

  - [x] 4.2 Implement `buildScene` for ground, beds and structures
    - In `sceneBuilder.ts` compute one origin from `design.lotBoundary`. Build the one ground object, one bed object per bed (edging carried as a field, `zeroArea` for fewer than 3 points), and one structure object per structure with its shape, material tag, `castsShadow` from the mirrored `castsShade`, louvred-roof solidity, window sizing, and height from `resolvedHeightFor` (server `structureHeights` first, then `resolveHeight`). Apply `SURFACE_LIFTS`. Ignore `design.areas`. Take every colour from the `ColourMap` argument.
    - Never mutate `design` or `checkResult`.
    - _Requirements: 5.3, 5.4, 5.7, 5.9, 5.10, 5.12, 5.14, 5.15, 6.1, 6.3, 6.8, 6.9, 6.14, 6.16, 6.18, 6.19, 6.20, 6.21, 6.22, 9.1, 11.3_

  - [x] 4.3 Extend `buildScene` for plants, trees, windows, effects, sun and fog
    - One plant object per placement (shape from `formFor(entry?.form, undefined)`, diameter from the placement's `spread`, height from `matureHeight` or the neutral default, fill from `plantFillFor`, effects from `warningToEffect`, a warning with no matching placement skipped). One tree object per tree (`design.trees ?? []`), one window object per window (`design.windows ?? []`, `unattached` when the house is missing). Carry `keep` and label text. Build `sun` from `checkResult?.sceneSun?.[season]` (unavailable when absent) and `fog` from the lot diagonal.
    - _Requirements: 5.5, 5.6, 5.11, 5.13, 6.17, 7.1, 7.2, 7.3, 7.11, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 9.3, 11.1, 11.2, 11.4, 11.7_

  - [ ]* 4.4 Write unit tests for `buildScene`
    - Split by concern in `sceneBuilder.*.test.ts`: the empty Design (only ground and sun), missing `sceneSun`, `checkResult` null, `pool_fence` gate, roof-slab shapes, window panel sizing and clamping, material tag per structure type, unattached window, bed with fewer than 3 points, warning with no placement.
    - _Requirements: 5.10, 5.11, 5.13, 6.9, 6.17, 6.19, 6.20, 8.10_

  - [x] 4.5 Write property test for one object per item
    - **Property 2: One Scene_Object per item, uniquely keyed.** For all Designs (random beds, structures of every type, plant placements, trees and windows, with `trees`, `areas` and `windows` sometimes absent), `buildScene` produces exactly one `ground` object and exactly one object per bed, structure, plant placement, tree and window, and no two share the same `kind` and `sourceId`.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 2: One Scene_Object per item, uniquely keyed`.
    - **Validates: Requirements 5.3, 5.4, 5.5, 5.6, 5.7**

  - [x] 4.6 Write property test for determinism and non-mutation
    - **Property 3: Scene_Builder is deterministic and non-mutating.** For all Designs, Check_Results and Seasons, two calls with the same arguments give deep-equal SceneSpecs, and the `Design` and `CheckResult` passed in are deep-equal to themselves before and after the call.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 3: Scene_Builder is deterministic and non-mutating`.
    - **Validates: Requirements 5.8, 5.9**

  - [ ]* 4.7 Write property test for structure height
    - **Property 4: Structure height resolution.** For all structures and an optional `structureHeights` map, the height of a structure's SceneObject equals `structureHeights[structure.id]` when present, otherwise `resolveHeight(structure)`.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 4: Structure height resolution`.
    - **Validates: Requirements 5.12, 6.18, 10.14**

  - [ ]* 4.8 Write property test for surface lift ordering
    - **Property 5: Surface lift ordering.** For all Designs with at least one `lawn`, one `pool` and one flat `patio` or `path`, ground y is less than every lawn y, which is less than every pool water y, which is less than every flat patio or path y, and the values match `SURFACE_LIFTS`.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 5: Surface lift ordering`.
    - **Validates: Requirements 6.21, 6.22**

  - [ ]* 4.9 Write property test for louvred-roof solidity
    - **Property 6: Louvred-roof solidity and shade agree with Louvre_State.** For all `louvred_roof` structures with `louvreState` `closed`, `open` or absent, the roof-slab solidity flag and `castsShadow` are both true exactly when `louvreState` is `closed`, and `castsShadow` matches `castsShade` for every other structure type.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 6: Louvred-roof solidity and shade agree with Louvre_State`.
    - **Validates: Requirements 6.14, 11.3**

  - [ ]* 4.10 Write property test for plant shape
    - **Property 7: Plant shape parity with `formFor`.** For all plant placements and catalogue entries, including a missing entry or a missing or invalid `form`, the shape of that plant's SceneObject corresponds to `formFor(entry?.form, undefined)`.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 7: Plant shape parity with formFor`.
    - **Validates: Requirements 7.1**

  - [ ]* 4.11 Write property test for effect parity
    - **Property 8: Effect set parity with `warningToEffect`.** For all Designs and Check_Results, for every plant SceneObject the set of Effect flags equals the set of `warningToEffect(kind)` over the Warnings of that placement.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 8: Effect set parity with warningToEffect`.
    - **Validates: Requirements 8.1, 8.2, 8.5, 8.6, 8.8, 8.9**

  - [ ]* 4.12 Write property test for plant fill
    - **Property 9: Plant fill parity with `plantFillFor`.** For all sets of Warning kinds on a placement, the fill, opacity and drooping flags match `plantFillFor` applied to those kinds, including `scorch` and `sulk` together resolving to `brown`.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 9: Plant fill parity with plantFillFor`.
    - **Validates: Requirements 8.3, 8.4, 8.7**

  - [x] 4.13 Write property test for the sun direction
    - **Property 10: Sun direction round trip through Scene_Mapping.** For all `altitudeDeg` and `pageAngleDeg` pairs and Seasons, the horizontal direction of the sun in the SceneSpec, after the inverse of the page-angle-to-scene-direction mapping, points at the original `pageAngleDeg` within 0.001 degrees.
    - `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 10: Sun direction round trip through Scene_Mapping`.
    - **Validates: Requirements 11.1, 11.2, 11.7**

- [x] 5. Camera presets
  - [x] 5.1 Implement `cameraPresets.ts` with unit tests
    - Add `heroView`, `resetView` and `bedroomView` as pure functions with the constants `EYE_HEIGHT_M` (1.5), `BEDROOM_OUTWARD_OFFSET_M` (0.3), `HERO_ELEVATION_DEG` (35) and `HERO_ASPECT` (16/9). `bedroomView` uses `pageAngleToSceneDirection`. Add `cameraPresets.test.ts` with the `northAngle` 0 orientation and a worked Bedroom_View example.
    - _Requirements: 13.3, 13.4, 13.5, 13.5a, 13.5b, 13.5d, 13.5i_

  - [ ]* 5.2 Write property test for the camera presets
    - **Property 15: Hero_View and Bedroom_View are pure and deterministic.** For all lot bounding boxes and `northAngle` values, `heroView` returns the same `CameraPose` for the same inputs, and for `northAngle` 0 puts the camera at the top of the page looking down the page. For all window scene positions and page angles, `bedroomView` places the camera at the window position moved 0.3 m outward along the page-angle direction, at `EYE_HEIGHT_M`, looking level along that direction.
    - File: `cameraPresets.property.test.ts`. `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 15: Hero_View and Bedroom_View are pure and deterministic`.
    - **Validates: Requirements 13.4, 13.5, 13.5a, 13.5b, 13.5d**

- [x] 6. Scene summary and hover text
  - [x] 6.1 Implement `sceneSummary.ts` with unit tests
    - Add `sceneSummaryFor(design, checkResult, season)` (name, Season, counts, every Warning message, each Tree name and kind, each Window name and facing, each louvred roof name and Louvre_State, every kept item name, and "Sun position is unavailable" when there is no `sceneSun`). Add `hoverLabelFor(object)` for the label wording (name; structure type and height; tree kind, height and spread; window facing; "keep"; plant Warning messages and `pet_unlisted` detail).
    - Add `sceneSummary.test.ts` with a worked example of one item of each kind.
    - _Requirements: 11.6, 13.6, 13.7, 14.2, 14.3, 14.3a, 14.3b_

  - [ ]* 6.2 Write property test for the summary
    - **Property 16: Scene_Summary completeness.** For all Designs and Check_Results, `sceneSummaryFor` states counts equal to the number of beds, structures, plants, trees and windows, contains every Warning's message, names every Tree with its kind, every Window with its `facing`, every louvred roof with its Louvre_State, and the name of every item with `keep` set to true.
    - File: `sceneSummary.property.test.ts`. `numRuns: 20`. Tag: `// Feature: plan-3d-view, Property 16: Scene_Summary completeness`.
    - **Validates: Requirements 14.2, 14.3, 14.3a, 14.3b**

- [x] 7. Pure-file import check
  - [x] 7.1 Write the pure-imports test
    - **Property 17: Pure scene files import neither Three.js nor React.** In `frontend/src/scene/pureImports.test.ts`, read the six files `sceneMapping.ts`, `surfaceLifts.ts`, `sceneTypes.ts`, `sceneBuilder.ts`, `cameraPresets.ts` and `sceneSummary.ts` with Node `fs`. Check every static import, re-export and dynamic `import()` specifier is none of `three`, `three/*`, `react`, `react/*` or `react-dom`. Fail if a listed file is missing. This quantifies over a fixed list, so it runs once with no fast-check.
    - Tag: `// Feature: plan-3d-view, Property 17: Pure scene files import neither Three.js nor React`.
    - **Validates: Requirements 4.1, 5.1, 5.2, 14.4, 15.2**

- [x] 8. Checkpoint - Pure core done
  - Run `npm test` and `npm run typecheck` in `frontend/`, one at a time. Ensure all tests pass, ask the user if questions arise.

- [x] 9. Theme colours and the observer hook
  - [x] 9.1 Add scene tokens and `sceneColours.ts`
    - Add any missing scene tokens (ground, lawn, mulch, paving, water, timber, roof, fog, effect colours) to `frontend/src/styles/theme.css` for both Night and Day, with a lighter Day fog. In `sceneColours.ts` read them with `getComputedStyle(document.documentElement)` into a `ColourMap` and a `RendererPalette`. Import no React and no Three.js. Add `sceneColours.test.ts` (jsdom) for both `data-theme` values.
    - _Requirements: 6.8, 9.1, 9.2, 9.4, 9.6, 9.7, 9.8, 15.4_

  - [x] 9.2 Implement `useThemeMode.ts`
    - Add a hook that reads `data-theme` from `document.documentElement`, creates a `MutationObserver` on that attribute in an effect, re-reads the `ColourMap` and `RendererPalette` on a change, and calls `observer.disconnect()` in the effect cleanup. A theme change must not touch the Design, Check_Result, Season or camera.
    - _Requirements: 9.5, 9.9, 9.10_

  - [x] 9.3 Write the theme flip test
    - In `useThemeMode.test.tsx`, render a component that uses the hook, flip `document.documentElement`'s `data-theme` from Night to Day and back, and expect the hook to return the new scene colours each time.
    - _Requirements: 9.6, 9.7, 9.9, 9.10_

  - [x] 9.4 Write the observer disconnect test
    - In `useThemeMode.test.tsx`, spy on `MutationObserver.prototype.disconnect` (or a stubbed `MutationObserver`), unmount the component, and expect `disconnect` to have been called.
    - _Requirements: 3.5, 9.10_

- [x] 10. ThreeRenderer
  - [x] 10.1 Implement `ThreeRenderer.tsx`
    - Build one group per SceneObject from `shape`, `material`, `colour`, `opacity` and `wireframe` with local `geometryFor` and `materialFor` switches. Add the directional sun light (shadow only when `sun.available && sun.sunUp`, frustum from `lotBoundingBox`), ambient and fog from the `RendererPalette`, and `OrbitControls` from `three/examples/jsm/controls/OrbitControls.js` with polar and distance limits from the lot size, `enableDamping: false` and `autoRotate: false`. Raycast on `pointermove` and call `onHover`. Render only from the `SceneSpec`. Keep the camera across a rebuild and reset it to `heroView` only when `designId` changes. Dispose every geometry, material and texture of the previous build before swapping in a new one, and on unmount dispose everything, the renderer and its listeners, and cancel the animation frame. Catch WebGL context failure and report it through a callback. Apply `reducedMotion` by showing every Effect as a static object.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 8.11, 9.1, 11.3, 11.4, 11.5, 13.1, 13.2, 13.6, 13.8, 13.10, 13.12, 13.13_

  - [x] 10.2 Write the rebuild disposal test
    - In `ThreeRenderer.test.tsx` with `three` mocked, rebuild with a new `SceneSpec` and assert `dispose()` is called once per previous geometry and material.
    - _Requirements: 3.4_

  - [x] 10.3 Write the unmount disposal test
    - In `ThreeRenderer.test.tsx` with `three` mocked, unmount and assert every geometry and material is disposed, the renderer is disposed, its event listeners are removed and the animation frame is cancelled.
    - _Requirements: 3.5_

  - [ ]* 10.4 Write camera and error tests for ThreeRenderer
    - Assert the camera is not reset on an ordinary rebuild, is reset to Hero_View when `designId` changes, and that a WebGL context failure calls the failure callback.
    - _Requirements: 2.7, 3.6, 3.7_

- [x] 11. SceneView and lazy wrapper
  - [x] 11.1 Implement `SceneView.tsx`
    - Take `design`, `checkResult`, `season`, `onSeasonChange` and `reducedMotion` as props. Build the SceneSpec with `useMemo(() => buildScene(...))` using the colours from `useThemeMode`. Render one row of small pills at the top edge: Reset view, Hero view, From the bedroom, the Window select (in `Design.windows` order, first preselected) and the Season control, all as native elements with accessible names. Disable From the bedroom with the two reason texts when there is no Window or no `windowViews` entry. Show the hover label from `hoverLabelFor`. Render the `<canvas role="img" aria-label aria-describedby="scene-summary">` area and a sibling visually hidden `<p id="scene-summary">` with `sceneSummaryFor`. Wrap `ThreeRenderer` in a class error boundary that shows "3D is unavailable in this browser" and keeps the summary visible. Add no write path to the Design.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 13.5c, 13.5e, 13.5f, 13.5g, 13.5h, 13.6, 13.7, 13.8, 13.9, 13.10, 13.11, 14.1, 14.4, 14.5, 14.8, 2.7_

  - [x] 11.2 Implement `SceneViewLazy.tsx`
    - Use `React.lazy(() => import('./SceneView'))` inside `Suspense` with a "Loading 3D view…" status message, and an error boundary that shows a plain message with a Retry control when the chunk fails to load.
    - _Requirements: 2.3, 2.4, 2.5, 2.6_

  - [ ]* 11.3 Write SceneView and lazy wrapper tests
    - In `SceneView.test.tsx` (with `ThreeRenderer` mocked) check the button and select accessible names, disabled reasons, hover label content, the hidden summary staying visible when the renderer fails, and the chunk-load error with Retry.
    - _Requirements: 2.5, 2.6, 2.7, 13.5e, 13.5f, 13.5g, 13.6, 13.7, 13.11, 14.8_

- [x] 12. Lift Season and add the View_Toggle
  - [x] 12.1 Lift Season into `App.tsx`
    - Move the `useReducer(seasonReducer, INITIAL_SEASON)` from `frontend/src/plan/PlanView.tsx` up to `App.tsx` and pass `season` and `dispatchSeason` to `PlanView` as new optional props. `PlanView` falls back to its own reducer when the props are absent, so its standalone tests still pass. Season resets on design change exactly as today.
    - _Requirements: 12.6, 12.7_

  - [x] 12.2 Add the View_Toggle pill
    - Add `viewMode` state (`'2d' | '3d'`, starting on `'2d'`) to `App.tsx`. Render the View_Toggle as a small pill next to the Fit and Fit beds pills in `PlanView`'s pill row, operable by keyboard and exposing its state (for example `aria-pressed` or a radio group). Keep the toggle's option when the design changes.
    - _Requirements: 1.1, 1.2, 1.3, 1.7, 1.9_

  - [ ]* 12.3 Write View_Toggle and Season tests
    - Check keyboard operation and ARIA state, the default 2D, that the option survives a design change, and that Season is unchanged by switching between 2D and 3D.
    - _Requirements: 1.2, 1.3, 1.6, 1.7, 12.1, 12.2, 12.3, 12.6_

- [x] 13. Wiring
  - [x] 13.1 Wire the views together in `App.tsx`
    - While `viewMode` is `'2d'` render `PlanView` and no Scene_View. While it is `'3d'` render `SceneViewLazy` in its place with the current `design`, `checkResult`, `season`, `dispatchSeason` and the reduced-motion setting. Mount `SceneViewLazy` only after the first switch to 3D so the Three.js chunk is not requested earlier. Keep the Warnings_Panel visible in both views. Pass no new network calls: use only the existing `/api` read endpoints.
    - _Requirements: 1.4, 1.5, 1.6, 1.8, 2.3, 2.4, 13.9, 14.5, 15.1, 15.3_

  - [ ]* 13.2 Write App integration tests
    - With `SceneViewLazy` mocked, check 2D shows `PlanView` and no Scene_View, 3D shows the Scene_View in its place, the Design, Check_Result and Season are unchanged by the switch, and the Warnings_Panel stays visible in both.
    - _Requirements: 1.4, 1.5, 1.6, 1.8, 14.5_

  - [x] 13.3 Confirm the production build splits the chunk
    - Run `npm run build` in `frontend/` and, with the built-in file tools, check that `frontend/dist` has a separate chunk file that contains Three.js code and that the entry chunk does not.
    - _Requirements: 2.3, 2.4_

- [x] 14. Final checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run typecheck` in the repository root, then in `backend/`, then in `frontend/`, then `npm run build` in `backend/` and in `frontend/`, one at a time. Ensure all tests pass, ask the user if questions arise.

- [ ] 15. OPTIONAL STRETCH: floating labels and moon-glow pulse (Requirements 16 and 17)
  - Build these only after every core task above is done and the final checkpoint passes. All sub-tasks here are optional.

  - [ ]* 15.1 Floating bed labels (Requirement 16)
    - Add floating bed name labels in `SceneView`, reusing the haunted-ui `Label_Fitter` rule, with a label contrast ratio of at least 4.5:1 and no control floating over the drawing beyond the labels. Add a test.
    - _Requirements: 16.1, 16.2, 16.3_

  - [ ]* 15.2 Moon-glow pulse on warned plants (Requirement 17)
    - Add a soft pulse on warned plants in `ThreeRenderer`. Show it as a static glow while the Reduced_Motion_Setting is on, and cancel its animation frame on unmount. Add a test for both.
    - _Requirements: 17.1, 17.2, 17.3_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Required tests carry no asterisk: Property 2 (4.5), Property 3 (4.6), Property 10 (4.13), Property 14 (1.3), Property 17 (7.1), the ThreeRenderer disposal tests (10.2, 10.3) and the two theme-hook tests (9.3, 9.4).
- Each task references specific requirements for traceability.
- Property tests use fast-check with `numRuns: 20`. Property 17 reads a fixed file list and runs once.
- Execution is strictly sequential: one task at a time, one test, typecheck or build command at a time.

## Task Dependency Graph

Every task is its own wave, in strict order. Nothing here may run in parallel.

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4"] },
    { "id": 4, "tasks": ["1.5"] },
    { "id": 5, "tasks": ["1.6"] },
    { "id": 6, "tasks": ["1.7"] },
    { "id": 7, "tasks": ["2"] },
    { "id": 8, "tasks": ["3.1"] },
    { "id": 9, "tasks": ["3.2"] },
    { "id": 10, "tasks": ["4.1"] },
    { "id": 11, "tasks": ["4.2"] },
    { "id": 12, "tasks": ["4.3"] },
    { "id": 13, "tasks": ["4.4"] },
    { "id": 14, "tasks": ["4.5"] },
    { "id": 15, "tasks": ["4.6"] },
    { "id": 16, "tasks": ["4.7"] },
    { "id": 17, "tasks": ["4.8"] },
    { "id": 18, "tasks": ["4.9"] },
    { "id": 19, "tasks": ["4.10"] },
    { "id": 20, "tasks": ["4.11"] },
    { "id": 21, "tasks": ["4.12"] },
    { "id": 22, "tasks": ["4.13"] },
    { "id": 23, "tasks": ["5.1"] },
    { "id": 24, "tasks": ["5.2"] },
    { "id": 25, "tasks": ["6.1"] },
    { "id": 26, "tasks": ["6.2"] },
    { "id": 27, "tasks": ["7.1"] },
    { "id": 28, "tasks": ["8"] },
    { "id": 29, "tasks": ["9.1"] },
    { "id": 30, "tasks": ["9.2"] },
    { "id": 31, "tasks": ["9.3"] },
    { "id": 32, "tasks": ["9.4"] },
    { "id": 33, "tasks": ["10.1"] },
    { "id": 34, "tasks": ["10.2"] },
    { "id": 35, "tasks": ["10.3"] },
    { "id": 36, "tasks": ["10.4"] },
    { "id": 37, "tasks": ["11.1"] },
    { "id": 38, "tasks": ["11.2"] },
    { "id": 39, "tasks": ["11.3"] },
    { "id": 40, "tasks": ["12.1"] },
    { "id": 41, "tasks": ["12.2"] },
    { "id": 42, "tasks": ["12.3"] },
    { "id": 43, "tasks": ["13.1"] },
    { "id": 44, "tasks": ["13.2"] },
    { "id": 45, "tasks": ["13.3"] },
    { "id": 46, "tasks": ["14"] },
    { "id": 47, "tasks": ["15.1"] },
    { "id": 48, "tasks": ["15.2"] }
  ]
}
```
