# Implementation Plan

Project rules for every task: edit files with the built-in file tools only (no PowerShell file editing). Use the terminal only for `npm test`, `npm run build`, `npm run typecheck`, and read-only git. The frontend never imports outside `frontend/`. Pure logic lives in plain `.ts` files with tests next to them. Colours use `var(--name)` only.

- [x] 1. Write bug condition exploration tests (all four bugs, BEFORE any fix)
  - **Property 1: Bug Condition** - Blank replies, broken history, rejected paths, place_plant output error
  - **CRITICAL**: These tests MUST FAIL on unfixed code. Failure confirms the bugs exist.
  - **DO NOT attempt to fix the tests or the code when they fail**
  - **GOAL**: Surface counterexamples. Each bug has its own failing-first test. Write and run all of them before Task 3.
  - Bug 1, backend (`backend/test/emptyReply.test.ts`, new):
    - Blank final text (`[]` and whitespace text) returns a non-blank reply of at most 20000 characters through the chat route.
    - A response with `stopReason: "max_tokens"` and a `tool_use` runs no tool, replies "My reply was cut off — try asking for one thing at a time", and returns the tool calls made so far.
    - Round limit replies "I ran out of steps before finishing — here's what I did so far: …" and returns every tool call.
    - `AnthropicClaudeClient` sends `max_tokens: 4096` and forwards `stop_reason` as `stopReason`.
    - A model call failure still returns 502, never an empty 200.
    - One INFO log line per turn has the stop reason, rounds and tool-call count, and contains no message text or key.
  - Bug 2, frontend (`frontend/src/chat/emptyReply.test.ts`, new, plus a `ChatPanel` render test next to `ChatPanel.tsx`):
    - Reducer receives a blank reply, the user sends a new message, and every message from `toWireMessages` has role `user` or `assistant` and 1 to 20000 non-blank characters.
    - A property test over generated histories with blank and over-long content gives a valid wire list.
    - `ChatPanel` never renders an empty assistant bubble: it shows the fallback text plus the steps summary.
  - Bug 3, root (`src/server.pathTouching.test.ts`, new): through the MCP SDK client over `InMemoryTransport` against `createServer`, add a house and a bed, then `add_structure` with `type: "path"` that touches and overlaps both and stays inside the lot. Expect success. A path outside the lot must still fail.
  - Bug 4, root (`src/server.outputSchema.test.ts`, extend, or a new file): call EVERY registered tool through the real SDK client with valid arguments, validate each successful result against its declared output schema, fail if a tool with an output schema has no case, and assert `place_plant` saves the design exactly once.
  - Run the new tests on UNFIXED code. **EXPECTED OUTCOME**: Bug 1, Bug 2 and Bug 4 tests FAIL. The Bug 3 test FAILS if the path is rejected.
  - Document the counterexamples, including the exact `place_plant` output mismatch. If the Bug 3 test passes on unfixed code, record "not reproduced" in `bugfix.md` and keep the test as a preservation test.
  - Mark the task complete when the tests are written, run, and the failures are documented.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_

- [x] 2. Write preservation property tests (BEFORE implementing the fix)
  - **Property 2: Preservation** - Existing behaviour for non-buggy inputs
  - **IMPORTANT**: Follow observation-first methodology. Observe unfixed behaviour, then write tests that assert it.
  - Backend: non-blank text with no tool calls returns unchanged. A tool sequence within the round limit keeps order and statuses. The design_id guard and allowlist behave as before. The 400, 404, 502 and 503 mappings are unchanged.
  - Frontend: update `frontend/src/chat/toWireMessages.property.test.ts` so the exact role and content property holds for non-blank content of at most 20000 characters. Stale-response discard and Step_Summary rendering for non-blank replies are unchanged.
  - Root: non-path structures overlapping a bed, an obstacle or an enclosure are rejected with the same messages. Paths outside the lot, with duplicate names, are rejected. Every tool other than `place_plant` returns schema-valid results unchanged.
  - Run the tests on UNFIXED code. **EXPECTED OUTCOME**: Tests PASS.
  - Mark the task complete when the tests are written, run, and passing on unfixed code.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_

- [x] 3. Fix for empty chat reply, broken history, path validation and place_plant output

  - [x] 3.1 Backend: stop reason, logging and token cap
    - `backend/src/claude/types.ts`: add `stopReason?: string` to `ClaudeResponse`.
    - `backend/src/claude/client.ts`: read `stop_reason` in `send` and set `MAX_TOKENS = 4096`.
    - `backend/src/log.ts`: add a minimal `logInfo` helper that writes an INFO line to stderr and swallows write failures.
    - _Bug_Condition: isBugCondition(X) where X is a ChatTurn with stopReason "max_tokens"_
    - _Expected_Behavior: stop reason kept, one INFO line per turn, MAX_TOKENS 4096_
    - _Preservation: Preservation Requirements from design_
    - _Requirements: 2.2, 3.2_

  - [x] 3.2 Backend: loop and chat route replies
    - `backend/src/agent/loop.ts` and `agent/types.ts`: on `max_tokens`, run no tool and return the cut-off sentence with the tool calls so far. Return the plain-words round-limit message listing the tool calls. Return a fallback that mentions the steps taken when the final text is blank. Clamp to 20000 characters. Return stop reason and round count.
    - `backend/src/routes/chat.ts`: log the INFO line, add the blank-reply and length guard, and keep the 502 mapping for model failures.
    - _Bug_Condition: isBugCondition(X) where the final text is blank, stopReason is "max_tokens", or the round limit is reached_
    - _Expected_Behavior: expectedBehavior(result) from design_
    - _Preservation: Preservation Requirements from design_
    - _Requirements: 2.1, 2.2, 2.3, 2.8, 3.1, 3.2, 3.3, 3.4_

  - [x] 3.3 Frontend: never store, render or send a blank message
    - `frontend/src/chat/conversation.ts`: export `EMPTY_REPLY_FALLBACK`. `receive_reply` stores it for blank content and keeps `toolCalls`. `toWireMessages` drops blank user messages, turns blank assistant content into the fallback, and clamps to 20000 characters.
    - `frontend/src/chat/ChatPanel.tsx`: show the fallback text plus the steps summary for a blank assistant message, with `var(--name)` colours only.
    - Keep `useChat.ts` unchanged unless a test shows it is needed.
    - _Bug_Condition: isBugCondition(X) where X.history contains a blank assistant message_
    - _Expected_Behavior: expectedBehavior(result) from design_
    - _Preservation: Preservation Requirements from design_
    - _Requirements: 2.4, 2.5, 3.5, 3.6_

  - [x] 3.4 MCP: allow paths to touch or overlap beds and the house
    - `src/operations.ts` `addStructure`: skip the bed overlap check and the obstacle overlap check for `type === "path"` only. Keep the lot containment, duplicate name and enclosure rules. Skip this sub-task if the Task 1 test shows paths are already accepted.
    - _Bug_Condition: isBugCondition(X) where X is a path inside the lot touching or overlapping a bed or the house_
    - _Expected_Behavior: expectedBehavior(result) from design_
    - _Preservation: Preservation Requirements from design_
    - _Requirements: 2.6, 3.7_

  - [x] 3.5 MCP: fix the place_plant output mismatch
    - Use the mismatch documented in Task 1. Fix the schema (`src/outputSchemas.ts` or `src/schema.ts`) or the result shape (`src/server.ts`), whichever disagrees with the real design. Do not loosen the schema to accept anything.
    - Confirm the design is saved exactly once.
    - _Bug_Condition: isBugCondition(X) where X is a valid place_plant call whose result fails its output schema_
    - _Expected_Behavior: expectedBehavior(result) from design_
    - _Preservation: Preservation Requirements from design_
    - _Requirements: 2.7, 3.8_

  - [x] 3.6 Verify bug condition exploration tests now pass
    - **Property 1: Expected Behavior** - Blank replies, broken history, rejected paths, place_plant output error
    - **IMPORTANT**: Re-run the SAME tests from Task 1. Do NOT write new tests.
    - **EXPECTED OUTCOME**: Tests PASS (confirms the bugs are fixed)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_

  - [x] 3.7 Verify preservation tests still pass
    - **Property 2: Preservation** - Existing behaviour for non-buggy inputs
    - **IMPORTANT**: Re-run the SAME tests from Task 2. Do NOT write new tests.
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - Run `npm test`, `npm run typecheck` and `npm run build` in the root, `backend/` and `frontend/` as each has them.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure the root, backend and frontend suites all pass (starting counts: root 477, backend 255, frontend 422, plus the new tests) and typecheck and build are clean. Ask the user if questions arise.
