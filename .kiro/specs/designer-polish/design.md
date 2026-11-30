# Design Document

## Overview

This spec has three kinds of work:

1. **Code guarantees in the MCP_Server** (`src/`): a new `find_spot` tool, `recommendedCount` and edible boosts in `suggest_plants`, a shared sun-hours formatter, and an `apply_layout` guard against plants that would scorch or sulk.
2. **Prompt rules in the backend** (`backend/src/claude/systemPrompt.ts`): numbered rules appended after rule 57, plus the `find_spot` entry in the tool allowlist.
3. **Frontend changes** (`frontend/src/`): a 3D direction fix, 3D cosmetics, 3D labels, 3D plant shapes, louvre pills in 3D, the keep controls, chat formatting, Area display names and the pets display filter.

Principle, as in the designer spec: code calculates what models get wrong, the model chooses and explains. Every guarantee in this document is a pure function with tests. The prompt only tells the model how to use them.

Three decisions shape the design.

- **Pure files first.** Each new behaviour is a pure `.ts` file with no React and no Three.js (`findSpot.ts`, `formatSunHours.ts`, `sunVerdict.ts`, `messageParser.ts`, `areaDisplayName.ts`, `plantParts.ts`, `labelLayout.ts`, `contrast.ts`, `petFilter.ts`). Components and the Three_Layer call them.
- **One rule, one function.** The scorch/sulk rule moves out of `checkDesign.ts` into `src/plants/sunVerdict.ts`. Both `check_design` and `apply_layout` call it, so they cannot drift (Requirement 15.3). The sun-hours text rule is one function used by every message (Requirement 9.3).
- **Additions only.** `check_design` keeps every existing field and value. New fields on tools are optional. Goldens are never regenerated.

## What the code shows today

I read the code that the requirements touch. These facts fix the design.

| Area | Finding |
|---|---|
| `pageAngleToSceneDirection` (`frontend/src/scene/sceneMapping.ts`) | Already correct: 0 gives -z, 90 gives +x, 180 gives +z, 270 gives -x. |
| `compassToPage` (`src/sun/pageDirection.ts`) | Correct: `(azimuth + northAngle) mod 360`. |
| `windowViews`, `sceneSun` (`src/checkDesign.ts`) | Correct inputs: south window with `northAngle` 90 gives 270. |
| `buildSun`, `bedroomView` (`frontend/src/scene`) | Correct given those inputs: sun direction +x, bedroom camera looks along -x. |
| My_Yard | `northAngle` 90, so page-left is south, page-top is west (the pool side), page-right is north. The Bedroom spans x 6.9 to 11.5 and y 22.9 to 24.3. The pool fence spans y 25.3 to 29.5, 1.0 m from the Bedroom. |
| `checkDesign.ts` | Scorch: `summerHours > band.max + 1`. Sulk: `min(summer, winter) < band.min - 1`. Messages already use `toFixed(1)`. |
| `applyLayout.ts` | Beds take `plants: { plantId, count }[]`. Placements are created with `spread = matureSpread`, then `arrangeBed` places them. Failures are collected and joined by `failureMessage`, capped at 200 characters. |
| `arrangeBed.ts` | Pure and deterministic. Its fit rule is the greedy row search plus a re-check of the rounded positions. |
| `sunMap.ts` | `getSunMap(design, season, cellSize, year)` returns cells outside solid structures. Cell size is 0.5 to 2 m. |
| `suggestPlants.ts` | `suggestPlantsForFootprint` scores with `sunFit`, adds style, low-maintenance and fragrance boosts, and returns `reasons`. There is no `recommendedCount` and no edible boost. |
| `systemPrompt.ts` | Rules 1 to 57 exist. Rule 45 already prefers `low_maintenance` plants. Rule 57 opens every reply with "Here is a layout for your brief:". |
| `sceneBuilder.ts` | One `plant` Scene_Object per placement. Footprint is `p.spread`, height is `entry.matureHeight`. Shapes are a single `shape` value per form. |
| `ChatPanel.tsx` | Renders `m.content` in one `<p>`. |
| `cameraPresets.ts` | Hero and Reset distance comes from the bounding circle of the lot, so the lot fills well under 80% of the width. |

Because the direction code above is already correct on paper, Requirement 1 is a diagnosis, not a one-line fix (see "Bug 1").

## Architecture

```mermaid
flowchart LR
  subgraph MCP[MCP_Server  src/]
    FS[findSpot.ts] --> SM[sunMap.ts]
    FS --> GEO[geometry.ts and poolClearZone.ts]
    SP[suggestPlants.ts] --> FIT[plantFit.ts]
    FIT --> AB[arrangeBed.ts]
    AL[applyLayout.ts] --> SV[plants/sunVerdict.ts]
    CD[checkDesign.ts] --> SV
    AL --> FMT[format/sunHours.ts]
    CD --> FMT
    FS --> FMT
  end
  subgraph BE[Backend  backend/src/]
    PR[systemPrompt.ts]
    AW[tool allowlist and designId guard]
  end
  subgraph FE[Frontend  frontend/src/]
    SB[scene/sceneBuilder.ts] --> PP[scene/plantParts.ts]
    SB --> LB[scene/labels.ts]
    TL[Three_Layer] --> LL[scene/labelLayout.ts]
    CP[scene/cameraPresets.ts]
    CH[chat/messageParser.ts] --> MT[chat/MessageText.tsx]
    PF[plants/petFilter.ts]
    AD[plan/areaDisplayName.ts]
  end
  AW --> MCP
  PR --> AW
```

## Components and Interfaces

### 1. Bug: 3D directions rotated 90 degrees (Requirement 1)

**What is known.** Every pure link in the chain already gives the right answer: `compassToPage`, `windowViews`, `sceneSun`, `buildSun`, `bedroomView` and `pageAngleToSceneDirection`. For My_Yard the south window gives page angle 270, scene direction -x. The winter sun gives page angle 90, scene direction +x. So the observed 90 degree error comes from a link I have not yet read: the Three_Layer (how it turns a SceneSpec into meshes, a camera and a light) or `winterShadowsFor` (server-side shadows used by the 2D plan).

**Approach: a test ladder with literal expectations.** The tests go in this order, and the first rung that fails marks the cause. Every expected value is written as a literal, never produced by calling an inverse function.

| Rung | Test (file) | Literal expectation for My_Yard |
|---|---|---|
| 1 | `pageAngleToSceneDirection` (`sceneMapping.anchored.test.ts`) | 0 gives (0, -1), 90 gives (1, 0), 180 gives (0, 1), 270 gives (-1, 0). Written with `toBeCloseTo`. |
| 2 | `checkDesign(myYard).windowViews` and `sceneSun.winter.pageAngleDeg` (`checkDesign.sceneView.anchored.test.ts`) | South window 270. Winter sun page angle 90. West window 0. |
| 3 | `buildScene(myYard, ...)` sun (`sceneBuilder.anchored.test.ts`) | `sun.direction.x > 0`, `|direction.z| < 1e-9`. |
| 4 | `bedroomView` fed from `buildScene` window object and `windowViews` | `target.x < position.x`, `target.z == position.z`. |
| 5 | Three_Layer, extracted as pure helpers (`threeLayer.anchored.test.ts`) | The light position for the winter sun has `x > 0`. A shadow cast by a point at the origin lands at `x < 0`. Meshes for the Pool lie at scene z less than the Bedroom's z (the pool is page-top, so scene -z). |
| 6 | `winterShadowsFor(myYard)` | Shadows of the House point towards page-left (negative x). |

Rung 5 needs a small refactor: the Three_Layer's maths (light position from `sun.direction`, polygon-to-mesh rotation, camera `lookAt` from a `CameraPose`) must be callable without WebGL. These are moved into `frontend/src/scene/threeMath.ts` as pure functions that the layer then calls. This is the smallest change that makes the direction chain testable end to end.

**If every rung passes.** The result is "no code bug found". The task writes that line and each rung's result under Findings, keeps the six tests as regression tests, and changes no production code (Requirement 1.11). The `threeMath.ts` extraction is made only to run rung 5. If rung 5 cannot fail, the extraction is still a behaviour-preserving move and stays, with its tests. No fix is written to match the report.

**Fix placement.** The fix goes where the first failing rung is. `pageAngleToSceneDirection` stays unchanged unless rung 1 fails (Requirement 1.7). After the fix, a test confirms `heroView` still puts the camera on the north side (Requirement 1.8). Property 10 of plan-3d-view stays as it is.

### 2. `find_spot` (Requirements 2 and 14)

**Files:** `src/findSpot.ts` (pure), `src/poolClearZone.ts` (pure), `src/server.ts` (registration), `backend/src/claude/` (allowlist).

```ts
export interface FindSpotInput {
  width: number;            // > 0
  depth: number;            // > 0
  area?: string;            // Area id or name
  minWinterHours?: number;
  minSummerHours?: number;
  nearId?: string;          // structure id, window id, or Area id or name
  limit?: number;           // integer >= 1, default 3
}

export interface Candidate {
  x: number; y: number;     // lower-left corner, metres, page coordinates
  width: number; depth: number;   // footprint for this rotation
  rotation: 0 | 90;
  meanWinterHours: number;
  meanSummerHours: number;
  distanceToNear: number | null;
}

export type FindSpotResult =
  | { ok: true; candidates: Candidate[]; reason?: string }
  | { ok: false; kind: 'design_not_found' | 'invalid_input' | 'unknown_near' | 'unknown_area'; message: string };

export function findSpot(design: Design, input: FindSpotInput, year?: number): FindSpotResult;
```

**Algorithm (deterministic, no randomness, no clock except the `year` default).**

1. Validate inputs. `width` and `depth` must be positive finite numbers, `limit` a positive integer. Resolve `area` and `nearId` by id first, then by name. An unknown value returns an error that lists the valid ids or names (2.15 to 2.17).
2. Compute two sun maps once per call, `getSunMap(design, 'winter', FIND_SPOT_SUN_CELL, year)` and `getSunMap(design, 'summer', FIND_SPOT_SUN_CELL, year)`, and reuse them for every candidate (Requirement 2.23). The cells are on a lattice of side `FIND_SPOT_SUN_CELL` anchored at the lot's minimum corner. The constant starts at 0.5 m. The performance task (below) measures a call on My_Yard, and if it takes 3 seconds or more, the constant becomes 1 m. The placement lattice stays at 0.5 m in both cases, and the mean over a rectangle uses the sun cells whose centres fall inside it, or the nearest cell when none does. Sun maps are the expensive part (each cell runs the sun-hours pipeline over the whole day), so everything else in `findSpot` is plain geometry on those cached cells.

   **Performance task.** A throwaway timing script is not allowed (the terminal runs only `npm test`, `npm run typecheck` and `npm run build`). The task adds a test file `findSpot.timing.test.ts` that calls `findSpot` on My_Yard, measures with `performance.now()`, and writes the elapsed time with `console.log`. It has no assertion on the time. The task runs it with `npm test -- src/findSpot.timing.test.ts`, reads the logged number, and records it under Findings. If the time is 3 s or more, the constant changes to 1, the test runs again, and both times are recorded.
3. Enumerate rectangle lower-left corners on that same 0.5 m lattice, for rotation 0 (`width` by `depth`) and rotation 90 (`depth` by `width`). A square request gives the same rectangle for both, so rotation 90 is skipped when `width == depth`.
4. Keep a rectangle only when **all** of these hold:
   - it lies wholly inside the lot polygon (the four corners and every lot vertex test, using the existing `containedIn`);
   - if `area` is given, it lies wholly inside that Area's rectangle;
   - it does not overlap a Solid_Obstacle: any structure that `getSunMap` treats as solid, any pool, any bed, any kept structure, bed, tree (circle of `spread / 2`) or kept plant placement;
   - it keeps clear of every pool fence (see below).
5. Its size is exactly the requested size for that rotation. No candidate is ever shrunk or clipped, so a candidate is never smaller than the request (Requirement 14.1 to 14.3). A request that fits nowhere returns an empty list and a reason that names the requested size, such as `No 3.0 m by 3.0 m spot is free of structures, beds, kept items and the pool clear zone.`
6. Mean sun hours are the mean of the lattice cells whose centres fall in the rectangle. Cells are already outside solids. A rectangle that contains no cell centre uses the nearest cell.
7. Ranking key, in order: (a) meets every given sun minimum (`meanWinterHours >= minWinter` and `meanSummerHours >= minSummer`), (b) smaller distance to `nearId`, compared on a 0.5 m grid, (c) larger `meanWinterHours`, (d) smaller `y`, then smaller `x`, then rotation 0 first. The last three break ties so the order is total. Without `nearId`, step (b) is skipped.
8. Pick `limit` candidates greedily from the ranked list, skipping any candidate that overlaps one already picked. This gives distinct options and not the same patio shifted by 0.5 m.

**Pool clear zone.** `poolClearZone.ts` exports `violatesPoolClearZone(rect, fencePolygon)`. A rectangle violates the zone when it intersects the fence polygon, or when the smallest distance between the rectangle and the fence polygon is under 0.9 m. The fence interior is the 300 mm inner band plus the pool itself, which is already a solid obstacle, so treating the whole interior as forbidden is the same as, or stricter than, the stated 900 mm outside and 300 mm inside band. If `geometry.ts` already has an equivalent used by `add_bed`, the file wraps it. The property test uses an independent check built from edge distances so it does not share a bug with the implementation.

**Distance.** `distanceToNear` is the smallest distance in metres from the rectangle to the target: the polygon of a structure, the rectangle of an Area, or the point of a window. It is rounded to 2 decimals in the output and to 0.5 m for ranking only (decision 1 below).

**Decisions to confirm.**
1. Distance is bucketed to the 0.5 m lattice step when ranking, so "nearest, then most winter sun" does not reduce to "nearest" alone. The output keeps the real distance.
2. Selected candidates must not overlap each other.

**Registration.** `server.ts` registers `find_spot` with `design_id`, `width`, `depth`, `area`, `min_winter_hours`, `min_summer_hours`, `near_id`, `limit`, and an output schema listing `candidates` and an optional `reason`. It does not write to the Design (Requirement 2.19). The backend adds `find_spot` to the same allowlist and `designId` guard as `get_sun_map`.

### 3. `suggest_plants` (Requirement 3)

**`recommendedCount`.** A new pure file `src/plantFit.ts`:

```ts
export function recommendedCount(
  polygon: Point[], matureSpread: number, matureHeight: number,
  southVector: Point,
): number;
```

It tries counts from an upper bound `floor(area / (pi * (spread / 2)^2))` down to 1, and returns the largest `n` for which `arrangeBed` accepts `n` placements of that plant in a bed with that polygon. It calls the real `arrangeBed`, so the count always fits (Requirement 3.3). A natural fullness factor is applied to the upper bound: `n_max = floor(0.7 * area / (pi r^2))`, never below 1. The 0.7 is a named constant `NATURAL_FILL = 0.7` so beds are not packed edge to edge. The cost is a few `arrangeBed` calls per plant, and `suggest_plants` returns at most 10 plants (`limit`), so this stays fast. The result is cached per call by `(spread, height)`.

`suggestPlantsForFootprint` adds `recommendedCount` to each suggestion. `suggestPlants` for a bed (the old call) is unchanged (Requirement 3.6). The `DesignerSuggestFilters` gains an optional `southVector`, computed by the tool handler from `northAngle` the same way `applyLayout` does. The output schema lists `recommendedCount`.

**Vegetables.** The cause is not yet known, and I could not read the catalogue file here without opening a very large JSON, so the diagnosis is a task and not a guess. The likely causes, in the order the task checks them, each with a test:

1. The catalogue holds no plant with an `edible` flag or tag that fits a sunny bed (data gap). Then the work stops and asks for data (Requirement 3.12).
2. The size filter `matureSpread <= inscribedCircleDiameter` removes a sprawling vegetable such as tomato for a small bed.
3. `catalogue.searchPlants({ edible: true })` matches on a field that vegetables do not set.
4. The `sunFit` band rejects `full` sun plants when the bed's winter hours are low (`sunFit` needs both seasons within 1 h for `good`, one for `marginal`).

The task writes a test that asks for edible suggestions for a 6 m2 bed with 8 h summer and 6 h winter and expects at least one. It records the cause in this document under "Findings".

**Edible boost.** `BOOST_EDIBLE = 15`, applied once per plant when `brief.uses` contains `vegetables` or `herbs` and the plant is edible (the same test the `edible` filter uses). It adds the reason code `edible` to `REASON_CODES` (an addition to the tuple, so older `reasons` still validate). Without those uses the score is unchanged (Requirement 3.11).

### 4. Sun-hours formatting (Requirement 9)

`src/format/sunHours.ts`:

```ts
export function formatSunHours(hours: number): string;  // "4.2", "0.0"
```

It uses `Math.abs(hours).toFixed(1)` with the sign restored, and `-0.0` normalised to `0.0`. This is the same arithmetic as the existing `round1` in `checkDesign.ts`, so existing messages and goldens stay byte-identical (Requirement 9.5). `toFixed` rounds half up on the exact binary value, which satisfies "half-up". `checkDesign.ts` replaces its private `round1` with this function.

Audit task: every message that builds sun-hours text goes through it. The places to check are `checkDesign.ts` (scorch, sulk, lawn_shade), the `find_spot` reason, the `apply_layout` rejection, the sun-map and suggest-plants tool summaries in `server.ts`, and any summary the backend builds for the chat tool steps. A test imports each message builder with a value such as `4.183333` and asserts the one-decimal text. Numeric fields stay unrounded (Requirement 9.4). Prompt rule 58 tells the designer to quote hours exactly as given.

### 5. `apply_layout` guard (Requirement 15)

**Shared rule.** `src/plants/sunVerdict.ts`:

```ts
export type SunVerdict = { kind: 'scorch'; hours: number; limit: number }
                       | { kind: 'sulk'; hours: number; need: number };
export function sunVerdicts(sun: SunClass, summerHours: number, winterHours: number): SunVerdict[];
```

It holds the two conditions now inline in `checkDesign.ts` (`summer > max + 1`, `min(summer, winter) < min - 1`, using `SUN_BANDS` and the 1 h tolerance). `checkDesign.ts` calls it and builds the same messages from the result, so its output is unchanged. A preservation test runs `checkDesign` on My_Yard and a generated set of designs before and after the refactor.

**Layout entry.** `LayoutBedInput.plants` entries become `{ plantId: string; count: number; userRequested?: boolean }`. The input validation in `applyLayout.ts` accepts a boolean or absent value and fails with `invalid_layout` otherwise. The tool's zod schema and `outputSchemas` list the new field.

**When the check runs.** After every layout item is applied, because a later structure can shade an earlier bed. A final pass over the layout's own placements (the placement ids created in step 5) does this for each bed that received plants:

1. Compute the bed's sun hours on the final working design with `bedSunDetail(bed.polygon, bed.enclosureId, work, date)` for the summer and winter dates (`defaultAnalysisDates(year)`). This is the same call `checkDesign` makes, so the hours match. `applyLayout` gets an optional `year` parameter, defaulting to the current year as `getSunMap` does, so tests can fix it.
2. For each distinct `(plantId, bed)` whose entry does not have `userRequested === true`, call `sunVerdicts`. Any verdict is a failure.
3. If there is any failure, the whole call returns `{ ok: false, kind: 'plant_sun_mismatch', message }` and the input design is untouched (`applyLayout` is already pure, so no partial change is possible, Requirement 15.8).

**Message.** `messages.ts` gains `plantSunMismatchMessage(entries)`. The message shape, for one failure, is:

`Not applied: Gardenia in "Back bed" would sulk: only 2.1 h of sun, it needs 6 h. Pick plants with suggest_plants.`

It names the plant (common name), the bed, and the hours through `formatSunHours`. For a scorch it shows the summer hours and the limit. Several failures are listed in order, each shortened to `Name in "Bed": 2.1 h, sulk`, until the 200 character cap, followed by `and N more`. The full text for the first failure is always kept, and the advice sentence is dropped before any failure is dropped. The `userRequested` instruction lives in the tool description and in prompt rule 62, not in the message, because the 200 character cap leaves no room for it. `failureMessage` is not used for this kind.

**Interaction with other failures.** If a layout has both a structural failure (overlap, does not fit) and a sun mismatch, the structural failure message is returned first, because the sun check needs a successfully placed bed. This keeps the existing messages unchanged.

**Tests.** Scorch rejected, sulk rejected, both accepted with `userRequested: true` (and `check_design` still warns), a good plant accepted, mixed layout rejected with nothing applied, input design unchanged, and the property test in Requirement 15.15. The property test builds a layout, applies it with `userRequested: true` on every plant, runs `checkDesign` on the result, and asserts that the unflagged call is rejected if and only if some of those placements have a `scorch` or `sulk` warning. It does not call `sunVerdicts` itself, so it is an independent check.

### 6. System prompt (Requirements 4 and 16)

`buildSystemPrompt` appends rules 58 to 68 after rule 57. Existing rules and numbers do not change. Because rule 57 says every reply starts with "Here is a layout for your brief:", rule 66 narrows it explicitly.

| # | Rule text (summary) | Requirement |
|---|---|---|
| 58 | Quote sun hours to one decimal, exactly as the tools give them. | 9.7 |
| 59 | Call `find_spot` for every new patio, deck, gazebo, lawn and bed before `apply_layout`. Quote the chosen candidate's sun hours. | 4.2 |
| 60 | Put Seating beside the room the user names, on the candidate with the most winter sun there (use `near_id` for that room). The structure "Bedroom" is the bedroom. Seating is at least 3 m by 3 m, so ask `find_spot` for at least that size. | 4.3, 4.10, 16.2 |
| 61 | Place scented plants within 3 m of Seating and of bedroom windows. | 4.4 |
| 62 | New trees come from the catalogue through `suggest_plants` (canopy plants such as dwarf citrus or lemon myrtle). Use Tree objects only for trees that already exist. Plant each bed to the `recommendedCount`, unless the user asks otherwise. Set `userRequested` to true only for a plant the user named, never otherwise. | 4.5, 4.6, 15.14 |
| 63 | Cover every Area: give each at least one element, or one sentence on why it stays as it is. | 4.7 |
| 64 | When the brief has no styles, offer 2 or 3 Styles per Area first, one line each, from `list_styles` and tied to that Area's sun, then wait for the answer. | 4.8 |
| 65 | With maintenance low, prefer `low_maintenance` plants and avoid plants whose `brisbaneNotes` say they struggle in humidity or are weedy. | 16.5, 16.6 |
| 66 | Open a reply with "Here is a layout for your brief:" only when it presents a finished layout, never when it still asks the user a question. This narrows rule 57. | 4.9 |
| 67 | Pets. Text depends on `hasPets`. With no pets: do not list plant pet toxicity, do not mention `pet_toxic` or `pet_unlisted` warnings, and do not talk about pet safety. With pets: keep to rules 17 and 22 and report pet warnings. | 16.3, 16.4 |
| 68 | Site first. Text depends on whether the Design has a house. With no house: do not design yet; ask the user to describe the site in plain words (house size and its distance from the street and each side, garage or carport, pool, existing patio or deck, existing trees to keep with kind, height and spread, and where north or the street is); add what they describe with `add_structure` and `add_tree`; show it back; only then start the design flow. The example reply follows in the rule, word for word. With a house: say that the Design already has a house, so the rule does not apply, and give no example. | 16.12 to 16.16 |

Rules 67 and 68 always exist, so numbering is stable. Only their text varies, which is what the property test checks (Requirements 16.11 and 16.16).

**Rule 68 details.**

- A pure helper `hasHouse(design)` in `systemPrompt.ts` returns true when `design.structures` is an array holding an object whose `type` is `'house'`. A missing or malformed `structures` counts as no house. This follows the file's habit of never throwing on odd input.
- The example reply is a constant `SITE_QUESTIONS_EXAMPLE` (an array of lines, joined with `\n`) in `systemPrompt.ts`. It is spliced into rule 68 only when `hasHouse` is false. When the Design has a house the constant is not in the output, so the prompt does not carry the example (Requirement 16.15).
- The rule 68 text sits in one array element, so the prompt's `join('\n')` keeps the example's line breaks and the bullets that begin `- **House:**`. The example keeps the `**bold**` markers, which the chat formatter of Requirement 6 renders as bold.
- The rule tells the designer to use the example as a pattern. It does not forbid changing words to fit what the user has already said, but it must keep the five questions.
- Rule 68 does not remove rule 8 ("place the house first when designing from scratch"). It adds the step before it: ask, add what the user described, show it back, then follow rule 8 and the design flow.
- Rule 57 says replies use the designer voice. The example reply is a question, so rule 66 (never open with "Here is a layout for your brief:" on a question) already covers it.
- Rule 68 mentions the tool names `add_structure` and `add_tree`. These are instructions for the model. Replies still must not name tools (rule 57). Rule 65 overlaps rule 45, which prefers `low_maintenance` plants and avoids frequent pruning or watering. Rule 65 adds the `brisbaneNotes` part and says it extends rule 45.

For rule 65 the designer must see `brisbaneNotes`. `suggestPlantsForFootprint` adds `brisbaneNotes` to each suggestion as an optional string when the catalogue has it. Scores and order do not change. If the catalogue has no such field, the work stops and asks (Requirement 16.8).

Allowlist: the tool allowlist file in `backend/src/claude/` gets `find_spot`, with the same `designId` guard as the other designer tools. A test for the guard confirms a call with another design id is rejected.

### 7. My_Yard naming (Requirement 5)

Three edits: `src/fixtures/myYard.ts` (`'New room'` to `'Bedroom'`, the two window names, and the lookup `d.structures.find((s) => s.name === 'New room')`), `docs/my-yard.design.json` (the same three names) and the fixture tests that mention the old names. Ids are fixed by `nextId`, so they do not change. A test asserts that the fixture and the JSON file agree. If a golden file holds an old name, the task stops and asks.

### 8. Chat formatting (Requirement 6)

**Pure parser** `frontend/src/chat/messageParser.ts`:

```ts
export type Inline =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: Inline[] }
  | { type: 'italic'; children: Inline[] };
export type Block =
  | { type: 'paragraph'; lines: Inline[][] }      // each line is a list of inline nodes
  | { type: 'list'; items: Inline[][] };
export function parseMessage(text: string): Block[];
```

- Lines are split on `\n`. A blank line ends a block.
- A line that starts with `- ` or `* ` is a list item. Consecutive list items form one list.
- Other consecutive lines form one paragraph, rendered with a `<br />` between lines.
- Inline scanning finds `**` pairs first, then single `*` pairs. A `*` opens only when the next character is not a space and closes only when the previous character is not a space. Bold may contain italic. Unbalanced markers stay as text, and the parser never throws.
- Nothing in the parser reads or emits HTML. The text of every node is the raw text.

**Component** `frontend/src/chat/MessageText.tsx` maps the blocks to `<div>`, `<ul>`, `<li>`, `<strong>`, `<em>` and `<br />`, and puts text in as React children, which React escapes. The file contains no `dangerouslySetInnerHTML`, and a test reads the source text of `MessageText.tsx` and `messageParser.ts` and fails if that word appears.

`ChatPanel.tsx` swaps the `<p className="chat-panel__text">` for a `<div className="chat-panel__text">` holding `<MessageText>` for assistant messages only. User messages and the empty-reply fallback stay plain. The `p` to `div` change is needed because a `<ul>` cannot sit in a `<p>`. `ChatPanel.css` selectors that target `.chat-panel__text` by class keep working. If an existing test selects `p.chat-panel__text`, the task stops and asks before changing it (Requirement 6.12).

Styles for `strong`, `em`, `ul` and `li` inside the message use existing Theme_File variables.

### 9. 3D cosmetics (Requirement 7)

**Tokens.** The 3D view reads its colours through the ColourMap, whose keys are Theme_File token names without `--`. The 2D plan shares the `color-structure-*` and `color-lawn` tokens, so changing them would change 2D. New 3D-only tokens avoid that:

- `scene-structure-house`, `scene-structure-garage`, `scene-structure-deck` and the other structure types that need a lighter 3D look,
- `scene-lawn` (the ground),
- `scene-ambient-intensity` and `scene-hemisphere-intensity` (unit-less numbers, read with `parseFloat`).

`buildScene` calls `colourFor(colours, 'scene-structure-house', 'color-structure-house')`, so a missing 3D token falls back to the 2D token and existing tests keep passing. Each token has a `:root` value (Night) and a `[data-theme='day']` value in `theme.css`. Day gets lighter roofs and walls, a lighter grass ground and higher intensities. Night keeps the haunted palette.

**Night readability.** A test reads both theme blocks of `theme.css`, computes the Contrast_Ratio between the ground token and each object token (structures, beds, plants, trees), and requires at least `MIN_OBJECT_CONTRAST`. I set that constant to 1.5 as a starting point. The task measures the real ratios, picks the highest value that the tuned Night tokens reach, records it in this document, and never lowers it afterwards. It is a graphics-contrast check, not the 4.5:1 text rule.

**Framing.** `cameraPresets.ts` replaces the bounding-circle distance with a solved distance:

```ts
export function projectedWidthFill(pose: CameraPose, box: LotBoundingBox, fovDeg: number, aspect: number): number;
export function heroView(box, northPageAngleDeg, aspect = HERO_ASPECT): CameraPose;
export function resetView(box, aspect = HERO_ASPECT): CameraPose;
```

`projectedWidthFill` projects the four lot corners (at ground height 0) with a pure perspective projection and returns the horizontal NDC span divided by 2. The preset finds the distance by bisection (a fixed 40 iterations, deterministic) so that this value is `FILL_TARGET = 0.8`. If the vertical NDC span of the corners would exceed 1.9 at that distance, the distance grows until it fits, so the lot is never cut off. The elevation (35 degrees) and the target (the lot centre) do not change. The Three_Layer passes the real canvas aspect to `heroView` and `resetView`, and calls them again on Reset and on resize only when the user has not moved the camera since the last preset.

The test checks `projectedWidthFill` is within 0.75 to 0.85 for lots of several widths and depths and both aspects, except when the vertical clamp applies, where it checks the vertical span is at most 1.9 instead.

**Layout.** The Scene_View becomes a column: the Pill_Row on top, and the canvas container below with `flex: 1; min-height: 0`. The Hover_Label moves into the Pill_Row, after the pills, with `margin-left: auto`, `white-space: nowrap`, `overflow: hidden`, `text-overflow: ellipsis` and `min-width: 0`. The empty band above the canvas is found in the existing Scene_View CSS and removed (likely a separate label row or a fixed-height wrapper). The 2D plan layout is not touched. A jsdom test checks the DOM order (pill row first, canvas container second, the label inside the pill row) and the CSS test reads the stylesheet text for `white-space: nowrap` and the absence of any `position: absolute` label over the canvas.

### 10. 2D cosmetics (Requirement 8)

**Display names.** `frontend/src/plan/areaDisplayName.ts`:

```ts
export function areaDisplayName(stored: string): string;
```

Rules: split on `_`. If the last token, or the last two tokens joined with `_` (`north_east`), is one of the eight compass words and at least one token comes before it, the result is the capitalised remaining words, then ` (` and the direction words with spaces, then `)`. Otherwise the result is all tokens joined by spaces. In both cases only the first letter is a capital. Examples: `front_yard` gives `Front yard`, `side_south` gives `Side (south)`, `backyard_west` gives `Backyard (west)`, `north` gives `North`, `side_north_east` gives `Side (north east)`. Names without underscores, such as `Rear lawn`, only get the first letter capitalised. Stored names are never changed, and the function is only called when drawing labels.

**Labels never cut off.** `PlanView.tsx` places an Area label at the Area's top-left inside corner. A pure helper `fitLabel(text, areaWidthPx, lotRightPx, fontPx)` returns either one line anchored at the corner, or the same text wrapped at spaces into two or three lines when one line would run past the lot edge. The label is drawn with a background pill so it stays legible over textures, and it is not clipped by the Area rectangle. Width is estimated as `0.6 * fontPx * characters`. A test with the three example names and a narrow Area asserts that the label's right edge stays inside the lot.

**Pets filter.** `frontend/src/plants/petFilter.ts`:

```ts
export function withoutPetToxic(result: CheckResult): CheckResult;
```

It returns a copy of the Check_Result with every `pet_toxic` warning removed. `App.tsx` derives `displayCheckResult = design.hasPets ? checkResult : withoutPetToxic(checkResult)` and passes that to the Plan_View, the Warnings_Panel and the Scene_View. Skulls and fills come from warnings (`warningToEffect`, `plantFillFor`), so removing the warning removes every skull, the warning list entry, and the brown fill that a `pet_toxic` warning would cause in 3D. `pet_unlisted` is only produced when `hasPets` is true, so it needs no filter. The server output and goldens do not change. The "Pets is on" control is the Design's `hasPets` flag, which `set_pets` sets. If the Frontend has a separate pets toggle, the task uses that one instead and records it here.

### 11. 3D labels (Requirement 10)

**Scene data.** `buildScene` adds `labels: SceneLabel[]` to the `SceneSpec`:

```ts
export interface SceneLabel {
  id: string;                 // `${kind}:${sourceId}`
  kind: 'bed' | 'structure' | 'area';
  text: string;               // item name; Area uses areaDisplayName
  anchor: { x: number; y: number; z: number };  // scene position above the object
  footprint: { x: number; z: number }[];        // scene polygon, used for the fit test
}
```

This reverses plan-3d-view criterion 5.15 ("ignore `Design.areas`") for labels only. Areas still produce no Scene_Object, so the one-to-one properties 5.3 to 5.7 hold. Anchors sit 0.4 m above the object's top (a bed at 0.2 + 0.4, a structure at its height + 0.4, an Area at 0.4 m above the ground at the Area rectangle's top-left inside corner).

**Pure layout** `frontend/src/scene/labelLayout.ts`:

```ts
export function labelVisible(
  textWidthPx: number, footprintScreenWidthPx: number, anchorInFront: boolean
): boolean;
```

A label is visible when its anchor is in front of the camera and `textWidthPx + 2 * LABEL_PAD_PX <= footprintScreenWidthPx`. The Three_Layer projects the footprint's bounding box each frame, measures the text once per label with a canvas `measureText` (cached), and calls `labelVisible`.

**Rendering.** Labels are DOM elements in an overlay `div` inside the canvas container, absolutely positioned each frame from the projected anchor. A DOM overlay always faces the camera and gives crisp text and exact colours, and it avoids sprites. The overlay has `pointer-events: none`, so hover and selection still work (Requirement 10.9). Labels belong to the scene, not to the controls, so this does not break "nothing floats over the drawing" (Requirement 10.10). When the camera does not move, the layout does not re-run.

**Colours.** Tokens `--scene-label-text` and `--scene-label-bg` in both themes. `frontend/src/scene/contrast.ts` exports `contrastRatio(hexA, hexB)` using WCAG relative luminance. The test parses both theme blocks of `theme.css` and asserts `contrastRatio(text, bg) >= 4.5` for Day and Night. Where a token uses `rgba` or a CSS variable reference, the test resolves it by reading the other token from the same block, and the label background is kept opaque so the ratio is well defined.

### 12. 3D plant shapes (Requirement 11)

**Interpretation.** Plan-3d-view requires exactly one `plant` Scene_Object per placement. To keep that and still draw several primitives, a plant's Scene_Object gets a new optional field `parts: PlantPart[]`. The `shape` field keeps its current value (`canopy_on_trunk`, `mound`, `blade_fan`, `disc`, `frond_set`), so existing tests that check `shape` still pass. The Three_Layer draws `parts` when present, and falls back to the old shape otherwise. Where requirement 11.11 and 11.13 say "every Scene_Object of the shape", this design reads it as "every part", because the parts all belong to the one Scene_Object that carries the source id, the fill, the opacity and the effects.

```ts
export type PartKind = 'ellipsoid' | 'blade' | 'frond' | 'mat' | 'dot';
export interface PlantPart {
  kind: PartKind;
  x: number; z: number;     // offset from the placement centre, metres
  y: number;                // base height above the bed surface, metres
  rx: number; ry: number;   // horizontal and vertical radius (ellipsoid, dot), or length and width (blade, frond)
  yawDeg: number; tiltDeg: number;
  outline?: { x: number; z: number }[];   // mat only
  dot?: boolean;
}
export function plantParts(form: SymbolForm, spread: number, height: number, seed: number): PlantPart[];
```

**Shapes.** R is `spread / 2` and H is the height.

| Form | Parts |
|---|---|
| `canopy` | 3 to 5 overlapping ellipsoids starting at the bed surface (`y - ry >= 0`), no trunk. The count and offsets come from the seed. |
| `flowering` | The `canopy` cluster, plus 6 to 10 `dot` parts on the upper surface of the spheres. |
| `herb` | 4 to 6 low ellipsoids, each at most `0.45 H` tall, spread across the footprint. |
| `strappy` | 7 to 11 `blade` parts fanning from near the centre, tilt 0 to 25 degrees, length up to H. |
| `groundcover` | One `mat` with an irregular outline of 8 to 12 points at radii between `0.7 R` and `R`, height at most `min(H, 0.15)`. |
| `fern` | 6 to 9 `frond` parts radiating from the centre, arching: rising to about `0.8 H` and reaching out to `R`. |

**Seed.** `seed = hash32(placement.id)` (FNV-1a), fed to `mulberry32`. No `Math.random`. The same placement id always gives the same parts (Requirement 11.10).

**Containment.** Every ellipsoid has `hypot(x, z) + rx <= R` and `y + 2 ry <= H`. A blade has `hypot(x, z) + length * sin(tilt) <= R` and `length * cos(tilt) <= H`. Fronds reach at most `R` horizontally and `H` vertically. Mat outline points are at most `R` from the centre. `plantParts` scales the generated parts at the end so that the bounds hold, then a property test checks them. Footprint `R` comes from `PlantPlacement.spread` and `H` from `matureHeight` (the new text of Requirement 11.9, matching plan-3d-view 7.2 and 7.3). A placement with no catalogue entry keeps `NEUTRAL_PLANT_HEIGHT_M` with its own spread.

**Trees.** `buildTree` is unchanged: `canopy_on_trunk` keeps its visible trunk, palms keep their trunk and fronds, conifers keep their layered cone. Trees get no `parts`.

**Fills and effects.** The brown, ghost and normal colour, the ghost opacity and the `drooping` flag are already fields of the plant Scene_Object, so they apply to all parts. Effects (skull, bang, eyes) are separate Scene_Objects positioned from `baseY + height`, which is still the top of the shape. Flower dots take the flowering token colour that 2D uses. Part colours otherwise use the existing `color-plant-<form>-canopy` token.

**Bounded size.** At most 12 parts for `canopy`/`flowering` with dots (5 + 10 is capped at 12 by taking fewer dots when needed), and at most 12 for any other form. A test asserts the upper bound.

### 13. Louvre pills in 3D (Requirement 12)

The 2D Plan_Controls already hold the louvre pills and the call to the louvre route. I have not read that code, so the design fixes the shape and leaves exact names to the task. The pills and their state logic move into one shared component, `LouvrePills`, plus a hook `useLouvres(design, onDesignUpdated, onError)`, placed in `frontend/src/plan/` and used by both the 2D and 3D pill rows. The hook:

- picks the target roof the same way 2D does (the selected roof, or the first louvred roof),
- calls the existing Api_Client function (no new route),
- disables the pills while the call runs,
- on success calls `onDesignUpdated(returnedDesign)`, which already refreshes the Check_Result through `useCheckResult` because the Design changed,
- on failure shows the same error text as 2D and leaves the roof unchanged.

The pills are shown only when `design.structures` has a `louvred_roof`, and the pressed pill reflects `louvreState` (`aria-pressed`). Because the 3D scene is built from the Design and Check_Result in App state, the roof (slats when closed, outline when open) and the shadows follow without extra code. Tests: shown and hidden by roof presence, calls the same Api_Client function with the same arguments as 2D (spied), disabled during the call, error text matches 2D, and the existing Plan_Controls tests still pass.

### 14. Keep controls (Requirement 13)

In the Selection_Panel:

- When the selected item has `keep === true`: show "Kept" and a "Stop keeping" button.
- "Stop keeping" calls the Keep_Route with `keep: false` for that item, using the Api_Client function that wraps it. On success the returned Design replaces the current one and the Check_Result refreshes. On failure the error shows in the panel and the item stays kept.
- Activating Remove on a kept item does not call the remove route. It shows an inline message in the panel (`role="alert"`): `"<name>" is kept, so it can't be removed.` with a "Stop keeping" button.
- Items without `keep` show neither "Kept" nor "Stop keeping", and Remove behaves as before.

A pure helper `keepUi(item)` returns `{ kept: boolean; removeBlocked: boolean }`, tested without React. If the backend has no route that runs `set_keep`, the task adds one beside the other item routes and forwards the MCP_Server result unchanged. I have not yet read `backend/src/routes/`, so whether the route exists is a task-time check.

The panel needs the item types that can be kept: structure, bed, tree and plant placement. The MCP_Server `set_keep` already accepts all four (`keepItemNotFoundMessage` names them).

### 15. Eval case and constraints (Requirements 17 and 18)

`evals.md` gets one new case, in the layout of the existing cases, with the My_Yard brief and the pass conditions from Requirement 17.2. It is a procedure for a human, and nothing runs it in `npm test`. Requirement 18 is a rule for how the work is done and not a component. It shapes the task list.

## Data Models

### New and changed types

```ts
// src/findSpot.ts
interface FindSpotInput { width: number; depth: number; area?: string; minWinterHours?: number;
  minSummerHours?: number; nearId?: string; limit?: number }
interface Candidate { x: number; y: number; width: number; depth: number; rotation: 0 | 90;
  meanWinterHours: number; meanSummerHours: number; distanceToNear: number | null }

// src/suggestPlants.ts
interface PlantSuggestion { /* existing fields */ recommendedCount?: number; brisbaneNotes?: string }
const REASON_CODES = ['sun_fit', 'fragrant', 'low_maintenance', 'style_match', 'edible'] as const;

// src/applyLayout.ts
interface LayoutPlantInput { plantId: string; count: number; userRequested?: boolean }

// frontend/src/scene/sceneTypes.ts
interface SceneSpec { /* existing fields */ labels: SceneLabel[] }
interface SceneObject { /* existing fields */ parts?: PlantPart[] }
```

All additions are optional on the wire except `SceneSpec.labels`, which is internal to the Frontend. `frontend/src/api/types.ts` gets its own copy of the new wire types with a comment naming the source files, as the structure rule requires.

### Constants

| Constant | Value | File |
|---|---|---|
| `FIND_SPOT_DEFAULT_LIMIT` | 3 | `findSpot.ts` |
| `FIND_SPOT_LATTICE` | 0.5 m (placement lattice, fixed) | `findSpot.ts` |
| `FIND_SPOT_SUN_CELL` | 0.5 m, becomes 1 m only if the measured time is 3 s or more | `findSpot.ts` |
| `POOL_CLEAR_OUTSIDE_M` | 0.9 | `poolClearZone.ts` |
| `POOL_CLEAR_INSIDE_M` | 0.3 | `poolClearZone.ts` |
| `NATURAL_FILL` | 0.7 | `plantFit.ts` |
| `BOOST_EDIBLE` | 15 | `suggestPlants.ts` |
| `FILL_TARGET` | 0.8 | `cameraPresets.ts` |
| `MIN_OBJECT_CONTRAST` | 1.5, to be tuned and recorded | contrast test |
| `LABEL_PAD_PX` | 6 | `labelLayout.ts` |

## Correctness Properties

Each property is a test. Property tests use fast-check with `numRuns` 20.

1. **Anchored directions.** Page angle 0, 90, 180 and 270 give scene (0,-1), (1,0), (0,1) and (-1,0), as literals. *Validates 1.1, 1.2.*
2. **My_Yard directions.** The south window view is scene -x. The winter sun is scene +x, so shadows fall to -x. *Validates 1.3, 1.4, 1.5.*
3. **Hero view stays north.** The hero camera is on the side of the lot where north is. *Validates 1.8.*
4. **Candidates are legal.** For all generated Designs and requests, every returned candidate lies inside the lot (and the Area), overlaps no solid, bed or kept item, and keeps 0.9 m from every pool fence. Checked with an independent edge-distance implementation. *Validates 2.7 to 2.10, 2.21.*
5. **Candidates are ordered.** The list satisfies the ranking key: candidates that meet the minimums come first, then (on the 0.5 m grid) nearer, then more winter sun. *Validates 2.12, 2.13, 2.22.*
6. **find_spot is deterministic.** Two calls with equal inputs return equal lists. *Validates 2.14.*
7. **Candidates are never undersized.** Every candidate's width and depth equal the request for its rotation, to 1 mm. *Validates 2.5, 14.1 to 14.3, 14.7.*
8. **The 1 m gap.** For My_Yard, a 3 m by 3 m request has no candidate between the Bedroom and the pool fence. *Validates 14.4, 14.5.*
9. **find_spot does not write.** The Design is equal before and after. *Validates 2.19.*
10. **recommendedCount fits.** For generated footprints and plants, `arrangeBed` accepts `recommendedCount` placements. *Validates 3.3, 3.4.*
11. **suggest_plants is backward compatible.** Existing suggestions for a bed, and every existing field for a footprint, are unchanged. *Validates 3.5, 3.6, 3.14.*
12. **Edible boost applies once.** With `vegetables` or `herbs` in `uses`, each edible plant's score rises by exactly `BOOST_EDIBLE` and others do not change. Without those uses nothing changes. *Validates 3.10, 3.11.*
13. **Sun-hours text.** For finite non-negative numbers, `formatSunHours` gives one decimal and is within 0.05 of the input. *Validates 9.1, 9.2, 9.8.*
14. **Messages use the formatter.** Each sun-hours message builder, given `4.183333`, shows `4.2`. *Validates 9.3, 9.6.*
15. **apply_layout agrees with check_design.** An unflagged layout is rejected if and only if `check_design` warns `scorch` or `sulk` on one of its placements when applied with `userRequested` set. *Validates 15.3, 15.15.*
16. **A rejection changes nothing.** After a rejected call the input Design equals the original. *Validates 15.8.*
17. **userRequested lets a plant through.** The flagged layout is accepted and the warning still appears. *Validates 15.7.*
18. **Prompt rules are present and stable.** Rules 1 to 57 are unchanged, and 58 to 68 appear in order with the required text. For a Design with no house, rule 68 contains "no house" and every line of the example reply. For a Design with a house, the example reply is absent. *Validates 4.1 to 4.11, 16.1 to 16.6, 16.12 to 16.16.*
19. **Prompt depends on pets.** For generated Designs, the pet rule text for `hasPets` false differs from the text for true, and the no-pet text appears only when pets are off. *Validates 16.3, 16.4, 16.11.*
20. **Fixture names.** The fixture and `docs/my-yard.design.json` hold the three new names, the old names are gone, and ids and coordinates are unchanged. *Validates 5.1 to 5.6.*
21. **Parser never throws and keeps text.** For all strings, `parseMessage` returns blocks, and the concatenated text nodes equal the input with only marker characters removed. *Validates 6.7, 6.8.*
22. **No script element.** For all strings, and for `<script>alert(1)</script>`, the rendered message contains no `script` element and shows the text as written. *Validates 6.5, 6.6, 6.11.*
23. **Framing.** `projectedWidthFill` of the hero and reset presets is between 0.75 and 0.85 for generated lot sizes, or the vertical span is at most 1.9 when the clamp applies. *Validates 7.4, 7.5.*
24. **Theme contrast.** In both themes every object token has at least `MIN_OBJECT_CONTRAST` against the ground token, and every label text token has at least 4.5 against its background token. *Validates 7.3, 10.7, 10.12.*
25. **Display names.** The three examples match exactly, the function never returns an empty string for a non-empty input, and it is idempotent in its first letter. *Validates 8.3, 8.4, 8.5.*
26. **Pets filter.** `withoutPetToxic` removes only `pet_toxic` warnings and leaves everything else equal. Skulls and fills derived from the filtered result are absent. *Validates 8.8 to 8.12.*
27. **Plant parts stay inside.** For generated forms, spreads, heights and seeds, every part lies inside spread `R` and height `H`, the part count is within the bound, and the same seed gives the same parts. *Validates 11.2 to 11.10, 11.15.*
28. **One plant object per placement.** For all Designs the Scene_Builder still produces exactly one `plant` Scene_Object per placement, and trees keep a trunk. *Validates 11.8, 11.13 and plan-3d-view 5.5.*
29. **Label visibility.** `labelVisible` is false when the text is wider than the footprint minus padding, true otherwise, and false when the anchor is behind the camera. *Validates 10.5, 10.6.*
30. **Louvre pills.** Pills show if and only if a louvred roof exists, call the 2D function with the same arguments, and are disabled during the call. *Validates 12.1 to 12.9.*
31. **Keep UI.** "Kept" and "Stop keeping" show if and only if `keep` is true, Remove on a kept item makes no remove call and shows the message. *Validates 13.1 to 13.7.*

## Error Handling

| Situation | Behaviour |
|---|---|
| `find_spot`: unknown design, area, near id | Error naming the input, listing valid ids or names. |
| `find_spot`: no rectangle fits | Empty list with a reason naming the requested size. Not an error. |
| `find_spot`: bad width, depth or limit | Error naming the input. |
| `apply_layout`: scorch or sulk | `plant_sun_mismatch` with plant, bed and hours. Nothing applied. |
| `apply_layout`: structural failure and sun mismatch together | The structural failure message wins. |
| `apply_layout`: `userRequested` not a boolean | `invalid_layout`. |
| `suggest_plants`: `arrangeBed` rejects a count | The count steps down to the largest that fits, never below 1. |
| Parser: unbalanced markers | Shown as plain text. |
| Label measure fails (no canvas context) | Labels are hidden. The scene still renders. |
| Louvre or keep call fails | Error text in the pill row or the Selection_Panel, state unchanged. |
| Check_Result missing in 3D | No labels for Areas that need no data; scene as today. |
| Catalogue has no vegetables or no `brisbaneNotes` | Work stops and asks the user (Requirements 3.12 and 16.8). |

## Testing Strategy

Order inside each task: preservation tests first (they pass before the change and after it), then new failing tests, then the code.

- **Preservation.** Before touching `checkDesign.ts`, `suggestPlants.ts`, `applyLayout.ts`, `systemPrompt.ts` and `sceneBuilder.ts`, run and keep the existing tests, including the designer goldens. The `sunVerdict` and `formatSunHours` refactors are covered by a before-and-after comparison of `checkDesign` output over My_Yard and generated designs (JSON equality), plus the existing goldens. Goldens are never regenerated.
- **Unit tests** sit next to each file (`findSpot.test.ts`, `plantFit.test.ts`, `sunVerdict.test.ts`, `sunHours.test.ts`, `messageParser.test.ts`, `plantParts.test.ts`, and so on).
- **Property tests** use fast-check with `numRuns` 20 and cover Properties 4, 5, 7, 10, 13, 15, 21, 22, 23, 27.
- **Integration tests** call the MCP tools through the server test helpers: `find_spot` on My_Yard, `apply_layout` rejection, and the allowlist and `designId` guard for `find_spot`.
- **Frontend component tests** use React Testing Library for the chat message, the pill rows, the Selection_Panel and the pets filter in the Plan_View and Scene_View. The Three_Layer is covered through the pure helpers (`threeMath.ts`, `labelLayout.ts`, `plantParts.ts`, `cameraPresets.ts`), because jsdom has no WebGL.
- **CSS and theme tests** read `theme.css` and the component stylesheets as text.
- **Eval.** The new `evals.md` case is run by hand, outside `npm test`.

### Task order

Tasks run one at a time, and each ends with one `npm test`, one `npm run typecheck` and one `npm run build` in the right package. Suggested order, with the checkpoint after each group:

1. Bug 1 (diagnosis ladder, then the fix). Checkpoint.
2. `formatSunHours`, `sunVerdict` and `checkDesign` refactor with preservation tests. Checkpoint.
3. `find_spot` (including Requirement 14), registration and allowlist. Checkpoint.
4. `suggest_plants`: `recommendedCount`, vegetables diagnosis, edible boost, `brisbaneNotes`. Checkpoint.
5. `apply_layout` guard. Checkpoint.
6. System prompt rules 58 to 68. Checkpoint.
7. My_Yard naming. Checkpoint.
8. Chat formatting. Checkpoint.
9. Display names and pets filter. Checkpoint.
10. 3D: tokens, framing and layout. Checkpoint.
11. 3D: plant shapes, then labels. Checkpoint.
12. Louvre pills in 3D and keep controls. Checkpoint.
13. Eval case. Final checkpoint.

Why this order: the bug comes first as asked. The shared refactors come before the tools that use them. Backend guarantees come before the prompt that mentions them. The fixture rename comes after the tools so their tests can use the final names. Frontend work is last because it does not block the MCP changes.

## Findings to record during implementation

These are open items. Each gets one line under this heading when it is settled.

- **Bug 1: no code bug found.** All six rungs pass on the unchanged code. Rung 1 `pageAngleToSceneDirection` gives 0 to (0,-1), 90 to (1,0), 180 to (0,1), 270 to (-1,0). Rung 2 `checkDesign(myYard)` gives `windowViews` south 270 and west 0, and a winter sun page angle within 15 degrees of 90. Rung 3 `buildScene` gives a winter sun direction with x > 0.5 and z about 0. Rung 4 `bedroomView` of the south window looks along scene -x, and of the west window along scene -z. Rung 5 (`threeMath.ts`) puts the light at x > 0, casts the shadow of a point to x < 0, and places the pool at a smaller scene z than the Bedroom. Rung 6 `winterShadowsFor(myYard)` puts the House shadow to the page-left. No production code was changed for this requirement. The `threeMath.ts` extraction is a behaviour-preserving move of the light position, window rotation and footprint conversion out of `ThreeRenderer.tsx`.
  - Observation, not changed: in `SceneView.tsx` the window selector defaults to the first window in `design.windows`. In My yard that is "Room west window" (it is added first). It faces west, which is the page-top on this lot, and the pool lies there. So "From the bedroom" with the default window looks towards the pool, which is correct for that window. The report that "the south window looks west" is consistent with the south window not being the selected one. The fixture order and the default are the only things that would change this, and the request said not to invent a fix.
- **find_spot time on My yard (this PC):** three calls in one process took 500 ms (first, cold), 167 ms and 132 ms with 0.5 m sun cells. That is well under the 3 s target, so `FIND_SPOT_SUN_CELL` stays 0.5 m and the 1 m fallback was not needed. No test asserts a time.
- **Pool clear zone:** `poolClearZone.ts` reuses `structureInClimbableZone` from `geometry.ts` (0.9 m outside, 0.3 m inside, crossing and surrounding counted), so find_spot and the climbable-zone site warning agree. A rectangle wholly inside a fence and more than 0.3 m from its line is not rejected by the zone, but it is rejected when a pool fills the fence, because the pool is a solid obstacle.
- **find_spot obstacles:** kept lawns count as obstacles, unkept lawns do not. Every tree trunk (a point) blocks a candidate, and a kept tree also blocks its canopy.
- **Default allowlist:** `find_spot` was appended to `DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`. Three existing tests pin that list and were updated to add `find_spot` at the end (`backend/test/config.test.ts`, `config.allowlist.property.test.ts`, `landscape.allowlist.test.ts`). No assertion was weakened. If the local `backend/.env` sets `CLAUDE_TOOL_ALLOWLIST`, that override must also list `find_spot`. I did not read the `.env` file.
- **Missing vegetables: no bug in the data, filters or size rule; not reproduced.** The catalogue holds five vegetables (`cherry_tomato`, `chilli`, `eggplant`, `sweet_potato`, `silverbeet`), four of them full-sun. For a sunny 6 m2 bed (8 h summer, 6 h winter) three of them are already in the plain top 10 of both the footprint path and the bed-only path, and `edible: true` returns them. Two things can still hide them. First, a bed with little winter sun: with 10 h summer and 3 h winter no plant is a "good" fit, full-sun vegetables are "marginal" (score 50), and only one vegetable reaches the top 10. That is the correct warning-free behaviour, since they would sulk. Second, a plain call ranks by sun fit only and breaks ties alphabetically, so a vegetable gets a place by chance unless the designer passes `edible: true` or the Brief lists vegetables. The edible boost (Requirement 3.10) and prompt rule 62 (pass `edible` true when the Brief wants vegetables or herbs) address that. Tests: `src/suggestPlants.vegetables.test.ts`.
- **Plant data:** the plant entries already have a `brisbaneNotes` string, so `brisbaneNotes` is now returned on footprint suggestions as a data field (no score or order change). Requirement 16.8 did not trigger.
- **recommendedCount:** `recommendedCount(polygon, spread, southVector)` in `src/plantFit.ts` takes no height (all plants of one species are equally tall, so height does not change the fit). It is capped at 24 plants and at 70% of the bed area, and answers are cached per polygon, spread and south vector.
- **`MIN_OBJECT_CONTRAST` is 2.0.** In Night every object token (12 structure tokens, mulch, gravel, pool water, six plant canopy tokens and the tree canopy) has at least 2.0:1 contrast against `--scene-ground`. The weakest pairing is `--color-tree-canopy` at 2.06:1. The 3D materials are `--color-scene-*` tokens in `theme.css` (named `color-scene-*`, not `scene-*`, because an existing Day-palette test only allows `--color-*` and `--fog-*` properties in the Day block, which is why the two light intensities are `--color-scene-ambient-intensity` and `--color-scene-hemisphere-intensity`), brighter than the 2D plan fills in Night so the 2D plan is unchanged, and lighter again in Day. `buildScene` prefers the `scene-*` token and falls back to the 2D token when it is missing or empty. The Day ground is lighter than the Night ground and the Day ambient (1.0) and hemisphere (0.9) intensities are above Night (0.6 and 0.25). The Three_Layer now adds a hemisphere light.
- **Framing:** `cameraPresets.ts` solves the camera distance by bisection so the lot's ground outline fills 80% of the canvas width, unless that would fill more than 95% of the height, when the height limit wins. `SceneView` measures the canvas shape and re-frames the hero view after a resize only while the camera is still at a preset position. The empty band above the canvas was the hover label's `min-height: 3.5em`; the label is now the last item of the pill row.
- **Keep_Route:** none existed. Added `PUT /api/designs/:id/items/:itemId/keep` with body `{ keep: boolean }` (`handleSetKeep` in `backend/src/routes/designs.ts`, registered in `backend/src/app.ts`). It forwards the MCP `set_keep` result: 404 for `design_not_found` or an item-not-found code, 502 for other errors, 503 when unavailable. Tests: `backend/test/routes.setKeep.test.ts`. The Api_Client function is `setKeep(designId, itemId, keep)`.
- **Louvre Api_Client function:** `setLouvres(designId, structureId, state)` (PUT `/api/designs/:id/structures/:sid/louvres`). The 2D and 3D pill rows now share `frontend/src/plan/LouvrePills.tsx`, and `App.tsx` passes the same `handleSetLouvres` to both. The design's planned `useLouvres` hook was not extracted: the state logic stayed in `App.tsx`, where it already was. `LouvrePills.preserve.test.tsx` asserts 2D and 3D call `setLouvres` with identical arguments, through a forwarding handler and not through `App`.
- **Pets toggle:** the Frontend has no separate pets toggle. It is `design.hasPets` (set by the header through `setPets`). `petFilteredResult` is applied in `App.tsx` as `shownResult`.
- **Keep controls and trees:** trees are not selectable in the 2D plan (`SelectionTarget` is plant, bed or structure), so the Selection_Panel shows keep controls for structures, beds and plant placements only. Requirement 13.12 lists a Tree as well. Nothing in the 2D plan selects one, so there is no panel to show.
