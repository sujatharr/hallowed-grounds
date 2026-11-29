# Implementation Plan: Haunted UI

## Overview

The design uses TypeScript, so all tasks are in TypeScript. Tasks follow the build order in `requirements.md` ("Build Order and Scope"): Core tasks 1 to 12, then Stretch tasks 13 to 19.

- Stretch tasks (13 to 19) have every sub-task marked optional with `*`, so the whole stretch block can be skipped. Build them only after task 12 passes.
- Pure logic goes in plain `.ts` files with no React import, with the test file next to it. Folders follow the layout in the structure rules (`frontend/src/plants/`, `plan/`, `chat/`, `api/`).
- Commands are `npm test` (single run, never watch mode), `npm run build` and `npm run typecheck`, run in the package under test (root, `backend/`, `frontend/`). No other command is used and no website is fetched without asking the user (Requirement 24.7, 24.12).
- Property tests use `numRuns: 20` when they build a Design or call the sun engine, and `numRuns: 100` for small pure functions (Requirement 24.10, 24.11). Each property test carries the comment `// Feature: haunted-ui, Property N: <text>`.
- Task 6.1 (the chat refresh regression test) MUST be written and pass against the CURRENT `useCheckResult` before task 6.7 touches the hook (Requirement 14.11, 23.9).
- Colours, fonts and spacing are defined only in `frontend/src/styles/theme.css`. Other styles use `var(--name)`.

## Tasks

- [x] 1. Warning effects, plant fill, tooltips and Legend (Requirements 4, 5, 6, 7)
  - [x] 1.1 Create the pure effect logic and the Warning_Kind list
    - Add the Warning_Kind list (and `WarningKind` type) to `frontend/src/api/types.ts` only
    - Create `frontend/src/plants/warningToEffect.ts` (`Effect`, `warningToEffect`) with the fixed mapping
    - Create `frontend/src/plants/plantFill.ts` (`plantFillFor`, scorch over sulk)
    - Create `frontend/src/plants/warningTooltip.ts` (`warningTooltipText`) and a `hasEyes(warnings)` predicate
    - Add a test that fails when a Warning_Kind has no mapping
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.10, 5.10, 6.1, 6.2_

  - [x] 1.2 Write property test for warningToEffect
    - **Property 1: warningToEffect is total, exact, and deterministic**
    - `numRuns: 100`
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8**

  - [x] 1.3 Write property test for plantFillFor
    - **Property 2: Plant_Fill priority**
    - `numRuns: 100`
    - **Validates: Requirements 5.3, 5.4, 5.6, 5.10**

  - [x] 1.4 Write property test for warningTooltipText
    - **Property 3: tooltip text contains every warning's message and detail**
    - `numRuns: 100`
    - **Validates: Requirements 6.1, 6.2**

  - [x] 1.5 Draw effects on the Plan_View and Warnings_Panel
    - Rewrite `placementMark` in `warningMarks.ts` to derive skull or "!" from `warningToEffect` (no duplicate mapping)
    - In `PlanView.tsx`, drive the plant fill class from `plantFillFor` (brown wilt with a different outline, translucent ghost), draw the eyes glyph beside the plant, and keep skull or "!" alongside the single fill
    - Add a tooltip with every warning message and detail, and an accessible text equivalent for each Effect
    - Draw effects only for warnings in the current Check_Result
    - Show the Effect glyph or name on each row of `WarningsPanel.tsx`
    - Add the fill, eyes and mark styles to the stylesheet using `var(--name)` only
    - _Requirements: 4.9, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_

  - [x] 1.6 Add Legend entries and swatch fidelity
    - Create `frontend/src/plan/legendEntries.ts` (`legendEntriesFor`, stable order, `eyes` text says "enclosure")
    - Render Legend swatches for structures, house, netted enclosure mesh and Protected marker with the same CSS classes or tokens as the Plan_View; the house swatch is not white
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8_

  - [x] 1.7 Write property test for legendEntriesFor
    - **Property 4: legend entries are exactly the effects present**
    - `numRuns: 100`
    - **Validates: Requirements 7.1, 7.2**

  - [x] 1.8 Write unit tests for effects, Warnings_Panel and Legend
    - Test PlanView effects, tooltip, accessible text, no effect without a warning, Warnings_Panel rows, Legend omission and wording, swatch class sharing
    - _Requirements: 5.1, 5.2, 5.5, 5.7, 5.8, 5.9, 6.3, 6.4, 6.6, 7.2, 7.3, 7.4, 7.7, 7.8_

- [x] 2. Checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run typecheck` in `frontend/`. Ensure all tests pass, ask the user if questions arise.

- [x] 3. Plan_View and form polish (Requirements 10, 11, 12, 13)
  - [x] 3.1 Create the pure north label function
    - Create `frontend/src/plan/northLabel.ts` (`northLabelPlacement`, rotation always 0, constant distance)
    - _Requirements: 10.4, 10.5_

  - [x] 3.2 Create the pure Label_Fitter
    - Create `frontend/src/plan/labelFitter.ts` (`fitLabel`, `resolveLabelOverlaps`)
    - _Requirements: 11.1, 11.7, 11.8_

  - [x] 3.3 Create the pure error message mapping and use it in the API client
    - Create `frontend/src/api/errorMessage.ts` (`mapErrorMessage`) with plain 404 (design and item), 400, 502 and 503 messages, no raw ids, no "404" or "not_found", no joined duplicate text
    - Refactor `statusError` in `frontend/src/api/client.ts` to call it
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5_

  - [x] 3.4 Reset the new-design form after a successful creation
    - In `NewDesignForm.tsx`, reset every field and clear any error message on success; keep values on failure
    - _Requirements: 12.1, 12.2, 12.3_

  - [x] 3.5 Write property test for northLabelPlacement
    - **Property 7: north label is always upright and at a constant distance**
    - `numRuns: 100`
    - **Validates: Requirements 10.2, 10.3, 10.5**

  - [x] 3.6 Write property test for fitLabel
    - **Property 8: label fitting is deterministic, prefers full over shortened over hidden correctly, and never lengthens**
    - `numRuns: 100`
    - **Validates: Requirements 11.2, 11.3, 11.4, 11.7, 11.8**

  - [x] 3.7 Write property test for resolveLabelOverlaps
    - **Property 9: label overlap resolution always keeps the larger item**
    - `numRuns: 100`
    - **Validates: Requirements 11.6**

  - [x] 3.8 Write property test for mapErrorMessage
    - **Property 10: error message mapping never leaks raw status tokens and never duplicates backend text**
    - `numRuns: 100`
    - **Validates: Requirements 13.1, 13.2, 13.3, 13.4**

  - [x] 3.9 Wire the north label and label fitting into the Plan_View
    - Draw the "N" outside the rotated compass group using `northLabelPlacement`
    - Use `fitLabel` and `resolveLabelOverlaps` for bed, structure and plant labels; a shortened or hidden label keeps a `<title>` tooltip and `aria-label` with the full name
    - Make sure the herb bed, its enclosure and the Protected marker show no overlapping labels
    - _Requirements: 10.1, 10.2, 10.3, 11.2, 11.3, 11.4, 11.5, 11.6, 11.9_

  - [x] 3.10 Write unit tests for the form reset, plain errors and Plan_View labels
    - Test form reset on success and keep on failure, the 404 and 400/502/503 messages shown, the upright "N", and the herb bed labels
    - _Requirements: 10.2, 11.5, 11.9, 12.1, 12.2, 12.3, 13.1, 13.2, 13.4_

- [x] 4. Chat tool steps (Requirement 28)
  - [x] 4.1 Create the pure tool label and step summary functions
    - Create `frontend/src/chat/toolLabel.ts` (ten labels, own-property lookup, fallback "Used a tool")
    - Create `frontend/src/chat/stepSummary.ts` (`stepCountText`, `summariseSteps`, `lastFailed` only from the last step)
    - _Requirements: 28.1, 28.2, 28.3, 28.4, 28.5, 28.9, 28.10, 28.11, 28.12, 28.13, 28.22, 28.23, 28.25_

  - [x] 4.2 Store tool steps per reply in the conversation state
    - In `conversation.ts`, add the Frontend-only `ConversationMessage` with optional `toolCalls`, let `receive_reply` carry them, and add `toWireMessages`
    - In `useChat.ts`, remove the single `toolSteps` state, build the `POST /api/chat` body with `toWireMessages`, and store no steps for a stale response; reset discards all steps
    - _Requirements: 28.26, 28.27, 28.28, 28.29_

  - [x] 4.3 Write property test for toolLabel totality
    - **Property 24: toolLabel is total and deterministic**
    - `numRuns: 100`
    - **Validates: Requirements 28.4, 28.5**

  - [x] 4.4 Write property test for toolLabel mapping
    - **Property 25: toolLabel maps registered tools to their label and everything else to the fallback**
    - `numRuns: 100`
    - **Validates: Requirements 28.1, 28.2, 28.3**

  - [x] 4.5 Write property test for summariseSteps
    - **Property 26: step summary count text and last-step rule**
    - `numRuns: 100`
    - **Validates: Requirements 28.9, 28.10, 28.11, 28.12, 28.13, 28.22, 28.23, 28.25**

  - [x] 4.6 Write property test for toWireMessages
    - **Property 27: wire messages carry only role and content**
    - `numRuns: 100`
    - **Validates: Requirements 28.27**

  - [x] 4.7 Build the Step_Summary component and use it in the Chat_Panel
    - Create `frontend/src/chat/ToolStepsSummary.tsx`: a `button` with `aria-expanded`, "▸" or "▾" hidden from assistive technology, "1 step" or "N steps", visually-hidden "last step failed", collapsed by default, local state per reply
    - Expanded list shows every step in order with "✓" or "✗" (hidden from assistive technology), the `toolLabel`, and visually-hidden "succeeded" or "failed"
    - Update `ChatPanel.tsx` to remove its own `toolLabel` and the "(ok)" and "(error)" text, and to render one summary per assistant reply from `m.toolCalls`
    - Add `--color-chat-steps-ok` and `--color-chat-steps-failed` tokens to `theme.css`, a visually-hidden class and a failed modifier class in `ChatPanel.css` using `var(--name)` only, and scope any expand animation to `prefers-reduced-motion: no-preference`
    - _Requirements: 28.1, 28.6, 28.7, 28.8, 28.9, 28.10, 28.14, 28.15, 28.16, 28.17, 28.18, 28.19, 28.20, 28.21, 28.22, 28.23, 28.24, 28.25, 28.26, 28.30_

  - [x] 4.8 Replace the old Chat_Panel tests with tests for Requirement 28
    - Remove assertions on "(ok)", "(error)", the "Tool steps" list label, the raw-name fallback and last-reply-only steps
    - Test one summary per reply with steps and none for zero steps, "1 step" and "N steps", collapsed default, `aria-expanded` with click, Enter and Space, independent summaries, failed class and "last step failed" only when the last step failed, errors in the expanded list, earlier replies keep their summary, reset and stale response store no steps, request body has only `role` and `content`
    - _Requirements: 28.6, 28.7, 28.9, 28.10, 28.11, 28.12, 28.14, 28.15, 28.17, 28.18, 28.19, 28.20, 28.21, 28.22, 28.23, 28.25, 28.26, 28.27, 28.28, 28.29, 28.31_

- [x] 5. Checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run typecheck` in `frontend/`. Ensure all tests pass, ask the user if questions arise.

- [x] 6. Refresh after chat changes and one fetch per switch (Requirements 23, 14)
  - [x] 6.1 Write the chat refresh regression test FIRST and run it against the current code
    - Create `frontend/src/App.chatRefresh.regression.test.tsx` with a mocked `postChat` and a mocked check endpoint
    - Four cases: a removal reply, a pets-change reply, a placement reply, and a generic reply whose `design` differs from the current one; each asserts the Warnings_Panel shows the new warnings after the reply resolves
    - Run `npm test` in `frontend/` and confirm the test PASSES against the unchanged `useCheckResult`. Do NOT edit `useCheckResult.ts` in this task. If the test fails, stop and report to the user
    - _Requirements: 14.11, 23.5, 23.9, 23.10_

  - [x] 6.2 Write the diagnostic tests for hypotheses A and B and record the findings
    - Create `backend/test/chat.finalGetDesignFails.test.ts`: `get_design` fails on the post-loop lookup, and the route still returns 200 with `design: null`
    - Create `frontend/src/App.staleAfterChat.test.tsx`: a chat request in flight while the conversation counter changes
    - Run both with `npm test` and append the results to the "Chat refresh root cause" section of `requirements.md` (confirmed reachable, ruled out, still open)
    - _Requirements: 23.1_

  - [x] 6.3 Create the Design_Id_Guard and the design content comparison
    - Create `frontend/src/api/requestGuard.ts` (`isFreshResponse`, `RequestTag`)
    - Create `frontend/src/plants/designContentEqual.ts` (`designContentEqual`: ids, beds, structures, placements, pets, location and `northAngle`)
    - _Requirements: 14.4, 14.6, 14.9_

  - [x] 6.4 Create the design-changing tool detection
    - Create `frontend/src/chat/designChangeDetection.ts` (`DESIGN_CHANGING_TOOLS`, `changedDesign`)
    - _Requirements: 23.2, 23.7_

  - [x] 6.5 Write property test for isFreshResponse
    - **Property 11: Design_Id_Guard accepts only on a double match**
    - `numRuns: 100`
    - **Validates: Requirements 14.4, 14.6, 22.4, 23.6**

  - [x] 6.6 Write property test for designContentEqual
    - **Property 23: design content comparison reports "unchanged" only for equal designs**
    - `numRuns: 20`
    - **Validates: Requirements 14.8, 14.9**

  - [x] 6.7 Write property test for changedDesign
    - **Property 21: design-changing tool detection matches the literal definition**
    - `numRuns: 100`
    - **Validates: Requirements 23.7**

  - [x] 6.8 Fix the double fetch with a narrow change to the fetch condition
    - In `useCheckResult.ts`, keep a ref to the design (id and content) behind the latest check request and skip a request only when `designContentEqual` reports it unchanged
    - Change only that condition. Leave response handling, `retry` and the loading and error state as they are, and keep the refetch on a new design object with different content
    - Re-run the regression test from 6.1 and confirm it still passes
    - _Requirements: 14.1, 14.2, 14.3, 14.5, 14.7, 14.8, 14.10, 14.11, 23.11_

  - [x] 6.9 Apply the Design_Id_Guard to check and design fetch responses
    - In `useCheckResult.ts`, apply `isFreshResponse` together with the existing sequence check, using a per-kind Request_Sequence ref; discard stale responses silently
    - Re-run the regression test from 6.1
    - _Requirements: 14.4, 23.6_

  - [x] 6.10 Refetch the design when a chat turn changed it but returned no design
    - In `useChat.ts` and `App.tsx`: when `response.design` is `null` and `changedDesign(response.toolCalls)` is true, call `getDesign(designId)` then let the check refetch run once
    - Apply `isFreshResponse` to chat and design fetch responses, each with its own Request_Sequence
    - When the post-chat check fetch fails, show the plain error with Retry and not the old warnings
    - _Requirements: 23.2, 23.3, 23.4, 23.5, 23.6, 23.8_

  - [x] 6.11 Write unit tests for one fetch per switch and the chat refresh paths
    - Test exactly one check request on a design switch and on a new design, a refetch on a new design object with different content, a skip only when id and content are unchanged, Retry sends one request, stale responses discarded
    - Test the `design: null` path (GET design then one check), a failed post-chat check shows an error with Retry
    - _Requirements: 14.1, 14.2, 14.3, 14.5, 14.7, 14.8, 23.4, 23.6, 23.8_

- [x] 7. Checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run typecheck` in `frontend/` and `npm test` in `backend/`. Ensure all tests pass, ask the user if questions arise.

- [x] 8. Night palette, fog and reduced motion (Requirements 1, 2, 3)
  - [x] 8.1 Define the night palette and fonts in the Theme_File
    - In `theme.css`, define every colour, font and spacing value as a `:root` variable, add `--font-heading` (gothic display font, generic fallback) and a readable body font
    - Use tokens only for the background, panels and canvas; check text and warning text for a 4.5:1 contrast ratio and adjust values
    - Replace any literal colour in other stylesheets and components with `var(--name)`, apart from the 800 px breakpoint
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_

  - [x] 8.2 Add the fog layer and the reduced-motion handling
    - Create `frontend/src/plan/FogLayer.tsx` drawn behind the lot, with `pointer-events: none` and `aria-hidden="true"`; render it in `PlanView.tsx` as the first layer
    - Create `frontend/src/plan/useReducedMotion.ts`; scope every moving, fading or pulsing animation and transition under `prefers-reduced-motion: no-preference`, so the fog is static and zoom and pan apply immediately otherwise
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4_

  - [x] 8.3 Write unit tests for theme tokens, fog and reduced motion
    - Test the fog is first in the SVG, ignores pointer events and is `aria-hidden`; a test scans the stylesheets for literal colours; the animation rules sit under the `no-preference` query
    - _Requirements: 1.6, 2.1, 2.2, 2.3, 3.1, 3.3_

- [x] 9. Winter shadows and the Season_Toggle (Requirements 8, 9)
  - [x] 9.1 Add `winterShadows` to the MCP server
    - Create `src/sun/winterShadows.ts` (`StructureShadow`, `winterShadowsFor`): 21 June sample with the highest altitude, `shadowPolygon` and `resolveHeight` as the sun-hours path uses, no entry for enclosure types, empty polygons when no sun sample is up or the height is 0
    - Add `winterShadows` to `CheckResult` in `src/checkDesign.ts` and to `CheckResultSchema` in `src/outputSchemas.ts`; keep every existing field
    - Leave `handleCheckDesign` in the Backend unchanged
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.12_

  - [x] 9.2 Add the frontend type and the season reducer
    - Add `StructureShadow` and optional `winterShadows` to `frontend/src/api/types.ts`, with a comment naming the source files
    - Create `frontend/src/plan/season.ts` (`Season`, `SeasonAction`, `seasonReducer`, `INITIAL_SEASON`)
    - _Requirements: 8.10, 8.11, 9.2, 9.9, 9.10_

  - [x] 9.3 Write property test for winterShadowsFor
    - **Property 5: winterShadows excludes enclosures and matches shadowPolygon at the highest-altitude 21 June sample**
    - `numRuns: 20`
    - **Validates: Requirements 8.2, 8.4, 8.5, 8.12**

  - [x] 9.4 Write unit tests for the MCP output and Backend passthrough
    - Update existing `check_design` tests for the new field, test that the output schema accepts it, and test that `GET /api/designs/:id/check` forwards `winterShadows` unchanged
    - Run `npm test` in the root and in `backend/`
    - _Requirements: 8.1, 8.6, 8.7, 8.8_

  - [x] 9.5 Write property test for seasonReducer
    - **Property 6: season reducer always yields a valid season, and design_changed always resets to summer**
    - `numRuns: 100`
    - **Validates: Requirements 9.9, 9.10**

  - [x] 9.6 Add the Season_Toggle and Shadow_Layer to the Plan_View
    - Add a keyboard-operable Summer/Winter toggle with `aria-pressed`, starting on Summer, reset on a design change
    - Draw the Shadow_Layer from `winterShadows` only in Winter, above the lot and beds and below labels, effects and marks, with `pointer-events: none`; draw no polygon computed in the browser
    - Show the Legend row "21 June, around midday" in Winter, and a plain "winter shadows unavailable" message when the field is missing
    - _Requirements: 8.9, 8.11, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.10_

  - [x] 9.7 Write unit tests for the Season_Toggle and Shadow_Layer
    - Test default Summer with no shadows, Winter shows polygons, layer order, keyboard operation and `aria-pressed`, the Legend row, the unavailable message, and the reset on a design change
    - _Requirements: 9.1, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.10, 8.11_

- [x] 10. Checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run typecheck` in the root, `backend/` and `frontend/`. Ensure all tests pass, ask the user if questions arise.

- [x] 11. Zoom and pan (Requirements 15, 16, 17)
  - [x] 11.1 Create the zoom maths and compose the viewport with the base transform
    - Create `frontend/src/plan/zoomMaths.ts` (`Viewport`, `ZOOM_MIN`, `ZOOM_MAX`, `DEFAULT_VIEWPORT`, `zoomAround`, `panBy`, `fitViewport`)
    - Add `withViewport` to `transform.ts`; the base scale stays in `transform.ts`
    - _Requirements: 15.7, 16.1, 16.8_

  - [x] 11.2 Write property test for zoom anchoring
    - **Property 12: zoom keeps the anchored plan point under the pointer**
    - `numRuns: 100`
    - **Validates: Requirements 16.2**

  - [x] 11.3 Write property test for the zoom range
    - **Property 13: zoom factor is always within range**
    - `numRuns: 100`
    - **Validates: Requirements 16.3**

  - [x] 11.4 Write property test for the zoom round trip
    - **Property 14: zoom in then out round-trips when not clamped**
    - `numRuns: 100`
    - **Validates: Requirements 16.4**

  - [x] 11.5 Write property test for Fit
    - **Property 15: Fit keeps every lot vertex inside the panel, and is idempotent**
    - `numRuns: 100`
    - **Validates: Requirements 16.5, 16.6**

  - [x] 11.6 Write property test for a degenerate lot
    - **Property 16: degenerate lot boundary yields the default viewport**
    - `numRuns: 100`
    - **Validates: Requirements 16.7**

  - [x] 11.7 Create the viewport hook
    - Create `frontend/src/plan/useViewport.ts`: state, fixed-step `zoomIn`, `zoomOut`, `fit`, and a Fit whenever `design.id` changes
    - _Requirements: 15.3, 15.4, 15.5, 15.6, 15.8_

  - [x] 11.8 Wire zoom and pan into the Plan_View
    - Wheel and pinch zoom around the pointer, drag on empty space to pan, "+", "−" and "Fit" native buttons with accessible names
    - Keep label font, skull, "!" , eyes and stroke widths constant in screen pixels; scale geometry and shadows; feed `baseScale * zoom` to the scale bar; re-run the Label_Fitter on viewport change
    - Render the compass, scale bar, Legend, Season_Toggle and zoom buttons as fixed overlays outside the pannable group
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.8, 15.9, 17.1, 17.2, 17.3, 17.4, 17.5, 17.6_

  - [x] 11.9 Write unit tests for the zoom and pan wiring
    - Test wheel zoom, drag pan, button steps, Fit, Fit on design change, scale bar length after zoom, constant mark size, fixed overlays, and immediate changes under reduced motion
    - _Requirements: 3.4, 15.1, 15.2, 15.3, 15.6, 15.8, 17.1, 17.3, 17.5, 17.6_

- [x] 12. Checkpoint - Core complete, ensure all tests pass
  - Run `npm test`, `npm run typecheck` and `npm run build` in the root, `backend/` and `frontend/`. Ensure all tests pass, ask the user if questions arise. Stretch tasks 13 to 19 start only after this passes.

- [x] 13. Stretch: remove_item error code, clear_plants tool and Backend endpoints (Requirement 21)
  - [x] 13.1 Surface the `remove_item` error code through the MCP server and the Backend types
    - Add an optional `code` to `errorResult` in `src/response.ts` that sets `_meta: { code }`; results without a code stay unchanged
    - In `src/server.ts`, let `mutate` pass a failure `kind` on as the code (`item_not_found`) and let `loadFailure` set `design_not_found`, keeping the `NOT_FOUND:` text prefix and the existing message text
    - Add `_meta?: { code?: string }` to `McpCallResult` in `backend/src/mcp/types.ts` and create `backend/src/mcp/errorCode.ts` (`errorCode`)
    - _Requirements: 21.17, 21.18, 21.19, 21.20_

  - [x] 13.2 Add the `clear_plants` operation and tool
    - Add `clearPlacements` to `src/operations.ts` and register `clear_plants` in `src/server.ts` through `mutate`, one atomic save
    - Do NOT add `clear_plants` to `DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`
    - _Requirements: 21.1, 21.2, 21.3_

  - [x] 13.3 Add the two Backend routes
    - In `backend/src/routes/designs.ts`, add `handleRemoveItem` (`DELETE /api/designs/:id/items/:itemId`) and `handleClearPlants` (`POST /api/designs/:id/clear-plants`) following `handleSetPets`
    - Validate the design id with `DESIGN_ID_PATTERN`; validate the item id with the existing `remove_item` validator, exported as a shared helper if needed, with no second check
    - Decide the two 404 cases only from `errorCode` (`item_not_found` and `design_not_found`), never from message text; use 503 for an unavailable server, 502 with the 5 second timeout for failures, and `toErrorBody` for every error body
    - Register both routes in `backend/src/app.ts`
    - _Requirements: 21.4, 21.5, 21.6, 21.7, 21.8, 21.9, 21.10, 21.11, 21.12, 21.13, 21.14, 21.15, 21.16, 21.18, 24.9_

  - [x] 13.4 Write property test for clearPlacements
    - **Property 20: clearPlacements removes exactly the plant placements, and is idempotent**
    - `numRuns: 20`
    - **Validates: Requirements 20.6, 21.1, 21.2**

  - [x] 13.5 Write the error code round-trip test
    - With the real MCP SDK client against `createServer` (in-process transport), assert `_meta.code` survives for both `remove_item` failures and the message text is unchanged; if it does not survive, switch to `structuredContent: { code }` and update `errorCode`
    - _Requirements: 21.17, 21.19, 21.20_

  - [x] 13.6 Write route and allowlist tests
    - Test 200, 400 (design id and item id), 404 by code for design and for item, a message containing "not found" without a code does not give 404, 503 and 502 for both routes, and that `clear_plants` is not in the default Tool_Allowlist and not in the Groundskeeper tools
    - Run `npm test` in the root and in `backend/`
    - _Requirements: 21.3, 21.4, 21.5, 21.6, 21.8, 21.9, 21.10, 21.11, 21.12, 21.13, 21.14, 21.15, 21.18_

- [x] 14. Stretch: select an item (Requirement 18)
  - [x] 14.1 Create the selection logic and size text
    - Create `frontend/src/plan/selection.ts` (`hitTest`, `selectionStillValid`) and `frontend/src/plan/selectionSizeText.ts` (`sizeText`, `plantSizeText`)
    - _Requirements: 18.4, 18.5, 18.6, 18.9, 18.10, 18.12_

  - [x] 14.2 Add selection to the Plan_View
    - Click selects, empty click and Escape clear, outline not by colour alone, keyboard reachable items, no selection change after a pan drag
    - Create `frontend/src/plan/SelectionPanel.tsx` showing name and size
    - _Requirements: 18.1, 18.2, 18.3, 18.7, 18.8, 18.10, 18.11, 18.13_

  - [x] 14.3 Write property test for hitTest
    - **Property 17: hit testing always prefers plant, then bed, then structure, among overlapping items**
    - `numRuns: 20`
    - **Validates: Requirements 18.1, 18.9**

  - [x] 14.4 Write property test for sizeText
    - **Property 18: selection size text never exceeds its "about" qualifier incorrectly**
    - `numRuns: 100`
    - **Validates: Requirements 18.4, 18.5**

  - [x] 14.5 Write unit tests for selection
    - Test click, empty click, Escape, outline, panel text, keyboard selection, clearing on a design change and on a removed item, no change on drag
    - _Requirements: 18.1, 18.2, 18.3, 18.7, 18.8, 18.10, 18.11, 18.13_

- [x] 15. Stretch: remove the selected item and clear plants (Requirements 19, 20, 22)
  - [x] 15.1 Add the client calls and counting helpers
    - Add `removeItem` and `clearPlants` to `frontend/src/api/client.ts`, using `mapErrorMessage`
    - Add `plantsInBed` and `bedsProtectedBy` as pure functions
    - _Requirements: 19.2, 19.10, 20.4_

  - [x] 15.2 Write property test for the counting helpers
    - **Property 19: plants-in-bed and beds-losing-protection counts match the literal definition**
    - `numRuns: 20`
    - **Validates: Requirements 19.4, 19.5, 19.8, 19.9, 19.10**

  - [x] 15.3 Create the confirm dialog
    - Create `frontend/src/plan/ConfirmDialog.tsx`: keyboard operable, focus moves in on open and returns to the Selection_Panel on close
    - _Requirements: 19.13_

  - [x] 15.4 Wire Remove, Delete key and Clear plants
    - "Remove" and the Delete key (not in a text field); a plant or non-enclosure structure is removed directly; a bed or an enclosure first shows the dialog with plant or protection counts, including the zero cases; cancel sends nothing and keeps the Selection
    - "Clear plants" button, disabled with no placements and while a request is in flight, with a dialog stating the count
    - Disable "Remove" while in flight; on failure show a plain error and keep the design and Selection
    - On success replace the design, fetch one new Check_Result, clear a removed Selection, and apply `isFreshResponse` with its own Request_Sequence
    - _Requirements: 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7, 19.8, 19.9, 19.11, 19.12, 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.7, 20.8, 22.1, 22.2, 22.3, 22.4, 22.5_

  - [x] 15.5 Write unit tests for removal and clearing
    - Test each dialog text, cancel, confirm, in-flight disable, failure message, Warnings_Panel and shopping list refresh, stale response discarded, Selection cleared
    - _Requirements: 19.4, 19.5, 19.7, 19.8, 19.9, 19.11, 19.12, 20.2, 20.3, 20.5, 20.7, 20.8, 22.3, 22.4, 22.5_

- [x] 16. Stretch: double-click zoom to a bed (Requirement 27)
  - [x] 16.1 Zoom to a bed on double-click
    - Add `zoomToBox` to `zoomMaths.ts` (clamped to the zoom limits) and use it from a bed double-click in `PlanView.tsx`, applied immediately under reduced motion
    - _Requirements: 27.1, 27.2, 27.3_

  - [x] 16.2 Write unit tests for double-click zoom
    - Test the bed fills the panel with a margin, the zoom limits hold, and the change is immediate under reduced motion
    - _Requirements: 27.1, 27.2, 27.3_

- [x] 17. Stretch: reveal animation for a new warning (Requirement 25)
  - [x] 17.1 Create the new-warning detection
    - Create `frontend/src/plants/newWarnings.ts` comparing two warning lists by `placementId` and `kind`
    - _Requirements: 25.5_

  - [x] 17.2 Write property test for new-warning detection
    - **Property 22: new-warning detection is exactly the set difference by placementId and kind**
    - `numRuns: 100`
    - **Validates: Requirements 25.5**

  - [x] 17.3 Play the reveal on new effects
    - In `PlanView.tsx`, add a reveal of at most 1 second on new effects for the same design, none after a design switch, and none (effect shown at once) under reduced motion; styles use `var(--name)` only
    - _Requirements: 25.1, 25.2, 25.3, 25.4_

  - [x] 17.4 Write unit tests for the reveal
    - Test the reveal class on a new warning, none on a different design, none under reduced motion
    - _Requirements: 25.1, 25.3, 25.4_

- [x] 18. Stretch: day and night toggle (Requirement 26)
  - [x] 18.1 Add the Day/Night toggle
    - Define the day palette only as CSS variables in `theme.css`, add a toggle starting on Night, store the choice in browser storage and restore it on reload
    - Keep the same effects, tooltips and Legend entries, a subtle fog behind labels, and 4.5:1 text contrast
    - _Requirements: 26.1, 26.2, 26.3, 26.4, 26.5, 26.6_

  - [x] 18.2 Write unit tests for the Day/Night toggle
    - Test the default Night, switching to Day, restore from storage, and the unchanged effects and Legend
    - _Requirements: 26.1, 26.2, 26.3, 26.5, 26.6_

- [x] 19. Final checkpoint - Ensure all tests pass
  - Run `npm test`, `npm run typecheck` and `npm run build` in the root, `backend/` and `frontend/`. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional. Core test tasks can be skipped for a faster MVP. Every sub-task of the stretch tasks 13 to 19 is marked `*`, so the whole stretch block is optional.
- Each task references specific requirements for traceability.
- Checkpoints ensure incremental validation.
- Property tests validate the universal correctness properties in the design. Unit tests validate specific examples and edge cases.
- Property 5 uses the sun engine and Designs, so it uses 20 runs for Windows timeouts.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4", "1.5"] },
    { "id": 2, "tasks": ["1.6"] },
    { "id": 3, "tasks": ["1.7", "1.8"] },
    { "id": 4, "tasks": ["2"] },
    { "id": 5, "tasks": ["3.1", "3.2", "3.3", "3.4", "4.1", "4.2"] },
    { "id": 6, "tasks": ["3.5", "3.6", "3.7", "3.8", "3.9", "4.3", "4.4", "4.5", "4.6", "4.7"] },
    { "id": 7, "tasks": ["3.10", "4.8"] },
    { "id": 8, "tasks": ["5"] },
    { "id": 9, "tasks": ["6.1", "6.2", "6.3", "6.4"] },
    { "id": 10, "tasks": ["6.5", "6.6", "6.7", "6.8"] },
    { "id": 11, "tasks": ["6.9", "6.10"] },
    { "id": 12, "tasks": ["6.11"] },
    { "id": 13, "tasks": ["7"] },
    { "id": 14, "tasks": ["8.1"] },
    { "id": 15, "tasks": ["8.2"] },
    { "id": 16, "tasks": ["8.3", "9.1", "9.2"] },
    { "id": 17, "tasks": ["9.3", "9.4", "9.5", "9.6"] },
    { "id": 18, "tasks": ["9.7"] },
    { "id": 19, "tasks": ["10"] },
    { "id": 20, "tasks": ["11.1"] },
    { "id": 21, "tasks": ["11.2", "11.3", "11.4", "11.5", "11.6", "11.7"] },
    { "id": 22, "tasks": ["11.8"] },
    { "id": 23, "tasks": ["11.9"] },
    { "id": 24, "tasks": ["12"] },
    { "id": 25, "tasks": ["13.1", "14.1", "15.1", "17.1"] },
    { "id": 26, "tasks": ["13.2", "14.2", "15.2", "15.3", "17.2"] },
    { "id": 27, "tasks": ["13.3", "14.3", "14.4", "16.1"] },
    { "id": 28, "tasks": ["13.4", "13.5", "13.6", "14.5", "15.4", "16.2"] },
    { "id": 29, "tasks": ["15.5", "17.3", "18.1"] },
    { "id": 30, "tasks": ["17.4", "18.2"] },
    { "id": 31, "tasks": ["19"] }
  ]
}
```
