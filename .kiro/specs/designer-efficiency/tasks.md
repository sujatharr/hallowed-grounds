# Implementation Plan: designer-efficiency

## Run rules (read before every task)

- **Do not start until the user says so.** Demo-protection is still running in another chat and both specs touch the backend (`index.ts`, `app.ts`, `routes/chat.ts`, `claude/systemPrompt.ts`, `agent/loop.ts`). Before editing any file, re-read it from disk, make the smallest edit that works, and do not revert changes you did not make.
- One task at a time, never in parallel. Mark a task `[-]` while it is in progress and `[x]` when it is finished. Never mark a required preservation test done unless that exact test was written.
- Terminal: only `npm test`, `npm run typecheck` and `npm run build`, optionally followed by `--` and a file path. One of them at a time. Run them in the package that owns the change (repository root for `src/`, `backend/` for `backend/src/`). The backend starts the MCP server from the root `dist`, so run the root `npm run build` after root changes (see the project memory).
- Read, search and edit files with the built-in file tools only. No shell file edits, no git, no `npm install`. Never read, print or search any `.env` file. `backend/.env.example` may be edited (placeholders only).
- Before writing a test that uses temp directories or writes files, read the project memory `disk-touching-tests-windows-conventions`.
- Property tests use fast-check with `numRuns: 20`. Goldens are never regenerated. Never weaken, skip or delete a test.
- Tests first: each group starts with its tests (including preservation tests, written against the current code before any production change). A preservation test must pass on the unchanged code.
- At a checkpoint, run the FULL suite of the package, not only the new files. If all pass, continue. After 3 honest attempts at a failing task, stop and write the problem to `KIRO_NOTES.md`.
- Required tasks have no `*`. Tasks marked `*` are optional.
- Rule numbers: demo-protection added rules 69 and 70, so the new designer rules are 71 to 74. Re-read `systemPrompt.ts` before editing and number the new rules after the last rule found then.

## Tasks

- [x] 0. Pre-flight
  - Confirm with the user that demo-protection has finished and it is time to start.
  - Confirm `backend/.env.example` still has the `MAX_AGENT_ROUNDS=30` line (read it with the file tool).
  - _Requirements: 1.8, 7.5_

- [x] 1. Preservation tests for the single forms (written first, against current code)
  - [x] 1.1 `find_spot` single-form preservation test
    - On a fixed design, assert the tool output for several single-form inputs against literal expected values captured from the current code: plain, with `area`, with `near_id`, with minimums, with `limit`, and an empty result with its `reason`. Also assert that for random valid inputs the tool output equals `{ candidates, reason? }` from calling `findSpot` directly.
    - The test must pass on the unchanged code.
    - _Requirements: 2.14, 6.1, 6.2_
  - [x] 1.2 `suggest_plants` single-form preservation test
    - On a fixed design, assert literal expected output for the bed-only legacy shape (no style, no limit, no brief) and the footprint shape (polygon, and a style or brief call).
    - The test must pass on the unchanged code.
    - _Requirements: 3.11, 6.1, 6.2_
  - [ ]* 1.3 `apply_layout` characterisation test
    - An accepted layout returns the same design and `check` as before and has no `failures` field. A rejected layout's first content block is unchanged, including the 200-character cap.
    - _Requirements: 4.1, 4.10, 6.2_

- [x] 2. Round limit
  - [x] 2.1 Write the tests
    - `resolveRoundLimit`: unset, empty, `0`, `-1`, `2.5`, `abc`, `12abc`, `007` give 30; `"12"` gives 12 (example tests).
    - `runAgentLoop` with no `roundLimit` and no env value uses 30; with `process.env.MAX_AGENT_ROUNDS` set it uses that value; with an explicit `roundLimit` it uses that.
    - A scripted model that never stops gets the round-limit reply after exactly the limit, the reply lists the earlier tool calls, and the earlier tool calls were all executed (so the draft keeps its changes).
    - Required (merged config): a new pure function in `backend/src/config.ts`, `loadMaxAgentRounds(env, envFilePath)`, merges `loadEnvFile(envFilePath)` with `env` (real environment wins) and returns `resolveRoundLimit(merged.MAX_AGENT_ROUNDS)`. Test it with a temp env file that holds only `MAX_AGENT_ROUNDS=7`, and an empty `env`: the result is 7. With `env` holding `MAX_AGENT_ROUNDS=5` as well: 5. With neither: 30. The temp file is written by the test; no real `.env` is read.
    - Required (chat route): `buildApp` with `maxAgentRounds: 2` and a scripted model that always asks for a tool gives a reply with `stopReason` `round_limit` after 2 rounds. Without `maxAgentRounds` the loop fallback applies.
    - These tests fail until 2.2 to 2.4 are done.
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 6.4_
  - [ ]* 2.1a Property test: `resolveRoundLimit(String(n)) === n` for positive integers `n`; any generated string that is not `^[1-9][0-9]*$` gives 30 (`numRuns` 20).
    - _Requirements: 1.3, 6.4_
  - [x] 2.2 `backend/src/agent/loop.ts`
    - `DEFAULT_ROUND_LIMIT = 30`; add exported `resolveRoundLimit(raw)`; `runAgentLoop` uses `params.roundLimit ?? resolveRoundLimit(process.env.MAX_AGENT_ROUNDS)`.
    - Find every existing test that asserts the old default of 8 and change it to the new documented default. List each changed test, with the reason ("default raised from 8 to 30, demo-protection 2.12 superseded"), in `KIRO_NOTES.md`. Keep every other assertion in those tests as it is.
    - _Requirements: 1.1, 1.2, 1.3, 1.9_
  - [x] 2.3 `backend/src/config.ts`: add `loadMaxAgentRounds(env, envFilePath)` as described in 2.1. Do not change `loadConfig` or `Config`.
    - _Requirements: 1.5_
  - [x] 2.4 Wire the value into the chat route
    - Re-read `backend/src/index.ts`, `app.ts` and `routes/chat.ts` first (demo-protection changes them).
    - `index.ts`: compute `maxAgentRounds` with `loadMaxAgentRounds(process.env, envFile)` (reusing the `envFile` path already built there) and pass it to `buildApp`.
    - `app.ts`: add optional `maxAgentRounds?: number` to `AppDeps`.
    - `routes/chat.ts`: pass `roundLimit: deps.maxAgentRounds` to `runAgentLoop` only when it is defined.
    - Run the new tests from 2.1.
    - _Requirements: 1.4, 1.5, 1.10_
  - [x] 2.5 Checkpoint: run the full `backend` suite (`npm test`), then `npm run typecheck`. All must pass.

- [x] 3. `find_spot` in batches
  - [x] 3.1 Write the tests (they fail until 3.2 to 3.4 are done)
    - **Required, Property 2:** for random valid batches of 2 to 10 requests on a fixed design, the Primary_Candidates of all results never share interior area, each lies inside the lot, and `kept_clear_of` lists exactly the earlier labels that had a Primary_Candidate (`numRuns` 20).
    - Example tests: results come back per label in request order; 1 and 10 entries accepted, 0 and 11 rejected; input errors name `requests[i].<field>`, a mixed single and batch call names the single field, duplicate labels, missing label; unknown `area` or `near_id` fails the whole call with the index; an earlier request with no candidate blocks nothing and keeps its label with an empty list; a batch of one equals the single form's candidates.
    - _Requirements: 2.1 to 2.13, 6.1_
  - [ ]* 3.1a Sun map spy test: with `getSunMap` mocked to call through, a batch of 1 to 10 requests calls it exactly twice, and a single-form call also calls it twice (as today).
    - _Requirements: 2.8, 6.1_
  - [ ]* 3.1b Property: batch results are in request order with the request labels (`numRuns` 20).
    - _Requirements: 2.7_
  - [x] 3.2 `src/findSpot.ts` refactor (single-form behaviour unchanged)
    - Export `createSunLookups(design, year)` (the two `getSunMap` calls and `makeSunLookup`); give `findSpot` an optional fourth argument `{ sun?, blocked? }`; `legal(r)` also rejects a rectangle that overlaps any `blocked` rectangle (`rectsOverlap`).
    - Run the task 1.1 test: it must still pass.
    - _Requirements: 2.8, 2.14_
  - [x] 3.3 `src/findSpot.ts` batch
    - Add `parseFindSpotBatchArgs` (rules in design section 2) and `findSpotBatch(design, requests, year)` (greedy in request order, shared sun lookups, `kept_clear_of`).
    - _Requirements: 2.2 to 2.13_
  - [x] 3.4 `src/server.ts` and `src/outputSchemas.ts`
    - The `find_spot` handler dispatches on `requests`; add `requests` to the input schema; update the description (both forms, 1 to 10, results per label, kept clear of earlier primaries, and "do not ask for a louvred_roof or a gazebo on a patio; place it over the patio's chosen spot"); `findSpotOutput` accepts both shapes.
    - Run the tests from 3.1 and task 1.1.
    - _Requirements: 2.1, 2.15, 2.16, 2.17_
  - [x] 3.5 Checkpoint: run the full root suite (`npm test`), `npm run typecheck`, then `npm run build`. All must pass.

- [x] 4. `suggest_plants` in batches
  - [x] 4.1 Write the tests (they fail until 4.2 is done)
    - Example tests: results per label in request order; 1 and 10 entries accepted, 0 and 11 rejected; errors name `footprints[i]`; a top-level `bed_id` or `polygon` with `footprints` is rejected; duplicate and missing labels; both or neither of `bed_id` and `polygon` in an entry; an unknown `bed_id` in one entry fails the whole call; shared `style_id`, `limit` and brief handling match the single form; each entry equals the single-form output for the same footprint (plus `label`).
    - _Requirements: 3.1 to 3.8, 3.10, 6.1_
  - [ ]* 4.1a Sun data test: the design is loaded once per call and two entries naming the same bed compute its sun hours once per season.
    - _Requirements: 3.9, 6.1_
  - [x] 4.2 `src/server.ts` and `src/outputSchemas.ts`
    - Extract the handler body into a context plus a per-footprint function (design section 3); the single form calls it once and must give the same output; add the batch dispatch, parsing and a `sunCache`; add `footprints` to the input schema; update the description; `suggestPlantsOutput` accepts both shapes.
    - Run the tests from 4.1 and task 1.2.
    - _Requirements: 3.1 to 3.12_
  - [x] 4.3 Checkpoint: full root suite, typecheck, then build. All must pass.

- [x] 5. `apply_layout` failures the model can act on
  - [x] 5.1 Write the tests (they fail until 5.2 to 5.4 are done)
    - **Required, failures completeness:** a layout with several independent problems (an overlapping structure, a bed outside the lot, a duplicate structure name, a kept item in `remove`, a bed whose plants do not fit, and a plant that mismatches its bed's sun) gives a `failures` list with one entry for each problem, each with `item`, `itemType`, `kind`, `message`; the model-visible text (all text blocks joined) contains the whole list; the first content block is at most 200 characters and equals what the old code gave for the same layout. Check the `kind` values (`overlap`, `outside_lot`, `kept_item`, `does_not_fit`, `plant_sun_mismatch`) and `details.conflictsWith` for the overlap.
    - **Required, roof on patio:** a layout with a patio placed at a `find_spot` candidate and a `louvred_roof` wholly inside that patio is accepted. A roof that overlaps a shed is still rejected as `overlap`.
    - `does_not_fit` carries `details.fitCounts` with `requested` and `fits` per plant.
    - `plant_sun_mismatch` carries the bed's winter and summer hours and `suggestedPlantIds` (the plants in the catalogue that pass the same sun rule, at most 3; empty with a suggestion when none fit).
    - The sun guard runs when structural failures exist, and its entries are `provisional` then. The message and top-level `kind` are the same as before.
    - An accepted layout has no `failures`.
    - _Requirements: 4.1 to 4.11, 6.3_
  - [ ]* 5.1a Property: every id in `suggestedPlantIds` is in the catalogue, passes `sunVerdicts` for that bed's hours, is not the failing plant, and there are at most 3 (`numRuns` 20).
    - _Requirements: 4.6, 4.7_
  - [ ]* 5.1b Property: for a layout built from k independent bad items, `failures.length >= k` and each bad item's name appears (`numRuns` 20).
    - _Requirements: 4.3_
  - [ ]* 5.1c In-process MCP server test: an `apply_layout` rejection with `failures` is returned without a protocol error (checks that `structuredContent` on an error result is accepted; if not, drop `structuredContent` and keep the second text block, and note it in `KIRO_NOTES.md`).
    - _Requirements: 4.2, 4.13_
  - [x] 5.2 `src/arrangeBed.ts`: add optional `requested` and `fits` to the `does_not_fit` failure (values already passed to `noFit`). No existing field changes. Run the existing arrange tests.
    - _Requirements: 4.8_
  - [x] 5.3 `src/response.ts` and `mutate()` in `src/server.ts`: `errorResult(message, code?, extra?)` adds the second text block (`{ "failures": [...] }`) and `structuredContent`; `mutate` passes `failures` from the operation outcome. A call without `extra` gives exactly the old result.
    - _Requirements: 4.2, 4.11, 4.13_
  - [x] 5.4 `src/applyLayout.ts`
    - Extend the local failure record with `itemType`, `suggestion` and `details`; normalise kinds as in design section 4 (keep `code`); find `conflictsWith` for overlaps with `sharesInterior` on the working design; always run `sunMismatches` (extended to return bed id, plant id and hours); build `suggestedPlantIds`; keep `message` and top-level `kind` as today.
    - Run the tests from 5.1 and task 1.3.
    - _Requirements: 4.1 to 4.11_
  - [x] 5.5 Checkpoint: full root suite, typecheck, then build. All must pass.

- [x] 6. Designer rules
  - [x] 6.1 Write the tests (they fail until 6.2 is done)
    - Update the existing exact rule-count test from 70 to 74 (keep it an exact count; record the change in `KIRO_NOTES.md` as spec-mandated).
    - Each new rule is present (by text: batch forms; the order and "about 8 tool calls"; read every entry in `failures`, fix all, try once more, then explain and ask; roofs and gazebos on a patio are not requested through `find_spot`).
    - The new rules come after the last existing rule, and the text of rules 1 to 70 is unchanged for a design with a house and pets, with a house and no pets, and with no house.
    - _Requirements: 5.1 to 5.8, 6.5_
  - [x] 6.2 `backend/src/claude/systemPrompt.ts`: append the four rules (71 to 74 per the design wording, renumbered if the last rule has changed) after the last existing rule. Do not edit any existing rule.
    - _Requirements: 5.1 to 5.8_
  - [x] 6.3 Checkpoint: full `backend` suite, typecheck. All must pass.

- [x] 7. Agent loop with the batch flow
  - [x] 7.1 **Required:** a scripted model follows the batch flow (`get_sun_map` x2, `list_styles`, `find_spot` batch, `suggest_plants` batch, `create_draft`, `apply_layout`, then a text reply) against a fake MCP port, and the loop finishes in 10 rounds or fewer with no round-limit reply (8 rounds expected). Run it under the default limit (30).
    - _Requirements: 6.4_
  - [ ]* 7.2 A scripted model whose first `apply_layout` is rejected with a `failures` list fixes it and succeeds on the second try within the limit; the rejected result text reaching the model contains every failure.
    - _Requirements: 4.13, 5.4_

- [x] 8. Eval
  - [x] 8.1 `evals.md` (it is `backend/evals.md`; case D3) (locate the existing file first): add the case "My yard, full brief, one request". Pass when the reply has no round-limit ("ran out of steps") message and the request used at most 12 tool calls. Manual, run against the live model; not part of `npm test`.
    - _Requirements: 6.6_

- [x] 9. Final checkpoint
  - Root: `npm test`, `npm run typecheck`, `npm run build` (one at a time). Backend: `npm test`, `npm run typecheck`, `npm run build`. All must pass.
  - Review `KIRO_NOTES.md` lists every spec-mandated test change (the old default of 8, the rule count).
  - Tell the user to run the manual eval from task 8.1 against the live model.

- [ ]* 10. Investigation of the two 1 Dec "My Hell" `apply_layout` failures (blocked)
  - The backend log is not available, so this task cannot be done now. Leave it open. When the user supplies the log lines, fill in section 7 of `design.md` with the two messages, the items they name and the cause; if the cause is a defect in `apply_layout` or `addStructure`, add a fix task with a test; if it is a missing check (for example the pool clear zone), report it to the user as a decision.
  - This task does not block the final checkpoint.
  - _Requirements: 4.12_
