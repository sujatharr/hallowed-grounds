# Implementation Plan: groundskeeper-behaviour

## Overview

**NOTE: Do not run any task in this plan until the `plan-visuals` spec has finished.** Both specs change the system prompt (`backend/src/claude/systemPrompt.ts`) and `src/server.ts`, and the edits must not collide. New prompt rules are appended after the last existing rule at implementation time, without assuming the rule count.

## Notes

- Run only test, typecheck and build commands, plus read-only git. Never edit files with PowerShell; use the file-editing tools.
- Root tests run with vitest at the repo root. Backend tests live in `backend/test/`. Property tests use fast-check.

## Tasks

- [ ] 1. Write bug condition exploration tests (one failing test first for each bug)
  - **Property 1: Bug Condition** - Groundskeeper behaviour defects (Bugs 1 to 4)
  - **CRITICAL**: These tests MUST FAIL on unfixed code. Failure confirms the bugs exist.
  - **DO NOT attempt to fix the tests or the code when they fail**
  - **NOTE**: These tests encode the expected behaviour and will validate the fix when they pass after implementation
  - **GOAL**: Surface counterexamples that demonstrate each bug exists
  - **Scoped PBT Approach**: Scope each property to the concrete failing cases below
  - Bug 1 (`backend/test/claudeClient.mapContent.property.test.ts`, fake `AnthropicLike`): responses `[thinking]`, `[thinking, text]`, `[thinking, tool_use]` and `[text with non-string text]`. Assert usable content is kept, and that an INFO line with `stop_reason` and `dropped_types` is written to stderr. Assert the line does not contain text, tool input, ids or the API key. Expected failure today: no log line.
  - Bug 1.3 (`backend/test/mcpClient.exitLog.test.ts`, `backend/test/agentLoop.mcpFailLog.test.ts`): simulate a child close with `shuttingDown` false and assert an INFO `mcp_child_exit` line with `code=` and `signal=`. Run the agent loop with a port whose `callTool` throws and assert `mcp_call_failed tool=<name>`. Expected failure today: no INFO tag.
  - Bug 3 (`src/alongBed.test.ts`, `src/alongBed.property.test.ts`, plus an `add_bed` tool test beside the existing tool tests): `alongBedRect(homeLot, 90, { width: 2, depth: 3, along: 'west' })` returns x 8.5 to 11.5, y 30 to 32. `add_bed` with `along` and no polygon returns ok. Property: for random rectangular lots, northAngle 0 to 359, side and fitting sizes, the rectangle has area width x depth, lies inside the lot box, touches the edge `compassToPage` names, has its long side parallel to it, and is centred by default. Expected failure today: module absent and `Invalid polygon`.
  - Bugs 2, 3, 4 (`backend/test/systemPrompt.behaviourRules.test.ts`): `buildSystemPrompt(home)` contains the lot-boundary-as-fence rule, the `add_bed` with `along` rule (including asking for or stating the side) and the facing rule that reads the Compass-to-page table. Expected failure today: rules absent.
  - Run all tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests FAIL (this is correct and proves the bugs exist)
  - Document counterexamples found. If the Bug 1 content-loss case does not fail, record that it is not reproduced and that only the logging tests fail.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7_

- [ ] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Existing mapping, add_bed polygon and prompt behaviour
  - **IMPORTANT**: Follow observation-first methodology
  - Observe on UNFIXED code: text and tool_use blocks map unchanged; `ClaudeClientError` carries only name and status; max_tokens gives the existing message; a real empty turn gives the existing fallback; polygon `add_bed` results and `Invalid polygon:` messages; the prompt text, Compass-to-page table and Design_Snapshot; a normal MCP run emits no new INFO lines.
  - Write property-based tests (fast-check) capturing these observations:
    - Random sequences of `text` and `tool_use` blocks map to the same blocks, order, ids, names and inputs (3.1)
    - Request failure, max_tokens and empty-turn behaviour are unchanged (3.2, 3.3, 3.4)
    - Random valid and invalid polygon `add_bed` inputs give the same results and error text (3.6, 3.11)
    - Prompt for random designs and northAngles keeps all existing rules, the compass table and the snapshot byte-identical, and the table mapping and lot corners are unchanged (3.5, 3.7, 3.8, 3.9)
    - Normal MCP operation emits no new INFO lines, and no log line contains the API key or message content (3.10)
  - Run tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS (this confirms the baseline behaviour to preserve)
  - Mark task complete when tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11_

- [ ] 3. Fix for Groundskeeper behaviour defects

  - [ ] 3.1 Bug 1: map and log Claude responses (`backend/src/claude/client.ts`)
    - Change `mapContent` to return `{ content, droppedTypes }`. Record the `type` string of each dropped block (`unknown` for non-string types). Do not read other fields.
    - If the exploration test showed usable content lost in a dropped block shape, extend `mapContent` to keep it. Otherwise keep dropping those blocks and keep the existing fallback.
    - In `send`, call `logInfo('claude_response', { stop_reason, kept, dropped, dropped_types })` with `stop_reason` as `none` when absent. Pass primitives only, never content.
    - If Bug 1 content loss did not reproduce, add the line "Bug 1: not reproduced; logging added" to the Introduction of `bugfix.md`.
    - No retry loop and no change to `MAX_TOKENS`.
    - _Bug_Condition: isBugCondition1(response) from design_
    - _Expected_Behavior: Properties 1 and 2 from design_
    - _Preservation: Property 5 from design_
    - _Requirements: 1.1, 1.2, 2.1, 2.2, 3.1, 3.2, 3.3, 3.4_

  - [ ] 3.2 Bug 1.3: log MCP child failures (`backend/src/mcp/client.ts`, `backend/src/agent/loop.ts`)
    - In `handleClose`, replace the `log('MCP server exited unexpectedly ...')` line with `logInfo('mcp_child_exit', { code, signal })`. Keep the handler loop.
    - In `runAgentLoop`, in the `catch` around `mcp.callTool`, call `logInfo('mcp_call_failed', { tool: use.name, mcp_available: mcp.available !== false })`. Do not log the error message.
    - Add no lines for normal operation.
    - _Bug_Condition: MCP child exits or a tool call fails because the child is unavailable_
    - _Expected_Behavior: Property 3 from design_
    - _Preservation: no new INFO lines on normal operation (3.10)_
    - _Requirements: 1.3, 2.3, 3.10_

  - [ ] 3.3 Bug 3: add the along-bed helper (`src/alongBed.ts`)
    - Implement `alongBedRect(lotBoundary, northAngle, input)` as a pure function with the types in the design (`AlongSide`, `AlongPosition`, `PageEdge`, `AlongInput`, `AlongResult`).
    - Use `compassToPage` (bearings north 0, east 90, south 180, west 270), snap to the nearest page edge, set `approximate` when not a multiple of 90.
    - Put the long side parallel to the edge, touch the edge, offset by `position` (default centre), and return `{ ok: false, message }` when the bed does not fit.
    - Do not check structures or other beds. `addBed` does that.
    - _Bug_Condition: isBugCondition3 and isAlongInput(args) from design_
    - _Expected_Behavior: Property 4 from design_
    - _Preservation: helper is new and does not touch polygon handling_
    - _Requirements: 1.5, 2.5, 3.8_

  - [ ] 3.4 Bug 3: accept `along` in `add_bed` (`src/validator.ts`, `src/server.ts`, outputs file)
    - `validateAddBed` returns a union. With `along` and no `polygon`, validate `along`, `width`, `depth` (finite, > 0, at most 1000) and `position`, each failure naming its field. With both, fail on `along`. With no `along`, run the existing polygon code unchanged.
    - `addBedInput` gains optional `width`, `depth`, `along`, `position` (permissive `z.unknown().optional()` style) and `polygon` becomes optional in the schema only.
    - The handler runs `alongBedRect` inside `mutate`, then `addBed`, and returns `placed` (bedId, edge, compass side, position, approximate, polygon, x and y ranges). On helper failure return `{ ok: false, message }`.
    - Check whether `designOutput` is strict. If so, add `addBedOutput = designOutput.extend({ placed })` for `add_bed` only.
    - Add the `along` sentence to the `add_bed` description.
    - Rebuild root `dist` (build command only) so `dist.smoke` and `stdio.integration` run against it.
    - _Bug_Condition: isAlongInput(args) from design_
    - _Expected_Behavior: Property 4 from design_
    - _Preservation: Property 6 from design (polygon path unchanged)_
    - _Requirements: 1.5, 2.5, 3.6, 3.11_

  - [ ] 3.5 Bugs 2, 3, 4: append prompt rules (`backend/src/claude/systemPrompt.ts`)
    - Only after the `plan-visuals` spec has finished. Append after the last existing rule, with the next integer number. Do not edit or renumber existing rules.
    - Fence rule: with no fence structure, treat the lot boundary as the fence and carry on. If a fence structure exists, it is the fence.
    - Along rule: for "along the <side> fence, border or boundary", call `add_bed` with `width`, `depth`, `along` and no polygon. Say the page edge, compass side, size and position, and offer to move it. With no side, ask or pick one and say so. On an overlap error, report it and offer a polygon bed beside the structure.
    - Facing rule: read which way a wall or edge faces from the Compass-to-page table, not from where the element sits.
    - _Bug_Condition: isBugCondition2, isBugCondition3, isBugCondition4 from design_
    - _Expected_Behavior: Property 8 from design_
    - _Preservation: Property 7 from design_
    - _Requirements: 1.4, 1.5, 1.6, 2.4, 2.5, 2.6, 2.7, 3.5, 3.7, 3.8, 3.9_

  - [ ] 3.6 Verify bug condition exploration tests now pass
    - **Property 1: Expected Behavior** - Groundskeeper behaviour defects (Bugs 1 to 4)
    - **IMPORTANT**: Re-run the SAME tests from task 1. Do NOT write new tests.
    - Run the bug condition exploration tests from task 1
    - **EXPECTED OUTCOME**: Tests PASS (confirms the bugs are fixed)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7_

  - [ ] 3.7 Verify preservation tests still pass
    - **Property 2: Preservation** - Existing mapping, add_bed polygon and prompt behaviour
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do NOT write new tests.
    - Run the preservation property tests from task 2, and the existing prompt, compass, `claudeClient`, `validator`, `dist.smoke` and `stdio.integration` tests
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)

- [ ] 4. Add behaviour evals to `backend/evals.md`
  - Add a "Behaviour cases" section in the existing table style, with a setup line for Home (20 m wide, 32 m deep, northAngle 90, no fence)
  - B1: "Add a 2 x 3 metre bed along the west fence." Expect one `add_bed` call with `along: "west"` and no polygon, bed x 8.5 to 11.5, y 30 to 32, a reply that says where it went and offers to move it, and no "no fence" reply
  - B2: "Which way does the house's top wall face?" with a house on the top edge. Expect "west"
  - B3: "Add a bed along the fence." with no side. Expect a question about the side, or a chosen side stated in the reply (using `along` if placed)
  - B4: "Plant a lavender in the West bed." repeated 10 times. Expect no empty-turn fallback text and a `place_plant` call each run. This is an eval only, with no implementation or test task.
  - Add a results-log row after the manual run against a real model, as the file asks
  - _Requirements: 2.8_

- [ ] 5. Checkpoint - Ensure all tests pass
  - Run the typecheck, test and build commands for the root package and for `backend/` (for example `npm run typecheck`, `npm test -- --run`, `npm run build`, with `pnpm`/`npm` as each package uses). No other commands except read-only git.
  - Ensure all tests pass, ask the user if questions arise.
