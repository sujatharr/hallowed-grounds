# Implementation Plan

Project rules for every task: edit files with the built-in file tools only (no PowerShell file editing). Use the terminal only for `npm test`, `npm run build`, `npm run typecheck`, and read-only git. All colours, fonts and spacing are CSS variables defined only in `frontend/src/styles/theme.css`. Other stylesheets use `var(--name)`. The 800 px media-query breakpoint is the one literal exception. Tests sit next to the files they test. Run frontend commands in `frontend/`.

- [x] 1. Write bug condition exploration tests (BEFORE any fix)
  - **Property 1: Bug Condition** - Panels overlap, Legend escapes the plan, chat input hidden
  - **CRITICAL**: The CSS-text tests and the Legend summary test MUST FAIL on unfixed code. Failure confirms the bug exists.
  - **DO NOT attempt to fix the tests or the code when they fail**
  - **GOAL**: Surface counterexamples. Write and run all tests before Task 3.
  - DOM test, `frontend/src/App.layout.test.tsx` (new). Mock `./api/client` the way `App.fetches.test.tsx` does. Render `App` with many warnings (all six kinds across many placements) and many legend entries, then check:
    - The chat input and the Send button are present and visible.
    - The Legend (`.plan-view__legend`) is inside `.app-layout__plan`.
    - The Legend has a `summary` reading "Legend" and can be collapsed (the `open` attribute goes away after the summary is clicked).
    - `.app-layout__plan` and `.app-layout__chat` are siblings and neither contains the other.
    - The Warnings and Shopping list are not inside the plan or chat panel.
  - CSS-text test, `frontend/src/App.layout.css.test.ts` (new), modelled on `frontend/src/plan/FogLayer.theme.test.tsx` (reads CSS files as text). Check:
    - `App.css` has no `height: 100vh` and no `--plants-panel-height`. `theme.css` does not define `--plants-panel-height`.
    - The top row uses `var(--top-row-height)` in `App.css`, and `theme.css` defines `--top-row-height: max(60vh, 480px)`.
    - A `@media (min-width: 800px)` block with a two-column split exists.
    - `.plan-view__legend` in `PlanView.css` is `position: absolute` with a `max-height` and `overflow`.
    - `.app-layout__plan` has `overflow: hidden` and `position: relative`.
  - Run the new tests on UNFIXED code. **EXPECTED OUTCOME**: the CSS-text checks (except the `.plan-view__legend` guard, which may pass) and the Legend summary DOM check FAIL.
  - Document the counterexamples (for example "App.css contains `height: 100vh`", "no `summary` in `.plan-view__legend`").
  - Mark the task complete when the tests are written, run, and the failures are documented.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

- [x] 2. Write preservation property tests (BEFORE implementing the fix)
  - **Property 2: Preservation** - Legend content, plan behaviour and chat behaviour
  - **IMPORTANT**: Follow observation-first methodology. Observe unfixed behaviour, then write tests that assert it.
  - Run the full frontend suite (`npm test` in `frontend/`) on UNFIXED code and record that all 427 tests pass.
  - Observe the Legend on unfixed code: item labels, `legend-effect-<effect>` and `legend-winter-shadow` test ids, and that it is absent with no structures and no protected beds.
  - Write a property-based test next to `PlanView.tsx` (for example `frontend/src/plan/PlanView.legend.property.test.tsx`) over generated plan contents (structure types, protected beds, effects, winter shadow). It asserts the Legend item labels and test ids, using `.plan-view__legend-item` rather than the Legend wrapper element or its heading text, and that the Legend is absent when there is nothing to show.
  - Add a CSS-text check that the CSS files touched by this fix contain no literal colours, font families or spacing values outside `theme.css` (the 800 px breakpoint is exempt).
  - Run the tests on UNFIXED code. **EXPECTED OUTCOME**: Tests PASS.
  - Mark the task complete when the tests are written, run, and passing on unfixed code.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

- [x] 3. Fix for panel layout overlap

  - [x] 3.1 Update theme variables and App layout CSS
    - In `frontend/src/styles/theme.css`: remove `--plants-panel-height` and its comment. Add `--top-row-height: max(60vh, 480px)` with a comment. Add stacked-layout height variables if needed.
    - In `frontend/src/App.css`, at `@media (min-width: 800px)`: two-column split about 2fr / 1fr, `grid-template-rows: auto var(--top-row-height) auto`, and remove `height: 100vh`.
    - Remove the `20rem` minimums from the wide layout. Plan and chat fill the top row (`min-height: 0`).
    - `.app-layout__plan`: add `position: relative; overflow: hidden`.
    - `.app-layout__plants`: remove `overflow-y: auto` and `min-height: 0`. Panels sit side by side at natural height.
    - Under 800 px: single column in the order header, plan, chat, warnings, shopping list, with plan and chat heights from theme variables so the chat input stays visible.
    - _Bug_Condition: isBugCondition(input) where the page height or plants row height is fixed and panels overlap or clip_
    - _Expected_Behavior: expectedBehavior(result) from design_
    - _Preservation: Preservation Requirements from design_
    - _Requirements: 2.2, 2.3, 2.4, 2.6, 3.7_

  - [x] 3.2 Pin the chat input and check the plants panels
    - `frontend/src/chat/ChatPanel.css`: `.chat-panel` is a flex column with `height: 100%` and `min-height: 0`. `.chat-panel__messages` has `flex: 1; min-height: 0; overflow-y: auto`. The form does not shrink.
    - Read `frontend/src/plants/WarningsPanel.css` and `ShoppingListPanel.css`. Remove any fixed height, overflow or positioning that clips the heading.
    - _Bug_Condition: isBugCondition(input) where the Warnings heading is cut off or the chat input is hidden_
    - _Expected_Behavior: expectedBehavior(result) from design_
    - _Preservation: chat behaviour and Warnings and Shopping list content unchanged_
    - _Requirements: 2.2, 2.3, 3.5_

  - [x] 3.3 Make the Legend a collapsible box inside the plan panel
    - `frontend/src/plan/PlanView.tsx` (around line 950): change the Legend `<div className="plan-view__legend">` to `<details className="plan-view__legend" open>` with `<summary className="plan-view__legend-summary">Legend</summary>` as the first child. Keep all items, classes and `data-testid` values.
    - `frontend/src/plan/PlanView.css`: keep `.plan-view__legend` `position: absolute` at the bottom right with `max-height` and its own scroll. Add a `.plan-view__legend-summary` rule using `var(--name)` only.
    - Fix any existing test that breaks only because the wrapper element changed, without weakening what it checks.
    - _Bug_Condition: isBugCondition(input) where the Legend is drawn outside the plan panel or has no heading_
    - _Expected_Behavior: expectedBehavior(result) from design_
    - _Preservation: Legend items and test ids unchanged_
    - _Requirements: 2.1, 2.5, 3.1, 3.2, 3.3_

  - [x] 3.4 Verify bug condition exploration tests now pass
    - **Property 1: Expected Behavior** - Panels do not overlap and the Legend stays inside the plan
    - **IMPORTANT**: Re-run the SAME tests from task 1. Do NOT write new tests.
    - **EXPECTED OUTCOME**: Tests PASS (confirms the bug is fixed)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [x] 3.5 Verify preservation tests still pass
    - **Property 2: Preservation** - Legend content, plan behaviour and chat behaviour
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do NOT write new tests.
    - Run `npm test`, `npm run typecheck` and `npm run build` in `frontend/`.
    - **EXPECTED OUTCOME**: All tests pass (the 427 existing tests plus the new ones), and typecheck and build succeed.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

- [x] 4. Checkpoint - Ensure all tests pass
  - Run `npm test`, `npm run typecheck` and `npm run build` in `frontend/`. Ensure everything passes. Ask the user if questions arise.

- [~] 5. Manual check (for the user)
  - Run `npm run dev` in `frontend/` and the backend yourself, then open the app.
  - At 75%, 100% and 125% browser zoom, check that no panel overlaps another, the Legend stays inside the plan panel at the bottom right and collapses and expands, the chat input and Send button are visible, and the Warnings heading and Shopping list are fully visible with the page scrolling.
  - Narrow the window under 800 px and check that everything stacks in one column (header, plan, chat, warnings, shopping list) and the chat input stays visible.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_
