# Bugfix Requirements Document

## Introduction

The 1 Dec D3 eval (My yard, full brief, Sonnet) exposed four linked defects in the designer. First, `suggest_plants` offers plants (port wine magnolia, star jasmine, lilly pilly) for a south-side bed with 4.6 h winter and 14.0 h summer sun, and `apply_layout` then rejects the same plants for the same bed as scorch or sulk. The designer had to stop and ask the user after two `apply_layout` failures. Second, the designer made 7 single `suggest_plants` calls instead of one batch call, and one failed, so the run used 14 tool calls against a target of at most 12. Third, failed tool calls write nothing to the backend log, so the cause cannot be found. Fourth, the step list shows "Used a tool" for many allowlisted tools, and failed steps give no reason.

The bug has a related catalogue gap: the user asks for bright or colourful flowers, but plants carry no flower colour and no `bright_flowers` tag, so the designer cannot prefer or name them.

Run rules for this spec (carried into design and tasks):
- One task at a time, never in parallel. One `npm test`, `typecheck` or `build` at a time. The terminal is for those commands only.
- Use built-in read, search and edit tools only. No shell file edits. No git. No `npm install`. Never read `.env` files.
- Continue at checkpoints if all checks pass. Stop after 3 honest attempts and write to `KIRO_NOTES.md`.
- Never weaken, skip or delete a test. Goldens are never regenerated. If a change would alter an existing golden, stop and ask the user.
- Property tests use `numRuns` 20. Skip optional tests.
- Backward compatible: existing tool inputs and outputs keep working. Changes to results are additive only.
- Do not change `styles.json` (goldens). Do not change catalogue threshold values; report only, and the user decides.

Investigation (report only, recorded in design.md, no behaviour change): count how many catalogue plants fit a bed with 4.6 h winter and 14.0 h summer, and name which limits rule out lilly pilly, port wine magnolia and star jasmine.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN `suggest_plants` is called for a bed whose winter and summer sun hours make some plants scorch or sulk THEN the system suggests those plants with no fit marker, using a rule different from the one `apply_layout` uses, so `apply_layout` rejects the suggested plants for the same bed
1.2 WHEN every suggested plant fails the fit rule for a bed (for example 4.6 h winter and 14.0 h summer) THEN the system gives no signal before `apply_layout`, and the designer finds out only from `apply_layout` failures and has to stop and ask the user
1.3 WHEN the designer needs suggestions for several beds THEN the system lets it make several single `suggest_plants` calls (7 in the eval, one of which failed) and the run reaches 14 tool calls against a target of at most 12
1.4 WHEN a tool result has `isError`, or a tool call throws THEN the system writes no log line, so the backend log shows only startup lines and the failure reason cannot be found
1.5 WHEN a step is shown in the step list for an allowlisted tool such as `get_sun_map`, `list_styles`, `find_spot`, `create_draft`, `set_brief`, `apply_layout` or `set_louvres` THEN the system shows the generic label "Used a tool"
1.6 WHEN a step fails THEN the system shows no reason for the failure in the step list
1.7 WHEN the user asks for bright or colourful flowers THEN the system has no `bright_flowers` tag on most suitable plants and no flower colour field, so the designer cannot prefer bright-flowering plants or name their colours, and `docs/new-plants-bright.json` (canna_lily, dwarf_ixora, dwarf_golden_penda, pentas) is not in `src/plants/catalogue.json`

### Expected Behavior (Correct)

2.1 WHEN `suggest_plants` returns plants for a bed THEN the system SHALL mark every suggestion `fits: true` or `fits: false` using the same function `apply_layout` uses for its scorch/sulk rejection (imported, not copied), and SHALL rank fitting plants first
2.2 WHEN `suggest_plants` returns a footprint result THEN the system SHALL add `fitCount`, and WHEN `fitCount` is 0 THEN the system SHALL say so in one line that includes the bed's winter and summer hours, so the designer can move or resize the bed before `apply_layout`
2.3 WHEN the designer is guided on plant selection THEN the system SHALL append two rules to the designer rules, in this order (first the fit rule, then the bright-flowers rule in 2.10), and this clause covers the first: after the last existing designer rule, the fit rule "Use only plants with fits: true unless the user named the plant. If a bed has fitCount 0, move or resize it with find_spot before apply_layout." SHALL be appended, and the earlier rules SHALL stay unchanged, so the rule-count test goes from exactly 74 to exactly 76 once both rules are appended
2.4 WHEN a tool result has `isError` THEN the system SHALL write one WARN log line containing the tool name, round number, design id and the first 300 characters of the tool's error text, and WHEN a tool call throws THEN the system SHALL write one WARN log line containing the tool name, round number, design id and the error's name (`error_name`) and SHALL NOT include the thrown message text, and the system SHALL NOT log the user's message text, the access code or the API key
2.5 WHEN a step is shown in the step list for any allowlisted tool THEN the system SHALL show a plain label (for example `get_sun_map` "Read the sun", `list_styles` "Looked at styles", `find_spot` "Found spots", `create_draft` "Made a draft", `set_brief` "Saved your brief", `apply_layout` "Applied the layout", `set_louvres` "Set the louvres") and SHALL NOT fall back to "Used a tool" for any allowlisted tool
2.6 WHEN a step fails THEN the system SHALL show the first line of the tool's error text as plain text with no HTML
2.7 WHEN the designer needs suggestions for several beds THEN the system SHALL guide it to use the batch form of `suggest_plants`, and the D3 eval case SHALL be recorded in `backend/evals.md` with today's result (completed only after asking the user; 14 tool calls) and the re-run target unchanged
2.8 WHEN the four bright-flower plants are merged into `src/plants/catalogue.json` THEN the system SHALL keep ids unique and every entry passing the existing catalogue schema test, and WHEN the schema rejects the `bright_flowers` tag or a field THEN work SHALL stop and the user SHALL be asked
2.9 WHEN a plant has a flower colour THEN the system SHALL support an optional `flowerColour` string in the plant schema, return it in `suggest_plants` results, and carry these backfilled values: canna_lily "red, orange or yellow", dwarf_ixora "orange-red", dwarf_golden_penda "golden yellow", pentas "red, pink or white", hibiscus "red, pink, orange or yellow", grevillea "red", bottlebrush "red", kangaroo_paw "yellow-green", pigface "magenta", clivia "orange", azalea "pink, red or white", lavender "purple", society_garlic "lilac", plumbago "pale blue", scaevola "purple-blue", frangipani "white, yellow or pink", gardenia "white", star_jasmine "white"
2.10 WHEN hibiscus, grevillea, bottlebrush, kangaroo_paw, pigface and clivia are in the catalogue THEN the system SHALL tag them `bright_flowers`, and SHALL append the bright-flowers rule as the second of the two appended designer rules, directly after the fit rule from 2.3: "When the user asks for bright or colourful flowers, prefer plants tagged bright_flowers and name the flower colour." The prompt rule-count test SHALL go from exactly 74 to exactly 76 (74 existing rules plus the fit rule and the bright-flowers rule), and the earlier rules SHALL stay unchanged
2.11 WHEN the thresholds are investigated THEN the system SHALL record in design.md how many catalogue plants fit a bed with 4.6 h winter and 14.0 h summer, and which limits rule out lilly pilly, port wine magnolia and star jasmine, without changing any catalogue value

### Unchanged Behavior (Regression Prevention)

3.1 WHEN `suggest_plants` is called with existing inputs THEN the system SHALL CONTINUE TO accept them and return all existing output fields unchanged, with `fits`, `fitCount` and `flowerColour` as additive fields only. Ranking fitting plants first (2.1) is an allowed order change. If an existing golden or test checks the order of `suggest_plants` results, stop and ask the user; don't regenerate the golden or change the test
3.2 WHEN `apply_layout` checks a plant against a bed THEN the system SHALL CONTINUE TO accept and reject plants exactly as it does today, so the shared fit function changes no accept or reject result
3.3 WHEN a plant is named by the user THEN the system SHALL CONTINUE TO allow it to be placed even if `fits` is false, as before
3.4 WHEN tool calls succeed THEN the system SHALL CONTINUE TO write the existing INFO log line unchanged and add no WARN line
3.5 WHEN a step has an existing label THEN the system SHALL CONTINUE TO show that label unchanged
3.6 WHEN existing designer rules are read THEN the system SHALL CONTINUE TO contain them in the same order and wording, with only the new rules appended
3.7 WHEN existing catalogue plants are read THEN the system SHALL CONTINUE TO have unchanged ids and unchanged threshold values (sun hours, tolerances), and plants without `flowerColour` SHALL remain valid
3.8 WHEN `styles.json` and existing goldens are used THEN the system SHALL CONTINUE TO produce identical output, and no golden is regenerated
3.9 WHEN the tool allowlist is applied THEN the system SHALL CONTINUE TO expose the same tools with the same inputs

## Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type DesignerRun (tool calls, tool results, step list, bed sun hours)
  OUTPUT: boolean

  RETURN (X.suggestPlantsCalled AND EXISTS p IN X.suggestions : p.fits is missing
            OR fitRule_suggest(p, bed) != fitRule_apply(p, bed))
      OR (X.toolResult.isError AND NOT X.warnLogged)
      OR (EXISTS step IN X.steps : step.tool IN allowlist AND step.label = "Used a tool")
      OR (EXISTS step IN X.steps : step.failed AND step.reason is missing)
      OR (X.userAskedBrightFlowers AND NOT EXISTS p IN catalogue : "bright_flowers" IN p.tags)
END FUNCTION
```

```pascal
// Property: Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  result <- designer'(X)
  ASSERT FOR ALL p IN result.suggestions : (p.fits = true IFF applyLayoutPlantCheck(p, bed) passes)
     AND result.fitCount = COUNT(p WHERE p.fits)
     AND (result.fitCount = 0 IMPLIES result.message contains bed.winterHours AND bed.summerHours)
     AND FOR ALL failed tool results : one WARN line with tool, round, designId, errorText[0..300]
     AND FOR ALL allowlisted tools : label != "Used a tool"
     AND FOR ALL failed steps : reason = first line of error text, plain text
END FOR
```

```pascal
// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT F(X) = F'(X)
END FOR
```
