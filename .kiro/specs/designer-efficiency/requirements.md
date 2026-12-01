# Requirements Document

## Introduction

On 1 Dec a full yard design ran out of agent rounds. The designer made 15 tool calls (`create_draft`, `get_sun_map` x2, `list_styles`, `find_spot` x5, `suggest_plants` x4, `apply_layout` x2, both failed) and hit the round limit before it could fix the layout or reply. Every bed and structure cost its own `find_spot` and `suggest_plants` call, and `apply_layout` failures were hard to fix because the error text is capped at 200 characters.

This spec makes a whole-yard design finish well inside the round limit, and makes a rejected `apply_layout` tell the model everything it needs to fix the layout in one more try.

The spec has six requirements, in the order of the source request: the round limit (1), `find_spot` batches (2), `suggest_plants` batches (3), actionable `apply_layout` failures (4), designer rules (5), and tests and eval (6). Constraints on the work are in Requirement 7.

This spec depends on the designer, groundskeeper-behaviour, designer-polish and demo-protection specs. It supersedes demo-protection Requirement 2.12 ("keep the existing Round_Limit, do not raise it"). The chat caps, Hourly_Limit and Daily_Cap from demo-protection still bound cost.

**Open points for the design phase.**

- The two `apply_layout` failures from the 1 Dec "My Hell" test are not yet explained. The user will paste the backend log lines. The design phase investigates them and records the cause in `design.md` (Requirement 4.12).
- Which file holds the agent loop, `find_spot`, `suggest_plants` and `apply_layout`, and whether the MCP_Server runs from the root `dist` (see the project memory on this), is read from the code in the design phase.
- The exact list of `kind` values beyond the five named is read from the checks `apply_layout` already runs.

## Glossary

- **Backend**: The Node server in `backend/` that serves `/api` and runs the agent loop.
- **MCP_Server**: The server at the repository root that stores designs and runs the design tools.
- **Designer**: The Claude agent that the agent loop runs for a chat request.
- **Agent_Round**: One model call in the agent loop, together with the tool calls it asks for.
- **Round_Limit**: The most Agent_Rounds one chat request may use. Set by `MAX_AGENT_ROUNDS`, default 30.
- **Find_Spot_Request**: One entry `{ label, width, depth, area?, min_winter_hours?, min_summer_hours?, near_id?, limit? }`.
- **Footprint_Request**: One entry `{ label, bed_id? | polygon? }`.
- **Single_Form**: The current input of `find_spot` or `suggest_plants`, a single request with no `requests` or `footprints` array.
- **Batch_Form**: The new input: `requests` (for `find_spot`) or `footprints` (for `suggest_plants`), an array of 1 to 10 entries.
- **Label**: The string `label` of a batch entry. Results are keyed by it.
- **Primary_Candidate**: The first candidate in a `find_spot` result for one label.
- **Failure_Entry**: One element of the `failures` list: `{ item, itemType, kind, message, suggestion? }`.
- **Failure_Kind**: The `kind` of a Failure_Entry: `overlap`, `outside_lot`, `pool_clear_zone`, `plant_sun_mismatch`, `does_not_fit`, `kept_item`, or another kind that `apply_layout` already reports.
- **Message_Cap**: The existing 200-character limit on the human-readable `apply_layout` error message.
- **System_Prompt**: The prompt built by `backend/src/claude/systemPrompt.ts`.
- **Designer_Rules**: The numbered rules in the System_Prompt that tell the Designer how to work.
- **Evals_File**: `evals.md`, the list of manual evaluation cases.
- **Spy**: A test double that counts calls to a function.

## Requirements

### Requirement 1: Round limit

**User Story:** As the owner, I want the number of agent rounds to be set by an environment variable with a higher default, so that a whole-yard design has room to finish while cost stays bounded by the existing caps.

#### Acceptance Criteria

1. THE Backend SHALL read the Round_Limit from the environment variable `MAX_AGENT_ROUNDS`.
2. WHEN `MAX_AGENT_ROUNDS` is not set, THE Round_Limit SHALL be 30.
3. WHEN `MAX_AGENT_ROUNDS` is not a positive whole number (empty, zero, negative, fractional, non-numeric, or with trailing text), THE Round_Limit SHALL be 30.
4. THE Backend SHALL apply the Round_Limit to each chat request separately.
5. THE Backend SHALL read `MAX_AGENT_ROUNDS` from its merged configuration (the Env_File read by `loadEnvFile`, overlaid by `process.env`, as for the protection settings), because `backend/.env` values are not copied into `process.env`. THE chat route SHALL pass the resulting Round_Limit to the agent loop. THE Backend SHALL NOT hard-code a second copy of the default.
6. WHEN the Round_Limit is reached, THE Backend SHALL return a reply that lists what was done, as it does today, and SHALL NOT drop or undo the changes already made.
7. WHEN the Round_Limit is reached, THE designer's last useful state SHALL stay in the draft (no rollback and no deletion of the draft).
8. THE Env_Example (`backend/.env.example`) SHALL list `MAX_AGENT_ROUNDS` with the value 30 as a placeholder. Only placeholders SHALL be written to it, and it is the only env file that SHALL be edited. (Done during the design phase; a task checks that the line is still there.)
9. THIS requirement SHALL supersede demo-protection Requirement 2.12. The demo-protection spec files SHALL NOT be edited, and the design phase SHALL note the supersession in `design.md`.
10. THE chat caps (Max_Message_Length, Max_History_Messages, Max_Total_Chars), the Hourly_Limit and the Daily_Cap SHALL keep working unchanged.

### Requirement 2: `find_spot` in batches

**User Story:** As the Designer, I want to ask for all new structures and beds in one `find_spot` call and get candidates that can be used together, so that placement costs one round instead of one per item.

#### Acceptance Criteria

1. THE `find_spot` tool SHALL accept either the Single_Form or the Batch_Form `requests: Find_Spot_Request[]`.
2. WHEN `requests` is given, THE tool SHALL accept 1 to 10 entries. Each entry SHALL have `label`, `width` and `depth`, and MAY have `area`, `min_winter_hours`, `min_summer_hours`, `near_id` and `limit`, with the same meaning and validation as in the Single_Form.
3. WHEN `requests` is given together with Single_Form fields, THE tool SHALL return an input error that names the field, and SHALL NOT run.
4. WHEN `requests` is empty or has more than 10 entries, THE tool SHALL return an input error that names `requests` and the allowed range.
5. WHEN an entry is invalid (missing or non-string `label`, bad `width` or `depth`, and so on), THE tool SHALL return an input error that names the field with its index, for example `requests[2].width`, and SHALL NOT run any entry.
6. WHEN two entries share a `label`, THE tool SHALL return an input error that names `requests[i].label`.
7. THE tool SHALL return results per label, in request order. Each result SHALL hold the label and that request's candidates in the same shape as the Single_Form.
8. THE tool SHALL compute each sun map at most once per call, and all entries SHALL share it. A call with ten entries that need the same season SHALL compute that season's map once.
9. THE tool SHALL choose candidates greedily in request order. Candidates for a later request SHALL NOT overlap the Primary_Candidate of any earlier request in the same call.
10. A candidate SHALL NOT be filtered out because of an earlier request's non-primary candidates.
11. EACH result SHALL list, as `kept_clear_of`, the labels of the earlier requests whose Primary_Candidate it was kept clear of. WHEN there are none, THE list SHALL be empty.
12. THE Primary_Candidates of all results in a batch SHALL be usable together in one layout, with no two overlapping.
13. WHEN an earlier request has no candidate, THE later requests SHALL be computed as if that request were absent, and THE result for the earlier request SHALL be empty with its label kept.
14. WHEN the Single_Form is used, THE tool output SHALL be exactly the output it gives today (same fields, same order, same values), and a preservation test SHALL assert this on a fixed design before any batch code is written.
15. THE tool's input schema, as shown to the model, SHALL describe both forms and the 1 to 10 limit.
16. A `louvred_roof`, or a `gazebo` placed on a patio, must overlap its patio, so it SHALL NOT be requested through `find_spot` (a `find_spot` candidate is always clear of every structure). A batch MAY leave roofs out. THE `find_spot` description SHALL say this.
17. THE `addStructure` rules (a roof or gazebo may overlap a patio, deck or path) SHALL NOT change.

### Requirement 3: `suggest_plants` in batches

**User Story:** As the Designer, I want to ask for plants for every bed in one `suggest_plants` call, so that choosing plants costs one round instead of one per bed.

#### Acceptance Criteria

1. THE `suggest_plants` tool SHALL accept either the Single_Form or the Batch_Form `footprints: Footprint_Request[]`.
2. WHEN `footprints` is given, THE tool SHALL accept 1 to 10 entries. Each entry SHALL have `label` and either `bed_id` or `polygon`, with the same meaning and validation as in the Single_Form.
3. THE `style_id`, `limit` and brief handling SHALL be the same as in the Single_Form and SHALL apply to every entry.
4. WHEN `footprints` is given together with Single_Form footprint fields (`bed_id` or `polygon` at the top level), THE tool SHALL return an input error that names the field, and SHALL NOT run.
5. WHEN `footprints` is empty or has more than 10 entries, THE tool SHALL return an input error that names `footprints` and the allowed range.
6. WHEN an entry is invalid (missing `label`, both or neither of `bed_id` and `polygon`, and so on), THE tool SHALL return an input error that names the field with its index, for example `footprints[1].bed_id`, and SHALL NOT run any entry.
7. WHEN two entries share a `label`, THE tool SHALL return an input error that names `footprints[i].label`.
8. THE tool SHALL return results per label, in request order, each in the same shape as the Single_Form result.
9. THE tool SHALL load the design once per call, compute the analysis dates and the Location once per call, and compute the sun hours of one footprint (one bed or one polygon) and one season at most once per call, so that entries that name the same footprint share the result.
10. WHEN one entry names a bed that does not exist, THE tool SHALL return an input error that names that entry's field, and SHALL NOT return partial results.
11. WHEN the Single_Form is used, THE tool output SHALL be exactly the output it gives today, and a preservation test SHALL assert this on a fixed design before any batch code is written.
12. THE tool's input schema, as shown to the model, SHALL describe both forms and the 1 to 10 limit.

### Requirement 4: `apply_layout` failures the model can act on

**User Story:** As the Designer, I want a rejected `apply_layout` to list every problem with a suggested fix, so that I can correct the whole layout in one more try.

#### Acceptance Criteria

1. WHEN `apply_layout` rejects a layout, THE tool result SHALL keep the existing human-readable message, capped at the Message_Cap exactly as today.
2. THE tool result SHALL also carry `failures: Failure_Entry[]`, each entry `{ item, itemType, kind, message, suggestion? }`, where `item` is the item's name.
3. THE `failures` list SHALL hold EVERY failure found. It SHALL NOT be truncated, capped or de-duplicated by the Message_Cap.
4. THE `failures` list SHALL be in a stable order: the order of the items in the layout, then the order the checks run.
5. THE Failure_Kind SHALL be one of `overlap`, `outside_lot`, `pool_clear_zone`, `plant_sun_mismatch`, `does_not_fit`, `kept_item`, or another kind that `apply_layout` already reports. A failure that has no named kind SHALL use a kind that names its check, and SHALL NOT be left out.
6. FOR a `plant_sun_mismatch`, THE Failure_Entry SHALL include the bed's winter sun hours and summer sun hours, and up to 3 plant ids from `suggest_plants` that fit that bed. WHEN fewer than 3 fit, THE list SHALL hold the ones that fit, and WHEN none fit, THE list SHALL be empty and the `suggestion` SHALL say so.
7. THE plant ids in a `plant_sun_mismatch` suggestion SHALL come from the same logic as `suggest_plants` for that bed (the design's Brief and pets, no style, since a layout carries none), and each id SHALL pass the same sun rule that failed, so that the Designer can use it without a second rejection.
7a. THE sun guard SHALL run even when other failures exist, so that `failures` is complete. The human-readable message SHALL stay as it is today (built from the structural failures when there are any, otherwise from the sun mismatches).
8. FOR a `does_not_fit`, THE Failure_Entry SHALL include the per-plant counts that fit.
9. FOR an `overlap`, THE Failure_Entry SHALL name the other item it overlaps.
10. WHEN the layout is accepted, THE tool result SHALL be exactly what it is today, with no `failures` field.
11. THE `failures` field SHALL be added to the result without removing or renaming any existing field, so that existing callers keep working.
12. THE design phase SHALL investigate the two `apply_layout` failures from the 1 Dec "My Hell" test, using the backend log lines the user provides, and SHALL record the cause in `design.md`. IF the cause is a defect in the tool (not a model mistake), THEN a fix and a test for it SHALL be added to the tasks.
13. THE Backend SHALL pass the `failures` list to the model in the tool result without cutting it, and SHALL NOT apply the Message_Cap to it.

### Requirement 5: Designer rules

**User Story:** As the owner, I want the Designer to use the batch tools in a fixed order and to stop retrying blindly, so that a whole-yard design takes about 8 tool calls.

#### Acceptance Criteria

1. THE System_Prompt SHALL gain new Designer_Rules, appended after the last existing rule. THE existing rules SHALL stay unchanged, in the same order and wording.
2. ONE rule SHALL tell the Designer to use the Batch_Forms: one `find_spot` call for all new structures and beds, and one `suggest_plants` call for all beds.
3. ONE rule SHALL give the order: `get_sun_map` once per season needed, `list_styles` once, `find_spot` (batch), `suggest_plants` (batch), `create_draft`, `apply_layout`. It SHALL say that a typical whole-yard design uses about 8 tool calls.
4. ONE rule SHALL tell the Designer, WHEN `apply_layout` is rejected, to read every entry in `failures`, fix them all, and try once more.
5. THAT rule SHALL tell the Designer, WHEN the second try also fails, to explain what is blocking it and ask the user, and not to retry again.
6. THE rule in criterion 5 SHALL be an exception to the existing rule that a rejected tool call is retried once, as the demo-protection Seeded_Error rule is. THE new rules SHALL NOT contradict the Seeded_Error rule: on a Seeded_Error the Designer still makes a draft and repeats the change.
7. THE new rules SHALL use plain words and SHALL follow the voice in the visual-style steering file.
8. ONE rule SHALL tell the Designer that a `louvred_roof`, or a gazebo placed on a patio, is NOT requested through `find_spot`. Instead the Designer places the roof over part of the patio's Primary_Candidate (for example the half nearest the room the user named), wholly inside the patio's footprint. This SHALL be an exception to the existing rule 59 for gazebos.

### Requirement 6: Tests and eval

**User Story:** As the owner, I want tests and an eval that prove the batch flow finishes inside the round limit, so that the 1 Dec failure cannot return unnoticed.

#### Acceptance Criteria

1. THE batch tests for `find_spot` and `suggest_plants` SHALL cover: results per label in request order; sun maps computed once per call (a Spy on the sun map function); no overlap between the Primary_Candidates across requests; `kept_clear_of` contents; 1 and 10 entries accepted, 0 and 11 rejected; input errors that name the field with its index; duplicate labels; and the Single_Form output unchanged.
2. THE preservation tests for the Single_Forms SHALL be written first and SHALL pass on the code before any change.
3. THE `apply_layout` tests SHALL cover: a layout with several problems gives a complete `failures` list, one entry per problem; each `plant_sun_mismatch` suggestion holds only plants that fit the bed, at most 3; `does_not_fit` carries the counts; the human-readable message is still capped at the Message_Cap; and an accepted layout has no `failures`. A further test SHALL show that a layout with a patio (placed at a `find_spot` candidate) and a `louvred_roof` wholly inside that patio is accepted.
4. THE agent loop tests SHALL cover: the Round_Limit default of 30; the fallback to 30 for unset, empty, zero, negative, fractional and non-numeric values; a valid value being used; and a scripted model that follows the batch flow finishing within 10 rounds.
5. THE System_Prompt tests SHALL check that each new rule is present, that the new rules come after the last existing rule, and that every existing rule is unchanged.
6. THE Evals_File SHALL gain a case: the My yard full brief completes in one request, with no round-limit message and at most 12 tool calls.
7. Property tests SHALL use `numRuns` 20.
8. Golden files SHALL NOT be regenerated.

### Requirement 7: Constraints on the work

**User Story:** As the owner, I want the same run rules as the other specs, so that the work is predictable and safe.

#### Acceptance Criteria

1. THE work SHALL run one task at a time, never in parallel.
2. THE terminal SHALL be used only for `npm test`, `npm run typecheck` and `npm run build`, optionally followed by `--` and a file path, and only one of these SHALL run at a time.
3. Files SHALL be read, searched and edited with the built-in file tools only. Shell file edits SHALL NOT be used.
4. THE work SHALL NOT use git and SHALL NOT run `npm install`.
5. THE work SHALL NOT read, print or search any `.env` file. WHEN a config value is needed, THE work SHALL ask the user. The one exception is `backend/.env.example`, which MAY be edited with placeholders only (Requirement 1.8).
6. AT a checkpoint where all tests pass, THE work SHALL continue without asking.
7. AFTER 3 honest attempts at a failing task, THE work SHALL stop and write the problem to `KIRO_NOTES.md`.
8. THE work SHALL NOT weaken, skip or delete a test.
9. THE work SHALL be backward compatible: every existing tool input and output keeps working, and a chat request that uses the Single_Forms behaves as before apart from the Round_Limit.
