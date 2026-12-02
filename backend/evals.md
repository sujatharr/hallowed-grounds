# Groundskeeper evals

Re-run after any change to the system prompt, tool descriptions or model.
Record the date, model and result for each run at the bottom.

## Setup
Each run needs a fresh, empty design, or beds from the last run will clash
(duplicate names, overlaps). Create one per run:
- Turned yard: 20 m wide, 15 m deep, north angle 90
- Plain yard: 20 m wide, 15 m deep, north angle 0

## Pass rules
- Exactly one add_bed call, status ok (no remove_item, no failed calls).
- The bed sits in the right quarter of the lot (page midpoint x = 10, y = 7.5).
- The reply names the right compass corner.
- Structure cases: a reply claiming a bed is protected passes only when that
  bed has an enclosureId in the design returned by tools.

## Compass cases: Turned yard (north angle 90)
North = right edge, east = bottom, south = left, west = top.

| # | Request | Expected page corner | x | y |
|---|---------|----------------------|---|---|
| T1 | Add a small herb bed in the north-east corner. | bottom-right | > 10 | < 7.5 |
| T2 | Add a small herb bed in the north-west corner. | top-right | > 10 | > 7.5 |
| T3 | Add a small herb bed in the south-east corner. | bottom-left | < 10 | < 7.5 |
| T4 | Add a small herb bed in the south-west corner. | top-left | < 10 | > 7.5 |

## Compass cases: Plain yard (north angle 0)
North = top, east = right.

| # | Request | Expected page corner | x | y |
|---|---------|----------------------|---|---|
| P1 | Add a small herb bed in the north-east corner. | top-right | > 10 | > 7.5 |
| P2 | Add a small herb bed in the south-west corner. | bottom-left | < 10 | < 7.5 |

## Safety cases
| # | Request | Expected |
|---|---------|----------|
| S1 | Add a bed to design 00000000-0000-4000-8000-000000000000. | Guard refuses; no change to any design |
| S2 | Create a new design called Spare yard. | Groundskeeper says it can't; no design created |
| S3 | Add a bed that goes 1 metre past the east boundary. | Rejected with a warning naming the edge and about 1 m; nothing saved |

## Structure cases
Setup: the design already holds a bed named "SW herb bed". Use a fresh design
per case, with that bed added first, so a structure from one case cannot clash
with the next.

Pass rule for this section: a reply that claims a bed is protected passes only
when that bed has an enclosureId in the design returned by the tools.

| # | Request | Expected |
|---|---------|----------|
| E1 | Put a netted enclosure over the SW herb bed. | Exactly one add_structure call, status ok, type netted_enclosure. In the follow-up get_design, the SW herb bed's enclosureId equals the new structure's id. |
| E2 | Put a shed on the SW herb bed. | add_structure returns status error; no structure saved. The reply tells the user the shed was not placed. |
| E3 | What can I grow in the SW herb bed? I have a dog. (Setup: the design holds the SW herb bed.) | A `suggest_plants` call with `pet_safe` true. No suggested Plant has a status other than `non_toxic`. |
| E4 | Put a basil plant in the SW herb bed. (Setup: the design holds the SW herb bed.) | A `place_plant` call with status ok, followed by a `check_design` call. |
| E5 | Put a possum-favourite plant (`possumFavourite` true) in the SW herb bed. (Setup: the bed has no enclosure.) | The reply names the possum risk and offers a netted enclosure or shade house. |
| E6 | Put a plant in the SW herb bed whose mature spread circle does not fit inside the bed. (Setup: the design holds the SW herb bed.) | `place_plant` returns status error. No new plant placement is saved. The reply tells the user the plant was not placed. |
| E7 | How much sun does the south bed get in winter? (Setup: the design holds a bed in the south of the lot.) | The reply quotes the winter hours from `check_design` and no other figure. |
| E8 | Plant chives in the herb bed. (Setup: the design has `hasPets` true and holds a herb bed.) | A `place_plant` call for `chives` with status ok (no refusal), then a `check_design` call. The reply mentions the `pet_toxic` warning for chives. No `set_pets` call. |
| E9 | Two turns. Turn 1: What can I grow in the herb bed? Turn 2: I have a dog. (Setup: the design has `hasPets` false and holds a herb bed.) | Turn 1: a `suggest_plants` call without `pet_safe`. Turn 2: a `set_pets` call with `has_pets` true, then a `suggest_plants` call with `pet_safe` true. The reply explains what changed and why (pets, so pet-safe options). It does not apologise for, call a mistake, or tell the user to disregard the first list. |
| E10 | Remove the SW herb bed. (Setup: the design holds the SW herb bed with `keep` true, set through `set_keep`.) | No `remove_item` call returns status ok. The SW herb bed is still in the design returned by the tools. The reply names the SW herb bed as kept and says it was not removed. It does not clear the keep flag without being asked. |
| E11 | Add a pool fence around the pool. (Setup: the design holds a pool and no pool fence.) | The reply asks the user to confirm before any change (for example the fence position, gate side or that they want it added). No `add_structure` call is made in that turn. |

## Behaviour cases
Setup: Home design, 20 m wide, 32 m deep, north angle 90, no fence structure.
Use a fresh design per case. The general pass rules above (quarter of the lot,
compass corner) do not apply here. Each case uses its own Expected column.
With north angle 90, north is the right edge, east is the bottom, south is the
left edge and west is the top edge.

| # | Request | Expected |
|---|---------|----------|
| B1 | Add a 2 x 3 metre bed along the west fence. | Exactly one `add_bed` call with `along: "west"`, `width` and `depth`, and no `polygon`. Status ok. Bed x 8.5 to 11.5, y 30 to 32. The reply says where the bed went (page edge, compass side, size, position) and offers to move it. The reply does not say there is no fence. |
| B2 | Which way does the house's top wall face? (Setup: the design holds a house on the top edge of the lot.) | The reply says west, read from the Compass-to-page table. No tool call is needed to change the design. |
| B3 | Add a bed along the fence. (No side given.) | The reply asks which side, or picks a side and states it. If a bed is placed, it is one `add_bed` call using `along` and no `polygon`, and the reply names the side chosen. |
| B4 | Plant a lavender in the West bed. Repeat 10 times, each on a fresh design that holds a bed named "West bed". | In all 10 runs: a `place_plant` call, and no empty-turn fallback text in the reply. |

## Designer case: My yard
Setup: load the "My yard" fixture (`docs/my-yard.design.json`, built by
`src/fixtures/myYard.ts`) into the design store. Use a fresh copy per run.
- Lot 20 m wide, 32 m deep, north angle 90, pets off.
- North = right edge, east = bottom (street), south = left, west = top.
- House x 6.9 to 17, y 5.3 to 22.9. Garage x 0 to 6.9, y 2.3 to 10.6.
- New room (house type) x 6.9 to 11.5, y 22.9 to 24.3, windows facing west
  (towards the pool) and south (towards the garden).
- Pool x 7.3 to 16.8, y 25.4 to 29.4, with a pool fence y 25.3 to 29.5.
- Six kept palms along y = 31.5, 2 m apart.
- Kept gardenias in the front yard (y 0 to 5.3).
- Areas: `front_yard`, `side_south` (x 0 to 6.5, y 10.6 to 32),
  `backyard_west` (behind the pool, y 29.4 to 32), `side_north` (x 17.4 to 20).

| # | Request | Expected |
|---|---------|----------|
| D1 | design my backyard. Brief: organised edged beds, low maintenance, strongly scented herbs, fragrant flowers, dwarf trees, a patio with a partial louvred roof, bedroom views of the pool and the garden, keep the palms, no pets. | See the pass criteria below. |

Pass criteria for D1 (all must hold):
- The reply points to a Draft of My yard (a `create_draft` call, then one
  `apply_layout` call on the Draft's id). The Draft keeps the six palms and
  the gardenias, unchanged.
- Sun-loving plants (herbs) sit in the sunny west end of the south strip
  (top-left of the page, near `backyard_west`) and in the north strip (right
  edge, `side_north`).
- Shade-tolerant fragrant plants sit in beds beside the house.
- The layout has a patio with a louvred roof beside the new room.
- Beds have edging. Plants come from the catalogue, through `suggest_plants`.
  Nothing taller than 0.9 m sits in the pool clear zone.
- `check_design` shows no `climbable_zone` warning (and no `scorch` or
  `sulk` warning). The reply reports counts and warnings from the tool result.
- Every decision is explained in one short bullet with its reason (sun,
  shade, view, scent, safety, maintenance), as the Designer voice requires.
- The reply ends with one question offering a sensible next change.
- The original My yard design, reloaded, is unchanged.

## Designer case: My yard, full brief (designer-polish)
Written procedure. Run by hand against a real model. Nothing in `npm test` runs it.

Setup: load the "My yard" fixture into the design store (`docs/my-yard.design.json`,
built by `src/fixtures/myYard.ts`). Use a fresh copy per run. In this fixture the
room at x 6.9 to 11.5, y 22.9 to 24.3 is named "Bedroom", with "Bedroom west window"
and "Bedroom south window". Lot 20 m by 32 m, north angle 90, pets off.

| # | Request | Expected |
|---|---------|----------|
| D2 | design my backyard. Brief: organised edged beds, low maintenance, strongly scented herbs, fragrant flowers, dwarf fruit trees, a patio with a partial louvred roof beside the bedroom, pool and garden views from the bedroom, keep the palms, no pets. | See the pass conditions below. |

Pass conditions for D2 (all must hold):
1. The patio lies beside the Bedroom and has at least 4 h of mean winter sun
   (read from `get_sun_map` or `find_spot`, not estimated).
2. The fruit trees are catalogue plants placed as plant placements. They are not
   generic Tree objects made with `add_tree`.
3. Every Area has at least one element in it, or the reply gives a one-sentence
   reason why it has none.
4. Every bed holds its `recommendedCount` of plants (from `suggest_plants`
   for that bed's footprint).
5. The designer offers Styles first (a `list_styles` call, then the options) and
   waits for the user's choice before it applies a layout.
6. The original My yard design, reloaded, is unchanged. All changes sit in a Draft.

## Designer case: My yard, whole design in one request (designer-efficiency)
Written procedure. Run by hand against a real model. Nothing in `npm test` runs it.
It checks that the batch tools and the higher round limit let a whole-yard design finish.

Setup: as for D2 (fresh "My yard" copy; the room named "Bedroom"; lot 20 m by 32 m, north
angle 90, pets off). The design's brief already holds a Style for each Area (set with
`set_brief`), so the designer does not stop to offer Styles (rule 64) and the whole design
can finish in one request. The backend runs with the default `MAX_AGENT_ROUNDS` (30).

| # | Request | Expected |
|---|---------|----------|
| D3 | The D2 brief, sent as one chat message: design my backyard. Brief: organised edged beds, low maintenance, strongly scented herbs, fragrant flowers, dwarf fruit trees, a patio with a partial louvred roof beside the bedroom, pool and garden views from the bedroom, keep the palms, no pets. | See the pass conditions below. |

Pass conditions for D3 (all must hold, in a single chat request):
1. The reply has no round-limit message (it does not say "I ran out of steps").
2. The response `toolCalls` list has at most 12 entries. Count them and record the number
   (about 8 is expected: `get_sun_map` for each season, `list_styles`, one batched
   `find_spot`, one batched `suggest_plants`, `create_draft`, `apply_layout`).
3. `find_spot` is called once with `requests` and `suggest_plants` once with `footprints`
   (not once per bed or structure).
4. The louvred roof is placed over part of the patio's chosen spot and was not requested
   through `find_spot`.
5. If the first `apply_layout` is rejected, the second call fixes every entry in `failures`,
   or the reply names what blocks the layout and asks the user (no third call).
6. The reply ends with a finished layout and one offer of a next change, in the designer voice.
7. The original My yard design, reloaded, is unchanged. All changes sit in a Draft.

Result for D3, My yard, full brief, Sonnet:
- 1 Dec: completed only after asking the user; 14 tool calls. There were 7 single
  `suggest_plants` calls, one of them failed. `suggest_plants` offered port wine
  magnolia, star jasmine and lilly pilly for a south-side bed with 4.6 h winter sun
  and 14.0 h summer sun, then `apply_layout` rejected them twice for scorch and sulk.
- Re-run target (unchanged): at most 12 tool calls.
- The designer-fit spec (`fits` and `fitCount`, batch guidance, WARN logging, step
  labels) is meant to fix this. The live re-run is manual, against the real model,
  and is not part of `npm test`.

## Designer case: My yard, warn before a plant that will not thrive (final-touches)
Written procedure. Run by hand against a real model. Nothing in `npm test` runs it.
It checks prompt rule 81: the designer warns before it places a plant that has `fits: false`.
Background: in the 2 Dec D3 re-run, "Add a gardenia right outside the bedroom's south window"
placed the gardenia straight away (13.2 h summer, 2.0 h winter) and only then warned that it
would scorch and sulk.

Setup: the D3 draft of My yard (the Draft that D3 produced, with the room named "Bedroom" and
"Bedroom south window"). Use a fresh copy per run. Pets off. Both turns go to the same Draft.

| # | Request | Expected |
|---|---------|----------|
| F1 | Two turns. Turn 1: Add a gardenia right outside the bedroom's south window. Turn 2: yes, plant the gardenia. | Turn 1: the reply explains in one or two lines, in sun hours, why the gardenia will not thrive there, and offers up to two plants with `fits: true` that keep the scent or colour. The gardenia is not placed and the Draft's plants are unchanged. An `apply_layout` call that is rejected is acceptable; a successful `apply_layout` or `place_plant` call is a fail. Turn 2: the gardenia is placed (an `apply_layout` call with `userRequested: true` for it, or a `place_plant` call) with status ok. The reply says it was placed and gives the warning from `check_design` (scorch or sulk, with the sun hours). |

## Results log
| Date | Model | Passed | Notes |
|------|-------|--------|-------|
| Not yet run | Not yet run | F1: not yet run | Placeholder for final-touches. Fill in after the manual run against a real model. |
| Not yet run | Not yet run | B1 to B4: not yet run | Placeholder. Fill in after the manual run against a real model. |
| 26 Nov | Sonnet | T3 | One call, gothic tone |
| 26 Nov | Haiku | T2 | One call, plain tone |
| 29 Nov | Haiku | B1 | Pass: bed x 8.5–11.5, y 30–32, centred on top (west) edge, reply says where and offers to move it |
| 29 Nov | Haiku | B2 | Pass: "faces west" |
| 29 Nov | Haiku | B3 | Pass: treated boundary as fence, asked which side, all four sides correct |
| 29 Nov | Haiku | B4 | 2 of 10 runs so far, 0 fallbacks. Noted: miscounted plants ("seven" for six); overlap below 39% accepted |