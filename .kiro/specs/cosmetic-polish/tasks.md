# Implementation Plan: Cosmetic Polish

## Overview

Four small, additive changes, implemented in TypeScript in the order below: Designer rules (backend), Demo_Info_Route (backend), label placement (frontend plan), access-code message (frontend chat), then Save_Status, Draft_Notice and draft names (frontend header). Each task builds on the previous one and ends wired into the app.

## Execution rules (apply to every task)

- Run tasks strictly one at a time, never in parallel. Each wave in the dependency graph holds exactly one task.
- Run one `npm test`, typecheck or build at a time, and use the terminal for those commands only. For tests use a single run (for example `npx vitest --run <file>`), never watch mode.
- Use the built-in read, search and edit tools for files. No shell file edits. Do not use git, do not run `npm install`, and do not read any `.env` file.
- Do not weaken, skip or delete any existing test and do not regenerate golden files. The only allowed edits to existing tests are the Spec_Mandated_Test_Updates named in tasks 1.2 and 4.3.
- Property tests use `fast-check` with `numRuns: 20` and carry a comment `// Feature: cosmetic-polish, Property N: <text>`.
- Backend tests import only from `backend/`. Frontend tests import only from `frontend/`.
- Colours, fonts and spacing are defined in `frontend/src/styles/theme.css` only. Other files use `var(--name)`.
- If a task still fails after 3 honest attempts, stop and write the problem to `KIRO_NOTES.md`. Do not continue to the next task.
- Tasks marked `*` are optional and are skipped.

## Tasks

- [x] 1. Designer rules 77 to 80
  - [x] 1.1 Append the four New_Rules to `buildSystemPrompt`
    - In `backend/src/claude/systemPrompt.ts`, append rules 77, 78, 79 and 80 after rule 76 and before the closing `.join('\n')`, using the exact wording from the design.
    - Leave rules 1 to 76 (including the `petsRule` text numbered 67) word for word unchanged.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 6.1, 6.3_

  - [x] 1.2 Apply the Spec_Mandated_Test_Updates for the rule count
    - In `backend/test/systemPrompt.designerFit.exploration.test.ts`, `backend/test/systemPrompt.efficiency.test.ts` and `backend/test/systemPrompt.designerPolish.test.ts`, change each exact rule count from 76 to 80 and each "ends with rule 76" check to rule 80.
    - Search `backend/` (including `backend/src/`) for any other test with an exact rule-count check of 76 and update it the same way.
    - Keep every other check in those tests. In the designerFit test keep the word-for-word checks of rules 75 and 76 and the unchanged-rules 1 to 74 check.
    - Run `npx vitest --run` on each changed file, one at a time.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 6.10_

  - [x] 1.3 Log the updated tests in `KIRO_NOTES.md`
    - Create `KIRO_NOTES.md` at the workspace root if it does not exist, otherwise append.
    - Add a "Spec-mandated test updates (cosmetic-polish)" section with one entry per test file changed in 1.2: file path, and the change made (exact rule count 76 changed to 80, last-rule check 76 changed to 80). Include every extra file found by the search in 1.2.
    - Task 4.3 adds its own entries to this section.
    - _Requirements: 5.6_

  - [ ]* 1.4 Write property test for the prompt rules
    - **Property 1: Designer_Rules always end with the four New_Rules, in order**
    - Create `backend/test/systemPrompt.property.test.ts` (the design lists `backend/src/claude/`, but backend tests live in `backend/test/`). Skip it if `fast-check` is not already in `backend/package.json`.
    - **Validates: Requirements 1.1, 1.8, 5.1, 5.2**

- [x] 2. Checkpoint - Backend rules
  - Run `npm test` in `backend/` once. Ensure all tests pass. If they pass, continue. If a failure remains after 3 honest attempts, write it to `KIRO_NOTES.md` and stop. Ask the user if questions arise.

- [x] 3. Demo_Info_Route
  - [x] 3.1 Add `GET /api/demo-info`
    - Create `backend/src/routes/demoInfo.ts` exporting `handleGetDemoInfo(c, config)` that returns exactly `{ demoSeed, draftMaxAgeHours }` from the `ProtectionConfig`.
    - Register it in `backend/src/app.ts` as `app.get('/api/demo-info', ...)`, using `deps.protection?.config ?? loadProtectionConfig({})`. Do not register any other method. Leave `accessGuard`, `apiRateGuard` and the seeded-design guard unchanged.
    - Do not add `get_demo_info` to the Tool_Allowlist and do not call the model.
    - Run the backend typecheck once.
    - _Requirements: 4.12, 4.13, 4.14, 4.15, 4.16, 4.17, 4.18, 6.1_

  - [x]* 3.2 Write tests for the Demo_Info_Route
    - Create `backend/test/routes.demoInfo.test.ts`: GET returns exactly the two fields; POST to `/api/demo-info` matches POST to an unknown `/api` path; a configured access code and API key never appear in the body.
    - **Property 10: The Demo_Info_Route response contains exactly demoSeed and draftMaxAgeHours, taken from the given config**
    - **Property 11: A non-GET request to the Demo_Info_Route is indistinguishable from any other unknown /api method**
    - Put the property tests in `backend/test/routes.demoInfo.property.test.ts` with `numRuns: 20`. Skip them if `fast-check` is not already in `backend/package.json`.
    - **Validates: Requirements 4.13, 4.14, 4.15, 4.17, 5.15, 5.16, 5.17**

- [x] 4. Labels on small beds and structures
  - [x] 4.1 Add the leader-line token
    - In `frontend/src/styles/theme.css`, add `--color-leader-line` for Night and Day. In the plan stylesheet add `.plan-view__leader-line` using `var(--color-leader-line)`.
    - _Requirements: 2.7, 6.2_

  - [x] 4.2 Replace `shortened` with `outside` in `labelFitter.ts`
    - In `frontend/src/plan/labelFitter.ts`, change `LabelFit` to `'full' | 'outside' | 'hidden'`. `fitLabel` returns `{ fit }` only and never truncates the text. Keep the guard that returns `hidden` for non-finite or zero sizes.
    - Add `OutsideLabelInput`, `OutsideLabelPlacement` and pure `placeOutsideLabel` with the three ordered candidates (above top-left, left of top-left, above centre with leader). It returns `null` when no candidate stays inside the panel.
    - Keep `resolveLabelOverlaps` unchanged. Keep the file free of React and DOM imports.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [x] 4.3 Render Outside_Labels in `PlanView.tsx` and update the existing label tests
    - In `frontend/src/plan/PlanView.tsx`, update `fitAllLabels` and `renderFittedLabel`: for `'outside'` call `placeOutsideLabel`, put its box and every visible inside label box into one `resolveLabelOverlaps` pass, then draw the full-name `<text>`, a `<line className="plan-view__leader-line">` when `leaderPx` is present, and keep `<title>` and `aria-label` with the full name. A `null` placement or a hidden label leaves the Hover_Name only. Keep inside labels at the top-left inside corner and plant names on hover only.
    - Update the existing tests that expect shortened text (for example `"Herb…"` in `frontend/src/plan/PlanView.labels.test.tsx`, around lines 80 to 97) and any test using `'shortened'`. Change them in place to assert `data-label-fit="outside"`, the full untruncated name, and a leader line where expected. Keep all other checks.
    - Add each changed test file to the "Spec-mandated test updates" section of `KIRO_NOTES.md` with the file path and the change made.
    - Run the frontend typecheck once, then `npx vitest --run frontend/src/plan` once.
    - _Requirements: 2.1, 2.2, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 5.7, 5.8, 6.10_

  - [x]* 4.4 Write tests for labels
    - **Property 2: A bed or structure label is never truncated**
    - **Property 3: An Outside_Label placement sits outside its shape, with a Leader_Line exactly when it does not touch the shape**
    - **Property 4: No two visible labels overlap, whether inside or outside**
    - **Property 5: The full name is always reachable as the Hover_Name, regardless of fit outcome**
    - **Property 6: A name containing markup renders as literal text, never as an element**
    - Files: `frontend/src/plan/labelFitter.test.ts`, `frontend/src/plan/labelFitter.property.test.ts`, `frontend/src/plan/PlanView.labels.property.test.tsx`, plus a `<script>` bed-name case in `PlanView.labels.test.tsx`. Each property is its own test with `numRuns: 20`.
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.9, 5.7, 5.8, 5.9**

- [x] 5. Checkpoint - Labels and backend
  - Run `npm test` in `backend/` once, then `npm test` in `frontend/` once, then the frontend typecheck once. Ensure all tests pass. If they pass, continue. If a failure remains after 3 honest attempts, write it to `KIRO_NOTES.md` and stop. Ask the user if questions arise.

- [x] 6. One access-code message
  - [x] 6.1 Make `access_required` idempotent and add `access_code_saved`
    - In `frontend/src/chat/conversation.ts`, change the `access_required` case to append nothing when the last kept message is already the Access_Code_Message, still dropping the one unsent user message. Add the `access_code_saved` action that filters out every message whose content equals the action's content.
    - Leave `reset` and every other error path unchanged.
    - _Requirements: 3.1, 3.2, 3.4, 3.5, 3.6, 3.7_

  - [x] 6.2 Wire the save of the access code to the chat
    - In `frontend/src/chat/useChat.ts`, expose `clearAccessPrompt` that dispatches `access_code_saved` with the Access_Code_Message text from `frontend/src/api/errors.ts` (reuse the constant, no second literal).
    - Add an optional `onSaved?: () => void` prop to `AccessCodeField`, called after the code is saved. Pass it through `Header.tsx`, `App.tsx` and `ChatPanel` in the same prop-drilling style as `onSetPets`.
    - Run the frontend typecheck once.
    - _Requirements: 3.3, 3.7_

  - [x]* 6.3 Write tests for the access-code message
    - **Property 7: Exactly one Access_Code_Message survives any sequence of blocked attempts**
    - **Property 8: Saving the access code removes the Access_Code_Message and nothing else**
    - Add unit cases to `frontend/src/chat/conversation.test.ts` (two blocked attempts, save removes it, reset then one blocked attempt) and property tests in `frontend/src/chat/conversation.property.test.ts` with `numRuns: 20`.
    - **Validates: Requirements 3.2, 3.3, 3.5, 3.7, 5.10, 5.11, 5.12**

- [x] 7. Save status, Draft_Notice and draft names
  - [x] 7.1 Add the pure Save_Status reducer
    - Create `frontend/src/header/saveStatus.ts` with `SaveStatusState` (`text`, `previousText`), `SaveStatusAction`, `initialSaveStatus` and `saveStatusReducer`. `request_started` sets `Saving…` and stores the old text as `previousText`. `request_succeeded` with `isDesignChange: true` sets `Saved`. A success with no change, and `request_failed`, restore `previousText`. `design_loaded` sets empty text.
    - _Requirements: 4.2, 4.3, 4.4, 4.5, 4.6_

  - [x] 7.2 Add the Demo_Info wire type and fetch
    - In `frontend/src/api/types.ts`, add `DemoInfo` with a comment naming `backend/src/protection/config.ts` and `backend/src/routes/demoInfo.ts` as the sources.
    - Create `frontend/src/api/demoInfo.ts` with `getDemoInfo()` using the existing `request<T>` helper and a relative `/api/demo-info` path.
    - _Requirements: 4.9, 4.11, 4.22_

  - [x] 7.3 Add the "draft" name guard to `draftLabel.ts`
    - In `frontend/src/header/draftLabel.ts`, return the bare name when the name matches `/draft/i`, placed after the existing checks for a missing `draftOf` or original so non-drafts still return the plain name. Otherwise keep the `(draft of <original name>)` suffix.
    - _Requirements: 4.19, 4.20, 4.21_

  - [x] 7.4 Show Save_Status and Draft_Notice, and report requests to the reducer
    - In `frontend/src/App.tsx`, hold `saveStatusReducer` state. Dispatch `request_started`, then `request_succeeded` or `request_failed`, at the existing call sites: `runEdit`, `handleSetPets`, `handleSetLouvres` and chat `send` in `useChat`. Edit requests count as a Design_Change on success. A chat request counts when `response.design !== null` or `changedDesign(response.toolCalls)`. Dispatch `design_loaded` when a design is first loaded.
    - In `Header.tsx`, render `<span className="header__save-status" role="status">` next to `DesignSelector` only when the text is not empty. Fetch `getDemoInfo()` once on mount and render "Drafts are kept for N hours" only when `demoSeed` is true. On a rejected fetch show nothing and set no error.
    - Add the `.header__save-status` and Draft_Notice styles using theme tokens only (same tokens as `.header__loading`), with no icon or animation.
    - Run the frontend typecheck once.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 6.2_

  - [x]* 7.5 Write tests for save status, Draft_Notice and draft names
    - **Property 9: The Save_Status reducer's Saving…/Saved transitions are exact and the pre-request text is always recoverable**
    - **Property 12: The Draft_Notice's visibility and wording key exactly off demoSeed and draftMaxAgeHours**
    - **Property 13: draftLabel adds the suffix exactly when the design is a draft whose name does not already say "draft"**
    - Files: `frontend/src/header/saveStatus.test.ts` and `saveStatus.property.test.ts`, `Header.test.tsx` and `Header.property.test.tsx`, new cases in `DesignSelector.draft.test.tsx` ("My yard - low maintenance draft" has no suffix, "Patio idea" keeps it), and a case in `draftLabel.test.ts`. Property tests use `numRuns: 20`.
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.5, 4.6, 4.9, 4.10, 4.19, 4.20, 5.13, 5.14, 5.18, 5.19, 5.20**

- [x] 8. Final checkpoint - Run the whole suite
  - Run `npm test` in `backend/` once, `npm test` in `frontend/` once, then the typecheck and build for each package, one command at a time. Ensure all tests pass. Confirm `KIRO_NOTES.md` lists every spec-mandated test update from tasks 1.2 and 4.3. If a failure remains after 3 honest attempts, write it to `KIRO_NOTES.md` and stop. Ask the user if questions arise.

## Notes

- Tasks marked `*` are optional and are skipped (Requirement 5.23). Existing tests that would otherwise break are updated in non-optional tasks (1.2 and 4.3) as Spec_Mandated_Test_Updates.
- Each task references specific requirements for traceability.
- Property tests validate the universal properties in the design. Unit tests validate specific examples.
- The design says Property 10 adds `fast-check` to `backend/`. Because `npm install` is not allowed, those backend property tests run only if `fast-check` is already installed there.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4"] },
    { "id": 4, "tasks": ["2"] },
    { "id": 5, "tasks": ["3.1"] },
    { "id": 6, "tasks": ["3.2"] },
    { "id": 7, "tasks": ["4.1"] },
    { "id": 8, "tasks": ["4.2"] },
    { "id": 9, "tasks": ["4.3"] },
    { "id": 10, "tasks": ["4.4"] },
    { "id": 11, "tasks": ["5"] },
    { "id": 12, "tasks": ["6.1"] },
    { "id": 13, "tasks": ["6.2"] },
    { "id": 14, "tasks": ["6.3"] },
    { "id": 15, "tasks": ["7.1"] },
    { "id": 16, "tasks": ["7.2"] },
    { "id": 17, "tasks": ["7.3"] },
    { "id": 18, "tasks": ["7.4"] },
    { "id": 19, "tasks": ["7.5"] },
    { "id": 20, "tasks": ["8"] }
  ]
}
```
