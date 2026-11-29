# Implementation Plan: Plan Visuals

## Overview

The implementation language is TypeScript throughout, as in the design. The work goes in this order:

1. Plant symbols, textures, hover labels, and rulers and grid on the plan (frontend, plus one new `category` field from the MCP_Server).
2. Tidy bed: `arrangeBed`, the `arrange_bed` tool, the Backend route and Groundskeeper access, and the button.
3. Remembered, collapsible panels.

Pure logic goes in plain `.ts` files with tests beside them. Every new colour, font and spacing value goes in `frontend/src/styles/theme.css`. No new dependency is added. Property tests use fast-check, as the existing tests do. Tests that assert the old behaviour (always-visible plant labels, the allowlist, the tool list, the prompt rule list) are updated, as the requirements state.

## Tasks

- [x] 1. Send plant category in the check_design output
  - [x] 1.1 Add `category` to `check_design`, its output schema and the frontend type
    - In `src/checkDesign.ts`, add `category` to each `plants` map entry from the catalogue.
    - In `src/outputSchemas.ts`, add `category: z.enum(CATEGORIES)` to the `plants` value schema.
    - In `frontend/src/api/types.ts`, add an optional `category` to the Check_Result `plants` entry, with a local `Category` union. Update the source comment.
    - Leave every other `check_design` field unchanged. The Backend passes the payload through, so it needs no code change.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_

  - [x] 1.2 Write tests for the category field
    - Add a root test that every `plants` entry carries a valid Category and that the output validates against the schema.
    - Add a test that a Check_Result without `category` still type-checks and parses in the frontend.
    - _Requirements: 4.1, 4.2, 4.4, 4.5_

- [x] 2. Implement the plant symbol generator
  - [x] 2.1 Create `frontend/src/plants/symbolFor.ts`
    - Export `SymbolStyle`, `PlantSymbol`, `styleFor` and `symbolFor`.
    - Map categories to styles as in Requirement 1.1. Unknown categories give `canopy`.
    - Use an inline seeded PRNG (string hash and mulberry32). Use no React, DOM or theme.
    - Return empty paths for a spread that is not finite or not greater than 0.
    - Build each style: scalloped canopy with at least 6 lobes and a centre, flowering canopy with at least 3 flower dots, leaf cluster with at least 3 leaves, stipple patch with at least 8 dots, fronds with at least 5.
    - Keep every point within `spread / 2` of the origin and every number finite.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 2.1, 2.2_

  - [x] 2.2 Write property tests for determinism, bounds and seed variation
    - **Property 1: symbolFor determinism**
    - **Property 2: symbolFor paths are finite and bounded by spread / 2**
    - **Property 3: symbolFor varies across seeds**
    - File: `frontend/src/plants/symbolFor.property.test.ts`.
    - **Validates: Requirements 1.8, 1.10, 2.2, 2.3, 12.6**

  - [x] 2.3 Write property tests for invalid spread, style shape and style mapping
    - **Property 4: symbolFor rejects invalid spread**
    - **Property 5: symbolFor style shape invariants**
    - **Property 6: category-to-style mapping is total and defaults safely**
    - Add a unit test for the exact `canopy` fallback for an unknown category.
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.9**

- [x] 3. Implement rulerTicks
  - [x] 3.1 Create `frontend/src/plan/rulerTicks.ts`
    - Export `Tick` and `rulerTicks(extentMetres, scale, minSpacingPx)`.
    - Choose the smallest step from 1, 2, 5, 10, 20, 50, 100 whose pixel spacing is at least `minSpacingPx`.
    - Set `major` for values that are multiples of 5. Return `[]` for an extent or scale that is not finite and greater than 0.
    - Use no React or DOM.
    - _Requirements: 15.3, 15.4, 15.5, 15.6_

  - [x] 3.2 Write property tests for rulerTicks
    - **Property 10: rulerTicks produces valid, ordered, spaced ticks**
    - **Property 11: rulerTicks returns nothing for invalid input**
    - File: `frontend/src/plan/rulerTicks.property.test.ts`, `numRuns: 20`.
    - **Validates: Requirements 15.3, 15.4, 15.5, 12.12**

- [x] 4. Draw plant symbols on the plan
  - [x] 4.1 Replace the plant circle in `PlanView.tsx` with the Plant_Symbol
    - Draw the `body`, `centre` and `detail` paths in a `<g transform="translate(cx cy) scale(scale)">`, seeded with the PlantPlacement `id`. Read the style from `checkResult.plants[plantId].category` and fall back to `canopy`.
    - Add a drop shadow, built from an `feGaussianBlur` filter in `<defs>`, for `canopy` and `flowering_canopy` only.
    - Move the wilt and ghost classes to the new `plan-view__plant-symbol` root.
    - Keep `data-testid="plant"`, `data-fill`, `data-warning-count`, the hit-test, the selection outline, and the skull, eyes, "!", count text and reveal animation unchanged.
    - Keep the plan transform independent of the symbols.
    - Add the new colour and shadow tokens to `theme.css` and use them through `var(--name)`.
    - _Requirements: 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 12.1, 12.2_

  - [x] 4.2 Write PlanView tests for symbols
    - Test that each plant renders a symbol path and not a circle, sized by `spread * scale`.
    - Test that every existing Effect, mark and test id assertion still holds for a plant with Warnings.
    - Test that a missing category renders the `canopy` style, and that the symbol is the same after a position change and a re-render.
    - _Requirements: 2.4, 2.5, 3.1, 3.2, 3.4, 3.5, 3.6, 3.7, 3.8, 12.9_

- [x] 5. Add surface textures
  - [x] 5.1 Add Textures to `PlanView.tsx` and `theme.css`
    - Define `texture-lawn`, `texture-bed`, `texture-paving` and `texture-roof` as `userSpaceOnUse` patterns in screen pixels in `<defs>`, coloured with `var(--texture-*-color)` tokens.
    - Fill the lot with the lawn texture over the lawn colour, mulch beds with the bed texture, `patio` and `path` with paving, and `house` with roof. Leave gravel beds, other structure types and the enclosure mesh unchanged.
    - Use the same `url(#...)` fills in the legend swatches for `house`, `patio` and `path`.
    - Keep beds, structures, selection outlines and the winter shadow layer above the textures.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 12.1, 12.2_

  - [x] 5.2 Write texture tests
    - Test that the four pattern ids exist and are unique in `<defs>`.
    - Test the fills by bed surface and structure type, and that the legend swatches match the plan.
    - Test that no colour literal appears outside `theme.css`.
    - _Requirements: 5.1, 5.3, 5.4, 5.5, 5.6, 5.7, 5.9, 5.10_

- [x] 6. Show plant labels on hover or focus
  - [x] 6.1 Create `frontend/src/plants/HoverCard.tsx`
    - Show the common name, botanical name and spread, or the `plantId` when there is no Check_Result entry.
    - List each Warning with the `EFFECT_GLYPH`, `EFFECT_NAME` and message from `warningToEffect`. Show no list when there are no Warnings.
    - Clamp the card fully inside the plan panel. Gate the transition on the Reduced_Motion_Setting.
    - Add the card and Highlight tokens to `theme.css`.
    - _Requirements: 6.9, 6.10, 6.11, 6.12, 6.14, 6.17, 12.1, 12.3_

  - [x] 6.2 Wire hover and focus into `PlanView.tsx`
    - Remove the always-on plant labels and leave plant labels out of the label fitting. Keep the bed and structure labels.
    - Add pointer enter and leave handlers and focus and blur handlers on each plant. Show one card, from the focused plant first and the hovered plant second.
    - Apply the Highlight while the card is shown. Hide the card on Escape when nothing is selected and while the user is panning or pinch-zooming.
    - Add `aria-describedby` only while the card is shown, and keep the accessible name.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.13, 6.15, 6.16_

  - [x] 6.3 Write hover card tests and update the old label tests
    - Update the tests that assert always-visible plant labels.
    - Test no plant label by default. Test the card on hover and on focus with every field. Test the hide rules, Escape, one card at a time, `aria-describedby`, and that a bed label is not hidden by a plant label.
    - _Requirements: 6.1, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 6.13, 6.16, 12.9_

- [x] 7. Add rulers and the grid
  - [x] 7.1 Draw Rulers, Grid and Grid_Toggle in `PlanView.tsx`
    - Draw the top and left Rulers from `rulerTicks` and the plan transform, with major ticks labelled in metres with "m". Place them outside the lot polygon and inside the SVG.
    - Draw the Grid above the fills and below the plants, with `aria-hidden` and `pointer-events` off, at the step `rulerTicks` returns for an 8 px minimum. Keep both out of the label fitting, the hit-test and the card placement, and keep the plan transform unchanged.
    - Add the Grid_Toggle button (`aria-pressed`, default on, keyboard operable, visible focus). Turning the grid off keeps the Rulers.
    - Use stroke widths in screen pixels from new theme tokens. Keep both visible with the winter shadow layer.
    - _Requirements: 15.1, 15.2, 15.7, 15.8, 15.9, 15.10, 15.11, 15.12, 15.13, 15.14, 15.15, 15.16, 15.17, 15.18, 15.19, 16.1, 16.6_

  - [x] 7.2 Write ruler and grid tests
    - Test the left ruler starts at 0 m at the bottom of the lot, and the top ruler at the left edge.
    - Test the grid default, the toggle and `aria-pressed`, `aria-hidden`, and that the grid does not take clicks from plants.
    - Test that the grid redraws after a pan or zoom.
    - _Requirements: 15.1, 15.2, 15.8, 15.10, 15.11, 15.13, 15.15, 15.16, 15.18_

- [x] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Implement the tidy layout function
  - [x] 9.1 Create `src/arrangeBed.ts`
    - Export `ArrangeBedResult` and `arrangeBed(design, bedId, heights, southVector)`.
    - Return the Design unchanged for a Bed with no plants. Return `does_not_fit` for a polygon with fewer than 3 points or zero area.
    - Sort by mature height descending, then `plantId`, then placement `id`. A missing height counts as 0.
    - Lay out Rows perpendicular to the South_Vector, with the tallest on the south side, spacing circles by at least the sum of their radii.
    - Keep every circle inside the polygon, round positions to the millimetre and re-check the invariants after rounding. Return `does_not_fit` and no positions when a plant cannot be placed.
    - Change only `position`. Leave other Beds' placements as the same references. Use no file system, clock or random numbers.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12, 7.13, 8.1, 8.4_

  - [x] 9.2 Write property tests for containment, overlap and unchanged data
    - **Property 12: arrangeBed keeps other beds and non-position fields unchanged**
    - **Property 13: arrangeBed produces non-overlapping, contained circles**
    - File: `src/arrangeBed.property.test.ts`, `numRuns: 20`.
    - **Validates: Requirements 7.2, 7.3, 7.5, 7.6, 7.10, 12.7**

  - [x] 9.3 Write property tests for ordering, idempotence and no-fit
    - **Property 14: arrangeBed orders plants by Southness and height**, for any `northAngle`. Include that plants with the same mature height and `plantId` are adjacent within a Row.
    - **Property 15: arrangeBed is idempotent**
    - **Property 16: arrangeBed reports does_not_fit without mutating**
    - **Validates: Requirements 7.7, 7.8, 7.9, 7.12, 8.1, 8.4, 12.7**

- [x] 10. Add the arrange_bed MCP tool
  - [x] 10.1 Add `validateArrangeBed` and register `arrange_bed`
    - Add the validator in `src/validator.ts`, naming a missing or non-string `design_id` or `bed_id`.
    - Register `arrange_bed` in `src/server.ts` with the permissive input style, the Design output schema and the existing error style.
    - Under the per-design lock, build the heights map from the catalogue, derive the South_Vector from `compassToPage(180, northAngle)`, call `arrangeBed`, save and notify that the resource list changed.
    - Return `design_not_found` for a missing design. For an unknown bed, return an error with code `bed_not_found` that lists the bed ids, and do not save.
    - Return `does_not_fit` with a message that names the Bed and does not save.
    - Write the description as Requirement 9.8 states. Leave the other tools unchanged.
    - _Requirements: 8.2, 8.3, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9_

  - [x] 10.2 Write tool tests
    - Test a successful arrange, which saves and notifies.
    - Test that `does_not_fit` leaves the stored design unchanged and returns the `does_not_fit` code.
    - Test the validation errors, an unknown bed id with the listed ids, and a missing design.
    - Add the example test where `northAngle` is 90 and the tallest plant in the Bed has the smallest x.
    - _Requirements: 8.2, 8.3, 9.2, 9.4, 9.5, 9.6, 9.7, 12.8, 12.15_

- [x] 11. Give the Groundskeeper and the Backend access
  - [x] 11.1 Add the allowlist entry, prompt rule and direct route
    - Add `arrange_bed` to `DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`.
    - Append one numbered rule to `backend/src/claude/systemPrompt.ts` covering Requirements 10.2 to 10.5.
    - Add `handleArrangeBed` in `backend/src/routes/designs.ts` and register `POST /api/designs/:id/beds/:bedId/arrange` in `backend/src/app.ts`.
    - Return 400 for a bad design id or blank bed id, 503 when the MCP_Server is unavailable, 404 for `design_not_found` and `bed_not_found`, 409 with the message for `does_not_fit`, and 200 with the Design on success. Decide each status from the error code only.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11, 10.12_

  - [x] 11.2 Write Backend tests
    - Add route tests in the style of the existing remove and clear route tests, covering every status.
    - Update the allowlist, tool list and prompt rule list tests. Test that the allowlist holds `arrange_bed` and the prompt holds the new rule.
    - _Requirements: 10.1, 10.2, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11, 12.10_

- [x] 12. Add the Tidy bed button
  - [x] 12.1 Add the client call and error mapping
    - Add `arrangeBed(designId, bedId)` to `frontend/src/api/client.ts`. It POSTs to the new route with an empty body.
    - Add a 409 case to `mapErrorMessage` for `does_not_fit`.
    - _Requirements: 11.5, 11.7, 11.8, 11.10_

  - [x] 12.2 Add the button to `SelectionPanel.tsx` and wire it in `App.tsx`
    - Show "Tidy bed" only while a Bed is selected. Disable it when the Bed has no plants or an edit is in flight. Use a native button with a visible focus indicator.
    - In `App.tsx`, add the handler on the shared `runEdit` helper. On success, replace the Design, keep the Bed selected and refresh the Check_Result.
    - On `does_not_fit`, leave the Design unchanged and show "The plants in <bed name> do not fit in rows. Nothing was moved." in the existing edit alert region. Show a plain message for other failures.
    - Discard a stale response after a design switch. Do no compass, Southness or height maths in the Frontend.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9, 11.10, 11.11_

  - [x] 12.3 Write button and client tests
    - Test the button shows for a Bed only, and is disabled for an empty Bed or while an edit is in flight.
    - Test the success path, the `does_not_fit` message, another failure, and a stale response after a design switch.
    - Test the client URL, method and a 409 message through `ApiError`.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.11_

- [x] 13. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 14. Implement panel state and storage
  - [x] 14.1 Create `frontend/src/plants/panelState.ts`
    - Export `PanelId`, `PanelState`, `PanelAction`, `INITIAL_PANEL_STATE` (all open) and `panelReducer` with `toggle` and `open` actions.
    - Add a unit test beside it: toggle flips one panel only, open is idempotent.
    - _Requirements: 13.9, 14.3, 16.5_

  - [x] 14.2 Create `frontend/src/plants/panelStorage.ts`
    - Export `PANEL_STORAGE_KEY` (`hallowed-grounds:panel-state`), `PanelStorage`, `loadPanelState` and `savePanelState`.
    - Wrap every read and write in try/catch. Return all panels open for missing storage, a throwing `getItem`, invalid JSON, a non-object value, or a missing or non-boolean field. Swallow a throwing `setItem`. Write only the three booleans.
    - Use no React, DOM or `window`.
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.8_

  - [x] 14.3 Write storage tests
    - **Property 8: loadPanelState and savePanelState round-trip**
    - **Property 9: loadPanelState defaults to all open for invalid storage**
    - Add example tests with a fake storage for a missing key, invalid JSON, a non-object value, a wrong field type, a throwing `getItem` and a throwing `setItem`.
    - Property tests use `numRuns: 20`.
    - **Validates: Requirements 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 17.8, 17.10, 12.12**

- [x] 15. Make the panels collapsible
  - [x] 15.1 Create `frontend/src/components/PanelHeader.tsx` and the theme tokens
    - Render a Panel_Toggle button with an accessible name, `aria-expanded`, `aria-controls`, keyboard operation and a visible focus indicator. Optionally show the Item_Count.
    - Add `--chat-collapsed-width`, `--panel-transition-duration` (at most 200 ms) and the toggle tokens to `theme.css`.
    - _Requirements: 13.1, 13.7, 14.1, 14.2, 13.10, 16.1_

  - [x] 15.2 Wire open state, storage and layout
    - In `App.tsx`, load state once with `loadPanelState` (reading `window.localStorage` inside try/catch), keep it in `useReducer(panelReducer)` and save it in an effect. Design switches change neither the state nor the stored value.
    - Give `ChatPanel`, `WarningsPanel` and `ShoppingListPanel` `open` and `onToggle`. Hide the collapsed body with `hidden` and `inert`, and keep it mounted so the chat conversation, draft and in-flight request survive. Show the Item_Count in the Warnings and Shopping headers.
    - Add the `app-layout--chat-collapsed` modifier in `App.css` so the Chat_Column shrinks to `var(--chat-collapsed-width)` and the plan widens. Render the Collapsed_Bar. Keep the 800 px stacking, a reachable toggle and no overlap. Turn transitions off under the Reduced_Motion_Setting.
    - _Requirements: 13.2, 13.3, 13.4, 13.5, 13.6, 13.8, 13.9, 13.10, 14.1, 14.2, 14.3, 14.12, 16.2, 16.3, 16.4, 17.1, 17.2, 17.9_

  - [x] 15.3 Reopen the Warnings_Panel on new warnings
    - In `App.tsx`, keep the previous warnings as `{ placementId, kind }` pairs with the design id and a baseline flag.
    - On a new Check_Result for the same design, call `newWarnings(previous, next)` directly. If it returns an entry and the panel is collapsed, dispatch `open` for `warnings`. Add no `shouldReopen` function.
    - Treat the first Check_Result after a design switch or new design as a baseline only. Do nothing while the Check_Result is loading or has failed.
    - Never reopen the Shopping_Panel or Chat_Panel by themselves. Announce a reopen in a polite live region that names the Warnings panel and the new count. Do not move focus.
    - _Requirements: 14.4, 14.5, 14.6, 14.7, 14.8, 14.9, 14.10, 14.11_

  - [x] 15.4 Write panel behaviour tests
    - **Property 7: Warnings reopen depends only on new (placementId, kind) pairs**, as `frontend/src/plants/newWarnings.reopen.property.test.ts`, `numRuns: 20`.
    - Test that each panel collapses and expands with correct `aria-expanded` and `aria-controls`, that the collapsed body is out of the tab order, and that Warnings and Shopping show the count while collapsed.
    - Test that the chat keeps its draft and conversation through a collapse.
    - Test that the Warnings_Panel reopens only for a new pair, stays collapsed for a reorder, a higher count from repeated pairs and a lower count, and does not reopen on the first result after a design switch. Test that the Shopping_Panel and Chat_Panel never reopen, focus stays put, and the live region text is right.
    - Test that state is written under the storage key, read on load and unchanged by a design switch.
    - **Validates: Requirements 12.12, 12.13, 13.2, 13.3, 13.5, 13.7, 13.8, 14.2, 14.4, 14.5, 14.6, 14.8, 14.10, 14.11, 17.1, 17.2, 17.9**

  - [x] 15.5 Extend the layout tests
    - Extend `App.layout.test.tsx`, `App.layout.css.test.ts` and `App.layout.theme.css.test.ts` for the collapsed Chat_Panel. Keep every expanded-state assertion unchanged.
    - Test that the collapsed aside is narrower, the plan is wider, no regions overlap, and the 800 px stacking holds in both states.
    - Test that the collapsed rule uses `var(--chat-collapsed-width)`, and that the new tokens live only in `theme.css`.
    - _Requirements: 12.16, 13.4, 16.1, 16.2, 16.3, 16.4_

- [x] 16. Final checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run typecheck` in the root, `backend/` and `frontend/`. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 12.4, 12.11, 12.14, 16.6_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability.
- Checkpoints ensure incremental validation.
- Property tests validate the universal properties in the design. Unit and example tests cover specific cases and UI rendering.
- `PlanView.tsx`, `App.tsx` and `theme.css` are touched by several tasks, so those tasks run in separate waves.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "3.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "2.3", "3.2", "4.1"] },
    { "id": 2, "tasks": ["4.2", "5.1"] },
    { "id": 3, "tasks": ["5.2", "6.1"] },
    { "id": 4, "tasks": ["6.2"] },
    { "id": 5, "tasks": ["6.3", "7.1"] },
    { "id": 6, "tasks": ["7.2"] },
    { "id": 7, "tasks": ["8"] },
    { "id": 8, "tasks": ["9.1"] },
    { "id": 9, "tasks": ["9.2", "9.3", "10.1", "12.1"] },
    { "id": 10, "tasks": ["10.2", "11.1"] },
    { "id": 11, "tasks": ["11.2", "12.2"] },
    { "id": 12, "tasks": ["12.3"] },
    { "id": 13, "tasks": ["13"] },
    { "id": 14, "tasks": ["14.1"] },
    { "id": 15, "tasks": ["14.2"] },
    { "id": 16, "tasks": ["14.3", "15.1"] },
    { "id": 17, "tasks": ["15.2"] },
    { "id": 18, "tasks": ["15.3"] },
    { "id": 19, "tasks": ["15.4", "15.5"] },
    { "id": 20, "tasks": ["16"] }
  ]
}
```
