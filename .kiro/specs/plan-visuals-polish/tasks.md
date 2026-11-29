# Implementation Plan

Ground rules for every task:
- Use npm, never pnpm.
- Change files only with the built-in file edit tools. Do not use scripts, shell string replacement or `sed`-style commands to modify files.
- Write failing tests first for each item, then implement.
- Run the three suites one after another, never in parallel, in single-run mode:
  - Root (MCP server), in the repo root: `npm test` (it runs `tsc` through `npm run build`, which is the root typecheck, then `vitest --run`).
  - Backend, in `backend/`: `npx tsc --noEmit` (no typecheck script exists), then `npm test` (`vitest --run`).
  - Frontend, in `frontend/`: `npm run typecheck`, then `npm test` (`vitest run`).
- Do not start `npm run dev` or any watcher.

- [x] 1. Write bug condition exploration tests
  - **Property 1: Bug Condition** - Plan visuals and Tidy bed polish
  - **CRITICAL**: These tests MUST FAIL on unfixed code. Failure confirms the bugs exist.
  - **DO NOT attempt to fix the tests or the code when they fail**
  - **NOTE**: The tests encode the expected behaviour and validate the fix when they pass after implementation
  - **GOAL**: Surface counterexamples for each defect in `isBugCondition` (design, Bug Details)
  - **Scoped PBT Approach**: Scope each property to the concrete failing case named in the design Examples, and use fast-check where the input space is large
  - Write the following tests, then run each package's suite once, in the order root, backend (no change expected), frontend, and record the counterexamples:
    - Root `test/plants.form.test.ts`: `validatePlant` rejects a missing or unknown `form` and accepts the six forms; every one of the 37 catalogue plants has a valid `form` equal to the mapping in requirement 2.3 (1.3, 2.3b, 2.3c); `check_design` `plants[id].form` equals the catalogue form and the output parses against the output schema (lavender is `flowering`, lemongrass is `strappy`)
    - Root `test/arrangeBed.rows.property.test.ts`: for rectangular beds whose plants fit in one row, left wall gap = every inner gap = right wall gap within 1 mm; for beds needing 2 or more rows, south wall gap = inter-row gaps = north wall gap within 1 mm and all plants in a row share one `v`; example 3 m by 1 m bed with three 0.6 m plants (1.4, 2.4)
    - Frontend `src/plants/symbolFor.test.ts` and `symbolFor.property.test.ts`: every form returns non-empty `outline`, `canopy`, `sunlit`, `branches`, `highlights` layers; sunlit centre is the fixed `SUNLIT_OFFSET` for any seed, with negative x and y; strappy has at least 6 blades; lavender and lilly pilly symbols differ; `formFor` falls back by category (1.1, 1.2)
    - Frontend `src/plan/bedLabel.test.ts`: `bedLabelAnchor` returns the page top-left corner of a rectangle and `null` for fewer than 3 points (1.5)
    - Frontend `src/plan/fitBeds.test.ts`: `bedsAndStructuresBox` returns the union box and `null` for none (1.8)
    - Frontend `src/plants/groupWarnings.test.ts` and `groupWarnings.property.test.ts`: the cases listed in the design Unit Tests and Property-Based Tests (1.9)
    - Frontend `src/plants/WarningsPanel.group.test.tsx`: three identical `scorch` warnings give one row with "× 3"; a single warning has no "×"; the header badge keeps the raw count (1.9)
    - Frontend `src/plan/PlanView.polish.test.tsx`: no grid on first render and a grid after pressing Grid; "Fit beds" button present; with no beds or structures it behaves as Fit; bed label has `text-anchor: start`; the six symbol layer classes exist on a drawn plant (1.5, 1.8)
    - Frontend `src/App.layout.css.test.ts`: add "first panel row starts directly below the header" (wide `.app-layout` has `display: grid` and `align-content: start` and none of the forbidden values; three `grid-template-rows` tracks with no `1fr` or `minmax(`; no margin, padding-top, top, min-height or align-self on the header, plan and chat items; sr-only div stays `position: absolute`), the collapsed-row assertions and the theme-only token tests (1.6, 1.6a, 1.7, 1.8)
    - Frontend `src/App.layout.test.tsx`: header wrapper is followed directly by the plan and chat elements with no spacer, in both chat states; collapsed Warnings or Shopping panel root has its `--collapsed` class (1.6a, 1.7)
    - Frontend `src/App.warnings.group.test.tsx`: three identical warnings plus one different give two rows, one with "× 3", the badge shows 4 and the reopen announcement says "4 warnings" (1.9, 3.11)
  - **EXPECTED OUTCOME**: Tests FAIL (this is correct, it proves the bugs exist)
  - Document counterexamples found (for example: `symbolFor` has no sunlit layer; first row starts at `uMin + r` with `SPACING_MARGIN` gaps; label at the bounding-box centre; grid on at first load)
  - Mark the task complete when the tests are written, run and the failures are documented
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.6a, 1.7, 1.8, 1.9_

- [x] 2. Write preservation property tests (BEFORE implementing the fix)
  - **Property 2: Preservation** - Unchanged plan and Tidy bed behaviour
  - **IMPORTANT**: Follow the observation-first methodology
  - Observe on UNFIXED code, then write tests that assert the observed behaviour for inputs where the bug condition does not hold:
    - Root: existing `arrangeBed` property tests (grouping by `plantId`, tallest south, no overlap, inside bed, idempotence, `does_not_fit` with the Design unchanged) pass. Add one property over random convex polygons and random south vectors that asserts these invariants, in `test/arrangeBed.preservation.property.test.ts` (3.1, 3.2, 3.3)
    - Root: existing `checkDesign.test.ts` and `checkDesign.category.test.ts` fields and `category` in each `plants` entry are unchanged (3.5)
    - Frontend: `formFor(undefined, category)` and the old `styleFor` mapping agree for every category, including unknown names and `Object.prototype` names (`leaf_cluster` is herb, `stipple_patch` is groundcover, `fronds` is fern, `flowering_canopy` is flowering) (3.4)
    - Frontend: a warning with no twin renders as its own row with no "×"; row order is first occurrence; `PanelHeader` count and `newWarnings` use raw `result.warnings` (3.10, 3.11, 3.12)
    - Frontend: the expanded chat rules in `App.css` keep `auto var(--top-row-height) auto`; expanded Warnings and Shopping panels show full contents; collapse toggle, reopen announcement and stored state are unchanged (3.6, 3.7)
    - Frontend: pan, zoom, selection, grid toggle, Y-flip and `northAngle` tests (`PlanView.zoom.test.tsx`, `PlanView.selection.test.tsx`, `transform.property.test.ts`) pass (3.8)
    - Frontend: no colour, font or spacing value is defined outside `theme.css` (3.9)
  - Run the suites one at a time: root, then backend, then frontend
  - **EXPECTED OUTCOME**: Tests PASS on unfixed code (this confirms the baseline to preserve)
  - Mark the task complete when the tests are written, run and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12_

- [x] 3. Fix the plan visuals and Tidy bed defects

  - [x] 3.1 Form field in the root MCP server types and validator
    - Tests first: confirm the `validatePlant` form tests from task 1 fail, and update every `Plant` fixture in root tests that will need `form`
    - Add `FORMS` and `Form` and the required `form: Form` field in `src/plants/types.ts`
    - Add the `form` check in `src/plants/validatePlant.ts`, accepting only the six values and rejecting missing or unknown values
    - Run `npm test` in the repo root and confirm the validator tests pass
    - _Bug_Condition: isBugCondition(input) where input.readsCatalogueOrCheckDesignPlants_
    - _Expected_Behavior: formPresentInCatalogueAndCheckDesign(result), design section A_
    - _Preservation: 3.5, validator rejects what it rejected before_
    - _Requirements: 1.3, 2.3, 2.3b, 3.5_

  - [x] 3.2 Add `form` to every entry of `src/plants/catalogue.json`
    - Tests first: the catalogue test from task 1 (37 plants, each with a valid `form` equal to the mapping in 2.3) must fail before the edit. Add a snapshot check in `test/catalogue.test.ts` that ids, categories and all other fields are unchanged
    - Use built-in file edits only, no script. Add one `"form"` line to each of the 37 entries using the mapping:
      - canopy: lilly_pilly, meyer_lemon, finger_lime, passionfruit
      - flowering: lavender, frangipani, hibiscus, grevillea, bottlebrush, gardenia, azalea, camellia, plumbago
      - herb: basil, rosemary, oregano, vietnamese_mint, cherry_tomato, chilli, eggplant, silverbeet
      - strappy: lemongrass, chives, society_garlic, kangaroo_paw, pineapple, cast_iron_plant, clivia
      - groundcover: dichondra, native_violet, pigface, scaevola, sweet_potato
      - fern: boston_fern, birds_nest_fern, dwarf_banana, pawpaw
    - Run `git diff -- src/plants/catalogue.json` and confirm that the only changes are added `"form"` lines (37 additions, plus at most the comma on the preceding line where JSON requires it) and nothing else (no removed or altered values, no reordering, no whitespace changes). Fix and re-run the diff if anything else changed
    - Run `npm test` in the repo root and confirm the catalogue test passes
    - _Bug_Condition: isBugCondition(input) where input.readsCatalogueOrCheckDesignPlants_
    - _Expected_Behavior: each of 37 plants has a valid `form` (2.3, 2.3c)_
    - _Preservation: 2.3a, every other field and entry unchanged_
    - _Requirements: 1.3, 2.3, 2.3a, 2.3c_

  - [x] 3.3 `check_design` output carries `form`
    - Tests first: the `check_design` form and output-schema tests from task 1 fail before the change
    - Add `form: Form` to `CheckResult.plants` in `src/checkDesign.ts` and set `form: plant.form` where `plants[plant.id]` is built
    - Add `form: z.enum(FORMS)` to `CheckResultSchema.plants` in `src/outputSchemas.ts`, keeping the `exact<...>` drift guard satisfied
    - Run `npm test` in the repo root (build plus `vitest --run`)
    - _Bug_Condition: isBugCondition(input) where input.readsCatalogueOrCheckDesignPlants_
    - _Expected_Behavior: `check_design` `plants` entries include `form` alongside `category`_
    - _Preservation: 3.5, existing fields unchanged_
    - _Requirements: 1.3, 2.3, 3.5_

  - [x] 3.4 Checkpoint: root suite
    - Run `npm test` in the repo root. Only this suite, nothing else in parallel
    - Ensure all root tests pass, ask the user if questions arise

  - [x] 3.5 Tidy bed row layout in `src/arrangeBed.ts`
    - Tests first: the `arrangeBed.rows.property.test.ts` and example tests from task 1 fail before the change. Add properties for rotation (random unit south vector) and for the fallback (when `layoutRows` returns `null`, output equals the phase 1 positions)
    - Make phase 1 (existing greedy search) record `rows: PlantPlacement[][]`, row 0 southernmost. If phase 1 fails return `does_not_fit` exactly as today
    - Add `layoutRows(rows, polygon, s, rowDir)` (in `src/arrangeBed.ts` or `src/arrangeRows.ts`): equal row gaps `g = (D - Σ d_k) / (R + 1)`, aligned row centrelines `v_k`, free chord `[a_k, b_k]` per row, equal gaps `h` between neighbours and to both walls, `null` if `Σ d_k > D`, a chord is empty or `h < SPACING_MARGIN`
    - Phase 3: convert with `toPage`, `round3`, run the existing re-check, and fall back to phase 1 positions if `layoutRows` returned `null` or the re-check fails
    - Check whether the `arrange_bed` description in `src/server.ts` and `backend/src/claude/systemPrompt.ts` says "packed" or "left", and edit it only if it does
    - Run `npm test` in the repo root
    - _Bug_Condition: isBugCondition(input) where input.isTidyBed AND input.plantsFit_
    - _Expected_Behavior: rowsCentred, gapsEqualWithinRow, rowsEvenlySpaced, rowCentrelinesAligned_
    - _Preservation: 3.1, 3.2, 3.3 (grouping, tallest south, no overlap, inside bed, idempotence, `does_not_fit`)_
    - _Requirements: 1.4, 2.4, 3.1, 3.2, 3.3_

  - [x] 3.6 Checkpoint: root suite after Tidy bed
    - Run `npm test` in the repo root, then `npx tsc --noEmit` in `backend/`, then `npm test` in `backend/`, one after another
    - Ensure all tests pass, ask the user if questions arise

  - [x] 3.7 Frontend types and theme tokens
    - Tests first: add the theme-only token checks to the CSS tests (new plant tokens, `--collapsed-top-row-height`, `--header-allowance`, lighter `--grid-opacity`) and confirm they fail
    - Add `Form` and the optional `form?: Form` on `CheckResult.plants` entries in `frontend/src/api/types.ts`, and update the header comment to name `src/plants/types.ts`
    - Add the per-form `--color-plant-<form>-outline`, `-canopy`, `-sunlit` tokens, `--color-plant-branch`, `--color-plant-highlight`, `--plant-branch-stroke-width`, `--header-allowance`, `--collapsed-top-row-height`, and a lighter `--grid-opacity` (about 0.15) in `frontend/src/styles/theme.css`. Remove the old `--color-plant-fill`, `-stroke`, `-centre` and `-detail` tokens once nothing uses them
    - Run `npm run typecheck` then `npm test` in `frontend/`
    - _Bug_Condition: isBugCondition(input) where input.drawsPlantSymbol OR input.planFirstLoad_
    - _Expected_Behavior: greens from `theme.css`, lighter grid lines_
    - _Preservation: 3.9, all colours, fonts and spacing stay in `theme.css`_
    - _Requirements: 1.1, 1.3, 1.8, 2.1, 2.8, 3.9_

  - [x] 3.8 Plant symbols: `symbolFor`, `formFor`, `PlanView` and CSS
    - Tests first: the `symbolFor` and `formFor` tests from task 1 fail before the change
    - Rewrite `frontend/src/plants/symbolFor.ts`: add `formFor(form, category)` with the `hasOwnProperty` guard, the `PlantSymbol` layers (`outline`, `canopy`, `sunlit`, `branches`, `highlights`), `SUNLIT_OFFSET = [-0.22, -0.22]`, the six forms including the strappy fan, and keep the seeded PRNG, the invalid-spread empty symbol and the 2% margin
    - In `frontend/src/plan/PlanView.tsx` use `formFor(info?.form, info?.category)`, always draw the shadow from `outline`, draw the five layers in order and skip empty ones, and set the class `plan-view__plant-symbol--${form}`. Use no compass maths
    - Rewrite the symbol rules in `frontend/src/plan/PlanView.css` per layer, and retarget the warning, wilt and ghost selectors to the outline and canopy layers
    - Run `npm run typecheck` then `npm test` in `frontend/`
    - _Bug_Condition: isBugCondition(input) where input.drawsPlantSymbol OR input.choosesSymbol_
    - _Expected_Behavior: layeredSymbolDrawn, symbolChosenByFormWithCategoryFallback, strappySymbolIsAFanOfLeaves_
    - _Preservation: 3.4, 3.8, 3.9 (category fallback, effect marks and selection unchanged)_
    - _Requirements: 1.1, 1.2, 2.1, 2.2, 3.4, 3.8, 3.9_

  - [x] 3.9 Bed labels
    - Tests first: the `bedLabelAnchor` and `PlanView` label tests from task 1 fail before the change
    - Add `frontend/src/plan/bedLabel.ts` with the pure `bedLabelAnchor(polygon)`
    - Change `bedLabelPosition` in `frontend/src/plan/PlanView.tsx` to use it, add `BED_LABEL_INSET_PX`, and keep the label-box centre for the overlap fitter
    - Set `text-anchor: start; dominant-baseline: hanging;` on `.plan-view__bed-name` in `frontend/src/plan/PlanView.css`
    - Run `npm run typecheck` then `npm test` in `frontend/`
    - _Bug_Condition: isBugCondition(input) where input.drawsBedLabel_
    - _Expected_Behavior: labelAtTopLeftInside(result)_
    - _Preservation: 3.8_
    - _Requirements: 1.5, 2.5, 3.8_

  - [x] 3.10 Grid default off and Fit beds
    - Tests first: the grid-default and Fit beds tests from task 1 fail before the change. Update existing tests that assume the grid starts on (for example `PlanView.rulers.test.tsx`) to press Grid first
    - Add `frontend/src/plan/fitBeds.ts` with the pure `bedsAndStructuresBox(design, toScreen)` and a fast-check property that the zoomed viewport keeps every bed and structure polygon inside the margin unless `ZOOM_MAX` is hit
    - In `frontend/src/plan/PlanView.tsx` change `useState(true)` for `gridOn` to `useState(false)` and add the "Fit beds" button next to Fit, calling `zoomToBox` on the union box and `fit()` when there is none
    - Run `npm run typecheck` then `npm test` in `frontend/`
    - _Bug_Condition: isBugCondition(input) where input.planFirstLoad_
    - _Expected_Behavior: gridOffByDefault, gridLinesLighterWhenOn, fitBedsControlPresent with Fit fallback_
    - _Preservation: 3.8 (grid toggle, pan, zoom, selection)_
    - _Requirements: 1.8, 2.8, 3.8_

  - [x] 3.11 Grouped warnings
    - Tests first: the `groupWarnings` unit and property tests and the `WarningsPanel.group.test.tsx` tests from task 1 fail before the change
    - Add `frontend/src/plants/groupWarnings.ts` with `groupWarnings` keyed by `JSON.stringify([plantId, bedId, kind])`, first-occurrence order, `first` and `count`, no mutation
    - In `frontend/src/plants/WarningsPanel.tsx` render `groupWarnings(result.warnings)`, key rows by `plantId|bedId|kind`, append `<span className="warnings-panel__count"> × {count}</span>` only when `count > 1`, and leave the empty state, the `PanelHeader` count and the effect marks on raw `result.warnings`
    - Add `.warnings-panel__count` to `frontend/src/plants/WarningsPanel.css` using existing tokens only
    - Run `npm run typecheck` then `npm test` in `frontend/`
    - _Bug_Condition: isBugCondition(input) where input.warningsPanelShown_
    - _Expected_Behavior: identicalWarningsGroupedWithCount, one row per (plantId, bedId, kind), "× N" only when N > 1_
    - _Preservation: 3.10, 3.11, 3.12_
    - _Requirements: 1.9, 2.9, 3.10, 3.11, 3.12_

  - [x] 3.12 App layout: remove the empty band, collapsed chat height and collapsed panels
    - Tests first: the `App.layout.css.test.ts` and `App.layout.test.tsx` tests from task 1 fail before the change. In `App.layout.css.test.ts` replace `expect(/grid-template-rows/.test(rules)).toBe(false)` with the two assertions from design section F (one `grid-template-rows` in the collapsed rules in the 800 px block, equal to `auto var(--collapsed-top-row-height) auto`, and none outside that block). Keep every other assertion in that test
    - In `frontend/src/App.css`, inside `@media (min-width: 800px)`, add `align-content: start;` to the `.app-layout` rule (the fix for the empty band, both chat states) and add `grid-template-rows: auto var(--collapsed-top-row-height) auto;` to `.app-layout--chat-collapsed`. Leave `min-height: 100vh`, the expanded rows and the stacked layout unchanged
    - Add the `--collapsed` class to the root of `WarningsPanel` and `ShoppingListPanel` when `open` is false, and `.warnings-panel--collapsed, .shopping-panel--collapsed { align-self: flex-start; }` in `App.css`
    - Check `App.layout.theme.css.test.ts` and `PlanView.css.test.ts` and update them only if they fail
    - Run `npm run typecheck` then `npm test` in `frontend/`
    - jsdom does no layout, so the measured gap is a manual browser check, handled in the final task
    - _Bug_Condition: isBugCondition(input) where input.chatCollapsed OR input.panelCollapsed OR input.planPanelShown_
    - _Expected_Behavior: planHeightIsWindowMinusHeaderWhenChatCollapsed, noEmptyBandInBothChatStates, collapsedPanelIsHeaderOnly_
    - _Preservation: 3.6, 3.7, 3.9_
    - _Requirements: 1.6, 1.6a, 1.7, 2.6, 2.6a, 2.7, 3.6, 3.7, 3.9_

  - [x] 3.13 Verify the bug condition exploration tests now pass
    - **Property 1: Expected Behavior** - Plan visuals and Tidy bed polish
    - **IMPORTANT**: Re-run the SAME tests written in task 1, do not write new ones
    - Run the suites one after another: root `npm test`, then backend `npx tsc --noEmit` and `npm test`, then frontend `npm run typecheck` and `npm test`
    - **EXPECTED OUTCOME**: Tests PASS (confirms the bugs are fixed)
    - _Requirements: 2.1, 2.2, 2.3, 2.3a, 2.3b, 2.3c, 2.4, 2.5, 2.6, 2.6a, 2.7, 2.8, 2.9_

  - [x] 3.14 Verify preservation tests still pass
    - **Property 2: Preservation** - Unchanged plan and Tidy bed behaviour
    - **IMPORTANT**: Re-run the SAME tests written in task 2, do not write new ones
    - Run them in the same one-after-another order as 3.13
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12_

- [x] 4. Checkpoint - Ensure all tests pass
  - Run the three suites sequentially, never in parallel, and wait for each to finish before starting the next:
    1. Root: `npm test` in the repo root (build and typecheck, then `vitest --run`)
    2. Backend: `npx tsc --noEmit`, then `npm test` in `backend/`
    3. Frontend: `npm run typecheck`, then `npm test` in `frontend/`
  - Ensure all tests pass, ask the user if questions arise

- [x] 5. Hand over for the user's browser check
  - State plainly in the final message that automated tests cannot judge the visual appearance (jsdom does no layout), so the user still needs to check it in a browser. Start the dev server for them only on request, with `npm run dev` in `frontend/` (the user runs it, not the agent)
  - Ask the user to check, in both the night and day themes:
    - **Symbols**: the six forms side by side on mulch (canopy, flowering, herb, strappy fan, groundcover, fern) show shadow, dark scalloped outline, mid canopy, sunlit patch at the top-left, branch lines and highlight dots
    - **Tidy bed**: a bed of mixed plants has centred rows, equal gaps and evenly spaced rows
    - **Bed labels**: sit at the top-left inside corner and do not cover plants
    - **Warnings panel**: repeated warnings appear as one row with "× N"; the header badge shows the raw count
    - **Collapsed panels**: collapsed Warnings and Shopping panels shrink to their header
    - **Grid and Fit beds**: the grid is off at first load and light when on; "Fit beds" zooms to beds and structures and behaves as Fit on an empty design
    - **Band gap, dev-tools measurement**: with the browser window at 1080 px height, once with the chat expanded and once with the chat collapsed, use the dev tools to measure the gap between the bottom of the header bar and the top border of the plan and chat panels. It should be `--space-3` (12 px) in both states. The header cell height should equal the bar height. The collapsed plan panel should be about the window height minus the header. On the old code the gap was about 100 px. If the gap stays above 12 px, report it so the root cause in the design can be revised
  - Report the results of the sequential suite runs and which of these visual checks are still pending the user
  - _Requirements: 2.1, 2.2, 2.4, 2.5, 2.6, 2.6a, 2.7, 2.8, 2.9_
