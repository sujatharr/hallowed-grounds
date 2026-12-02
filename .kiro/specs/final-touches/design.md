# Design Document

## Overview

Seven small changes in three packages. Each plugs into an existing seam.

| Req | Change | Where |
|-----|--------|-------|
| 1, 2 | Rule 81: warn before placing a plant with `fits: false`. Prompt only. | `backend/src/claude/systemPrompt.ts` |
| 3 | Hide a 3D label whose anchor is behind a building. | `frontend/src/scene/` |
| 4 | Brighter Night buildings and ground. | `frontend/src/styles/theme.css`, `frontend/src/scene/` |
| 5 | Day roofs a different, darker tone than walls. | same files, plus a roof colour on the house and garage objects |
| 6 | `notes` for under-planted beds, and rule 82. | `src/applyLayout.ts`, `src/server.ts`, `src/outputSchemas.ts`, `backend/src/claude/systemPrompt.ts` |

No new dependencies. No new routes. No change to `check_design`.

Two findings from reading the code change how Requirements 4 and 5 are built:

- **House and garage are one mesh with one colour.** `buildStructure` in `sceneBuilder.ts` gives a house a single `colour`, and `ThreeRenderer.tsx` extrudes the footprint with one material. Wall and roof are the same colour today, so a Day roof cannot be darker than the wall by changing a token alone. The design adds a roof colour to the house and garage objects (see Roof colour).
- **Night walls are dark because of the lighting, not only the token.** The Night wall token `--color-scene-structure-house` is `#8a7480`, which already has more than 3:1 against `--color-scene-background` `#0e121a`. On screen the wall is lit by an ambient light of `#5a6a8c` at intensity 0.6 and a hemisphere light at 0.25, which multiplies it down to about `#29293c`. A test on the token alone would pass today and prove nothing. The design measures contrast on the lit colour as well (see Night brightness).

## Architecture

```mermaid
flowchart TB
    subgraph Root["Root_Server (src/)"]
        AL["applyLayout.ts<br/>+ under-planted notes"]
        PF["plantFit.ts<br/>recommendedCount (unchanged)"]
        SRV["server.ts<br/>apply_layout handler adds notes"]
        OS["outputSchemas.ts<br/>applyLayoutOutput + optional notes"]
        AL --> PF
        SRV --> AL
        SRV --> OS
    end
    subgraph Backend["Backend (backend/)"]
        SP["systemPrompt.ts<br/>+ rules 81 and 82"]
    end
    subgraph Frontend["Frontend (frontend/)"]
        TH["theme.css<br/>Night tokens, roof tokens"]
        SB["sceneBuilder.ts<br/>roofColour, labels"]
        LO["labelOcclusion.ts (new, pure)"]
        TR["ThreeRenderer.tsx<br/>roof material, label hiding"]
        SC["sceneColours.ts<br/>+ roof keys"]
        TH --> SC --> SB --> TR
        LO --> TR
    end
```

The Backend does not change how it calls tools. The `notes` list reaches the model as part of the `apply_layout` tool result text, which the backend already forwards.

## Components and Interfaces

### 1. Rule 81 (Requirements 1, 2)

Append after the last rule in the array that `buildSystemPrompt` joins (rule 80 after cosmetic-polish):

```
'81. When the user names a plant that has fits: false for the bed it would go in, don't place it yet. Say in one or two lines why it won\'t thrive there, in sun hours, offer up to two plants with fits: true that keep what the user wanted (for example scent or colour), and place the named plant only if the user confirms. Set userRequested: true only after the user confirms.',
```

The text is the approved text, character for character. It uses `fits: false`, `fits: true` and no tool names beyond what earlier rules use (rule 75 already writes `fits: true`).

How the Designer knows `fits`: `suggest_plants` returns `fits` on every suggestion, but only for plants that pass the size filter and are not `none` for sun. A plant the user names that scorches or sulks in a bed is not "returned" by a bed call, because `scoreAll` drops plants whose `sunFit` is `none`. This is a gap in the rule, not in the code: the Designer must work out that a named plant will not thrive from its sun class and the bed's sun hours (from `get_sun_map` or `suggest_plants`), or get `fits: false` from `suggest_plants` when the sun fit is `marginal`. The user wants a prompt-only change (Requirement 2), so the design leaves this as it is and records it as a known limit in Risks. The eval case F1 checks the real behaviour.

`apply_layout` stays as it is. A confirmed plant goes through with `userRequested: true` (rule 62), and `check_design` still warns. No code change. Task 2 adds a test that pins this, and also checks that an unconfirmed unfit plant is rejected with `suggestedPlantIds` of plants that fit. That rejection is the backstop when rule 81 does not trigger: the plant is not placed, and the Designer gets plants to offer.

### 2. Under-planted notes (Requirement 6)

**`src/applyLayout.ts`.** The result type gains an optional field:

```ts
export type ApplyLayoutResult =
  | { ok: true; design: Design; notes?: string[] }
  | { ok: false; kind: string; message: string; failures?: FailureEntry[] };
```

Inside the bed loop, when `arrangeBed` succeeds, record `{ bedName, polygon, counts }` where `counts` is the requested count per `plantId` summed over the bed's `plants` entries (the same `requested` map the loop already builds). The loop does not call `recommendedCount`.

After the sun guard, on the success path only, build the notes:

```ts
export const UNDER_PLANTED_SHARE = 0.6;
const FULLNESS_EPSILON = 1e-9;

/** Bed fullness: the sum over the bed's plant types of count / recommendedCount for that plant in that bed. */
function underPlantedNotes(beds: PlantedBed[], catalogue: PlantCatalogue, southVector: Point): string[] {
  const notes: string[] = [];
  for (const bed of beds) {
    let fullness = 0;
    for (const [plantId, count] of Object.entries(bed.counts)) {
      const plant = catalogue.getPlant(plantId)!;
      fullness += count / recommendedCount(bed.polygon, plant.matureSpread, southVector);
    }
    if (fullness < UNDER_PLANTED_SHARE - FULLNESS_EPSILON) {
      notes.push(`"${bed.name}" is about ${Math.round(fullness * 100)}% planted; top it up to fill the bed.`);
    }
  }
  return notes;
}
```

- One note per bed, when its fullness is strictly below 0.6. The small epsilon keeps a bed at exactly 60% (for example 3 of 5) from getting a note through floating-point error. The percentage is the fullness rounded to a whole number.
- A bed with a single plant type reduces to `count / recommended < 0.6`. A mixed bed counts each type for its share of the bed, so a bed with two plant types, each at half its recommended count, has fullness 0.5 + 0.5 = 1.0 and gets no note.
- `recommendedCount` is the function `suggest_plants` uses (`src/plantFit.ts`), with the same `southVector` that `applyLayout` already computes for `arrangeBed`. Both tools therefore use one calculation (Requirement 6.3).
- It runs only on the success path. A rejected layout stays as cheap as it is now (the memory note on `suggestedPlantIds` says a rejection takes 0.1 to 2 s because it avoids `recommendedCount`).
- The success return is `notes.length > 0 ? { ok: true, design: work, notes } : { ok: true, design: work }`. When there are no notes the key is absent, so the object has the same shape as before.
- Order is bed order in the layout. This is stable.

**`src/server.ts`.** The `apply_layout` handler keeps the notes in a closure variable, the way `add_bed` keeps `placed`:

```ts
let notes: string[] = [];
const { result, saved } = await mutate(
  v.value.designId,
  (design) => {
    const r = applyLayout(design, layout as LayoutInput, catalogue, newDesignId, year);
    if (r.ok) notes = r.notes ?? [];
    return r;
  },
  (savedDesign) => ({
    check: checkDesign(savedDesign, catalogue, year),
    ...(notes.length > 0 ? { notes } : {}),
  }),
);
```

`mutate` merges `extra` into the result after the saved design, so the notes are in the tool result but never in the stored design file. With no notes the merged object is the same as today, and `JSON.stringify` gives the same bytes (Requirement 6.6).

I do not change the tool description. The model reads `notes` in the result, and rule 82 names it. This avoids breaking any test that pins the description text.

**`src/outputSchemas.ts`.** One field is added:

```ts
export const applyLayoutOutput = { ...DesignSchema.shape, check: CheckResultSchema, notes: z.array(z.string()).optional() };
```

This is the structuredContent bug the memory describes: the MCP client validates `structuredContent` against `outputSchema` once `listTools` has run, so a `notes` field that the schema does not allow makes the live call fail with `McpError -32602`. Optional means a result without `notes` is still valid.

Error results: `errorResult` already sets no `structuredContent`, and the sun-mismatch and layout failures go through it. Nothing changes there. Task 7 adds a test that proves it.

**Rule 82.** Appended after rule 81:

```
'82. If apply_layout notes a bed as under-planted, top it up to the recommended count unless the user asked for fewer.',
```

### 3. Hiding 3D labels behind buildings (Requirement 3)

**Choice: a throttled occlusion test, not depth testing.** The labels are DOM elements in an overlay `div` (`rebuildLabels`, `updateLabelPositions` in `ThreeRenderer.tsx`), not objects in the WebGL scene. Depth testing needs the labels to be sprites or a CSS2D layer inside the three.js scene, which changes how every label is drawn and coloured, and puts the 4.5:1 contrast at risk. The occlusion test keeps the DOM labels and their colours (`--color-scene-label-text` on `--color-scene-label-bg`, already checked at 4.5:1 in `sceneTheme.test.ts`).

**Why it does not hurt frame rate.** Today `updateLabelPositions` runs on every `render()`, and `render()` runs on every camera change and, when the scene has effects, on every animation frame. The occlusion result depends only on the camera position and the scene. So:

1. The test runs only when the camera position changes (more than 0.001 m on any axis) or the scene is rebuilt.
2. It runs at most once every 100 ms. If the camera moves again inside that window, the old result stays in use and one trailing re-check is scheduled for the end of the window, so the labels settle correctly when the user stops orbiting.
3. Animation frames with an unmoved camera (effects bobbing) never recompute.
4. A bounding-box check rejects most label and building pairs before the exact test.

With about 30 labels and 2 to 4 buildings, one pass is under 200 segment tests, run at most 10 times a second while orbiting and not at all otherwise.

**New file `frontend/src/scene/labelOcclusion.ts`** (pure, no React, no three.js):

```ts
export interface Vec3 { x: number; y: number; z: number }
export interface Occluder { id: string; footprint: { x: number; z: number }[]; height: number }

/** House and garage objects of a SceneSpec that have a footprint and a height above 0. */
export function buildOccluders(objects: readonly SceneObject[]): Occluder[];

/** True when the straight line from the camera to the anchor passes through an occluder. */
export function isAnchorHidden(camera: Vec3, anchor: Vec3, occluders: readonly Occluder[]): boolean;

/** Remembers the last result for one scene. */
export class LabelOcclusionCache {
  constructor(labels: readonly { id: string; anchor: Vec3 }[], occluders: readonly Occluder[], minIntervalMs?: number); // 100
  update(camera: Vec3, nowMs: number): { hiddenIds: ReadonlySet<string>; recomputed: boolean; stale: boolean };
}
```

`isAnchorHidden`: for each occluder, take the segment from the camera to the anchor, shortened by 0.05 m at the anchor end so a label that rests on a wall face is not hidden by that wall. Clip it to the height range 0 to `height`. If anything is left, the segment is hidden when the clipped part crosses an edge of the footprint polygon or starts or ends inside it. An anchor inside the building (for example a label placed over the wall) counts as hidden. A segment that stays above the roof (a high camera, or an anchor above the roof seen from above) is not hidden.

`LabelOcclusionCache.update`:
- Same camera as the last computed one: return the stored set, `recomputed: false`, `stale: false`.
- Camera moved and at least `minIntervalMs` since the last computation: compute, store, `recomputed: true`.
- Camera moved but too soon: return the stored set with `stale: true`. The caller schedules one `setTimeout` for the remaining time and calls `update` again.

The cache is created in the rebuild effect (`scene` or `palette` changed), so a new scene always starts with a fresh result (Requirement 3.3).

**Building set.** The Glossary defines a Building as a house or a garage. `buildOccluders` takes `kind === 'structure'` objects whose `structureType` is `house` or `garage`. `structureType` is the type with underscores turned into spaces, so both names are unaffected. A shed, gazebo or fence does not hide labels.

**Wiring in `ThreeRenderer.tsx`.** `LabelNode` gains `id`. `Runtime` gains `occlusion: LabelOcclusionCache | null` and `occlusionTimer`. `updateLabelPositions` asks the cache once per call, then `show = ... && !hiddenIds.has(node.id)`. The projection and footprint-width code is unchanged. The timer is cleared in the teardown and the rebuild.

**`sceneBuilder.ts`** needs no change for labels: `SceneLabel` already has `id` and `anchor`, and the `Side (south)` label is an `area` label with its anchor at 0.4 m above the ground at the top edge of the area.

### 4. Night brightness (Requirement 4)

**Tokens (Night block of `theme.css`), 3D-only `color-scene-*` tokens only.** The 2D plan keeps its fills.

- `--color-scene-structure-house`, `-garage`: lighter, cool-tinted greys (starting values `#a8909c` and `#9a8590`).
- New `--color-scene-roof-house`, `--color-scene-roof-garage` (see Roof colour): a slate tone, a little darker than the wall, with a lit contrast of at least 3:1.
- `--color-scene-ground`: a modest lift from `#1f3a26` (starting value `#27472f`), still a dark haunted green.
- `--color-scene-ambient-intensity` from 0.6 to about 0.85 and `--color-scene-hemisphere-intensity` from 0.25 to about 0.5.
- `--color-scene-ambient` may be lightened a little (`#5a6a8c` to about `#7585a8`), still cool.

The numbers are starting points. The tests decide the final values, within these limits that existing tests already enforce:
- Night ambient and hemisphere intensity stay below the Day values (1 and 0.9), because `sceneTheme.test.ts` requires Day to be brighter.
- Night structure colours stay darker than their Day colours (same test).
- Every Night object colour keeps at least 2:1 against `--color-scene-ground` (same test). Lifting the ground narrows this for the mulch and gravel tokens. If the test fails, lift those two tokens a little too.
- Night label text and background keep 4.5:1.

**Measuring the lit wall colour.** Add `frontend/src/scene/litColour.testUtil.ts`, next to `themeTokens.testUtil.ts`:

```ts
/** Rough colour of a surface lit by the ambient and hemisphere lights only (no sun). Per channel:
 *  albedo * min(1, ambient * ambientIntensity + hemisphereSky * hemisphereIntensity). In sRGB space. */
export function ambientLitColour(
  albedo: string,
  ambient: { colour: string; intensity: number },
  hemisphere: { skyColour: string; intensity: number },
): string
```

This is a heuristic, not three.js's exact result. It reproduces the complaint (the current wall comes out near `#29293c`, a contrast of about 1.3:1 against the background) and so fails before the change and passes after. The design states plainly that the final look needs a check in the browser, the same note `theme.css` already carries for `--header-allowance`.

Tests (Requirement 7.9):
- Token: `contrastRatio(night wall token, night background) >= 3`.
- Lit: `contrastRatio(ambientLitColour(wall token, ...), background) >= 3` for house and garage, and for their new roof tokens.
- Every Day token that exists today has the same value. The baseline is a literal copy of the Day block, kept in `frontend/src/scene/themeBaseline.testUtil.ts`, written in task 5 before any token changes.

### 5. Day roof contrast (Requirement 5)

**Roof colour.** `SceneObject` (in `sceneTypes.ts`) gains `roofColour?: string`. `buildStructure` sets it for `house` and `garage` from new tokens `color-scene-roof-house` and `color-scene-roof-garage`, using `colourFor(colours, key)` and leaving it unset when the token is empty (the old single-colour look is the fallback). `SCENE_COLOUR_KEYS` in `sceneColours.ts` gains the two keys.

**Renderer.** `ExtrudeGeometry` puts the top and bottom caps in group 0 and the sides in group 1. For a `polygon_extrusion` object with a `roofColour`, `buildObjectGroup` creates the mesh with `[roofMaterial, wallMaterial]`. The bottom cap sits on the ground and is never seen. `disposeObject3D` already disposes material arrays. Only `Part` gets a new optional field and `materialFor` a second call; no other shape changes.

**Tokens.**
- Task 5 adds the roof tokens in Night and in Day. The Day values equal the current Day wall values, so Day looks the same until task 6.
- Task 6 changes the two Day roof tokens: a soft terracotta for the house (starting value `#a0654d`) and a warm grey for the garage (starting value `#8f8782`). These are darker than the Day walls (`#e6ddd0`, `#ddd3c4`).

Tests (Requirement 7.10): roof against wall contrast is at least 1.5:1 in Day for both buildings, and the roof luminance is lower than the wall luminance. Every Night token other than the tokens task 5 changed or added keeps its value, checked against the Night baseline literal. Task 5 records the list of changed Night keys, and the test asserts that each key in the list starts with `color-scene-`.

**Builder test.** A house and a garage object have `roofColour` equal to the roof token. A shed or a patio has none.

## Data Models

- `ApplyLayoutResult` ok variant: `notes?: string[]` (internal).
- `apply_layout` tool result: `notes?: string[]`, present only when non-empty.
- `SceneObject.roofColour?: string`.
- `Occluder`, `LabelOcclusionCache` (frontend only).
- No change to the stored `Design` and no change to any wire type in `frontend/src/api/types.ts`.

## Error Handling

- Notes: a plant missing from the catalogue cannot reach the notes step, because the bed loop already fails with `plant_not_found`. If `recommendedCount` returns a value below 1 it is already clamped to at least 1.
- Occlusion: a label with a non-finite anchor, or an occluder with fewer than 3 footprint points, is skipped, and the label stays visible. A failure to hide a label is never worse than today.
- Roof: an empty roof token falls back to the single wall colour.

## Testing Strategy

Example tests are required. Property tests are optional (tasks marked `*`).

Backend and root:
- `backend/test/systemPrompt.finalTouches.test.ts` (new): rule 81 word for word, rule 82 word for word, exactly 82 rules, rules 1 to 80 unchanged for three designs (no house, house, pets). "Unchanged" uses a new snapshot of the rules array, written in task 1 before the prompt changes. The existing tests also keep pinning rules 1 to 80 (the golden for 1 to 35, literals for 36 to 57, and the later spec tests).
- Rule-count tests: three known files and any other found go to 81 in task 1, then 82 in task 7. The final-checkpoint task searches for any test still asserting 80 or 81.
- Root: `src/applyLayout.*.test.ts` for the notes cases and for the confirmed-plant case; `src/server.*.test.ts` style in-process MCP test with `await client.listTools()` for the schema case and the error case. These import only from the root `src/`.
- `backend/evals.md`: case F1.

Frontend:
- `labelOcclusion.test.ts`: Hero view hides the label behind the house, shows a label in front, shows a label seen from above the roof, hides an anchor inside the building, does not hide an anchor resting on the wall face; cache returns `recomputed: false` for an unmoved camera, `stale: true` inside the interval, recomputes after it.
- `sceneBuilder` test: roof colours.
- `sceneTheme`-style tests for Night and Day contrast and baselines.
- The renderer change (multi-material mesh, label hiding wiring) is covered by typecheck, build and the existing renderer tests. There is no way to run WebGL here, so the final look needs a manual check in the browser (Hero view, Night and Day).

## Risks and open items

1. **Prompt-only rule 81 and `fits`.** `suggest_plants` drops plants whose sun fit is `none`, so a named plant that scorches may never appear with `fits: false`. The rule still works when the Designer reasons from the bed's sun hours, but the live run (F1) is the real test. If F1 fails, the next step is a code change (for example a `fits` lookup for a named plant), which Requirement 2 rules out for this spec.
2. **Night lit-colour estimate** is a heuristic. The browser check decides whether the buildings look right.
3. **Raising Night ambient light** brightens plants and beds as well as walls. The existing 2:1 object-versus-ground test and the manual check guard this.
4. **Existing tests that pin exact lists** (for example `SCENE_COLOUR_KEYS`, or the tool description) would break if a task changed those lists. The design avoids the description. If a test pins the key list, the task stops and reports it, because only rule-count edits are spec-mandated.
5. **Backend consumers of the `apply_layout` result.** The design assumes the backend forwards the result text unchanged. Task 7 reads the backend agent code to confirm.
6. **Root rebuild and backend restart.** The backend runs the root server from `dist/`. After task 7 the root needs `npm run build` and the backend needs a restart before the live model sees `notes`.
