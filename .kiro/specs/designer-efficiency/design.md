# Design Document

## Overview

A whole-yard design should take about 8 tool calls and finish well inside the round limit, and a rejected `apply_layout` should say everything the Designer needs to fix it in one more try. The design has four code changes and one prompt change:

1. The round limit moves from a constant of 8 to `MAX_AGENT_ROUNDS` (default 30).
2. `find_spot` and `suggest_plants` gain batch inputs. The single inputs keep their exact output.
3. `apply_layout` returns a complete, structured `failures` list on rejection, next to the existing capped message.
4. The System_Prompt gains four rules after rule 68.
5. Tests and an eval case cover all of it.

Everything is additive. No existing input or output field is removed or renamed.

This design supersedes demo-protection Requirement 2.12 ("keep the existing Round_Limit, do not raise it"). The demo-protection spec files are not edited. The chat caps, the Hourly_Limit and the Daily_Cap still bound cost.

## What the code does today (read for this design)

| Area | File | Fact |
|---|---|---|
| Round limit | `backend/src/agent/loop.ts` | `DEFAULT_ROUND_LIMIT = 8`; `runAgentLoop` uses `params.roundLimit ?? DEFAULT_ROUND_LIMIT`. `routes/chat.ts` does not pass `roundLimit`, so 8 applies to every request. |
| Round limit reached | `loop.ts` | On the last round, if the model still asks for tools, the loop returns `roundLimitMessage(toolCalls)` ("...here's what I did so far: ...") without running those tools. Earlier tool calls were already saved by the MCP server, so the draft keeps its state. |
| `find_spot` | `src/findSpot.ts` | `findSpot(design, input, year)` builds both sun maps inside the call (`getSunMap` for winter and summer, cell 0.5 m), then scans a 0.5 m lattice and picks up to `limit` mutually non-overlapping candidates. Tool handler is in `src/server.ts`. |
| `suggest_plants` | `src/server.ts` (handler), `src/suggestPlants.ts` | Handler loads the design, resolves style and bed, computes `bedSunHours` for summer and winter, and returns one of two output shapes (bed-only legacy shape, or footprint shape). |
| `apply_layout` | `src/applyLayout.ts` | Collects failures per item into a local `Failure { name, kind, message }[]`, then returns one capped message (`MAX_MESSAGE_LENGTH`, 200 characters). The sun guard runs only when there are no other failures. |
| Error results | `src/response.ts`, `mutate()` in `server.ts` | `errorResult(message, code)` carries only a text block and `_meta.code`. The backend loop (`resultToText`) joins the text blocks of a result and sends them to the model. |
| Structure overlap rules | `src/operations.ts` `addStructure` | `ROOF_UNDER_TYPES = patio, deck, path`. A `gazebo` or `louvred_roof` may overlap those, and nothing else. |
| System_Prompt | `backend/src/claude/systemPrompt.ts` | Rules 1 to 66 are inline; rule 67 (`petsRule`) and rule 68 (`siteRule`) are last. |

## Architecture

```mermaid
flowchart LR
  Model[Designer model] -->|1 call| FS[find_spot requests 1..10]
  Model -->|1 call| SP[suggest_plants footprints 1..10]
  Model --> CD[create_draft]
  Model --> AL[apply_layout]
  AL -->|rejected| F["failures[] (complete)"]
  F --> Model
  FS --> SUN[(sun maps, once per call)]
  SP --> SUN2[(sun hours per footprint, once per call)]
```

Changes by file:

| File | Change |
|---|---|
| `backend/src/agent/loop.ts` | `DEFAULT_ROUND_LIMIT = 30`; new pure `resolveRoundLimit(raw)`; `runAgentLoop` uses `params.roundLimit ?? resolveRoundLimit(process.env.MAX_AGENT_ROUNDS)`. |
| `backend/src/index.ts`, `app.ts`, `routes/chat.ts` | `index.ts` resolves `MAX_AGENT_ROUNDS` from the merged env-file plus `process.env` map and passes it as `AppDeps.maxAgentRounds`; `handleChat` passes it to `runAgentLoop` as `roundLimit`. |
| `backend/.env.example` | `MAX_AGENT_ROUNDS=30` (done). |
| `src/findSpot.ts` | Split sun lookup creation out (`createSunLookups`); `findSpot` takes optional shared lookups and extra blocked rectangles; new `findSpotBatch`; new `parseFindSpotBatchArgs`. |
| `src/suggestPlants.ts` | Unchanged scoring. New small pure helpers for the batch input parsing only if the handler grows too big. |
| `src/server.ts` | `find_spot` and `suggest_plants` handlers dispatch single or batch; descriptions and input schemas updated; `mutate()` passes `failures` through to `errorResult`. |
| `src/response.ts` | `errorResult` takes an optional third argument `extra` and adds `failures` (see below). |
| `src/outputSchemas.ts` | `findSpotOutput` and `suggestPlantsOutput` accept both shapes (single fields optional, `results` optional). |
| `src/arrangeBed.ts` | The `does_not_fit` failure also returns `requested` and `fits` (already computed for the message). |
| `src/applyLayout.ts` | Structured failures, sun guard always runs, suggestions. |
| `backend/src/claude/systemPrompt.ts` | Four new rules appended. |
| `evals.md` | One new case. |

## 1. Round limit

```ts
export const DEFAULT_ROUND_LIMIT = 30;
export function resolveRoundLimit(raw: string | undefined): number {
  // Accept only a string of digits that is a positive safe integer ("30", "12").
  if (raw === undefined || !/^[1-9][0-9]*$/.test(raw.trim())) return DEFAULT_ROUND_LIMIT;
  const n = Number(raw.trim());
  return Number.isSafeInteger(n) ? n : DEFAULT_ROUND_LIMIT;
}
```

- **Source of the value.** `backend/.env` values are not copied into `process.env`, so reading `process.env` alone would ignore a value set in the env file. The value is read from the backend's merged config: the same `loadEnvFile(envFile)` plus `process.env` overlay (real environment wins) that `loadConfig` and the protection settings use. `index.ts` resolves it once at startup with `resolveRoundLimit(merged.MAX_AGENT_ROUNDS)` and passes it to `buildApp` as `AppDeps.maxAgentRounds`. `handleChat` passes `roundLimit: deps.maxAgentRounds` to `runAgentLoop`. The exact place where `index.ts` builds the merged map is read from the current file when the task runs, because demo-protection is changing it; the new code reuses that map and does not build a second one.
- `runAgentLoop` keeps a last-resort fallback for callers that pass no `roundLimit` (tests, other callers): `params.roundLimit ?? resolveRoundLimit(process.env.MAX_AGENT_ROUNDS)`, so the default is still 30 and a `process.env` value still works. The default lives only in `DEFAULT_ROUND_LIMIT`.
- `AppDeps.maxAgentRounds` is optional. When absent, `handleChat` passes nothing and the loop fallback applies.
- `"0"`, `"-3"`, `"2.5"`, `"abc"`, `""`, `"12abc"`, `" "` all give 30. `"007"` is rejected by the regex (leading zero) and gives 30, which keeps the rule simple.
- No change to the limit-reached branch: it already lists the tool calls and the draft keeps every change already saved. A test asserts both (Requirement 1.6, 1.7).
- **Existing tests.** Any existing test that asserts the old value 8 (for example `DEFAULT_ROUND_LIMIT === 8`, or a scripted model that loops 8 times) now conflicts with the new, required default. Such an assertion is changed to the new documented value, and each change is listed in `KIRO_NOTES.md` as a spec-mandated update, not a weakening. A test that passes `roundLimit` explicitly is not affected.

## 2. `find_spot` in batches

### Input

Single form (unchanged): `design_id, width, depth, area?, min_winter_hours?, min_summer_hours?, near_id?, limit?`.

Batch form: `design_id` and `requests: [{ label, width, depth, area?, min_winter_hours?, min_summer_hours?, near_id?, limit? }]`.

Parsing order, first error wins, nothing runs on an error:

1. `requests` is absent: single form, existing parser, existing messages.
2. `requests` is present and any single-form field (`width, depth, area, near_id, min_winter_hours, min_summer_hours, limit`) is also present: `requests cannot be combined with <field>; use one form.`
3. `requests` is not an array, is empty, or has more than 10 entries: `requests must be a list of 1 to 10 entries.`
4. Entry `i` is not an object: `requests[i] must be an object.`
5. Entry `i` has no non-empty string `label`: `requests[i].label must be a non-empty string.`
6. A label repeats: `requests[i].label "<x>" is used more than once.`
7. Each entry's other fields go through the existing `parseFindSpotArgs`; its message starts with the field name, so the batch message is `requests[i].` + message, for example `requests[2].width must be a number greater than 0.`
8. After parsing, `findSpot` can still return `unknown_area` or `unknown_near`. The batch message is `requests[i] ("<label>"): ` + the single-form message. The whole call fails (no partial results), with `_meta.code` set to the kind.

### Algorithm

```ts
export interface SunLookups { winter: (r: Rect) => number; summer: (r: Rect) => number }
export function createSunLookups(design: Design, year: number): SunLookups   // the two getSunMap calls

findSpot(design, input, year, shared?: { sun?: SunLookups; blocked?: Rect[] }): FindSpotResult
```

- `findSpot` calls `createSunLookups` itself when `shared.sun` is absent. That is the same two `getSunMap` calls with the same arguments as today, so the single form produces the same numbers.
- `shared.blocked` is a list of rectangles that `legal(r)` must also stay clear of (`rectsOverlap`, which uses the same `EPS` sliver rule as the rest of the file). With no `blocked`, the code path is identical to today.
- `findSpotBatch(design, requests, year)`:
  1. `sun = createSunLookups(design, year)` once.
  2. `blocked = []`.
  3. For each request in order: `r = findSpot(design, input, year, { sun, blocked })`. On `!r.ok`, stop and return the error with the index. Otherwise record the result, and if it has a candidate, push the Primary_Candidate's rectangle to `blocked`, and remember its label.
  4. `kept_clear_of` for request `i` is the labels of earlier requests that had a Primary_Candidate, in request order.
- Only the Primary_Candidate of an earlier request blocks later ones. Its other candidates are alternatives and do not block (Requirement 2.10).
- An earlier request with no candidate blocks nothing (Requirement 2.13), and its result is `{ label, candidates: [], reason, kept_clear_of: [] }`.
- Within a request the existing "distinct options" rule still applies (its own candidates do not overlap each other).
- Complexity: each request is one lattice scan, as today. Ten requests cost ten scans and two sun maps, instead of ten scans and twenty sun maps.

### Output

Single form, unchanged: `{ candidates, reason? }`.

Batch form:

```json
{ "results": [ { "label": "Patio", "candidates": [...], "reason": "...", "kept_clear_of": [] },
               { "label": "Herb bed", "candidates": [...], "kept_clear_of": ["Patio"] } ] }
```

`reason` appears only when the single form would give one. `outputSchema` (`findSpotOutput`) makes `candidates` optional and adds optional `results`, so both shapes validate.

### Roofs are not requested through `find_spot`

A candidate is by definition clear of every structure, so a `louvred_roof`, or a `gazebo` placed on a patio, can never be a `find_spot` candidate. `addStructure` already allows a roof or gazebo to overlap a patio, deck or path (`ROOF_UNDER_TYPES`), so no rule in `operations.ts` changes (Requirement 2.17). The Designer instead places the roof over part of the patio's Primary_Candidate, wholly inside it (new prompt rule 74). The `find_spot` description gets one sentence saying this, and batches may leave roofs out.

## 3. `suggest_plants` in batches

### Input

Single form (unchanged): `design_id, bed_id | polygon, style_id?, limit?, pet_safe?, edible?, native?, low_water?, tags?`.

Batch form: the same shared fields, but `footprints: [{ label, bed_id? | polygon? }]` (1 to 10) instead of top-level `bed_id` or `polygon`.

Parsing order, first error wins:

1. `footprints` absent: single form, existing validator and messages.
2. `footprints` with a top-level `bed_id` or `polygon`: `footprints cannot be combined with <field>; use one form.`
3. Not an array, empty, or more than 10: `footprints must be a list of 1 to 10 entries.`
4. Entry is not an object, has no non-empty string `label`, or repeats a label: messages naming `footprints[i]` and `.label`.
5. Each entry is validated by calling the existing `validateSuggestPlants` with the shared fields plus that entry's `bed_id` and `polygon`. A failure message is prefixed `footprints[i]: `. This reuses the single-form rules (exactly one of `bed_id` or `polygon`, polygon shape, filter types, `limit` range) without copying them. A bad shared field (for example `limit`) is reported once, at the first entry that hits it.
6. After validation, a `bed_id` that is not in the design, or an unknown `style_id`, fails the whole call with `footprints[i] ("<label>"): ` + the single-form message. No partial results.

### Algorithm

The body of the handler becomes a shared context plus a per-footprint function:

```ts
const ctx = { design, style, dates: defaultAnalysisDates(year), southVector, filters, limit };   // once
const sunCache = new Map<string, { summer: number; winter: number }>();                           // key: bed id, or JSON of the polygon
suggestForFootprint(ctx, { bedId?, polygon? }) -> the single-form output object
```

- The single form calls `suggestForFootprint` once, and returns exactly what it returned before (both the bed-only legacy shape and the footprint shape; the decision `bed && no style && no limit && no brief` moves into the function unchanged).
- The batch form loads the design once, resolves the style once, and calls `suggestForFootprint` per entry. Sun hours for a footprint are computed once per call per key through `sunCache`, so two entries that name the same bed share the result (Requirement 3.9). Sun hours of different footprints differ, so they are computed separately.
- `location` is computed once and put in each entry's output, because each entry has the same shape as a single result.

### Output

Single form unchanged. Batch form: `{ results: [{ label, ...<single output> }] }` in request order. `suggestPlantsOutput` accepts both shapes.

## 4. `apply_layout` failures the model can act on

### Result shape on rejection

The first content block stays exactly as today (capped at `MAX_MESSAGE_LENGTH`). `errorResult` gets an optional `extra` argument:

```ts
errorResult(message, code?, extra?: { failures: FailureEntry[] })
// content: [{ type:'text', text: message }, { type:'text', text: JSON.stringify({ failures }) }]
// structuredContent: { failures }   (error results are not checked against outputSchema by the MCP SDK; a test confirms it)
// _meta: { code }  as today
```

Why a second text block: the backend loop sends the joined text blocks of a result to the model, so the list reaches the model without any backend change, and it is not cut by the message cap. `structuredContent` carries the same list for clients that read it. Results without `extra` are byte-for-byte what they are today.

`mutate()` takes `failures` from the operation outcome (`{ ok:false, message, kind?, failures? }`) and passes it on. An accepted layout has no `failures` field.

### Failure_Entry

```ts
interface FailureEntry {
  item: string;                     // the item's name (or "structures[2]" when it has none)
  itemType: 'structure' | 'lawn' | 'tree' | 'bed' | 'plant' | 'remove' | 'layout';
  kind: string;                     // normalised, see below
  code?: string;                    // the original code, when kind was normalised
  message: string;                  // the uncut message for this item
  suggestion?: string;              // one plain sentence on what to do
  details?: Record<string, unknown>;
}
```

Order: the order the checks run today (removals, structures, lawns, trees, beds), then sun mismatches in bed order. This is stable for a given layout.

Kinds. The existing codes are normalised so the model sees one vocabulary:

| Original code | `kind` | `code` kept | Notes |
|---|---|---|---|
| `structure_overlap`, `bed_overlap`, `bed_partial_cover` | `overlap` | yes | `details.conflictsWith`: name of the first structure or bed whose interior the item's polygon shares (found in the working design with `sharesInterior`). Suggestion: move it (call `find_spot` again) or shrink it. |
| `outside_lot` | `outside_lot` | no | Suggestion: move it inside the lot. |
| `item_kept` | `kept_item` | yes | Suggestion: leave the kept item out of `remove`, or ask the user to clear the keep flag. |
| `does_not_fit` | `does_not_fit` | no | `details.fitCounts: [{ plantId, requested, fits }]`, from `arrangeBed`. Suggestion: use the counts that fit. |
| `plant_sun_mismatch` (sun guard) | `plant_sun_mismatch` | no | `details`: see below. |
| anything else (`duplicate_name`, `gate_off_fence`, `plant_not_found`, `item_not_found`, `invalid_layout`) | same as the code | no | |

`pool_clear_zone` is in the vocabulary of the request, but `apply_layout` has no pool clear-zone check of its own today (the clear zone is enforced by `find_spot` and reported by `check_design`). This design does not add one. A pool-fence crossing that `addStructure` already rejects is reported as `overlap`. If the investigation in section 7 shows a clear-zone failure that `apply_layout` should report, a task is added then.

### `does_not_fit`

`ArrangeBedResult` failure gains optional `requested` and `fits` (both already passed to `noFit` for the message). `applyLayout` copies them into `details.fitCounts`, one entry per plant id. No existing field changes.

### `plant_sun_mismatch`

`sunMismatches` already computes the bed's summer and winter hours once per bed. It now also returns, per mismatch, `bedId`, `plantId` and the two hours. For each mismatch the entry is:

```json
{ "item": "Herb bed", "itemType": "bed", "kind": "plant_sun_mismatch",
  "message": "...", "suggestion": "Choose plants from suggestedPlantIds for this bed.",
  "details": { "plantId": "...", "plantName": "...", "verdict": "...",
               "bedWinterHours": 3.2, "bedSummerHours": 7.9, "suggestedPlantIds": ["a","b","c"] } }
```

`suggestedPlantIds` (at most 3) come from `suggestPlantsForFootprint` for the bed's polygon and hours, with the design's Brief and `hasPets`, the layout's south vector, limit 50, no style (a layout carries none). Each candidate is then checked with the same `sunVerdicts(plant.sun, summer, winter)` rule that failed, and kept only when that returns no verdict. The failing plant is excluded. When fewer than 3 survive, the list is shorter; when none do, it is empty and `suggestion` says no catalogue plant fits that bed's sun, so the bed should be moved or the plants changed. Hours use the same rounding as the message (one decimal), taken from the same `bedSunDetail` call.

### The sun guard always runs

Today the guard is skipped when other failures exist, so a layout with a structural error and a sun problem reports only the first. Now `sunMismatches` always runs on the working design (it only looks at beds that were applied and planted). Its entries are appended to `failures`.

- The human-readable `message` and `kind` are built as today: from the structural failures when there are any (`invalid_layout`), otherwise from the mismatches (`plant_sun_mismatch`). The cap is unchanged.
- When structural failures exist, the working design lacks the items that failed, so a mismatch caused by shade from a failed structure could be wrong. In that case each `plant_sun_mismatch` entry gets `details.provisional: true` and the suggestion adds "recheck after fixing the other failures". The Designer rule says to fix them all and try once more, so a provisional entry costs nothing.

## 5. Designer rules

Appended after the last rule in `buildSystemPrompt`. Demo-protection added rules 69 and 70 after rule 68, so the new rules are 71 to 74. They are added after the last existing rule, and rules 1 to 70 are untouched. The task re-reads `systemPrompt.ts` before editing and numbers the new rules after whatever the last number is then. The existing exact rule-count test goes from 70 to 74; this is a spec-mandated update and the test stays an exact count.

71. Use the batch forms. Call `find_spot` once with `requests` for all new structures and beds (roofs excepted, rule 74), and call `suggest_plants` once with `footprints` for all beds. Do not call either tool once per item. This refines rules 59 and 62.
72. Work in this order: `get_sun_map` once for each season you need, `list_styles` once, `find_spot` (one batch), `suggest_plants` (one batch), `create_draft`, `apply_layout`. A whole-yard design usually takes about 8 tool calls. The first candidate of each `find_spot` result is clear of the others in the batch, so use them together.
73. When `apply_layout` is rejected, read every entry in `failures`, fix all of them in one new layout, and call `apply_layout` once more. If that is rejected too, do not retry. Tell the user in plain words what is blocking the layout and ask how to proceed. This replaces rule 56 for `apply_layout`, and it does not change the rule for a Seeded_Error.
74. A `louvred_roof`, or a gazebo placed on a patio, must overlap its patio, so do not ask `find_spot` for it. Place it over part of the patio's chosen candidate (for example the half nearest the room the user named), wholly inside the patio's outline. This is an exception to rule 59.

The wording uses tool names because these rules are for the model; rule 57 keeps tool names out of replies to the user. Rule 71 does not contradict rule 39 (one further `apply_layout` after `check_design`), because 39 is about warnings after a successful apply.

## 6. Correctness properties and tests

Property tests use fast-check with `numRuns: 20`. Tests sit next to the file they test in each package, following the convention already used there. Preservation tests are written first, against the current code, before any production change.

**Preservation (written first).**
- `find_spot` single form: for a fixed design and several inputs (with and without `area`, `near_id`, minimums, `limit`, and an empty result), the tool output equals the expected value captured from the current code and written into the test as a literal (a characterisation test, not a regenerated golden). A property test also checks that, for random valid inputs, the single-form tool output equals `{ candidates, reason? }` from calling `findSpot` directly.
- `suggest_plants` single form: the same for the bed-only legacy shape and for the footprint, style and brief shapes.
- `apply_layout`: an accepted layout returns the same design and `check` as before (no `failures`); a rejected layout's first content block equals the old message, including the cap.

**Properties.**
1. Batch results are in request order, with the request labels. (`find_spot`, `suggest_plants`)
2. Primary_Candidates of one `find_spot` batch never share interior area, and each lies inside the lot. `kept_clear_of` lists exactly the earlier labels that had a Primary_Candidate.
3. A batch with one entry equals the single form's candidates for the same input.
4. Sun maps: with `getSunMap` spied (module mock that calls through), a batch of 1 to 10 requests calls it exactly twice (winter, summer); a `suggest_plants` batch loads the design once and computes each distinct footprint's hours once.
5. Input errors: for each invalid entry position `i` and field, the message contains `requests[i].<field>` (or `footprints[i]`), and no sun map is computed.
6. `resolveRoundLimit(String(n)) === n` for positive integers; any other generated string gives 30.
7. `failures` completeness: for a layout built with k independent bad items (an overlapping structure, an outside-lot bed, a duplicate name, a sun-mismatched plant), `failures.length >= k` and each bad item's name appears; the first content block is at most `MAX_MESSAGE_LENGTH` characters.
8. Every id in `suggestedPlantIds` is in the catalogue, passes `sunVerdicts` for that bed's hours, and there are at most 3.

**Example tests.**
- Roof on patio: a patio at a `find_spot` candidate plus a `louvred_roof` wholly inside it is accepted by `apply_layout` (Requirement 6.3). A roof overlapping a shed is still rejected as `overlap`.
- `does_not_fit` carries `fitCounts`; the model-visible text of a rejected layout contains the complete `failures` JSON while the first block stays capped.
- The error result with `structuredContent` passes through the real in-process MCP server without a protocol error.
- Agent loop: default 30; unset, empty, `0`, `-1`, `2.5`, `abc` fall back; a valid value is used; a scripted model that never stops gets `roundLimitMessage` after exactly the limit and its earlier tool calls are listed; a scripted model using the batch flow (`get_sun_map` x2, `list_styles`, `find_spot`, `suggest_plants`, `create_draft`, `apply_layout`, then text) finishes in 8 rounds or fewer, under 10 (Requirement 6.4).
- System prompt: each of the four new rules is present; they come after the last existing rule (70); the text of rules 1 to 70 is unchanged (compare against the prompt built before the change for a design with and without pets and a house); the exact rule-count test now expects 74.
- Round limit from the merged config: a value supplied only through the env-file map (not in `process.env`) is the limit `handleChat` passes to `runAgentLoop` (Requirement 1.5).
- `.env.example` contains the `MAX_AGENT_ROUNDS` line (read with the file tool, not a test).

**Eval (`evals.md`).** New case: "My yard, full brief, one request". Pass when the reply has no "ran out of steps" text and the request used at most 12 tool calls. It is run by hand against the live model, so it is listed but not part of `npm test`.

## 7. Investigation: the two `apply_layout` failures from the 1 Dec "My Hell" test

**Status: open. The backend log is not available, so the cause is not known.** The cause cannot be recorded without them, and this design does not guess it. When the user pastes the lines, this section is filled in with: the two messages, the items they name, and which of these it was:

- a model mistake the new `failures` list and rules would have let it fix (for example a roof placed through `find_spot` rejected as `overlap` with its patio, which rule 74 now prevents);
- a defect in `apply_layout` or `addStructure` (a wrong rejection), which gets its own fix and test in the tasks;
- a check that `apply_layout` lacks (for example the pool clear zone), which is reported to the user as a decision, not added silently.

Tasks include a gate: the investigation task is not marked done until this section names the cause.

## Risks and notes

- **Old default in tests.** Existing assertions of 8 rounds must change with the new default (section 1). Each is recorded in `KIRO_NOTES.md`.
- **Which server runs.** The backend starts the MCP server from the root `dist` (project memory). After the root changes, `npm run build` at the root must run before any manual check against the live chat; tests that import `src` directly are not affected.
- **Error `structuredContent`.** If a test shows the SDK rejects `structuredContent` on an error result, the `failures` list stays in the second text block only (the model reads that) and the `structuredContent` line is dropped. The requirement is still met by the content block.
- **Token size.** A complete `failures` list is longer than the old message. It is bounded by the number of items in a layout, and each entry is a few lines, so it stays small next to the layout the model sent.
- **Prompt length.** Four rules (71 to 74) add under 1,500 characters to a prompt that carries the whole design snapshot.
