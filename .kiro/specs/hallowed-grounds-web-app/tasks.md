# Implementation Plan: Hallowed Grounds Web App

## Overview

The web app is built in `frontend/` with React 19, TypeScript and Vite. The work goes bottom-up: scaffold and theme, then the pure and API layers (types, errors, client, plan transform), then the plan view, the chat state and panel, the header, and finally the App layout and accessibility. Each step is wired into the previous ones, so nothing is left orphaned. Test sub-tasks are optional (marked `*`). Property tests follow the numbered properties in the design.

## Tasks

- [x] 1. Project scaffold and theme file
  - [x] 1.1 Scaffold the `frontend/` project
    - Create `frontend/package.json` with scripts `dev`, `build`, `test` (`vitest run`) and `typecheck` (`tsc --noEmit`), and `"engines": { "node": ">=22.22.2" }`.
    - Add dependencies with `^` ranges: `react` and `react-dom` 19, `vite` 8, `@vitejs/plugin-react` 6, `vitest` 5, `@testing-library/react` 16, `@testing-library/dom` 10, `jsdom` 31, `fast-check` 4, plus TypeScript and `@types/react`, `@types/react-dom`. Re-check each with `npm view <package> version engines peerDependencies` at install time and keep Vite, plugin-react and Vitest on compatible majors.
    - Create `vite.config.ts` (React plugin, `/api` proxy to `http://localhost:3000`, Vitest with `jsdom` environment and `src/test/setup.ts`), `tsconfig.json`, `index.html` and a minimal `src/main.tsx`.
    - **Node version note:** Vite 8, Vitest 5 and jsdom 31 need Node 22.22.2 or newer (or 24.15+). The user's machine runs Node 20.16.0, which is too old, so `npm install`, `npm test` and `npm run dev` will not work until Node is upgraded. If upgrading is not possible, use the fallback versions Vite 7, Vitest 3 or 4 and an older jsdom (check their engines with `npm view` first) and record the change in `design.md`.
    - Record in `design.md` if any dependency forces React 18 (Requirement 1.7). None is expected.
    - Do not import anything from outside `frontend/`.
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.7, 1.9, 12.1_

  - [x] 1.2 Create the Theme_File and test setup
    - Create `src/styles/theme.css` with all colours, font families, font sizes and spacing as custom properties on `:root`, including `--surface-mulch`, `--surface-gravel`, `--color-lawn`, `--color-lot-outline`, `--color-scale-bar` and `--color-compass`.
    - Import `theme.css` in `src/main.tsx`.
    - Create `src/test/setup.ts` for React Testing Library and jsdom (including a `ResizeObserver` stub).
    - _Requirements: 11.1, 11.3, 11.4, 12.1_

- [x] 2. API types, errors and client
  - [x] 2.1 Create `src/api/types.ts`
    - Define `Point`, `Surface`, `Bed`, `Structure`, `PlantPlacement`, `Design`, `DesignSummary`, `ToolCallRecord`, `ChatResponse` and `ChatMessage` as in the design.
    - Start the file with a comment naming the sources it mirrors: `src/types.ts` and `backend/src/agent/types.ts`.
    - _Requirements: 1.8, 1.9_

  - [x] 2.2 Implement `ApiError` and `Api_Client`
    - Create `src/api/errors.ts` with `ApiErrorKind` and `ApiError`, plus the default message per status.
    - Create `src/api/client.ts` with `getDesigns`, `getDesign`, `createDesign` and `postChat`, all through one `request` helper that only uses `/api/...` paths.
    - Map network failure, 400, 404, 502, 503, other non-2xx and an unreadable 2xx body to `ApiError`. Include the body's `error` text for 400 and 404, use fixed copy for 502 and 503, and fall back to the default message when the `error` string is missing.
    - Never throw anything other than `ApiError`.
    - _Requirements: 1.4, 4.2, 7.1, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10_

  - [x] 2.3 Write property test for Api_Client failures
    - **Property 8: Every non-2xx Api_Client failure path yields an ApiError, never another throwable**
    - Use a mocked `fetch` in `src/api/client.property.test.ts`.
    - **Validates: Requirements 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9**

  - [x] 2.4 Write property test for default messages
    - **Property 9: Missing or unreadable `error` field always falls back to the default message for that status**
    - Add to `src/api/client.property.test.ts`.
    - **Validates: Requirements 10.10**

  - [x] 2.5 Write unit tests for Api_Client error handling
    - In `src/api/client.test.ts`, with a mocked `fetch`, cover statuses 400, 404, 502, 503, another non-2xx status, a network failure and an unreadable 2xx body.
    - Check the request body of `createDesign` and `postChat`.
    - _Requirements: 4.2, 7.1, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.10, 12.5_

- [x] 3. Plan transform
  - [x] 3.1 Implement `Plan_Transform`
    - Create `src/plan/transform.ts` with `BoundingBox`, `PanelSize`, `PlanTransformResult`, `PlanTransformOutcome` and `createPlanTransform(box, panel, margin)`.
    - Use one scale for both axes, centre the fitted lot, flip y, and provide `toPlan` as the inverse.
    - Return `{ ok: false, error }` for a non-finite or non-positive box size, or a panel with no positive size after the margin. Never throw.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.9_

  - [x] 3.2 Write unit tests for the transform
    - In `src/plan/transform.test.ts`: plan (0,0) maps to the bottom-left of the fitted lot, larger y maps to smaller screen y, the lot fits inside the panel minus the margin, and the error result for a zero-width box and a margin larger than the panel.
    - _Requirements: 5.4, 5.5, 5.7, 5.9, 12.2_

  - [x] 3.3 Write property test for the round trip
    - **Property 1: Plan point round-trip through the transform**
    - In `src/plan/transform.property.test.ts`.
    - **Validates: Requirements 5.8, 12.3**

  - [x] 3.4 Write property test for margin containment
    - **Property 2: Points inside the lot stay inside the panel margin**
    - Add to `src/plan/transform.property.test.ts`.
    - **Validates: Requirements 5.7**

  - [x] 3.5 Write property test for axis direction
    - **Property 3: Larger plan y always maps to smaller or equal screen y, larger plan x to larger or equal screen x**
    - Add to `src/plan/transform.property.test.ts`.
    - **Validates: Requirements 5.5, 5.6**

  - [x] 3.6 Write property test for invalid geometry
    - **Property 4: Invalid geometry always produces an error result, never a thrown exception or NaN**
    - Add to `src/plan/transform.property.test.ts`.
    - **Validates: Requirements 5.9**

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Scale bar and PlanView
  - [x] 5.1 Implement the scale bar helper
    - Create `src/plan/scaleBar.ts` with `SCALE_BAR_OPTIONS` and `pickScaleBarLength(panelWidthPx, scale)`: the largest option whose pixel length is at most a quarter of the panel width, or the smallest option if none fit.
    - _Requirements: 6.5_

  - [x] 5.2 Implement `PlanView`
    - Create `src/plan/PlanView.tsx`: an `<svg role="img">` with an `aria-label` that includes the Design's name, or a fixed "no design loaded" label when none is loaded.
    - Use `ResizeObserver` for the panel size and `createPlanTransform` with a margin. On `{ ok: false }` or no Design, show the "choose or create a design" message instead.
    - Draw the lawn background, the closed lot boundary, each Bed with at least 3 points as a filled polygon (`var(--surface-mulch)` or `var(--surface-gravel)`) with its name at the bounding-box centre, the Scale_Bar with its label, and the Compass_Arrow rotated `northAngle` degrees clockwise from pointing up, with "N" at the head.
    - Use only `var(--name)` for colours and spacing.
    - _Requirements: 2.3, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 11.2, 13.3, 13.4_

  - [x] 5.3 Write component tests for PlanView
    - In `src/plan/PlanView.test.tsx`: lot and beds render, a Bed with fewer than 3 points is skipped, the scale bar label shows, and the placeholder shows when no Design is loaded.
    - _Requirements: 2.3, 6.1, 6.2, 6.4, 6.5, 6.8_

  - [x] 5.4 Write the compass rotation test
    - In `src/plan/PlanView.compass.test.tsx`: `northAngle` 0 points to the top of the page, 90 to the right, and 180 down.
    - _Requirements: 6.6, 12.8_

- [x] 6. Conversation state and useChat
  - [x] 6.1 Implement the conversation reducer
    - Create `src/chat/conversation.ts` with `ConversationState` (`messages`, `counter`), `initialConversation`, `conversationReducer` (`submit_user`, `receive_reply`, `reset`), `isBlank` and `isCurrentTag`.
    - A blank `submit_user` returns the same state reference. `reset` empties `messages` and adds one to `counter`. The other actions never change `counter`.
    - _Requirements: 7.1, 7.2, 7.4, 7.5, 7.9, 7.10, 7.11_

  - [x] 6.2 Write unit tests for the reducer
    - In `src/chat/conversation.test.ts`: append user and assistant messages, blank input is a no-op, `reset` increments the counter, and `isCurrentTag`.
    - _Requirements: 7.1, 7.2, 7.4, 7.5, 7.10, 12.4_

  - [x] 6.3 Write property test for blank messages
    - **Property 5: Submitting a blank or whitespace-only message never changes the Conversation**
    - In `src/chat/conversation.property.test.ts`.
    - **Validates: Requirements 7.5**

  - [x] 6.4 Write property test for user messages
    - **Property 6: Submitting a non-blank message always appends exactly one user message**
    - Add to `src/chat/conversation.property.test.ts`.
    - **Validates: Requirements 7.1**

  - [x] 6.5 Write property test for assistant messages
    - **Property 7: Receiving a reply always appends exactly one assistant message**
    - Add to `src/chat/conversation.property.test.ts`.
    - **Validates: Requirements 7.2**

  - [x] 6.6 Write property test for reset
    - **Property 10: Reset clears messages and increments the Conversation_Counter by exactly one**
    - Add to `src/chat/conversation.property.test.ts`.
    - **Validates: Requirements 7.4, 7.10**

  - [x] 6.7 Write property test for the stale-response tag
    - **Property 11: A response tagged before any reset is never current afterwards**
    - Add to `src/chat/conversation.property.test.ts`.
    - **Validates: Requirements 7.9, 7.10, 7.11**

  - [x] 6.8 Implement `useChat`
    - Create `src/chat/useChat.ts` with the signature from the design, keeping `ConversationState`, `pending`, `toolSteps`, `error` and a `counterRef`.
    - `send` does nothing when `designId` is null, the text is blank, or a request is pending. Otherwise it captures `tag = counterRef.current`, dispatches `submit_user`, clears tool steps and error, sets `pending`, and calls `postChat` with the whole Conversation and `designId`.
    - On settle, success or failure, return without touching any state when `!isCurrentTag(tag, counterRef.current)`. When current: on success dispatch `receive_reply`, set `toolSteps`, clear `pending`, and call `onDesignUpdated` if `design` is non-null. On failure keep the user message, append no assistant message, clear `pending` and set `error`.
    - A `useLayoutEffect` keyed on `designId` dispatches `reset`, clears tool steps and error, and sets `pending` to false. A second `useLayoutEffect` with no dependency array assigns `counterRef.current = state.counter` after every commit.
    - Compare the counter only, never design ids.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 9.1, 9.2, 10.1, 10.2_

  - [x] 6.9 Write tests for useChat
    - In `src/chat/useChat.test.tsx`, with `postChat` mocked by promises the test resolves by hand: the whole Conversation and `designId` are sent, the Conversation clears on design switch, submissions are ignored while pending, the user message stays after a failure, and a response with a stale tag is discarded.
    - _Requirements: 7.1, 7.4, 7.6, 7.8, 7.11, 12.4_

- [x] 7. ChatPanel
  - [x] 7.1 Implement `ChatPanel`
    - Create `src/chat/ChatPanel.tsx` using `useChat`. Render the message list with user and assistant messages visually distinct, a "thinking" indicator while pending, the error message, and the input box and send button.
    - Disable the input and button when no Design is loaded, and disable the button while pending.
    - Show Tool_Call_Steps under the latest assistant reply only when there are any, in order, with a readable label per tool name (`list_designs`, `create_design`, `get_design`, `add_bed`, `remove_item`, raw name as fallback) and an ok or error marker.
    - Enter in the input follows the same submit path as the send button.
    - Scroll the message list to the newest message when `messages.length` changes.
    - _Requirements: 7.1, 7.5, 7.6, 7.7, 7.8, 8.1, 8.2, 8.3, 8.4, 8.5, 10.1, 10.2, 13.1_

  - [x] 7.2 Write component tests for ChatPanel
    - In `src/chat/ChatPanel.test.tsx`: messages render in order, tool steps render with distinct ok and error markers, no tool list appears when there are no tool calls, the input and button are disabled with no Design, and the thinking indicator shows while pending.
    - _Requirements: 7.7, 8.1, 8.2, 8.3, 8.4, 10.1, 10.2, 12.6_

- [x] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Header
  - [x] 9.1 Implement form validation
    - Create `src/header/validation.ts` with `validateName`, `validatePostcode` (exactly 4 digits), `validateLotDimension` (finite and greater than 0) and `validateNorthAngle` (finite, 0 to 359). Each returns `null` when valid, else a message naming the field. Mirror `backend/src/validation/createDesign.ts`.
    - _Requirements: 4.4, 4.5, 4.6, 4.7_

  - [x] 9.2 Implement `DesignSelector`
    - Create `src/header/DesignSelector.tsx`: a labelled `<select>` listing Design_Summary names, with a "No designs yet" placeholder when the list is empty.
    - _Requirements: 3.1, 3.2, 3.4, 13.2_

  - [x] 9.3 Implement `NewDesignForm`
    - Create `src/header/NewDesignForm.tsx` with labelled inputs for name, postcode, lot width, lot depth and north angle.
    - On submit, validate all fields. On any failure, show that field's message and send no request. On success, call `createDesign` with `{ name, postcode, lotWidth, lotDepth, northAngle }` and pass the returned Design to a callback.
    - Disable the submit button while pending. On failure show the readable error message and keep the entered values.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 13.2_

  - [x] 9.4 Write tests for NewDesignForm
    - In `src/header/NewDesignForm.test.tsx`: a blank name, a postcode that is not 4 digits, a lot width or depth that is not above 0, and a north angle outside 0 to 359 each block the request and show a message naming the field. A valid submit sends the expected body. A failed request shows the error and keeps the values.
    - _Requirements: 4.2, 4.4, 4.5, 4.6, 4.7, 4.9, 12.7_

  - [x] 9.5 Implement `Header`
    - Create `src/header/Header.tsx` combining `DesignSelector`, `NewDesignForm`, a loading indicator and the header error message.
    - _Requirements: 3.3, 3.5, 4.3, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8_

- [x] 10. App layout and wiring
  - [x] 10.1 Implement `App` and layout styles
    - Create `src/App.tsx` holding `designSummaries`, `currentDesign`, `headerLoading` and `headerError`. Call `getDesigns()` on mount. On selection call `getDesign(id)`, show the loading indicator while pending, and on failure show the error and keep the current Design.
    - On new design creation, load it, add its summary to the selector, select it, and let the `designId` change reset the chat.
    - Render `Header`, `PlanView` and `ChatPanel`, passing `currentDesign?.id ?? null` to the chat. When `onDesignUpdated` fires, replace `currentDesign` and leave the selector selection unchanged.
    - Create the layout stylesheet using `var(--name)` only. The one literal allowed is `@media (min-width: 800px)`, which gives the Plan_View about 60% of the width. Below 800 px the Plan_View stacks above the Chat_Panel at full width.
    - Render `App` from `src/main.tsx`.
    - _Requirements: 2.1, 2.2, 2.4, 3.1, 3.2, 3.3, 3.5, 4.3, 9.1, 9.2, 9.3, 11.2_

  - [x] 10.2 Write integration test for chat-driven redraw
    - In `src/App.chat.test.tsx`, with a mocked Api_Client: a Chat_Response with a non-null `design` redraws the Plan_View and leaves the selector selection unchanged, a `null` design keeps the current drawing, and tool steps show ok and error markers.
    - _Requirements: 8.3, 9.1, 9.2, 9.3, 12.6_

  - [x] 10.3 Write the switch-away-and-back stale response test
    - In `src/App.stale.test.tsx`: load Design A, send a message with a deferred `postChat` promise whose response has a non-null `design` and one tool call, switch to Design B, switch back to A, then resolve the promise. Assert that no assistant message is appended, no Tool_Call_Step is shown, no error is shown, and the Plan_View still shows A's original content.
    - Repeat with the promise rejected with an `ApiError` and assert that no error is shown.
    - _Requirements: 7.4, 7.9, 7.10, 7.11, 12.4, 12.10_

- [x] 11. Accessibility
  - [x] 11.1 Review accessible names and keyboard use
    - Check that the Design_Selector, every New_Design_Form field and the chat input have a visible label or accessible name, that the Plan_View SVG has `role="img"` with an accessible name that includes the Design name (or a "no design loaded" name), and that Enter in the chat input submits through the same path as the send button. Fix any gaps in the components.
    - _Requirements: 13.1, 13.2, 13.3, 13.4_

  - [x] 11.2 Write accessibility tests
    - In `src/a11y.test.tsx`: pressing Enter in the chat input sends the message, a blank Enter sends nothing, each input in the Header and chat has a label or accessible name, and the SVG accessible name includes the Design's name when loaded and a default name when not.
    - _Requirements: 12.9, 13.1, 13.2, 13.3, 13.4_

- [x] 12. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references the requirements it satisfies.
- Property tests use `fast-check` with at least 100 runs and carry the comment tag `Feature: hallowed-grounds-web-app, Property N: <text>`.
- Node 22.22.2 or newer is required for the chosen tool versions. The user's machine runs 20.16.0 and must be upgraded, or the fallback versions in task 1.1 used.
- Property tests that share a file are placed in separate waves to avoid write conflicts.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2", "3.1"] },
    { "id": 4, "tasks": ["2.3", "2.5", "3.2", "3.3"] },
    { "id": 5, "tasks": ["2.4", "3.4"] },
    { "id": 6, "tasks": ["3.5"] },
    { "id": 7, "tasks": ["3.6"] },
    { "id": 8, "tasks": ["4"] },
    { "id": 9, "tasks": ["5.1", "6.1"] },
    { "id": 10, "tasks": ["5.2", "6.2", "6.3", "6.8"] },
    { "id": 11, "tasks": ["5.3", "5.4", "6.4", "6.9", "7.1"] },
    { "id": 12, "tasks": ["6.5", "7.2"] },
    { "id": 13, "tasks": ["6.6"] },
    { "id": 14, "tasks": ["6.7"] },
    { "id": 15, "tasks": ["8"] },
    { "id": 16, "tasks": ["9.1", "9.2"] },
    { "id": 17, "tasks": ["9.3"] },
    { "id": 18, "tasks": ["9.4", "9.5"] },
    { "id": 19, "tasks": ["10.1"] },
    { "id": 20, "tasks": ["10.2", "10.3"] },
    { "id": 21, "tasks": ["11.1"] },
    { "id": 22, "tasks": ["11.2"] },
    { "id": 23, "tasks": ["12"] }
  ]
}
```
