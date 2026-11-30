# Implementation Plan: Designer

> **EXECUTE SEQUENTIALLY. ONE TASK AT A TIME, IN ORDER.**
> Run tasks strictly one after another, in the order they are listed. Do NOT run tasks, waves or sub-agents in parallel. Earlier parallel runs executed test suites at the same time and caused timeouts. Run only one `npm test`, `npm run typecheck` or `npm run build` at any moment, and wait for it to finish before starting anything else.

## Run rules

- Run tasks one at a time, never in parallel.
- Run one `npm test`, `npm run typecheck` or `npm run build` at a time. Wait for it to finish before starting another.
- The terminal is for `npm test`, `npm run typecheck` and `npm run build` only. A command may be followed by `--` and a file path (for example `npm test -- src/brief.test.ts`) to run one file.
- Read and search with the built-in read and search tools only. Make every file edit with the built-in edit tools only. Do not use scripts to generate or change files.
- Do not run git. Leave all changes uncommitted.
- Never read `.env` files (`backend/.env` or any other).
- Do not start background processes or fetch from the web.
- At each checkpoint, if all tests and typecheck pass, continue to the next task without asking the user.
- Stop only if a test still fails after 3 honest fix attempts. Then write what failed, what was tried and the best guess at the cause into `KIRO_NOTES.md`.
- Never weaken, skip or delete a test to make it pass.
- Never regenerate goldens.
- Do not modify `requirements.md` or `design.md`.

## Overview

The work is TypeScript throughout (MCP server in `src/`, backend in `backend/`, web app in `frontend/`). It is ordered test-first. Preservation baselines are captured from the CURRENT code before any production change. Then come the chat reply limit, the model and schema, the Brief, the plant catalogue merge, the Style catalogue, the sun map, plant suggestions, Drafts, `apply_layout`, the backend (allowlist, designId guard, system prompt, sun-map route), the frontend, and finally the "My yard" fixture, concept-layout test and eval case.

Working rules for every task:
- Write each test first and see it fail for the right reason before writing the code it covers.
- Golden files are captured once, from unmodified code, and are never regenerated from new code.
- Every property test uses fast-check with `numRuns: 20`, with no exceptions, and carries the tag comment `// Feature: designer, Property N: <text>`.
- Test and source files sit next to each other, following the existing layout in `src/`, `backend/test/` and `frontend/src/`.
- The frontend never imports from outside `frontend/`. Where a pure helper is needed on both sides (for example `draftLabel`), the frontend keeps its own copy with a comment naming the source file.

## Notes on scope

- **No 3D work in this spec.**
- **Requirements 7.4 to 7.25 (designer conversation behaviour)** are prompt rules. They are covered by the System_Prompt content test (task 16.1 and 16.6) and by the eval case (task 20.4), not by automated checks on model output.
- **Required tasks.** These are not optional and carry no asterisk: Property 16 (task 11.3), Property 20 (task 14.4), Property 27 with the same-request agent-loop tests (task 16.4), and the My yard concept-layout test (task 20.3). The MAX_TOKENS test (task 2.1) is also required.
- **Catalogue merge.** The 14 plant entries are merged with built-in file edits only (task 7.3). No script, no runtime merge code.

## Tasks

- [x] 1. Preservation baseline (before any production change)
  - [x] 1.1 Capture goldens from the current, unmodified code
    - Write a vitest test file (no standalone script) that builds fixed designs with no `brief` and no `draftOf`, and writes the current output to golden JSON files. Each golden is written only if its file does not yet exist; if it exists the test does nothing.
    - Put a comment at the top stating that goldens are captured once from unmodified code and are never regenerated.
    - Capture: `check_design` output for a design with beds and placements; `suggest_plants` output (same plants, same order) for several beds of a fixed design called with only `design_id` and `bed_id`, plus several `limit` values; the `list_designs` summary shape for a design.
    - Capture the current text of every numbered rule in `backend/src/claude/systemPrompt.ts` to a golden file.
    - Run `npm test` once and confirm it passes. Leave the files uncommitted.
    - _Requirements: 4.15, 5.8, 7.26, 9.2, 9.3, 9.8_

  - [x] 1.2 Write preservation tests that read the goldens
    - `check_design` and bed-only `suggest_plants` equal the stored values, field by field and in the same order.
    - A Design saved before this feature (no `brief`, no `draftOf`) loads through `DesignSchema` and the store and round-trips unchanged, adding no new key.
    - Every numbered rule in the System_Prompt is byte-identical to the golden text.
    - Run and confirm they pass against the current code.
    - _Requirements: 1.8, 4.15, 5.6, 7.26, 9.1, 9.2, 9.3, 9.8_

- [x] 2. Chat reply limit (MAX_TOKENS)
  - [x] 2.1 Write the failing max_tokens tests
    - In the agent-loop tests, script a Claude response with `stopReason: 'max_tokens'` whose content includes a `tool_use` block (a cut-off tool call). Assert the loop does not run the tool, and that `finalText` is the cut-off message saying the reply was cut off (not empty), `stopReason` is `max_tokens`, and the chat route returns that text to the user.
    - Add a second case with a partial text block and no tool call, with the same assertion.
    - Add a test that `MAX_TOKENS` equals 8192 and that the Claude client sends that value as `max_tokens`.
    - _Requirements: 7.2_

  - [x] 2.2 Raise the limit in `backend/src/claude/client.ts`
    - Change the single `MAX_TOKENS` constant from 4096 to 8192. Do not add a second constant. If the existing `CUT_OFF_MESSAGE` text in `backend/src/agent/loop.ts` does not say "reply was cut off" in plain words, adjust it to do so and update any existing test that quotes the old text, without weakening that test.
    - _Requirements: 7.2_

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Model and schema
  - [x] 4.1 Write failing tests for the new optional Design fields
    - `DesignSchema` accepts designs with and without `brief` and `draftOf`, and rejects a `brief` with a wrong type, a bad `maintenance` value, or `wishes`/`keepNotes` over 500 characters.
    - A design with `brief` and `draftOf` round-trips through save and load unchanged.
    - _Requirements: 1.1, 1.8, 5.6, 9.1_

  - [x] 4.2 Add the types and schema
    - In `src/types.ts` add `StyleChoice`, `Brief`, and optional `brief` and `draftOf` on `Design`. In `src/schema.ts` add `BriefSchema` and the two optional fields. Fields stay optional, never defaulted. Leave `hasPets` where it is.
    - _Requirements: 1.1, 1.7, 1.8, 5.6, 9.1_

- [x] 5. Brief
  - [x] 5.1 Write failing Brief tests
    - `setBrief` replaces `design.brief` and leaves `hasPets` unchanged. A second identical call gives the same result.
    - Rejections name the field: missing or bad `maintenance`; unknown `styleId` (lists valid ids); unknown `area` (lists the Design's Area names); `wishes` or `keepNotes` over 500 characters (names the field and the limit). A rejected call leaves the stored Design unchanged.
    - `effectiveStyleFor` returns the area entry, else the no-area entry, else undefined. Include tests for entries with an `area`, without one, and with an unknown `area`.
    - `set_brief` is listed by the server with its description and an output schema, saves and returns the Design on success, and returns an Error_Result with kind `invalid_brief` on failure.
    - _Requirements: 1.2 to 1.7, 1.9, 1.10, 1.11, 9.14_

  - [x] 5.2 Implement `src/brief.ts` and register `set_brief`
    - Add `setBrief` and `effectiveStyleFor` as pure functions. Register `set_brief` in `src/server.ts` through the existing `guard`/`mutate` helpers, with the new input schema and an output schema in `src/outputSchemas.ts`. The tool reads the Style ids through a small injected lookup that returns the Style_Catalogue ids; until task 8 it uses an empty list in tests and the real list is wired in task 8.3.
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.10, 1.11_

  - [ ]* 5.3 Write property tests for the Brief
    - **Property 1: Brief round trip**
    - **Validates: Requirements 1.7, 1.9**
    - **Property 2: Brief idempotence**
    - **Validates: Requirements 1.3**
    - **Property 3: Brief validation rejects bad fields and names them**
    - **Validates: Requirements 1.4, 1.5, 1.6, 1.10**
    - **Property 4: Style resolution follows area-then-overall precedence**
    - **Validates: Requirements 1.11**

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Plant catalogue and tags
  - [x] 7.1 Write failing catalogue content tests
    - `TAGS` contains `fragrant`, `low_maintenance`, `strong_scent` and the six Style_Tags (`style_tropical_resort`, `style_coastal`, `style_mediterranean_herb`, `style_japanese_calm`, `style_cottage`, `style_modern_native`), and no `rodent_deterring` anywhere in the catalogue or `TAGS`.
    - The Plant_Catalogue passes `validatePlant` for every entry, with unique ids.
    - Each of the 14 entries from `docs/new-plants.json` (7) and `docs/new-plants-low-maintenance.json` (7) is present in `src/plants/catalogue.json`, and its `toxicToPets` and `sources` are deep-equal to the docs file's. The test reads both docs files and compares, so the match is proven by the test and not asserted by hand.
    - Every Style_Tag has at least one Plant carrying it.
    - _Requirements: 4.1, 4.3, 4.4, 4.5, 4.6, 9.5, 9.6_

  - [x] 7.2 Extend `TAGS` in `src/plants/types.ts`
    - Add `fragrant`, `low_maintenance`, `strong_scent` and the six Style_Tags. Never add `rodent_deterring`.
    - _Requirements: 4.4, 4.6_

  - [x] 7.3 Merge the 14 plant entries into `src/plants/catalogue.json` with built-in file edits
    - Read `docs/new-plants.json` and `docs/new-plants-low-maintenance.json` with the read tool. Add each of the 14 entries to `src/plants/catalogue.json` with the built-in edit tools (for example `str_replace` on the closing bracket of the array). Do not use any script, shell redirection or generated code. Keep `toxicToPets` and `sources` exactly as in the docs files. Do not edit the docs files. If an id already exists in the catalogue, stop and write the clash to `KIRO_NOTES.md`.
    - Add no runtime merge code. The server keeps reading one plant file.
    - _Requirements: 4.1, 4.2, 4.3_

  - [x] 7.4 Tag the entries
    - With built-in edits, add the new Tags to every existing and new catalogue entry for which the Tag is true (fragrance, low maintenance, strong scent, and each fitting Style_Tag). Ensure every Style_Tag is carried by at least one Plant. Keep existing Tags.
    - Run the task 7.1 tests and the existing plant tests, and confirm they pass.
    - _Requirements: 4.4, 4.5, 4.6, 9.5, 9.6_

- [x] 8. Styles
  - [x] 8.1 Write failing Style tests
    - The real `src/styles/styles.json` loads with exactly the six ids and no plant-id-shaped field.
    - `StyleSchema` rejects a missing field, an unknown enum value, an unknown Tag in `preferredTags` or `avoidTags`, and a duplicate `id`. `loadStyleCatalogue` reports the file path, the Style `id` (or array index when `id` is missing) and the failing field, excludes only that Style and still loads the rest.
    - Every `preferredTags` and `avoidTags` entry is in `TAGS`.
    - `list_styles` is listed with a description and an output schema, takes no input, is read-only, and returns every loaded Style.
    - _Requirements: 3.1 to 3.8, 4.7, 9.4, 9.5_

  - [x] 8.2 Implement `src/styles/schema.ts`, `src/styles/loader.ts` and `src/styles/styles.json`
    - Write the six Styles with built-in edits. Validate `preferredTags` and `avoidTags` against the live `TAGS`. Loader never throws and never writes to the file. Report errors at startup.
    - _Requirements: 3.1 to 3.5, 3.7, 3.8, 4.7_

  - [x] 8.3 Register `list_styles` and wire the catalogue into `set_brief`
    - Load the Style_Catalogue once in `createServer` (or its caller in `src/index.ts`), register `list_styles` in `src/server.ts` with an output schema in `src/outputSchemas.ts`, and replace the empty Style id lookup from task 5.2 with the real Style ids. Update the task 5.1 tests that used an empty list, without weakening them.
    - _Requirements: 1.5, 3.5, 3.6, 3.7_

  - [ ]* 8.4 Write property tests for Styles
    - **Property 10: A malformed Style is reported and excluded without blocking the rest**
    - **Validates: Requirements 3.2, 3.3, 3.4, 3.5, 4.7**
    - **Property 11: list_styles returns the whole catalogue**
    - **Validates: Requirements 3.6**

- [x] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Sun map
  - [x] 10.1 Write failing sun-map tests
    - Cells lie inside the lot and outside house, garage, shed, pool and other solid footprints; cells in a lawn, patio, deck, path and under a gazebo or louvred roof are included, with open louvres casting no shade and closed louvres casting shade.
    - A cell centred inside a bed gets the same hours as `bedSunHours` for that point and season.
    - Area summaries: `min`, `mean`, `max`, `sunniestCell`, `shadiestCell`. Hours lie from 0 to the season's day length.
    - `get_sun_map` input: `cell` default 1; `cell` below 0.5 or above 2 is rejected with the allowed range; the tool is read-only, is listed with a description and an output schema, and returns `design_not_found` for an unknown id.
    - _Requirements: 2.1 to 2.6, 2.11, 2.12, 9.15_

  - [x] 10.2 Implement `src/sunMap.ts` and register `get_sun_map`
    - `getSunMap` reuses the existing shadow caster and transmission pipeline in `src/sun/sunHours.ts`. Add the `getSunMapInput` schema, the output schema, and the read-only tool in `src/server.ts`.
    - _Requirements: 2.1 to 2.6, 2.11, 2.12_

  - [ ]* 10.3 Write property tests for the sun map
    - **Property 5: Sun map cell hours agree with bed sun hours**
    - **Validates: Requirements 2.4**
    - **Property 6: Sun map area summaries aggregate correctly**
    - **Validates: Requirements 2.5**
    - **Property 7: Sun map hours stay within the season's day length**
    - **Validates: Requirements 2.6**
    - **Property 8: Sun map excludes solid footprints and includes permeable surfaces**
    - **Validates: Requirements 2.11, 2.12**
    - **Property 9: cell size out of range is rejected**
    - **Validates: Requirements 2.2**

- [x] 11. Plant suggestions
  - [x] 11.1 Write failing `suggest_plants` tests
    - `polygon` footprint: exactly one of `bed_id` or `polygon` (neither and both are rejected with a message saying exactly one is required); optional `style_id` and `limit`.
    - Ranking uses the Brief (`maintenance`, `fragrance`), the Style's `preferredTags` and `avoidTags`, and code-computed winter and summer hours. Each suggestion carries `reasons` such as `sun_fit`, `fragrant`, `low_maintenance`, `style_match`.
    - With `hasPets` true, no plant with `toxicToPets.status` toxic is returned. No plant that would get a scorch or sulk warning at the footprint is returned. With `maintenance` low, a `low_maintenance` plant ranks at or above an otherwise equal plant without it.
    - The tool is listed with a description and an output schema.
    - _Requirements: 4.8 to 4.14_

  - [x] 11.2 Implement `suggestPlantsForFootprint` and extend the tool
    - In `src/suggestPlants.ts`, layer the Brief, Style and pet logic over the existing scoring without changing its behaviour when no filters are given. Extend `suggestPlantsInput` and the `suggest_plants` tool, and its output schema, with `style_id`, `polygon` and `reasons`.
    - _Requirements: 4.8 to 4.14, 4.15_

  - [x] 11.3 Write property test for bed-only `suggest_plants` (required)
    - **Property 16: suggest_plants on a bed with no Brief matches the pre-feature behaviour**
    - **Validates: Requirements 4.15**
    - Expected values come from the task 1 goldens and from the unchanged pre-feature scoring function, never from the new code path.

  - [ ]* 11.4 Write the remaining property tests for `suggest_plants`
    - **Property 12: suggest_plants excludes toxic plants when the Design has pets**
    - **Validates: Requirements 4.10**
    - **Property 13: suggest_plants never returns a scorch- or sulk-risk plant for that footprint**
    - **Validates: Requirements 4.12**
    - **Property 14: suggest_plants requires exactly one of bed_id or polygon**
    - **Validates: Requirements 4.13**
    - **Property 15: preferred-tag and low-maintenance boosts never lower a plant's rank**
    - **Validates: Requirements 4.9, 4.14**

- [x] 12. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Drafts
  - [x] 13.1 Write failing Draft tests
    - `createDraft` returns a deep copy (beds, structures, placements, trees, areas, windows, `hasPets`, `brief`, keep flags) with a new id, the given name and `draftOf` set to the source id. Editing the draft never changes the source object.
    - `create_draft` saves only the new Design; the stored original, reloaded, is unchanged. It returns `design_not_found` for an unknown id.
    - `assertIsDraft` returns `not_a_draft` for a Design without `draftOf`.
    - `list_designs` summaries include `draftOf` for a Draft, omit it otherwise, and still list Designs saved before this feature.
    - `draftLabel` gives `"<name> (draft of <original name>)"`, and the Draft's own name when the original is missing.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.7, 5.8, 9.19_

  - [x] 13.2 Implement `src/drafts.ts` and register `create_draft`
    - Add `createDraft`, `assertIsDraft` and `draftLabel`. Register `create_draft` in `src/server.ts` with an output schema. Add optional `draftOf` to the `list_designs` summary in the MCP tool and its output schema.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.7, 5.8_

  - [ ]* 13.3 Write property tests for Drafts
    - **Property 17: create_draft copies the Design and leaves the original unchanged**
    - **Validates: Requirements 5.1, 5.2**
    - **Property 18: The Draft label follows the original's name, or falls back**
    - **Validates: Requirements 5.3, 5.7**

- [x] 14. apply_layout
  - [x] 14.1 Write failing `apply_layout` tests
    - `not_a_draft` is returned first for a Design without `draftOf`, even when the layout is also malformed.
    - Input shapes: structures, lawns, trees, beds with polygon or `{width, depth, along, position}`, `edging`, `plants: [{plantId, count}]`, and `remove`.
    - Every failing item is named in one error, capped at `MAX_MESSAGE_LENGTH`. A rejected call leaves the stored Design equal to the Design before.
    - Kept structures and kept beds cannot be removed, moved or covered, and the error names the item. A new bed whose polygon contains a kept tree is accepted and the tree is unchanged.
    - Bed plants are placed with `arrangeBed` (tallest to the south, kinds grouped). When plants do not fit, the error names the bed and gives per-plant counts that fit, and suggests removing plants or enlarging the bed. The `arrange_bed` tool now uses the same wording in place of "do not fit in rows. Nothing was moved."
    - On success the result is the stored Design plus the `check_design` result.
    - _Requirements: 5.4, 5.5, 6.1 to 6.12, 9.13_

  - [x] 14.2 Add the shared fit-shortfall message
    - Add `fitShortfallMessage(bedName, requested, fits)` as a pure helper. Make the `arrange_bed` tool use it for `does_not_fit`, and update the old message text in existing tests only where they quote the old wording, without weakening them.
    - _Requirements: 6.8, 6.9_

  - [x] 14.3 Implement `src/applyLayout.ts` and register `apply_layout`
    - Pure function that never mutates its input. Order: `assertIsDraft` first, then removals and keep checks, then existing single-item validators accumulating all failures, then `arrangeBed` per bed. Register the tool in `src/server.ts` through `mutate` with the `extra` callback that returns the `check_design` result, plus its input and output schemas.
    - _Requirements: 5.4, 5.5, 6.1 to 6.12_

  - [x] 14.4 Write property test for all-or-nothing (required)
    - **Property 20: A rejected apply_layout changes nothing (all-or-nothing)**
    - **Validates: Requirements 6.3, 6.4, 6.11**
    - Generate drafts and layouts that are rejected for varied reasons (invalid item, kept-item conflict, fit shortfall, mix of valid and invalid items), then reload the Design from the store and compare it to the Design before the call.

  - [ ]* 14.5 Write the remaining property tests for `apply_layout`
    - **Property 19: apply_layout is rejected on any Design without draftOf, before other validation**
    - **Validates: Requirements 5.4, 5.5, 6.12**
    - **Property 21: apply_layout protects kept items**
    - **Validates: Requirements 6.5**
    - **Property 22: A new bed may contain a kept tree without disturbing it**
    - **Validates: Requirements 6.6**
    - **Property 23: apply_layout's bed plants satisfy the arrangeBed ordering**
    - **Validates: Requirements 6.7**
    - **Property 24: A fit shortfall names the bed and states accurate per-plant counts**
    - **Validates: Requirements 6.8, 6.9**
    - **Property 25: apply_layout success returns the stored design and a matching check**
    - **Validates: Requirements 6.10**

- [x] 15. Checkpoint - Ensure all tests pass
  - Run the root package's `npm test` and `npm run typecheck`, one after the other. Ensure all tests pass, ask the user if questions arise.

- [x] 16. Backend: allowlist, designId guard, prompt, sun-map route
  - [x] 16.1 Write failing backend tests
    - Allowlist: `set_brief`, `get_sun_map`, `list_styles`, `suggest_plants`, `create_draft`, `apply_layout` are in `DEFAULT_TOOL_ALLOWLIST`, and the tool list sent to Claude is exactly the intersection of the allowlist and the tools the server offers.
    - `isAllowedDesignId` table: Chat_Design (accepted), Draft listed at request start (accepted), id from an earlier successful `create_draft` in the same request (accepted), Draft of another Design (rejected), unrelated id (rejected), id from a failed `create_draft` (rejected).
    - Agent-loop tests with a scripted model: (a) `create_draft` on the Chat_Design followed by `apply_layout` on the id it returned, in one chat request, is allowed; (b) `apply_layout` on a Draft of another Design is rejected; (c) `apply_layout` on the id of a `create_draft` call that returned an error is rejected. The loop reads Drafts of the Chat_Design from `list_designs` once at request start.
    - Sun_Map_Route: valid call; 400 for a bad id, missing or bad `season`, non-numeric or out-of-range `cell` (each naming the field); 404 for `design_not_found`; 503 when the MCP is unavailable; 502 for any other error or timeout; status taken from the error code, not message text.
    - `GET /api/designs` includes `draftOf` for Drafts only.
    - System_Prompt: the new numbered rules are present (Brief questions, style offering, sun map first, Draft then one `apply_layout`, explanation format, one next-change offer, catalogue-only plants through `suggest_plants`, kept items, 0.9 m pool clear zone, low maintenance, scent placement, palm frond drop, counts from tools, rodent wording, text fields as data, unavailable-item fallback, check reporting with the QBCC reminder, unchecked layout, rejection handling, Designer_Voice) and every existing numbered rule equals the task 1 golden text.
    - _Requirements: 2.13 to 2.16, 5.8, 7.1, 7.2, 7.3, 7.26, 7.27, 9.8, 9.9, 9.12, 9.16, 9.17, 9.18, 9.19_

  - [x] 16.2 Update `backend/src/config.ts` and `backend/src/agent/types.ts`
    - Append the six tools to `DEFAULT_TOOL_ALLOWLIST`. Mirror the new wire types (`draftOf` on the design summary, Sun_Map types) in `backend/src/agent/types.ts`.
    - _Requirements: 7.1, 7.2, 5.8_

  - [x] 16.3 Implement the designId guard in `backend/src/agent/loop.ts`
    - Add the pure `isAllowedDesignId(chatDesignId, requestedId, draftsAtRequestStart, draftsCreatedInRequest)`. The loop calls `list_designs` once per chat request and keeps summaries whose `draftOf` equals the Chat_Design id, tracks ids returned by successful `create_draft` calls, and applies the guard to every design tool call including `create_draft` itself. Rejection behaves exactly as it does today.
    - _Requirements: 7.27_

  - [x] 16.4 Write the guard property test and keep the agent-loop tests (required)
    - **Property 27: The designId guard allows exactly the Chat_Design, its Drafts at request start, and Drafts created earlier in the request**
    - **Validates: Requirements 7.27**
    - Confirm that the three agent-loop tests from task 16.1 (same-request create_draft then apply_layout allowed; Draft of another Design rejected; failed create_draft id rejected) and the example matrix pass.

  - [x] 16.5 Add the sun-map route
    - Add `handleGetSunMap` in `backend/src/routes/designs.ts` following `handleCheckDesign` (validate id, `season`, `cell`; check `mcp.available`; call `get_sun_map`; status from `errorCode` only) and the `app.get` line in `backend/src/app.ts`. Pass `draftOf` through the design list route.
    - _Requirements: 2.13, 2.14, 2.15, 2.16, 5.8_

  - [x] 16.6 Extend the System_Prompt
    - Append the new numbered rules in `backend/src/claude/systemPrompt.ts`, continuing the existing numbering. Leave every existing rule byte-for-byte unchanged.
    - _Requirements: 7.4 to 7.26_

  - [ ]* 16.7 Write the allowlist property test
    - **Property 26: The chat tool filter never sends an unlisted tool**
    - **Validates: Requirements 7.1, 7.2**

- [x] 17. Checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run typecheck` in the root package, then in `backend`, one after another. Ensure all tests pass, ask the user if questions arise.

- [x] 18. Frontend
  - [x] 18.1 Write failing frontend tests
    - The "Sun map" pill is off by default. While on, the plan fetches `/api/designs/:id/sun-map` with the current season, draws one cell rect per grid cell using theme tokens only, and shows a legend entry. A stylesheet test confirms the new rules use `var(--name)` only.
    - The design selector shows `"<name> (draft of <original name>)"` for a Draft and the Draft's own name when the original is not loaded.
    - A successful `create_draft` tool call in a chat response switches the Plan_View and the selector to the new Draft, keeps the message history, leaves the conversation counter and tag unchanged, and the next chat request carries the Draft's id.
    - _Requirements: 2.7 to 2.10, 5.3, 5.7, 7.28, 7.29, 9.10, 9.11_

  - [x] 18.2 Update `frontend/src/api/types.ts` and add the label helper
    - Mirror the Sun_Map types and `draftOf` (with the source-file comment). Add a frontend copy of `draftLabel` in `frontend/src/header/` as pure logic with a comment naming `src/drafts.ts`. Add the API client method for the sun-map route.
    - _Requirements: 5.3, 5.7_

  - [x] 18.3 Add the Sun map pill and overlay
    - Add the pill in the Plan_Controls row of `frontend/src/plan/PlanView.tsx`, the overlay layer, new `--color-sun-low` and `--color-sun-high` style tokens (and any others needed) in `frontend/src/styles/theme.css`, and the legend entry in `legendEntries.ts`. Read `.kiro/steering/visual-style.md` first. If it does not exist, follow the visual-style rules in the workspace rules and STOP to ask the user before continuing.
    - _Requirements: 2.7, 2.8, 2.9, 2.10_

  - [x] 18.4 Add Draft labels and the create_draft switch
    - Use the label helper in the design selector. In `frontend/src/App.tsx`, when a chat response contains a successful `create_draft`, switch the current design id and selector only, without touching the chat reducer's messages, conversation counter or tag.
    - _Requirements: 5.3, 5.7, 7.28, 7.29_

- [x] 19. Checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run typecheck` in `frontend`, then `npm run build` in `frontend`, one after another. Ensure all tests pass, ask the user if questions arise.

- [x] 20. "My yard" fixture, concept layout and eval
  - [x] 20.1 Write the failing fixture tests
    - `src/fixtures/myYard.export.test.ts`: the fixture has a valid UUID `id` and the name "My yard", passes `DesignSchema`, and `docs/my-yard.design.json` is written only if it does not exist (and never overwritten), then parses as a valid Design named "My yard".
    - Fixture content: `northAngle` 90, lot 20 m by 32 m, house at x 6.9 to 17 and y 5.3 to 22.9, garage at x 0 to 6.9 and y 2.3 to 10.6, new room (house type) at x 6.9 to 11.5 and y 22.9 to 24.3 with windows facing west and south, pool at x 7.3 to 16.8 and y 25.4 to 29.4 with a pool fence at y 25.3 to 29.5, six kept palms along y = 31.5 (about 3 m tall, spread about 2 m), kept gardenias in the front yard (y 0 to 5.3), Areas `front_yard`, `side_south` (x 0 to 6.5, y 10.6 to 32), `backyard_west` (y 29.4 to 32) and `side_north` (x 17.4 to 20), pets off.
    - _Requirements: 8.1 to 8.7, 8.15, 8.16_

  - [x] 20.2 Implement `src/fixtures/myYard.ts`
    - Build the Design with `createDesign`, `addStructure`, `addTree`, `addArea`, `addWindow` and keep flags (no raw object literals), and add the write-if-missing export of `docs/my-yard.design.json` in the test file.
    - _Requirements: 8.1 to 8.7, 8.15, 8.16_

  - [x] 20.3 Write the My yard concept-layout test (required)
    - `src/applyLayout.myYard.test.ts`: create a Draft of My_Yard, then call `applyLayout` once with one hand-written concept layout (patio with louvred roof beside the new room, herb beds in the sunny strip, shade-tolerant fragrant beds beside the house, plants chosen from the catalogue). Assert: `checkDesign` reports no `scorch`, `sulk` or `climbable_zone` warning; the six palms and the gardenias are present and unchanged; every herb bed's `winterHours` is at least 6; no non-plant item and no plant with `matureHeight` of 0.9 m or more lies in the Pool_Clear_Zone; the original My_Yard Design, reloaded, is unchanged.
    - If the concept layout cannot satisfy these checks, adjust the layout, never the assertions.
    - _Requirements: 8.8, 8.9, 8.10, 8.11, 8.12_

  - [x] 20.4 Append the eval case to `backend/evals.md`
    - Add the "design my backyard" case on My_Yard with the Brief: organised edged beds, low maintenance, strongly scented herbs, fragrant flowers, dwarf trees, a patio with a partial louvred roof, bedroom views of the pool and the garden, keep the palms, no pets. Pass criteria: a Draft that keeps the palms and gardenias; sun-loving plants in the sunny west end of the south strip and in the north strip; shade-tolerant fragrant plants beside the house; a patio with a louvred roof beside the new room; no climbable_zone warning; every decision explained; original Design unchanged. Leave existing cases unchanged.
    - _Requirements: 8.13, 8.14_

  - [ ]* 20.5 Write the preservation property test
    - **Property 28: Preservation, designs without brief or draftOf behave as before**
    - **Validates: Requirements 9.1, 9.3**
    - Expected values come from the task 1 goldens.

- [x] 21. Final checkpoint - Ensure all tests pass
  - Run each package's `npm test` and `npm run typecheck` one after another (root, then `backend`, then `frontend`; each command finishes before the next starts), then `npm run build` in `backend` and in `frontend`. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional property tests and can be skipped for a faster MVP. Required tests carry no asterisk: preservation (task 1), the MAX_TOKENS test (2.1), Property 16 (11.3), Property 20 (14.4), Property 27 with the same-request agent-loop tests (16.4), the catalogue content test (7.1) and the My yard concept-layout test (20.3).
- Every property test uses `numRuns: 20`, with no exceptions.
- Golden values in task 1 come from the unmodified code and are never regenerated.
- Each task references specific requirements for traceability.
- Execution is strictly sequential: one task at a time, one test, typecheck or build command at a time.

## Task Dependency Graph

Every task is its own wave, in strict order. Nothing here may run in parallel.

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2"] },
    { "id": 4, "tasks": ["3"] },
    { "id": 5, "tasks": ["4.1"] },
    { "id": 6, "tasks": ["4.2"] },
    { "id": 7, "tasks": ["5.1"] },
    { "id": 8, "tasks": ["5.2"] },
    { "id": 9, "tasks": ["5.3"] },
    { "id": 10, "tasks": ["6"] },
    { "id": 11, "tasks": ["7.1"] },
    { "id": 12, "tasks": ["7.2"] },
    { "id": 13, "tasks": ["7.3"] },
    { "id": 14, "tasks": ["7.4"] },
    { "id": 15, "tasks": ["8.1"] },
    { "id": 16, "tasks": ["8.2"] },
    { "id": 17, "tasks": ["8.3"] },
    { "id": 18, "tasks": ["8.4"] },
    { "id": 19, "tasks": ["9"] },
    { "id": 20, "tasks": ["10.1"] },
    { "id": 21, "tasks": ["10.2"] },
    { "id": 22, "tasks": ["10.3"] },
    { "id": 23, "tasks": ["11.1"] },
    { "id": 24, "tasks": ["11.2"] },
    { "id": 25, "tasks": ["11.3"] },
    { "id": 26, "tasks": ["11.4"] },
    { "id": 27, "tasks": ["12"] },
    { "id": 28, "tasks": ["13.1"] },
    { "id": 29, "tasks": ["13.2"] },
    { "id": 30, "tasks": ["13.3"] },
    { "id": 31, "tasks": ["14.1"] },
    { "id": 32, "tasks": ["14.2"] },
    { "id": 33, "tasks": ["14.3"] },
    { "id": 34, "tasks": ["14.4"] },
    { "id": 35, "tasks": ["14.5"] },
    { "id": 36, "tasks": ["15"] },
    { "id": 37, "tasks": ["16.1"] },
    { "id": 38, "tasks": ["16.2"] },
    { "id": 39, "tasks": ["16.3"] },
    { "id": 40, "tasks": ["16.4"] },
    { "id": 41, "tasks": ["16.5"] },
    { "id": 42, "tasks": ["16.6"] },
    { "id": 43, "tasks": ["16.7"] },
    { "id": 44, "tasks": ["17"] },
    { "id": 45, "tasks": ["18.1"] },
    { "id": 46, "tasks": ["18.2"] },
    { "id": 47, "tasks": ["18.3"] },
    { "id": 48, "tasks": ["18.4"] },
    { "id": 49, "tasks": ["19"] },
    { "id": 50, "tasks": ["20.1"] },
    { "id": 51, "tasks": ["20.2"] },
    { "id": 52, "tasks": ["20.3"] },
    { "id": 53, "tasks": ["20.4"] },
    { "id": 54, "tasks": ["20.5"] },
    { "id": 55, "tasks": ["21"] }
  ]
}
```
