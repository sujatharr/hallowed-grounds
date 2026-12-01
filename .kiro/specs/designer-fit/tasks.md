# Implementation Plan: designer-fit

## Run rules (read before every task)

- One task at a time, never in parallel. Mark a task `[-]` while it is in progress and `[x]` when it is finished. Never mark a required test task done unless that exact test was written and run.
- Terminal: only `npm test`, `npm run typecheck` and `npm run build`, optionally followed by `--` and a file path. One of them at a time. Run them in the package that owns the change (repository root for `src/`, `backend/` for `backend/src/`, `frontend/` for `frontend/src/`). The backend starts the MCP server from the root `dist`, so run the root `npm run build` after root changes.
- Read, search and edit files with the built-in file tools only. No shell file edits, no git, no `npm install`. Never read, print or search any `.env` file.
- Before editing any file, re-read it from disk, make the smallest edit that works, and do not revert changes you did not make.
- Before writing a test that uses temp directories or writes files, read the project memory `disk-touching-tests-windows-conventions`.
- Property tests use fast-check with `numRuns: 20`. Skip optional tests (marked `*`).
- Never weaken, skip or delete a test. Goldens are never regenerated. If a change would alter an existing golden, or an existing test checks the order of `suggest_plants` results and would break, STOP and ask the user.
- Do not change `styles.json`. Do not change any catalogue threshold value (`sun`, `matureSpread`, tolerances). If the plant schema tests reject the `bright_flowers` tag or `flowerColour`, STOP and ask the user; do not edit those tests.
- Changes are additive. Existing tool inputs and outputs keep working.
- Tests first: the exploration test (task 1) and the preservation tests (task 2) are written and run against the UNFIXED code before any production change.
- At a checkpoint, run the FULL suite of the package, not only new files. If all pass, continue. After 3 honest attempts at a failing task, stop and write the problem to `KIRO_NOTES.md`.
- Every spec-mandated change to an existing test (the rule count 74 to 76) is listed in `KIRO_NOTES.md` with its reason.

## Tasks

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Fit marker, logging, labels, reasons and flower data
  - **CRITICAL**: This test MUST FAIL on unfixed code. Failure confirms the bug exists.
  - **DO NOT attempt to fix the test or the code when it fails.**
  - **NOTE**: This test encodes the expected behaviour. It validates the fix when it passes after task 3.
  - **GOAL**: Surface counterexamples that show the bug exists.
  - **Scoped PBT Approach**: The bug is deterministic, so scope the properties to the concrete failing cases below. Property tests use `numRuns: 20`.
  - Write these tests, each in the package that owns the code, next to the file it tests:
    - Root, `suggest_plants` agreement: for a bed with 4.6 h winter and 14.0 h summer, every plant returned by `suggestPlantsForFootprint` has `fits` equal to `sunVerdicts(p.sun, 14.0, 4.6).length === 0`, `fitCount` equals the number of fitting plants, and `fitCount` 0 gives a `fitNote` containing "4.6" and "14.0". Also a property over random summer and winter hours in 0 to 16: `fits` is true exactly when `applyLayout` accepts that plant in a bed with those hours, and no `fits: false` plant is ranked before a `fits: true` plant.
    - Root, schema: `validatePlant` accepts the tag `bright_flowers`, accepts a plant with no `flowerColour`, and rejects an empty or non-string `flowerColour`.
    - Root, catalogue: ids are unique, canna_lily, dwarf_ixora, dwarf_golden_penda and pentas are present, the 18 `flowerColour` values from Requirement 2.9 are exact, and hibiscus, grevillea, bottlebrush, kangaroo_paw, pigface and clivia carry `bright_flowers`.
    - Backend, WARN log: a scripted tool result with `isError` (and one that throws) writes exactly one `WARN tool_failed` line with `tool=`, `round=`, `design_id=` and an `error=` value that parses with `JSON.parse` to at most 300 characters. A multi-block error (three 200-character text blocks and one non-text block) gives the first 300 characters of the text blocks joined with `\n`. The line contains none of the user message, the access code or the API key (unique markers set in the test). A successful call writes no WARN line.
    - Backend, step reason: a failed `toolCalls` entry has `reason` equal to the first line of the error text, with no newline, at most 200 characters; successful entries have no `reason`.
    - Frontend, labels: every one of the 21 tool names has a label other than "Used a tool". The frontend test must NOT import `DEFAULT_TOOL_ALLOWLIST` or anything else from the backend (cross-package imports broke the build with TS6059 before). Put the 21 tool names in the test as a literal list. A failed step with the error `<b>x</b>` shows the reason as literal text.
    - Backend, allowlist: `DEFAULT_TOOL_ALLOWLIST` equals the same 21-name literal list (same names, same order), written as a literal in the backend test. This keeps the frontend list and the backend allowlist in step without a cross-package import.
    - Backend, rules: the prompt has 76 rules, rule 75 is the fit rule and rule 76 is the bright-flowers rule, in that order, with the exact text from Requirements 2.3 and 2.10. Put this in a new test file; do not edit the existing 74-count tests here.
  - Run each test on UNFIXED code, one command at a time.
  - **EXPECTED OUTCOME**: Tests FAIL (this is correct and proves the bug exists).
  - Document counterexamples found (for example "lilly_pilly suggested for a 4.6/14.0 bed with no `fits` field", "`get_sun_map` labelled 'Used a tool'", "no WARN line for an `isError` result").
  - Mark the task complete when the tests are written, run and the failures are documented.
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.8, 2.9, 2.10_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Unchanged behaviour outside the bug condition
  - **IMPORTANT**: Follow the observation-first methodology. Observe the unfixed code, then write the tests.
  - First, search the repo for tests and goldens that assert `suggest_plants` result order, and for tests that pin the plant tag list or the catalogue schema (`catalogue.test.ts`, `validatePlant.test.ts`, `designerCatalogue.test.ts`). Record what you find in `KIRO_NOTES.md`. If any would break because fitting plants rank first, or reject `bright_flowers` or `flowerColour`, STOP and ask the user.
  - Observe on UNFIXED code, then write tests that pin:
    - Root, `suggest_plants` fields: for random sun hours (`numRuns` 20), every existing field (`id`, `commonName`, `score`, `fit`, `reasons`, `recommendedCount`, `brisbaneNotes`) keeps its value, and the set of returned ids is the same when no `limit` applies. Literal expected output for the bed-only legacy shape and the footprint shape on a fixed design. Compare as sets or per-id so the test survives fit-first ordering.
    - Root, `apply_layout`: the existing `applyLayout.agreement.property.test.ts`, `applyLayout.sunGuard.test.ts`, `applyLayout.preserve.test.ts` and `applyLayout.myYard.test.ts` pass without edits. Add a test that a user-named plant with `fits` false is still placed.
    - Root, catalogue: a snapshot of every existing plant's fields other than `flowerColour` (ids, `sun`, `matureSpread`, tolerance values and tags), captured from the current `catalogue.json` as literals in the test. Every existing plant's tags must equal its snapshot tags, except hibiscus, grevillea, bottlebrush, kangaroo_paw, pigface and clivia, whose tags must equal their snapshot tags plus `bright_flowers`. The `sun`, `matureSpread` and tolerance values must equal the snapshot for all plants. To pass on both the unfixed and the fixed catalogue, write the check as: for the six named plants, the tags with `bright_flowers` removed equal the snapshot tags; for all other plants, the tags equal the snapshot tags exactly. (The presence of `bright_flowers` on the six is asserted in task 1.)
    - Backend, logging: a successful call writes the same INFO line as before and no WARN line.
    - Backend, rules: rules 1 to 74 are byte-equal to their current text (capture as literals), in the same order.
    - Backend, allowlist: `DEFAULT_TOOL_ALLOWLIST` is the same 21 tools, in the same order, compared with a literal list in the test (the same list as in task 1).
    - Frontend, labels: the 10 existing labels are unchanged, and `mystery_tool` still shows "Used a tool". The test imports nothing from the backend.
    - `styles.json` is not edited anywhere in this spec.
  - Run each test on UNFIXED code, one command at a time.
  - **EXPECTED OUTCOME**: Tests PASS (this confirms the baseline behaviour to preserve).
  - Mark the task complete when the tests are written, run and passing on unfixed code.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9_

- [x] 3. Fix for the designer fit, logging, label and flower-data defects

  - [x] 3.1 Plant schema and types (root)
    - `src/plants/types.ts`: add `bright_flowers` to `TAGS`; add optional `flowerColour?: string` to `Plant`.
    - `src/plants/validatePlant.ts`: accept `flowerColour` only as a non-empty string; absent is valid.
    - Run the schema tests from task 1 and the existing schema tests. If an existing test rejects the change, STOP and ask the user.
    - _Bug_Condition: isBugCondition(X) where X.userAskedBrightFlowers AND no plant has the bright_flowers tag_
    - _Expected_Behavior: expectedBehavior(result) from design, section 5_
    - _Preservation: plants without flowerColour stay valid; ids and thresholds unchanged_
    - _Requirements: 2.8, 2.9, 3.7_

  - [x] 3.2 Catalogue backfill and merge (`src/plants/catalogue.json`)
    - Read `docs/new-plants-bright.json`. Merge canna_lily, dwarf_ixora, dwarf_golden_penda and pentas, keeping ids unique and entries valid, and add each one's `flowerColour` from Requirement 2.9. If the schema rejects any field or an id is a duplicate, STOP and ask the user.
    - Add `flowerColour` to the 14 existing plants named in Requirement 2.9 (hibiscus, grevillea, bottlebrush, kangaroo_paw, pigface, clivia, azalea, lavender, society_garlic, plumbago, scaevola, frangipani, gardenia, star_jasmine). Add only that field.
    - Add the tag `bright_flowers` to hibiscus, grevillea, bottlebrush, kangaroo_paw, pigface and clivia. Change no other value.
    - Run the catalogue tests from tasks 1 and 2.
    - _Bug_Condition: isBugCondition(X) where bright_flowers is missing from the catalogue_
    - _Expected_Behavior: 55 valid entries, 18 exact flowerColour values, 10 bright_flowers plants_
    - _Preservation: existing ids, sun hours and tolerances unchanged_
    - _Requirements: 2.8, 2.9, 2.10, 3.7_

  - [x] 3.3 Shared fit rule in `suggest_plants` (root)
    - `src/suggestPlants.ts`: import `sunVerdicts` from `./plants/sunVerdict.js` (do not copy it). `PlantSuggestion` gains `fits: boolean` and optional `flowerColour`. `scoreAll` keeps the `sunFit` 'none' filter, sets `fits`, and sorts fits first, then score, then id. The re-sort after Brief and Style boosts uses the same key. `fitCount` counts fitting plants after filters and the size check, before `limit`.
    - Footprint output gains `fitCount` and, when it is 0, `fitNote`: "No plant fits this bed: it gets {winter} h of winter sun and {summer} h in summer. Move or resize it with find_spot." (one decimal, same rounding as the `apply_layout` message). The bed-only legacy shape gets `fits` per suggestion only.
    - Do not edit `applyLayout.ts`, `checkDesign.ts` or `sunBand.ts`.
    - _Bug_Condition: isBugCondition(X) where p.fits is missing OR the suggest and apply fit rules disagree_
    - _Expected_Behavior: p.fits = (sunVerdicts(...).length = 0); fitCount = COUNT(p.fits); fitCount 0 gives a note with both hours_
    - _Preservation: existing output fields unchanged; apply_layout results unchanged; user-named plants still placeable_
    - _Requirements: 2.1, 2.2, 2.9, 3.1, 3.2, 3.3_

  - [x] 3.4 `suggest_plants` handler and output schema (root)
    - `src/server.ts` and `src/outputSchemas.ts`: pass `fits`, `fitCount`, `fitNote` and `flowerColour` through, per footprint in batch mode. All four are optional in `suggestPlantsOutput`. Add one sentence to the tool description about `fits`, `fitCount` and batch use. Tool inputs do not change.
    - Run the root tests for `suggest_plants`, then root `npm run typecheck`.
    - _Requirements: 2.1, 2.2, 2.7, 2.9, 3.1, 3.9_

  - [x] 3.5 Checkpoint before the backend work
    - Run the full root suite (`npm test`), then `npm run typecheck`, then `npm run build`, one at a time. All must pass. Fix any failure within 3 attempts, or stop and write to `KIRO_NOTES.md`.

  - [x] 3.6 WARN logging (backend)
    - `backend/src/log.ts`: add `logWarn(event, fields)` in the same format as `logInfo` with `WARN`, swallowing write failures.
    - `backend/src/agent/loop.ts`: for each failed tool call (`isError`, a thrown call, and calls that fail before running), write one `logWarn('tool_failed', { tool, round, design_id, error })`. `error` is `JSON.stringify` of `resultToText(result).slice(0, 300)` (text blocks joined with `\n`, then cut); for a thrown call use `errorMessage(err).slice(0, 300)`. Keep the existing `mcp_call_failed` INFO line. Never log the user message, access code or API key. Successful calls write nothing new.
    - _Bug_Condition: isBugCondition(X) where a tool result has isError AND no WARN line was logged_
    - _Expected_Behavior: one WARN line with tool, round, design id, first 300 characters of the error text_
    - _Preservation: the INFO line for successful calls is unchanged_
    - _Requirements: 2.4, 3.4_

  - [x] 3.7 Step reason (backend and frontend types)
    - `backend/src/agent/types.ts` and `frontend/src/api/types.ts`: add `reason?: string` to `ToolCall`.
    - `backend/src/agent/loop.ts`: on a failed `toolCalls` entry set `reason` to the first line of the error text (split on `\r?\n`, trimmed, capped at 200 characters). Success entries get no `reason`.
    - _Requirements: 2.6_

  - [x] 3.8 Step labels and reason display (frontend)
    - `frontend/src/chat/toolLabel.ts`: add the 13 labels from the design table (`get_sun_map` "Read the sun", `list_styles` "Looked at styles", `find_spot` "Found spots", `create_draft` "Made a draft", `set_brief` "Saved your brief", `apply_layout` "Applied the layout", `set_louvres` "Set the louvres", `arrange_bed` "Arranged a bed", `add_tree` "Added a tree", `add_area` "Added an area", `add_window` "Added a window", `set_bed_edging` "Set the bed edging", `set_keep` "Marked what to keep"). Leave the 10 existing labels and the fallback as they are.
    - `frontend/src/chat/ChatPanel.tsx`: show a failed step's `reason` as a React text node. No `dangerouslySetInnerHTML`. Use `var(--name)` styles only, with no new colours.
    - Run the frontend tests, then `npm run typecheck` in `frontend/`.
    - _Bug_Condition: isBugCondition(X) where an allowlisted step shows "Used a tool" OR a failed step has no reason_
    - _Expected_Behavior: plain label for every allowlisted tool; first error line shown as plain text_
    - _Preservation: existing labels unchanged_
    - _Requirements: 2.5, 2.6, 3.5_

  - [x] 3.9 Designer rules (backend)
    - Re-read `backend/src/claude/systemPrompt.ts` first. After the last existing rule (74) append, in this order: rule 75 "Use only plants with fits: true unless the user named the plant. If a bed has fitCount 0, move or resize it with find_spot before apply_layout." and rule 76 "When the user asks for bright or colourful flowers, prefer plants tagged bright_flowers and name the flower colour." Number after the last rule found. Edit no existing rule.
    - Update the two exact-count tests from 74 to 76 and keep each an exact count: `backend/test/systemPrompt.efficiency.test.ts` (line 46) and `backend/test/systemPrompt.designerPolish.test.ts` (line 115). Record both changes in `KIRO_NOTES.md` as spec-mandated.
    - _Bug_Condition: isBugCondition(X) where the designer is not guided to use fits or bright_flowers_
    - _Expected_Behavior: 76 rules, rules 75 and 76 as written above_
    - _Preservation: rules 1 to 74 unchanged in order and wording_
    - _Requirements: 2.3, 2.7, 2.10, 3.6_

  - [x] 3.10 Integration tests
    - Scripted designer run on a 4.6 h / 14.0 h bed: `suggest_plants` returns `fitCount: 0` and the note; the next scripted step moves the bed with `find_spot`; then `apply_layout` succeeds with `fits: true` plants.
    - A batch `suggest_plants` call with two footprints gives `fitCount` for each.
    - A scripted run with one failing tool call writes one WARN line and the step list shows its label and reason.
    - `suggest_plants` through the real MCP server, in the style of `test/stdio.integration.test.ts` (the client spawns and closes the server child inside the test; it needs the root `npm run build` first): the hibiscus entry has `flowerColour` "red, pink, orange or yellow". Start no background process.
    - _Requirements: 2.1, 2.2, 2.4, 2.5, 2.6, 2.9_

  - [x] 3.11 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Fit marker, logging, labels, reasons and flower data
    - **IMPORTANT**: Re-run the SAME tests from task 1. Do NOT write new tests.
    - Run them one command at a time: root, then backend, then frontend (build the root first so the backend sees the new catalogue).
    - **EXPECTED OUTCOME**: Tests PASS (confirms the bug is fixed).
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.8, 2.9, 2.10_

  - [x] 3.12 Verify preservation tests still pass
    - **Property 2: Preservation** - Unchanged behaviour outside the bug condition
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do NOT write new tests.
    - Run them one command at a time. Also confirm no golden changed and `styles.json` is untouched.
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions).
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9_

- [x] 4. Record the D3 eval in `backend/evals.md`
  - **Ask the user first** with the `user_input` tool, and wait for the answer. Do not edit `backend/evals.md` before the user agrees. Confirm the wording of today's result: "completed only after asking the user; 14 tool calls".
  - Then locate the existing D3 case in `backend/evals.md` (read it first), and add the case "My yard, full brief, Sonnet" with today's result and the unchanged re-run target of at most 12 tool calls. Manual, run against the live model; not part of `npm test`.
  - _Requirements: 2.7_

- [x] 5. Checkpoint - Ensure all tests pass
  - Root: `npm test`, `npm run typecheck`, `npm run build`, one at a time.
  - Backend: `npm test`, `npm run typecheck`, `npm run build`, one at a time.
  - Frontend: `npm test`, `npm run typecheck`, `npm run build`, one at a time.
  - Confirm `KIRO_NOTES.md` lists the spec-mandated test changes (the two rule counts), and that no golden was regenerated.
  - Ensure all tests pass. If any fail after 3 honest attempts, write to `KIRO_NOTES.md` and ask the user.
  - Tell the user to run the D3 eval against the live model and compare with the target of at most 12 tool calls.
