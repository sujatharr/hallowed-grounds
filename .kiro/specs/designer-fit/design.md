# Designer Fit Bugfix Design

## Overview

`suggest_plants` and `apply_layout` judge a plant's sun fit by two different rules. `suggest_plants` uses `sunFit` in `src/plants/sunBand.ts`, which keeps a plant when at least one of the two seasons is within the band. `apply_layout` rejects a plant with `sunVerdicts` in `src/plants/sunVerdict.ts`, which fails a plant when either season is outside it. So `suggest_plants` offers plants that `apply_layout` then rejects as scorch or sulk. The 1 Dec D3 eval hit this on a south bed with 4.6 h winter and 14.0 h summer sun, and the designer had to stop and ask the user.

Three smaller defects came with it: no log line for failed tool calls, a generic "Used a tool" label for 13 allowlisted tools with no reason shown on failed steps, and no flower colour or `bright_flowers` data in the plant catalogue.

The fix is additive:

1. `suggest_plants` imports `sunVerdicts` (not a copy) and marks each suggestion `fits`, ranks fitting plants first, and adds `fitCount` and a one-line note when it is 0.
2. `loop.ts` writes one WARN line for each failed tool call.
3. The frontend gets a label for every allowlisted tool, and each failed step carries a one-line reason.
4. The plant schema gets an optional `flowerColour`, a `bright_flowers` tag, a backfill, and four merged plants.
5. Two designer rules (75 and 76) are appended.
6. The D3 eval case is recorded in `backend/evals.md` after asking the user.

`apply_layout` is not edited, so its accept and reject results cannot change (Requirement 3.2).

Run rules from the requirements apply to every task: one task at a time, one `npm test`, `typecheck` or `build` at a time, built-in tools only, no `.env` reads, never weaken, skip or delete a test, no golden regenerated, `numRuns` 20, stop after 3 honest attempts and write to `KIRO_NOTES.md`.

## Glossary

- **Bug_Condition (C)**: A designer run where `suggest_plants` gives a plant no `fits` marker or a marker that disagrees with `apply_layout`, a failed tool call writes no log, an allowlisted tool shows "Used a tool", a failed step has no reason, or the user asks for bright flowers and no plant carries `bright_flowers`.
- **Property (P)**: Every suggestion has `fits` equal to "`sunVerdicts` returns no verdict"; failures are logged and explained; every allowlisted tool has a plain label; bright-flowering plants are tagged and named by colour.
- **Preservation**: Existing inputs, output fields, accept and reject results, INFO log line, step labels, rules 1 to 74, catalogue ids and thresholds, `styles.json` and goldens.
- **Fit rule**: `sunVerdicts(plant.sun, summerHours, winterHours)` in `src/plants/sunVerdict.ts`. A plant fits when the list is empty.
- **sunFit**: The older, looser rule in `src/plants/sunBand.ts` that `suggest_plants` uses to drop plants. It stays, as the first filter.
- **fits / fitCount**: New additive output fields. `fits` is per suggestion. `fitCount` is the number of fitting plants for the footprint.
- **Allowlisted tool**: A tool in `DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts` (21 tools).
- **Step**: One entry of `toolCalls` (`name`, `arguments`, `status`) shown in the chat step list.

## Bug Details

### Bug Condition

The bug shows up in five places. In `suggestPlantsForFootprint` and `suggestPlants`, `scoreAll` filters with `sunFit(...) === 'none'` only, so a plant that is right in one season and wrong in the other is returned as `marginal`. In `loop.ts`, the tool loop sets `isError` and builds `content` but writes no log for it (only the thrown case writes `mcp_call_failed`, and that line has no round, design id or error text). In `frontend/src/chat/toolLabel.ts`, the label table has 10 entries, of which 8 are allowlisted, so 13 allowlisted tools fall back. `ToolCall` has no reason field. The catalogue and `validatePlant` have no flower colour field and no `bright_flowers` tag.

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X of type DesignerRun (tool calls, tool results, step list, bed sun hours)
  OUTPUT: boolean

  RETURN (X.suggestPlantsCalled AND EXISTS p IN X.suggestions :
            p.fits is missing
            OR (sunVerdicts(p.sun, bed.summer, bed.winter) is empty) != p.fits)
      OR (EXISTS r IN X.toolResults : (r.isError OR r.threw) AND NOT X.warnLogged(r))
      OR (EXISTS step IN X.steps : step.tool IN allowlist AND label(step.tool) = "Used a tool")
      OR (EXISTS step IN X.steps : step.failed AND step.reason is missing)
      OR (X.userAskedBrightFlowers AND NOT EXISTS p IN catalogue : "bright_flowers" IN p.tags)
END FUNCTION
```

### Examples

- A bed with 4.6 h winter and 14.0 h summer. `suggest_plants` returns lilly_pilly (`full`, marginal). `apply_layout` rejects it as sulk (4.6 is below 5). Expected: `fits: false`, `fitCount: 0`, and the note "No plant fits this bed: it gets 4.6 h of winter sun and 14.0 h in summer."
- Same bed, port wine magnolia (`part`). `sunFit` says marginal (winter 4.6 is inside 2 to 7). `sunVerdicts` says scorch (14.0 is above 7). Expected: `fits: false`.
- `find_spot` throws or `suggest_plants` returns `isError` in round 3. Today the log shows nothing. Expected: one WARN line with tool, round 3, design id and the first 300 characters of the error text.
- A step for `get_sun_map` shows "Used a tool". Expected: "Read the sun". A failed `apply_layout` step shows "Applied the layout" plus its one-line reason.
- The user asks for bright flowers. Expected: the designer prefers `bright_flowers` plants and says "orange-red" and the like from `flowerColour`.
- Edge: the user names a plant that does not fit. Expected: still placed (Requirement 3.3, handled by `userRequested`, unchanged).

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- `suggest_plants` accepts every existing input and returns every existing output field with the same values. `fits`, `fitCount`, the note and `flowerColour` are additive. Result order may change only by putting fitting plants first.
- `apply_layout` accepts and rejects the same plants. It is not edited.
- A plant the user names can still be placed when `fits` is false.
- Successful tool calls write the same INFO line and no WARN line.
- Existing step labels are unchanged.
- Rules 1 to 74 keep their order and wording.
- Catalogue ids, `sun`, `matureSpread` and every existing value are unchanged. Plants without `flowerColour` stay valid.
- `styles.json` and all goldens are untouched. The allowlist and tool inputs are unchanged.

**Scope:**
All inputs where the bug condition does not hold are unaffected: successful tool calls, steps with an existing label, plants and designs that already work, and `apply_layout` in all cases.

## Hypothesized Root Cause

1. **Two sun rules.** `sunFit` (any one season within band, tolerance 1) was written for ranking, and `sunVerdicts` (both seasons must be inside, checked as scorch on summer and sulk on the lower of the two) was written later for `check_design` and `apply_layout`. `suggestPlants.ts` still uses the first. Confirmed by reading both files. For 4.6 h winter and 14.0 h summer, all 51 plants fail `sunVerdicts`, but 46 pass `sunFit` (see the investigation).
2. **No log on the error path.** `loop.ts` only logs `mcp_call_failed` in the catch block, with the error name only, and never logs a result with `isError`. Confirmed by reading `loop.ts` lines 222 to 245.
3. **Label table limited to the first 10 tools.** `TOOL_LABELS` was written before the designer tools were added. Confirmed.
4. **`ToolCall` has only `status`.** The wire type in `backend/src/agent/types.ts` and its frontend copy have no reason field.
5. **Schema has no colour field.** `validatePlant` checks a fixed set of fields and a closed `TAGS` list. It ignores unknown fields, so `flowerColour` would pass today, but a `bright_flowers` tag is rejected as invalid.
6. **Bright plants not merged.** `docs/new-plants-bright.json` (canna_lily, dwarf_ixora, dwarf_golden_penda, pentas) exists but its entries are not in `src/plants/catalogue.json`. The entries already carry the `bright_flowers` tag but no `flowerColour`.

## Correctness Properties

Property 1: Bug Condition - Fit marker, logging, labels, reasons and flower data

_For any_ designer run where the bug condition holds (isBugCondition returns true), the fixed designer SHALL mark every `suggest_plants` suggestion `fits` true exactly when `sunVerdicts` returns no verdict for the bed's hours, rank fitting plants first, report `fitCount` and (when it is 0) a one-line note naming the winter and summer hours, write one WARN line for each failed tool call with tool, round, design id and the first 300 characters of the error text, show a plain label for every allowlisted tool, show the first line of the error text as plain text on each failed step, and carry `flowerColour` and the `bright_flowers` tag as specified.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11**

Property 2: Preservation - Unchanged behaviour outside the bug condition

_For any_ input where the bug condition does NOT hold, the fixed code SHALL produce the same result as the original code, preserving existing `suggest_plants` fields, all `apply_layout` accept and reject results, user-named plant placement, the INFO log line, existing step labels, rules 1 to 74, catalogue ids and thresholds, `styles.json` and goldens, and the tool allowlist.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9**

## Fix Implementation

### Changes Required

| File | Change |
|---|---|
| `src/suggestPlants.ts` | Import `sunVerdicts`. `PlantSuggestion` gains `fits: boolean` and optional `flowerColour`. `scoreAll` sets `fits`, sorts fitting plants first, and returns a fit count. Footprint output gains `fitCount` and an optional note. |
| `src/server.ts`, `src/outputSchemas.ts` | `suggest_plants` handler passes the new fields through, per footprint in batch mode. `suggestPlantsOutput` allows `fits`, `fitCount`, `fitNote`, `flowerColour`. Description gets one sentence. |
| `src/plants/types.ts`, `validatePlant.ts` | `TAGS` gains `bright_flowers`. `Plant` gains optional `flowerColour`. `validatePlant` accepts it only as a non-empty string. |
| `src/plants/catalogue.json` | Backfill `flowerColour` on 14 existing plants, tag 6 existing plants `bright_flowers`, merge 4 new plants. |
| `backend/src/log.ts` | New `logWarn(event, fields)`, same format as `logInfo` with `WARN`. |
| `backend/src/agent/loop.ts` | One `logWarn` call on each failed tool call. `ToolCall` gets `reason`. |
| `backend/src/agent/types.ts`, `frontend/src/api/types.ts` | `reason?: string` on `ToolCall`. |
| `frontend/src/chat/toolLabel.ts`, `ChatPanel.tsx` | 13 new labels. Failed step shows its reason as a text node. |
| `backend/src/claude/systemPrompt.ts` | Rules 75 and 76 appended. |
| `backend/evals.md` | D3 case, after asking the user. |

### 1. Shared fit function and ranking

`suggestPlants.ts` already imports from `./plants/sunBand.js`. It adds `import { sunVerdicts } from './plants/sunVerdict.js';`. `apply_layout` already calls the same exported function, so both paths share one definition. No new fit function is created, and `applyLayout.ts` and `checkDesign.ts` are not edited.

```ts
// in scoreAll, after the existing sunFit 'none' skip:
const fits = sunVerdicts(p.sun, summerHours, winterHours).length === 0;
out.push({ ...existingFields, fits, ...(p.flowerColour !== undefined ? { flowerColour: p.flowerColour } : {}) });
// sort: fits first, then the existing score, then id
out.sort((a, b) => Number(b.fits) - Number(a.fits) || b.score - a.score || cmpId(a, b));
```

- `sunFit` stays as the first filter, so no plant that is excluded today appears. The new field marks the rest.
- In `suggestPlantsForFootprint` the re-sort after Brief and Style boosts uses the same key: `fits` first, then boosted score, then id. A boost can never lift a non-fitting plant above a fitting one.
- `fitCount` is the number of fitting plants among all plants that pass the filters and the size check, counted before `limit` is applied. Because fitting plants rank first, `fitCount > 0` means the returned list starts with a fitting plant.
- `fitCount` and the note are in the footprint shape and in each batch entry. The bed-only legacy shape gets `fits` on each suggestion and nothing else new, so its shape stays as close as possible to today's.
- When `fitCount` is 0 the output carries `fitNote`: `No plant fits this bed: it gets {winter} h of winter sun and {summer} h in summer. Move or resize it with find_spot.` Hours use one decimal, the same rounding as the `apply_layout` message.
- Plants the user names are not filtered here. `apply_layout`'s `userRequested` flag still lets them through (Requirement 3.3).

### 2. Output fields

`fits`, `fitCount`, `fitNote` and `flowerColour` are optional in `suggestPlantsOutput`, so older and newer shapes validate. No field is renamed or removed.

### 3. WARN logging

```ts
export function logWarn(event: string, fields: Record<string, string | number | boolean | null | undefined> = {}): void
// writes "[groundskeeper-backend] WARN <event> k=v ..." to stderr, swallowing write failures
```

In `loop.ts`, after `isError` is known for a call that ran (the model-visible `content` is already built), and in the catch block:

A tool result's `content` is an array of content blocks, not a string. The error text is built from the text-type blocks only: join the `text` of every block with `type === 'text'` and a string `text`, then take the first 300 characters of the joined string. This is the same join `resultToText` in `loop.ts` already does (blocks joined with `\n`), so the logger reuses it. Non-text blocks add nothing, and the 300-character cut is applied after the join, never per block.

```ts
// errorText: text blocks joined first, then cut to 300 characters
const errorText = resultToText(result).slice(0, 300);
if (isError) logWarn('tool_failed', {
  tool: use.name, round, design_id: designId,
  error: JSON.stringify(errorText),   // quoted so spaces and newlines stay on one line
});
```

- For a call that threw, there is no result. The WARN line has `tool`, `round`, `design_id` and `error_name` (the error's name, for example `Error`), with no message text and no `error=` field. Reason: existing tests (`agentLoop.mcpFailLog.test.ts`, `designerFit.preservation.test.ts`) assert the thrown message never appears in logs. Results with `isError` are unchanged and still log `error=` as above.
- Only the tool's error text is logged. The user's message, the access code and the API key are never passed in. The error text is the same text the model sees.
- `JSON.stringify` can add escape characters (for example `\n`, `\"`), so the logged `error=` value can be longer than 300 characters on the line. The 300-character limit applies to the error text before quoting, and the test measures it that way (it parses the quoted value back with `JSON.parse`).
- The existing `mcp_call_failed` INFO line stays. A thrown call now writes that INFO line and the WARN line.
- Calls that fail before running (tool not offered, design id guard, seeded) set `isError` too and are also logged, since the model sees them as errors.
- Successful calls write nothing new.

### 4. Step labels and reasons

`toolLabel.ts` adds the 13 missing allowlisted tools:

| Tool | Label |
|---|---|
| `get_sun_map` | Read the sun |
| `list_styles` | Looked at styles |
| `find_spot` | Found spots |
| `create_draft` | Made a draft |
| `set_brief` | Saved your brief |
| `apply_layout` | Applied the layout |
| `set_louvres` | Set the louvres |
| `arrange_bed` | Arranged a bed |
| `add_tree` | Added a tree |
| `add_area` | Added an area |
| `add_window` | Added a window |
| `set_bed_edging` | Set the bed edging |
| `set_keep` | Marked what to keep |

The first seven are the labels in the requirement. The last six are chosen here in the same plain style. `create_design` and `list_designs` keep their labels. Names outside the table still fall back to "Used a tool" (the existing `ChatPanel` test with `mystery_tool` keeps passing).

Failed step reason: `loop.ts` sets `reason` on a failed `toolCalls` entry to the first line of `content` (split on `\r?\n`, trimmed, capped at 200 characters). Success entries have no `reason`. The frontend renders `reason` as a React text node, so any `<` in it shows as text and no HTML is parsed. No `dangerouslySetInnerHTML`.

### 5. Plant schema, backfill and merge

- `Plant.flowerColour?: string`. `validatePlant` rejects a `flowerColour` that is present but not a non-empty string (field name `flowerColour`). Absent is valid.
- `TAGS` gains `bright_flowers`. This is a schema change. If `catalogue.test.ts`, `validatePlant.test.ts` or `designerCatalogue.test.ts` pin the tag list or reject the new tag or field, **stop and ask the user**; do not edit those tests. The same applies if the new field fails the existing schema test (Requirement 2.8).
- Backfill `flowerColour` with the 14 values for existing plants named in Requirement 2.9 (hibiscus, grevillea, bottlebrush, kangaroo_paw, pigface, clivia, azalea, lavender, society_garlic, plumbago, scaevola, frangipani, gardenia, star_jasmine). The 4 new plants carry their colour in the merge. Only `flowerColour` is added to existing entries, and a test compares every other field to the pre-change value.
- Tag `bright_flowers` on hibiscus, grevillea, bottlebrush, kangaroo_paw, pigface and clivia (Requirement 2.10), plus the four new plants, whose entries in `docs/new-plants-bright.json` already carry it.
- Merge canna_lily, dwarf_ixora, dwarf_golden_penda and pentas from `docs/new-plants-bright.json` (in the workspace) into `src/plants/catalogue.json`, keeping ids unique and entries valid. The task reads the file directly and adds each plant's `flowerColour` from Requirement 2.9 during the merge. If the existing schema rejects the `bright_flowers` tag or any field of these entries, **stop and ask the user**.
- The root `dist/plants/catalogue.json` is a build output. `npm run build` at the root refreshes it, and the backend starts the server from `dist`.

### 6. Designer rules

`systemPrompt.ts` currently ends at rule 74. Two rules are appended after it, with the existing numbering style:

75. Use only plants with fits: true unless the user named the plant. If a bed has fitCount 0, move or resize it with find_spot before apply_layout.
76. When the user asks for bright or colourful flowers, prefer plants tagged bright_flowers and name the flower colour.

The task re-reads the file first and numbers after the last rule it finds. The exact rule-count tests go from 74 to 76. These are `backend/test/systemPrompt.efficiency.test.ts` (line 46) and `backend/test/systemPrompt.designerPolish.test.ts` (line 115). Each change is spec-mandated, is recorded in `KIRO_NOTES.md`, and keeps the test an exact count. Rule 75 sits with rules 71 and 72 about batch use, so the model already uses the batch form (Requirement 2.7).

### 7. Eval record

After the code is done, **ask the user** before editing `backend/evals.md`. Then add the D3 case ("My yard, full brief, Sonnet") with today's result (completed only after asking the user; 14 tool calls) and the unchanged re-run target (at most 12 tool calls).

## Threshold investigation (report only)

Read from the code. No catalogue value was changed.

**The two rules.**

| Rule | File | Behaviour |
|---|---|---|
| `sunFit` | `src/plants/sunBand.ts` | Band by class: `full` 6 to 24 h, `part` 3 to 6 h, `shade` 0 to 3 h. Tolerance 1 h. Counts how many of summer and winter are inside `[min-1, max+1]`. 2 = good, 1 = marginal, 0 = none. `suggest_plants` drops only `none`. |
| `sunVerdicts` | `src/plants/sunVerdict.ts` | Same bands and tolerance. Scorch when summer is above `max+1`. Sulk when the lower of summer and winter is below `min-1`. A plant fits when neither applies. `check_design` and `apply_layout` use it. |

**Bed with 4.6 h winter and 14.0 h summer.**

| Sun class | Plants in catalogue | Allowed range for both seasons | Result at 4.6 / 14.0 | `sunFit` | Fits |
|---|---|---|---|---|---|
| `full` | 32 | 5 to 25 h | sulk: winter 4.6 is below 5 | marginal (summer only) | no |
| `part` | 14 | 2 to 7 h | scorch: summer 14.0 is above 7 | marginal (winter only) | no |
| `shade` | 5 | 0 to 4 h | scorch: summer 14.0 is above 4 | none | no |

- **Plants that fit: 0 of 51.** (Counted from `sun` in `src/plants/catalogue.json`: 32 full, 14 part, 5 shade.) Size does not matter, because the sun test fails first.
- **Plants `suggest_plants` offers today:** the 46 `full` and `part` plants that pass the size check (up to the limit), all marginal. All would be rejected by `apply_layout`. The 5 shade plants are already dropped.
- **Lilly pilly** (`lilly_pilly`, and also `lilly_pilly_resistant`) is `full`. It is ruled out by the sulk limit: winter 4.6 h is 0.4 h short of the 5 h minimum (6 h band minimum less 1 h tolerance).
- **Port wine magnolia** (`port_wine_magnolia`) is `part`. It is ruled out by the scorch limit: summer 14.0 h is above the 7 h maximum (6 h band maximum plus 1 h tolerance).
- **Star jasmine** (`star_jasmine`) is `part`. Same scorch limit as port wine magnolia.
- **What would change the answer:** this bed is wrong for every class because the winter-to-summer gap is large (9.4 h). If winter reached 5.0 h, all `full` plants would fit (summer 14.0 is inside 5 to 25). No `part` plant fits any bed with summer above 7 h, and no `shade` plant any bed with summer above 4 h.
- **Reading:** the thresholds are not the defect. `apply_layout` is applying a consistent rule. The defect is that `suggest_plants` did not use it. The `part` band max of 6 h and tolerance of 1 h are strict for Brisbane summer shade, which the user may want to review. This is a report only: the user decides whether any value changes.

## Testing Strategy

### Validation Approach

First surface counterexamples on the unfixed code, then check the fix and check that preserved behaviour is unchanged. Preservation tests are written first, against the current code. Property tests use fast-check with `numRuns: 20`. Optional tests are skipped. A test that fails because of a spec-mandated change (the rule count) is updated to the new documented value and recorded; no test is weakened, skipped or deleted.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples before the fix and confirm the root cause (two rules).

**Test Plan**: Run on the UNFIXED code.

**Test Cases**:
1. **Disagreement**: a bed with 4.6 h winter and 14.0 h summer. Take `suggestPlantsForFootprint` results, then ask `sunVerdicts` for each. Expect a non-empty result for every returned plant (will fail on unfixed code, which has no `fits`).
2. **Layout reject**: `applyLayout` with a suggested plant for that bed returns `plant_sun_mismatch` (passes today and shows the mismatch).
3. **Silent failure**: a scripted tool result with `isError` and no WARN line on stderr (will fail on unfixed code).
4. **Label table**: every name in `DEFAULT_TOOL_ALLOWLIST` has a label other than "Used a tool" (will fail on unfixed code for 13 names).
5. **Rule count**: the tag `bright_flowers` is rejected by `validatePlant` (will fail the "accepted" assertion on unfixed code).

**Expected Counterexamples**: lilly_pilly suggested for a sulk bed; no log; "Used a tool" for `get_sun_map`.

### Fix Checking

**Pseudocode:**
```
FOR ALL X WHERE isBugCondition(X) DO
  result := designer'(X)
  ASSERT FOR ALL p IN result.suggestions : p.fits = (sunVerdicts(p.sun, bed.summer, bed.winter).length = 0)
  ASSERT result.fitCount = COUNT(p WHERE p.fits)
  ASSERT result.fitCount = 0 IMPLIES result.fitNote contains winterHours AND summerHours
  ASSERT FOR ALL failed tool results : exactly one WARN line with tool, round, designId, errorText[0..300]
  ASSERT FOR ALL allowlisted tools : label != "Used a tool"
  ASSERT FOR ALL failed steps : reason = first line of error text, plain text
END FOR
```

### Preservation Checking

**Pseudocode:**
```
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT original(X) = fixed(X)
END FOR
```

**Testing Approach**: Property-based tests, because they cover many sun-hour pairs and catalogue plants.

**Test Plan**: Observe current behaviour first, then write the tests.

**Test Cases**:
1. **apply_layout unchanged**: the existing `applyLayout.agreement.property.test.ts`, `applyLayout.sunGuard.test.ts`, `applyLayout.preserve.test.ts` and `applyLayout.myYard.test.ts` pass without edits (Requirement 3.2, 3.3).
2. **suggest_plants fields**: for random sun hours, every field that existed before (`id`, `commonName`, `score`, `fit`, `reasons`, `recommendedCount`, `brisbaneNotes`) has the same value, and the set of returned ids equals the set before when no `limit` applies.
3. **Order tests and goldens**: before the change, search the repo for tests and goldens that assert `suggest_plants` order. If one would change, **stop and ask the user**. Do not regenerate a golden and do not change the test (Requirement 3.1, 3.8).
4. **INFO line**: a successful call writes the same INFO line and no WARN line (Requirement 3.4).
5. **Existing labels and rules**: the 10 existing labels are unchanged. Rules 1 to 74 are byte-equal to the text before the change (Requirement 3.5, 3.6).
6. **Catalogue**: for every pre-existing plant, all fields other than `flowerColour` and the added tag equal their previous value, and ids are unchanged (Requirement 3.7). `styles.json` is unchanged.

### Unit Tests

- `suggestPlants`: `fits` true and false cases for each sun class at the band edges (including exactly `min-1` and `max+1`). `fitCount` 0 gives `fitNote` containing both hours with one decimal.
- Logger spy: spy on `process.stderr.write` (the way existing log tests do). Script a tool result with `isError`, and one that throws. Assert exactly one `WARN tool_failed` line with `tool=`, `round=`, `design_id=` and an error text no longer than 300 characters. Assert the line contains none of the user message text, the access code or the API key (each set to a unique marker in the test). Assert a successful call writes no WARN line.
- Long multi-block error (in addition to the logger spy test above): script a tool result with `isError: true` and several text blocks (for example three blocks of 200 characters each, plus one non-text block), so the joined text is longer than 300 characters and a cut inside a later block is needed. Parse the `error=` value from the WARN line with `JSON.parse`, then assert its length is at most 300, that it equals the first 300 characters of the text blocks joined with `\n`, and that the non-text block adds nothing.
- Reason: a failed step's `reason` is the first line of a multi-line error. A tool error with `<b>x</b>` renders as literal text in `ChatPanel`.
- Labels: each of the 21 allowlisted tools maps to a non-empty label other than the fallback.
- `validatePlant`: accepts `bright_flowers`, accepts a missing `flowerColour`, rejects an empty or non-string `flowerColour`.
- Catalogue: ids unique; all 55 entries pass the existing schema test; the 18 `flowerColour` values from Requirement 2.9 are exact; the 6 tagged plants carry `bright_flowers`.
- Rules: 76 rules, rule 75 and 76 text exact and in that order.

### Property-Based Tests

- **Agreement** (numRuns 20): for random summer and winter hours in 0 to 16 and every catalogue plant, `suggest_plants` gives `fits = true` if and only if `applyLayout` accepts that plant in a bed with those hours, and `fits` equals `sunVerdicts(...).length === 0`. (Requirement 2.1, 3.2)
- **Ranking** (numRuns 20): in any result, no plant with `fits: false` appears before a plant with `fits: true`, and `fitCount` equals the number of `fits: true` among all plants that pass the filters.
- **Label total** (numRuns 20): for any allowlisted name the label is not the fallback. For any other string the existing mapping property test still holds.
- **Reason**: for any error text, `reason` is its first line, has no newline, and is at most 200 characters.

### Integration Tests

- Scripted designer run on a 4.6 h and 14.0 h bed: `suggest_plants` returns `fitCount: 0` and the note, and the next scripted step moves the bed with `find_spot`, then `apply_layout` succeeds with `fits: true` plants.
- A batch `suggest_plants` call with two footprints gives `fitCount` for each.
- A scripted run with one failing tool call writes one WARN line and the step list shows its label and reason.
- `suggest_plants` through the real MCP server, in-process, in the style of the existing `test/stdio.integration.test.ts` (which connects a client to the built server and calls `apply_layout`). The test calls `suggest_plants` with an input that returns hibiscus (for example a footprint and sun hours that suit it, and a `limit` large enough) and checks that the hibiscus entry has `flowerColour` equal to "red, pink, orange or yellow". The test starts no server and no background process; the client spawns and closes the server child inside the test, as the existing test does. It needs `dist` built by `npm run build` first, like the existing test.

## Risks and notes

- **Merge source.** `docs/new-plants-bright.json` is in the workspace and the merge task uses it directly. The only stop condition is a schema rejection of the `bright_flowers` tag or a field, or a duplicate id.
- **Existing order tests.** `suggest_plants` order changes only when a result mixes fitting and non-fitting plants. A test or golden with such a mix would break. The task checks first and stops to ask.
- **Rule-count tests.** Two tests assert the exact count 74 and change to 76. Both are spec-mandated.
- **Frontend type copy.** `reason` is added to `frontend/src/api/types.ts`, and its header comment already names the backend source file.
- **Not changed on purpose.** `sunFit`, the band values, `HOURS_TOLERANCE`, and `apply_layout`.
