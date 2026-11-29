# Plan Visuals Polish Bugfix Design

## Overview

The visual check of `plan-visuals` found nine defects (the eight original ones, plus the repeated warning rows, 1.9). The empty band between the header and the panels (1.6a) is part of the layout defect. They fall into five groups:

1. **Plant symbols** (1.1 to 1.3). `symbolFor` draws a flat body, an optional core and optional dots. It picks the symbol from the plant's `category`, so lavender and lilly pilly look alike, and there is no strappy symbol. The catalogue and `check_design` carry no `form`, so the frontend cannot choose by plant.
2. **Tidy bed** (1.4). `arrangeBed` places each plant at the first free grid spot, scanning from the left edge of the row and from the south edge of the bed. Rows hug the left, plants touch their neighbours, and rows are packed rather than spread.
3. **Bed labels** (1.5). `PlanView` draws each bed label at the bounding-box centre, over the plants.
4. **Layout and controls** (1.6 to 1.8). The collapsed chat does not give the plan more height, the page grid leaves an empty band between the header and the plan and chat panels in both chat states (1.6a), the plants row stretches a collapsed Warnings or Shopping panel to its neighbour's height, the grid is on by default with heavy lines, and the plan has no "Fit beds" control.
5. **Repeated warnings** (1.9). `WarningsPanel` maps every entry of `result.warnings` to its own row, so identical warnings repeat.

The fix is split across the root MCP server (`src/`), the backend (no change, pass-through) and the frontend. Each change is small and local:

- Add a required `form` field to `Plant`, `validatePlant`, `catalogue.json`, `checkDesign` and its output schema.
- Rewrite `frontend/src/plants/symbolFor.ts` to draw six forms in six layers, chosen by `form` with a category fallback. The sunlit patch is a fixed offset toward the top-left of the page, in the same screen-oriented frame the symbols already use. No compass maths is involved.
- Keep the Tidy bed row search to decide which plants share a row, then place each row analytically so it is centred, evenly gapped and evenly spaced. Verify the result with the existing invariants and fall back to the current positions if verification fails.
- Move the bed label to the top-left inside corner with a pure anchor function.
- Add a collapsed-chat layout class rule, a collapsed-panel `align-self`, a grid default of off with a lighter token, and a "Fit beds" button that reuses `zoomToBox`.
- Remove the empty band between the header and the plan and chat panels in both chat states by setting `align-content: start` on the wide `.app-layout` grid, so the free space of the `min-height: 100vh` container is no longer shared among the `auto` rows.
- Group identical warnings for display only, with a pure function `groupWarnings` in its own `.ts` file. `check_design` data is not changed.

## Glossary

- **Bug_Condition (C)**: Any of the situations in the `isBugCondition` pseudocode below. In short: a plant symbol is drawn or chosen, `form` is read, Tidy bed runs on a bed whose plants fit, a bed label is drawn, the chat or a plants panel is collapsed, the plan is shown or first loads, or the Warnings panel is shown.
- **Property (P)**: The behaviour in requirements 2.1 to 2.9.
- **Preservation**: Behaviour in requirements 3.1 to 3.12 that must not change.
- **Form**: One of `canopy`, `flowering`, `herb`, `strappy`, `groundcover`, `fern`. The plant's growth form, which picks the symbol.
- **`symbolFor`**: In `frontend/src/plants/symbolFor.ts`. Pure generator of the symbol paths for one plant, in a local frame in metres with the origin at the plant centre.
- **Local frame**: The symbol frame. x increases to the right of the page and y increases down the page, because `PlanView` draws symbols with `translate(cx cy) scale(scale)` and no flip. "Top-left" in this frame is negative x and negative y. This is a drawing convention, not a compass direction.
- **Sunlit patch**: The lighter patch inside the canopy, offset toward the top-left of the page by a fixed fraction of the plant radius.
- **`arrangeBed`**: In `src/arrangeBed.ts`. Pure function that returns the Tidy bed layout for one bed.
- **Row**: A line of plants perpendicular to the south vector. Row 0 is the southernmost.
- **South vector**: The unit vector in page coordinates that points to the compass south, computed by the caller from `northAngle`. `arrangeBed` receives it as an argument. This is the only place compass maths lives, and it is unchanged.
- **`zoomToBox`**: In `frontend/src/plan/zoomMaths.ts`. Returns the viewport that fits a screen box in the panel with a margin.
- **Fit beds**: The new control that zooms to the union of all bed and structure polygons.
- **Empty band**: About 100 px of blank page space between the bottom of the header and the top border of the first panel row (the plan and chat panels). Both panels start below it. In the screenshot the lot is already at the top of the plan panel, so the band is outside the plan panel.
- **Free space**: In the wide layout, the height of `.app-layout` (at least `100vh`) minus its padding, the three row heights that are fixed or content-sized and the row gaps. With `align-content: normal` a grid distributes it among the `auto` tracks.
- **Warning group**: All warnings in `check_design` that share the same `plantId`, `bedId` and `kind`. The Warnings panel shows a group as one row.
- **`groupWarnings`**: The new pure function in `frontend/src/plants/groupWarnings.ts` that turns `Warning[]` into `WarningGroup[]`.

## Bug Details

### Bug Condition

The bug manifests in six code areas.

- `symbolFor(category, spread, seed)` chooses a symbol with `styleFor(category)`. It returns `{ body, centre, detail }`. There is no shadow, sunlit patch or branch layer, and no strappy style. `PlanView` draws the shadow only for the `canopy` and `flowering_canopy` styles.
- `checkDesign` writes `{ commonName, botanicalName, category }` into `plants`. `Plant` has no `form`.
- `arrangeBed` continues a row at `last.u + last.r + r + SPACING_MARGIN`, scanning from `uStart`. It opens a new row at the first `v` below the current row where the plant fits, scanning `u` from `uMin`. Both searches take the first free spot.
- `bedLabelPosition` in `frontend/src/plan/PlanView.tsx` returns the bounding-box centre. The `.plan-view__bed-name` rule centres the text on it.
- `App.css` sets the top row to `var(--top-row-height)` in every chat state. `.app-layout__plants` is a flex row with the default `align-items: stretch`, and `PanelHeader` collapse only hides the body. `PlanView` starts with `useState(true)` for the grid and has no "Fit beds" button.
- The empty band comes from the App page grid, not from the plan. In `frontend/src/App.css`, the `.app-layout` rule has `min-height: 100vh`, and its `@media (min-width: 800px)` rule has `display: grid` and `grid-template-rows: auto var(--top-row-height) auto`. No `align-content` is set, so it is `normal`, which behaves as `stretch` for a grid. When the content is shorter than the window, the free space is added equally to the two `auto` tracks: row 1 (the header, `.app-layout__header`, whose grid item stretches to fill its track) and row 3 (the plants row). The header bar keeps its natural height and the stretched cell below it is the band. The plan and chat panels in row 2 are pushed down by it. `Header.css`, `theme.css` and the `.app-layout__plan`/`.app-layout__chat` rules add no margin, padding or spacer. The `.app-layout__sr-only` div is `position: absolute`, so it takes no grid row. The stacked layout under 800 px is a flex column with no `min-height` distribution, so it has no band.
- `WarningsPanel` maps `result.warnings` one to one to `<li>` rows. Nothing merges warnings with the same plant, bed and kind.

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X of type PlanInteraction
  OUTPUT: boolean

  RETURN X.drawsPlantSymbol                          // 1.1, 1.2
      OR X.choosesSymbol                             // 1.2
      OR X.readsCatalogueOrCheckDesignPlants         // 1.3
      OR (X.isTidyBed AND X.plantsFit)               // 1.4
      OR X.drawsBedLabel                             // 1.5
      OR X.chatCollapsed                             // 1.6
      OR X.panelCollapsed                            // 1.7 (Warnings or Shopping)
      OR X.planFirstLoad                             // 1.8
      OR X.planPanelShown                            // 1.6a (chat collapsed or expanded)
      OR X.warningsPanelShown                        // 1.9
END FUNCTION
```

**Expected behaviour (pseudocode for the Property):**
```
FUNCTION expectedBehavior(result)
  INPUT: result of type PlanOutcome
  OUTPUT: boolean

  RETURN layeredSymbolDrawn(result)                   // shadow, outline, canopy, sunlit top-left, branches, dots
     AND symbolChosenByFormWithCategoryFallback(result)
     AND strappySymbolIsAFanOfLeaves(result)
     AND formPresentInCatalogueAndCheckDesign(result)
     AND rowsCentred(result) AND gapsEqualWithinRow(result)
     AND rowsEvenlySpaced(result) AND rowCentrelinesAligned(result)
     AND labelAtTopLeftInside(result)
     AND planHeightIsWindowMinusHeaderWhenChatCollapsed(result)
     AND noEmptyBandInBothChatStates(result)          // plan starts directly below the header
     AND collapsedPanelIsHeaderOnly(result)
     AND gridOffByDefault(result) AND gridLinesLighterWhenOn(result)
     AND fitBedsControlPresent(result)
     AND identicalWarningsGroupedWithCount(result)    // one row per (plantId, bedId, kind), "× N" when N > 1
END FUNCTION
```

### Examples

- Lavender and lilly pilly are both category `shrub`. Today both get the scalloped canopy. After the fix lilly pilly is a canopy shrub and lavender is a flowering shrub (`form` `flowering`), so they differ.
- Lemongrass is category `herb`, so today it is drawn as a leaf cluster. After the fix its `form` is `strappy` and it is drawn as a fan of leaves from the plant centre.
- A plant with no `form` (an older backend build or a cached response) and category `shade` is drawn as a fern, as it is today.
- A 3 m by 1 m bed holds three plants of spread 0.6 m. Today Tidy bed puts them at the left end of one row with 2 mm gaps. After the fix the three sit in one row on the centreline with the same gap to the left wall, between plants and to the right wall.
- A 4 m by 3 m bed holds two rows. Today the second row sits against the first. After the fix the gap from the south wall to row 0, between rows 0 and 1, and from row 1 to the north wall are equal.
- Bed "Herb Bed" today has its label over the middle of the bed. After the fix it sits at the top-left inside corner of the bed on the page.
- Chat collapsed at 1080 px window height: the plan panel is 648 px high today (`max(60vh, 480px)`) and the plants row starts below it. After the fix the plan panel is the window height minus the header.
- Shopping panel collapsed while Warnings is open and tall: Shopping stays as tall as Warnings today. After the fix it is the height of its header row.
- First load: the grid is drawn at `--grid-opacity: 0.35`. After the fix there is no grid until the user presses Grid, and then the lines are lighter.
- Design with no beds and no structures: "Fit beds" does what "Fit" does.
- Band, expanded chat: window height 1080 px, header about 60 px, padding 12 px at top and bottom, two row gaps of 12 px, top row `max(60vh, 480px)` = 648 px, plants row about 150 px. The free space is about 1080 - 24 - 60 - 648 - 150 - 24 = 174 px. It is split between the header and plants rows, so the header cell is about 87 px taller than the bar. The plan and chat panels start about 87 px below the header bar. After the fix they start one grid gap (12 px) below it.
- Band, collapsed chat: the top row is taller (about the window height minus the header allowance), so the free space is smaller than in the expanded state and the plants row is a header only. The band is still the share of the free space given to the header row, and it must also be 12 px after the fix. The exact figures are measured in the browser check.
- Stacked layout (under 800 px): flex column, no free-space distribution, no band before or after the fix.
- Three warnings, all `scorch` for lavender in "Herb Bed": today three identical rows. After the fix one row with "× 3". One `scorch` and one `sulk` for lavender in "Herb Bed": two rows, neither with a count.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Tidy bed groups plants with the same `plantId`, puts the tallest plants to the south, keeps plants from overlapping, keeps every plant inside the bed (3.1).
- Tidy bed is idempotent: the output depends only on the bed polygon, the plants' ids, spreads and heights, and the south vector (3.2).
- When the plants cannot fit, Tidy bed returns `does_not_fit` and the Design is unchanged (3.3).
- A plant with no `form` is drawn by category as before (3.4).
- `check_design` keeps all existing fields, including `category` in each `plants` entry (3.5).
- The expanded chat layout is unchanged (3.6).
- An expanded Warnings or Shopping panel shows its full contents. The collapse toggle, reopen announcement and stored panel state are unchanged (3.7).
- Pan, zoom, bed, structure and plant selection, the grid toggle, the Y-flip and the `northAngle` convention are unchanged (3.8).
- All colours, fonts and spacing stay CSS variables defined in `theme.css` only (3.9).
- A warning with no twin (same plant, bed and kind) is shown as its own row with no "× N" (3.10).
- `check_design` returns its warnings unchanged. Grouping happens only when the Warnings panel displays them (3.11).
- The Warnings panel lists rows and groups in the order of first occurrence in the `check_design` warnings (3.12).
- The `count` badge in the Warnings `PanelHeader`, the Skull_Mark and effect marks on the plan, `newWarnings` and the reopen rule keep using the raw `result.warnings`.

**Scope:**
Everything that is not one of the triggers is unaffected. This includes:
- Plan drawing of lot, structures, enclosures, textures, rulers, scale bar, compass, winter shadows and effects (wilt, ghost, eyes, skull, bang marks).
- The MCP tools other than `check_design` and the catalogue readers: `place_plant`, `suggest_plants`, `add_bed`, `remove_item` and the rest.
- The `/api` routes, which pass the MCP result through.

## Hypothesized Root Cause

1. **Symbol model is too small** (1.1, 1.2). `PlantSymbol` has three fields and five styles keyed by category. There is no place to put a shadow path, sunlit patch, branch lines or highlight dots, and no strappy style. The shadow is only drawn for two styles, in `PlanView`.
2. **No `form` data** (1.3). `Plant` in `src/plants/types.ts` has `category` only. `checkDesign` copies only `commonName`, `botanicalName` and `category`. `outputSchemas.ts` and the frontend `CheckResult.plants` type match this.
3. **First-fit placement** (1.4). `arrangeBed` is a greedy first-fit search. Its first-fit choice is right for deciding how many rows are needed and who goes in each row, but it also fixes the final coordinates. Starting `u` at `uMin` and `v` at the first fit leaves rows left-aligned and plants touching.
4. **Label anchored at the centre** (1.5). `bedLabelPosition` was written for a label that is the only content of an empty bed. Since plants arrived, the label sits on top of them.
5. **Fixed row height and stretch alignment** (1.6, 1.7). `grid-template-rows: auto var(--top-row-height) auto` is the same in both chat states, and `.app-layout--chat-collapsed` only changes columns. The empty band above both panels (1.6a) is in the App page grid. The screenshot shows both the plan and chat panels start about 100 px below the header, and the lot is already at the top of the plan panel, so the plan transform is not the cause. The cause is `.app-layout` in `App.css`: `min-height: 100vh` plus, in the 800 px block, `display: grid; grid-template-rows: auto var(--top-row-height) auto` with no `align-content`. The default `normal` stretches `auto` tracks, so the free space goes to the header row and the plants row. The same stretch makes the collapsed Warnings or Shopping row taller than its content. A browser check (exploratory test 10) confirms the measured gap. The collapsed plants panel is stretched by `.app-layout__plants { align-items: stretch }`.
6. **Defaults** (1.8). `PlanView` initialises `gridOn` to `true`, `--grid-opacity` is `0.35`, and `useViewport` only exposes `fit`, which resets to `DEFAULT_VIEWPORT`. `zoomToBed` already computes a box and calls `zoomToBox`, so the machinery for "Fit beds" exists.
7. **No grouping step** (1.9). `WarningsPanel` renders `result.warnings.map(...)` directly, and the `<li>` key includes the array index, so repeated warnings are never compared.

## Correctness Properties

Property 1: Bug Condition - Plan visuals and Tidy bed polish

_For any_ input where the bug condition holds (isBugCondition returns true), the fixed code SHALL draw each plant in six layers (drop shadow, dark scalloped outline, mid canopy, sunlit patch offset to the top-left of the page by a fixed amount whatever the plant position or `northAngle`, thin branch lines from the centre, small highlight dots) with greens from `theme.css`; SHALL choose the symbol from `form` with a category fallback and draw a distinct strappy fan of leaves; SHALL return `form` from catalogue reads and in each `check_design` `plants` entry, with the validator accepting only the six form values; SHALL, when the plants fit, centre each Tidy bed row with equal gaps within the row, evenly spaced rows and aligned row centrelines; SHALL place bed labels at the bed's top-left inside corner; SHALL make the plan panel about the window height minus the header when the chat is collapsed; SHALL start the plan and chat panels directly below the header in both chat states, with no empty band between them (requirement 2.6a, which the format validator cannot list); SHALL shrink a collapsed Warnings or Shopping panel to its header; SHALL show the grid off by default with lighter lines when on; SHALL provide a "Fit beds" control that falls back to Fit when there are no beds and no structures; and SHALL show warnings with the same plant, bed and kind as one row, with "× N" appended only when N is greater than 1, in the order of first occurrence.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9**


Property 2: Preservation - Unchanged plan and Tidy bed behavior

_For any_ input where the bug condition does NOT hold (isBugCondition returns false), the fixed code SHALL produce the same result as the original code. For Tidy bed on inputs where the plants fit, the fixed `arrangeBed` SHALL also keep same-`plantId` grouping, tallest plants to the south, no overlaps, every plant inside the bed and idempotence, and SHALL return `does_not_fit` with the Design unchanged when the plants cannot fit. A plant without `form` SHALL be drawn by category, `check_design` SHALL keep its existing fields, the expanded chat layout and expanded panels SHALL be unchanged, pan, zoom, selection, grid toggle, the Y-flip and the `northAngle` convention SHALL be unchanged, and all colours, fonts and spacing SHALL stay in `theme.css`.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12**

## Fix Implementation

### Changes Required

Assuming the root cause analysis is correct.

#### A. Form data (root MCP server)

**File**: `src/plants/types.ts`
- Add `export const FORMS = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'] as const;` and `export type Form`.
- Add `form: Form` to `Plant`.

**File**: `src/plants/validatePlant.ts`
- Import `FORMS`. After the `category` check add: `if (typeof p.form !== 'string' || !FORMS.includes(p.form as Form)) return fail('form', 'must be one of: ...')`. `form` is required, so a missing field is rejected too. `JsonPlantCatalogue` already turns a validator failure into an error naming the plant id and field.

**File**: `src/plants/catalogue.json`
- Add `"form"` to each of the 37 entries using the mapping in requirement 2.3. Change nothing else (2.3a). Do the edit with a one-off script that parses, adds the key and rewrites with the file's existing indentation. Check with a diff that only `form` lines were added.

**File**: `src/checkDesign.ts`
- `CheckResult.plants` value type gains `form: Form`. The loop that builds `plants[plant.id]` adds `form: plant.form`.

**File**: `src/outputSchemas.ts`
- `CheckResultSchema.plants` adds `form: z.enum(FORMS)`. The `exact<...>` drift guard keeps schema and type in step.

**Files**: `src/suggestPlants.ts`, `src/server.ts`
- No change. `suggest_plants` output is not in scope.

**Backend (`backend/src/**`)**: no change. It passes the MCP `check_design` result through, and nothing in it reads `category`.

#### B. Frontend types

**File**: `frontend/src/api/types.ts`
- Add `export type Form = 'canopy' | 'flowering' | 'herb' | 'strappy' | 'groundcover' | 'fern';`.
- `CheckResult.plants` entry gains `form?: Form`. It is optional so an older backend build or a cached response is still valid (3.4). Update the header comment to name `src/plants/types.ts` for `Form`.

#### C. Plant symbols

**File**: `frontend/src/plants/symbolFor.ts` (pure, no React or theme access)
- New types:
  - `export type SymbolForm = Form` (the same six values).
  - `export interface PlantSymbol { outline: string; canopy: string; sunlit: string; branches: string; highlights: string }`. Each is an SVG path string using only `M`, `L`, `Q`, `Z`, in the local frame, within `spread / 2` of the origin. `outline` also serves as the shadow shape. `EMPTY` is all empty strings.
- `formFor(form: string | undefined, category: string | undefined): SymbolForm`. Returns `form` when it is one of the six values. Otherwise maps the category: `shrub`, `fruit`, `native` to `canopy`; `flowering` to `flowering`; `herb`, `vegetable` to `herb`; `groundcover` to `groundcover`; `shade` to `fern`; anything else (including undefined and names like `toString`) to `canopy`. This replaces `styleFor` and keeps the `hasOwnProperty` guard.
- `symbolFor(form, spread, seed)` takes the resolved form. It keeps the seeded PRNG (`hashString`, `mulberry32`) and the invalid-spread rule (empty symbol for a non-finite or non-positive spread). Per form:
  - `canopy` and `flowering`: scalloped `outline` (existing `scallopedCanopy`); `canopy` path is the same scallop scaled by about 0.8; `sunlit` is a small scalloped patch centred at the fixed offset; `branches` are 3 to 5 thin lines from the origin; `highlights` are small dots. `flowering` adds more and larger dots, which CSS colours as flowers.
  - `herb`: clump of 3 to 5 rounded leaves (existing `radiating`) for `outline`; `canopy` is the inner part of each leaf.
  - `strappy`: a fan of 6 to 9 long narrow blades from the origin, spread over an arc of about 140 degrees opening toward the top of the page (negative y). Blades are leaf shapes with a narrow `width / length` ratio so it reads as a fan, not a clump.
  - `groundcover`: low irregular patch (existing `stipplePatch`) with many highlight dots.
  - `fern`: 5 to 8 radiating fronds (existing `radiating`) with pairs of short side lines in `branches`.
- **Sunlit offset.** One exported constant, `SUNLIT_OFFSET = [-0.22, -0.22]`, in units of the radius `R`. The sunlit patch centre is `[SUNLIT_OFFSET[0] * R, SUNLIT_OFFSET[1] * R]` for every plant. It does not take a position or `northAngle`. Negative x is the left of the page and negative y is the top of the page in the local frame. The patch radius is chosen so every point stays inside `R`.
- The 2% safety margin (`R = spread / 2 * 0.98`) and the decimal precision in `makeFormatter` stay, so the existing bound property holds for every layer.

**File**: `frontend/src/plan/PlanView.tsx`
- Replace `styleFor(info?.category ?? 'canopy')` and `symbolFor(info?.category ?? 'canopy', ...)` with `const form = formFor(info?.form, info?.category)` and `symbolFor(form, p.spread, p.id)`.
- Always draw the shadow group from `symbol.outline` (drop the `hasShadow` condition). Then draw, in order inside the scaled group: `plan-view__plant-symbol-outline`, `-canopy`, `-sunlit`, `-branches`, `-highlights`. Skip any layer whose path is empty.
- The symbol group class becomes `plan-view__plant-symbol plan-view__plant-symbol--${form}${fillClass}`.
- Nothing here reads `design.northAngle`.

**File**: `frontend/src/plan/PlanView.css`
- Replace `-body`, `-centre` and `-detail` rules with one rule per layer. The outline is dark with the scalloped stroke, the canopy uses the mid green, the sunlit patch the light green, branches are a thin stroke with `vector-effect: non-scaling-stroke`, and highlights are small fills.
- Per-form colours use the tokens in the next item. `.plan-view__plant-symbol--flowering .plan-view__plant-symbol-highlights` uses `--color-plant-flower`.
- Rewrite the warning, wilt and ghost selectors to target the outline and canopy layers (`.plan-view__plant--warning .plan-view__plant-symbol-outline` gets the red dashed stroke; `--brown` sets the outline and canopy fills to the wilt tokens; `--ghost` sets them to the ghost tokens), and set `opacity` on the sunlit, branches and highlights layers so the effects still read. Effects behave as before (3.8).

**File**: `frontend/src/styles/theme.css`
- Add, for each form `f` in the six forms, three tokens: `--color-plant-f-outline`, `--color-plant-f-canopy`, `--color-plant-f-sunlit`. Add shared `--color-plant-branch`, `--color-plant-highlight` and `--plant-branch-stroke-width`. Keep `--color-plant-shadow`, `--plant-shadow-opacity` and `--color-plant-flower`. Remove `--color-plant-fill`, `--color-plant-stroke`, `--color-plant-centre` and `--color-plant-detail` once nothing uses them.
- Initial values are chosen by eye from the reference drawing: outline darkest, canopy mid, sunlit lightest, all readable against `--surface-mulch`. They are theme values, so they can be tuned without code changes. Day theme leaves them alone, as it does today.

#### D. Tidy bed

**File**: `src/arrangeBed.ts`
- Keep the existing greedy search as phase 1, but make it record which row each plant joined. Output of phase 1: ordered `rows: PlantPlacement[][]` (row 0 southernmost) and the fallback `result` map it already builds. If phase 1 fails, return `does_not_fit` exactly as today (3.3).
- Phase 2, new pure helper `layoutRows(rows, polygon, s, rowDir)` in the same file or `src/arrangeRows.ts`:
  1. Let `d_k` be the largest spread in row `k` and `R` the number of rows. Let `D = vMax - vMin`. If `Σ d_k > D` return `null`.
  2. Gap between rows: `g = (D - Σ d_k) / (R + 1)`. Row centreline `v_k = vMax - g*(k+1) - Σ_{j<k} d_j - d_k/2`. Every plant in row `k` uses `v_k`, so centrelines align.
  3. Free interval of row `k`: intersect the polygon chords at `v_k - d_k/2`, `v_k` and `v_k + d_k/2` into `[a_k, b_k]` (scanline crossing of the polygon edges; for a convex bed the rectangle `[a_k, b_k]` by the band lies inside the bed). Return `null` if any chord is empty.
  4. With `n` plants of spreads `w_i`, let `h = (b_k - a_k - Σ w_i) / (n + 1)`. Return `null` if `h < SPACING_MARGIN`. Plant `i` is at `u_i = a_k + h*(i+1) + Σ_{j<i} w_j + w_i/2`. The gap is `h` between neighbours and to both ends, so the row is centred.
- Phase 3: convert to page coordinates with `toPage`, round with `round3`, then run the existing re-check (`circleOvershoot` and pairwise distance). If `layoutRows` returned `null` or the re-check fails, use the phase 1 positions, which already pass the same re-check. This keeps 3.1 and 3.3 and means the fix can only improve layouts, never break one. Non-convex beds may fall back to the packed layout.
- Row membership, order and the south vector are inputs, so the output is a function of polygon, ids, spreads, heights and south vector only (3.2).
- The tool description in `src/server.ts` for `arrange_bed` and the matching text in `backend/src/claude/systemPrompt.ts`: check whether they say "packed" or "left". Update only if they do.

#### E. Bed labels

**File**: `frontend/src/plan/bedLabel.ts` (new, pure)
- `bedLabelAnchor(polygon: Point[]): Point | null`, in metres. Takes the bounding box, then the polygon vertex nearest the box's top-left corner (minimum of `(x - minX) + (maxY - y)`; y up in plan coordinates, so the page top is `maxY`). Returns it. `PlanView` then maps it with `toScreen` and insets the text by a few pixels toward the inside.
- A degenerate polygon (fewer than 3 points) returns `null` and the label is skipped as today.

**File**: `frontend/src/plan/PlanView.tsx`
- `bedLabelPosition` calls `bedLabelAnchor`, converts with `toScreen`, and adds an inset of `BED_LABEL_INSET_PX` right and down (screen). The `LabelRequest.centre` for the overlap fitter becomes the centre of the label's box (anchor plus half the estimated width), so the overlap check still works.

**File**: `frontend/src/plan/PlanView.css`
- `.plan-view__bed-name`: `text-anchor: start; dominant-baseline: hanging;`.

#### F. Layout, panels, grid and Fit beds

**File**: `frontend/src/styles/theme.css`
- Add `--header-allowance` (the header height plus the layout padding and gap, measured in the browser) and `--collapsed-top-row-height: max(calc(100vh - var(--header-allowance)), var(--top-row-height))`. Add `--grid-opacity` lower than 0.35 (about 0.15) and, if needed, a thinner `--grid-stroke-width`.

**File**: `frontend/src/App.css`
- Inside `@media (min-width: 800px)`, add `align-content: start;` to the `.app-layout` rule (the one with `display: grid`). This is the fix for the empty band (see G). It applies to both chat states, so the collapsed rule below does not need its own copy.
- Inside the same block, add `grid-template-rows: auto var(--collapsed-top-row-height) auto;` to `.app-layout--chat-collapsed`. The expanded layout keeps `auto var(--top-row-height) auto` (3.6). `--collapsed-top-row-height` is sized from the window height minus `--header-allowance`, which assumes the rows above and below the top row are content-sized. That is only true once `align-content: start` stops the header row from growing, which is why both changes ship together. Stacked layout (under 800 px) is also untouched, since the chat is already below the plan there.
- Collapsed panel: add a class `--collapsed` to the root of `WarningsPanel` and `ShoppingListPanel` when `open` is false, and `.warnings-panel--collapsed, .shopping-panel--collapsed { align-self: flex-start; }` in `App.css`. Under 800 px the container is a column, so this has no effect there, which is correct. Expanded panels keep `stretch`.
- The empty band is fixed by the `align-content: start` rule above, see G below.

**File**: `frontend/src/App.layout.css.test.ts`
- One existing assertion forbids what this fix adds. In the test "adds no placement that could make regions overlap, and keeps rows and spans", the line `expect(/grid-template-rows/.test(rules)).toBe(false)` fails once `.app-layout--chat-collapsed` gets a `grid-template-rows` rule. Replace it with two assertions: the collapsed rules in the 800 px block contain exactly one `grid-template-rows` declaration and it is `auto var(--collapsed-top-row-height) auto`; and no `grid-template-rows` appears in the collapsed rules outside the 800 px block (the stacked layout is a flex column). Keep every other assertion in that test: no absolute or fixed position, no `grid-column`, `grid-row` or `grid-area`, no `margin`, `top`, `left`, `right`, `bottom` or `transform`, and header and plants rows still spanning `1 / -1`.
- In "uses var(--top-row-height) in App.css and defines it in theme.css", leave the test as it is. The expanded rule still uses `--top-row-height`, with the `max(60vh, 480px)` value.
- Add a test "defines the collapsed row token only in theme.css": `--collapsed-top-row-height` and `--header-allowance` are defined in `theme.css` and in no other CSS file. Add `--collapsed-top-row-height` to the token list in the existing "defines the collapsed-chat and panel tokens only in theme.css" test.
- Add a test "first panel row starts directly below the header" (CSS text checks, see G for the assertions).
- `App.layout.theme.css.test.ts` and `PlanView.css.test.ts`: check whether they list every token or every rule of the files that change. Update only if they fail.

#### G. Empty band between the header and the panels (both chat states)

**The rule that creates it.** In `frontend/src/App.css`, the `.app-layout` rule sets `min-height: 100vh`, and the `.app-layout` rule inside `@media (min-width: 800px)` sets `display: grid` and `grid-template-rows: auto var(--top-row-height) auto`. There is no `align-content`, so the grid uses `normal`, which stretches `auto` tracks. The free space left by `min-height: 100vh` is added to row 1 (header) and row 3 (plants). Row 1 is the band.

**File**: `frontend/src/App.css`
- In the `@media (min-width: 800px)` `.app-layout` rule, add `align-content: start;`. Tracks keep their sizes (`auto` is content height, row 2 is the theme row height) and are packed at the top. The unused height ends up below the last row, as page background.
- The rule is on `.app-layout`, so it covers the expanded and the collapsed chat state. The collapsed rule sets only the columns and the row height token.
- No spacer element, margin or `min-height` change is needed. `min-height: 100vh` stays so the page background still fills the window.
- The stacked layout (under 800 px) is a flex column and is unchanged.

**Interaction with the other layout changes.**
- The collapsed top row uses `--collapsed-top-row-height` (fix F). It relies on the header and plants rows being content height, which `align-content: start` guarantees.
- A collapsed Warnings or Shopping panel is no longer stretched by a taller row 3. `align-self: flex-start` (fix F) handles the stretch from the sibling panel in the flex row.

**Alternatives rejected.**
- `grid-template-rows: auto var(--top-row-height) 1fr`: gives the free space to the plants row but changes the row sizing the expanded layout keeps (3.6), and the plants row would stretch its panels.
- Removing `min-height: 100vh`: the page background would stop at the content on short designs.

**Test (CSS text checks, in `frontend/src/App.layout.css.test.ts`).** Add a test "first panel row starts directly below the header":
- In the 800 px block, the `.app-layout` declarations contain `display: grid` and `align-content: start`, and none of `align-content: stretch`, `space-between`, `space-around`, `space-evenly`, `center` or `end`.
- The `grid-template-rows` of `.app-layout` and of the collapsed rule (when present) are exactly three tracks, `auto`, the row token, `auto`. None is `1fr` or contains `minmax(`, so there is no spacer row between the header row and the first panel row.
- `.app-layout__header`, `.app-layout__plan` and `.app-layout__chat` have no `margin`, `padding-top`, `top`, `min-height` or `align-self` declaration in `App.css`, and the `.header` rule in `Header.css` has no `margin`. The only space between the header and the panels is `gap: var(--space-3)`.
- The sr-only status div stays `position: absolute`, so it adds no implicit grid row.
- jsdom does no layout, so the measured gap is a manual browser check (exploratory test 10 and the visual check): at a 1080 px window height, with the chat expanded and collapsed, the gap between the bottom of the header bar and the top border of the plan and chat panels is `--space-3` (12 px).

#### H. Grouped warnings

**File**: `frontend/src/plants/groupWarnings.ts` (new, pure, no React, no imports except types)
```ts
import type { Warning } from '../api/types';

export interface WarningGroup {
  /** The first warning of the group, in check_design order. Its message and detail are shown. */
  first: Warning;
  /** Number of warnings in the group, at least 1. */
  count: number;
}

export function groupWarnings(warnings: readonly Warning[]): WarningGroup[];
```
- The group key is the tuple `(plantId, bedId, kind)`. Build it with `JSON.stringify([w.plantId, w.bedId, w.kind])`, so ids that contain a separator character cannot collide.
- One pass over `warnings`. Keep a `Map<string, WarningGroup>` and an output array. The first time a key is seen, push a new group `{ first: w, count: 1 }`. Later times, increment `count`. The output order is the order of first occurrence (2.9, 3.12).
- `first` is the first warning of the group, so message and detail come from it. Differing `placementId` values do not split a group, because the requirement groups by plant, bed and kind.
- The function does not mutate its input and returns a new array. It returns `[]` for `[]`. A group of one has `count === 1` (3.10).
- Sum of counts equals `warnings.length`. Flattening the groups' `first` fields gives a subsequence of the input.

**File**: `frontend/src/plants/WarningsPanel.tsx`
- Render `groupWarnings(result.warnings).map(({ first: w, count }) => ...)` instead of `result.warnings.map(...)`.
- The `<li>` key becomes `` `${w.plantId}|${w.bedId}|${w.kind}` ``, which is unique per group.
- When `count > 1`, append `<span className="warnings-panel__count"> × {count}</span>` after the message (and before the effect mark). The text is `× ` then the number, with a real multiplication sign. When `count === 1`, nothing is added.
- Everything else in the row (plant name, bed name, message, effect mark, detail) is unchanged. The empty state `result.warnings.length === 0` still tests the raw list.
- The `PanelHeader` `count` prop keeps `result?.warnings.length`. The header badge is the number of warnings `check_design` returned, not the number of rows. This keeps 3.11 and the reopen announcement text (`n warnings` in `App.tsx`) consistent with each other.

**File**: `frontend/src/plants/WarningsPanel.css`
- Add `.warnings-panel__count { font-weight: var(--font-weight-bold); color: var(--color-text-muted); }`. Both tokens already exist in `theme.css`, so no new token is needed.

**Not changed**: `src/checkDesign.ts`, `src/outputSchemas.ts`, `backend/**`, `frontend/src/api/types.ts`, `useCheckResult`, `newWarnings`, `warningMarks` and the plan's effect marks. They all use the ungrouped `result.warnings` (3.11).

**File**: `frontend/src/plan/PlanView.tsx`
- `useState(true)` for `gridOn` becomes `useState(false)`.
- Add a "Fit beds" button next to Fit in `.plan-view__zoom`. Handler `fitBeds`: collect all polygons of `design.beds` and `design.structures` with at least 3 points, map them with `outcome.toScreen`, take the union box, and call `setTo((current) => zoomToBox(box, size, margin, current))`. If there are no such polygons, call `fit()`. This is the same computation `zoomToBed` uses.
- To keep the union logic testable, put it in a pure function `bedsAndStructuresBox(design, toScreen): ScreenBox | null` in `frontend/src/plan/fitBeds.ts`.

**File**: `frontend/src/plan/PlanView.css`
- `.plan-view__grid-line` already reads `--grid-opacity` and `--grid-stroke-width`, so the lighter values come from `theme.css` only.

## Testing Strategy

### Validation Approach

First surface counterexamples on the unfixed code, then check the fix, then check preservation. Pure files get property tests with fast-check (as the repo already does). Root tests run with `vitest --run` in the repo root, frontend tests with `pnpm test` or `vitest --run` in `frontend/`.

### Exploratory Bug Condition Checking

**Goal**: Show each defect on unfixed code, and confirm or refute the root causes. If a cause is refuted, re-hypothesise before fixing.

**Test Plan**: Write tests that assert the expected behaviour and run them on the unfixed code. They should fail.

**Test Cases**:
1. **Symbol layers**: `symbolFor` returns `shadow`/`sunlit`/`branches` paths for each form (will fail on unfixed code, there are no such fields).
2. **Distinct symbols**: lavender and lilly pilly (both `shrub`) give different symbols; lemongrass gives a fan (will fail on unfixed code).
3. **Form on the wire**: `check_design` `plants` entries and `catalogue.getPlant(id)` carry `form` (will fail on unfixed code).
4. **Tidy centring**: `arrangeBed` on a 3 m by 1 m bed with three 0.6 m plants, the row's left gap, inner gaps and right gap are equal (will fail on unfixed code, the row starts at the left wall).
5. **Tidy rows**: a bed with two rows has equal south gap, inter-row gap and north gap (will fail on unfixed code).
6. **Label position**: bed label coordinates equal the bed's top-left inside corner (will fail on unfixed code, they are the centre).
7. **Grid default**: first render has no `[data-testid="grid"]` (will fail on unfixed code).
8. **Fit beds**: control exists and zooms to the union box (will fail on unfixed code).
9. **Collapsed layout** (CSS text check, as in `App.layout.css.test.ts`): the collapsed rule sets rows with `--collapsed-top-row-height`; collapsed panel classes set `align-self` (will fail on unfixed code).
10. **Band between header and panels, CSS** (fails on unfixed code): the wide `.app-layout` rule has `align-content: start` and the other assertions listed in fix G.
11. **Band between header and panels, browser** (manual, at 1080 px window height, chat expanded and collapsed): measure the gap between the bottom of the header bar and the top border of the plan and chat panels. On unfixed code it is about 100 px. Then set `align-content: start` on `.app-layout` in the dev tools and confirm the gap drops to 12 px, and that the header cell's height equals the bar's height. This confirms the cause. If the gap stays, the cause is elsewhere and the root cause section is updated before the fix.
12. **Identical warnings** (fails on unfixed code, there is no `groupWarnings`): three identical `scorch` warnings render one row with "× 3".

**Expected Counterexamples**:
- `symbolFor` has no sunlit layer; both shrubs share one style.
- `arrangeBed` first row starts at `uMin + r` with gaps of `SPACING_MARGIN`.
- Possible causes: first-fit placement, category-keyed style table, centre-anchored label, fixed grid row height, `align-items: stretch`.

### Fix Checking

**Goal**: For all inputs where the bug condition holds, the fixed code produces the expected behaviour.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  result := fixedCode(input)
  ASSERT expectedBehavior(result)
END FOR
```

### Preservation Checking

**Goal**: For all inputs where the bug condition does NOT hold, the fixed code produces the same result as the original.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT originalCode(input) = fixedCode(input)
END FOR
```

**Testing Approach**: Property-based testing, because Tidy bed and the symbol generator have large input spaces (polygon shapes, plant counts, spreads, seeds, `northAngle`).

**Test Plan**: Observe the unfixed behaviour first, then keep the existing tests that encode it and add properties for the invariants.

**Test Cases**:
1. **Tidy invariants**: existing `arrangeBed.property.test.ts` and `arrangeBed.order.property.test.ts` (grouping, tallest south, no overlap, inside bed, idempotence, `does_not_fit`) keep passing unchanged.
2. **Category fallback**: a plant without `form` is drawn by category exactly as the old `styleFor` mapping (styles renamed: `leaf_cluster` is `herb`, `stipple_patch` is `groundcover`, `fronds` is `fern`, `flowering_canopy` is `flowering`).
3. **`check_design` existing fields**: existing `checkDesign.test.ts` and `checkDesign.category.test.ts` still pass, with `form` added to expectations.
4. **Panels expanded**: `App.panels.test.tsx`, `WarningsPanel.test.tsx` and the reopen tests pass unchanged. `WarningsPanel.test.tsx` fixtures use distinct warnings, so grouping leaves them as they are. If a fixture has repeated plant, bed and kind, update its expected row count.
5. **Viewport and selection**: `PlanView.zoom.test.tsx`, `PlanView.selection.test.tsx`, `transform.property.test.ts` pass unchanged. The transform is not changed. Tests that assume the grid starts on (`PlanView.rulers.test.tsx` and any that query `grid`) now press the Grid button first.

### Unit Tests

- `validatePlant`: accepts each of the six forms; rejects a missing form, an unknown string, a non-string (2.3b). Update every Plant fixture that now needs `form`.
- `catalogue.test.ts`: all 37 plants have a valid `form`, and each plant's `form` equals the mapping in 2.3 (2.3c). Add a check that nothing else changed, by comparing the other fields with the committed snapshot of ids and categories.
- `checkDesign`: `plants[id].form` equals the catalogue form; `outputSchemas` parses it.
- `symbolFor`: empty symbol for a bad spread; every layer non-empty for each form and a good spread; sunlit patch centre is the same fixed offset for a range of seeds; strappy has at least 6 blades.
- `formFor`: valid form wins over category; each category maps as listed; unknown categories and `Object.prototype` names give `canopy`.
- `bedLabelAnchor`: rectangle gives the page top-left corner; L-shaped polygon gives a vertex inside the polygon; fewer than 3 points gives `null`.
- `bedsAndStructuresBox`: union of beds and structures; `null` for none.
- `PlanView`: grid off on first render and on after pressing Grid; "Fit beds" button present; bed label has `text-anchor: start`; the six layer classes exist on a drawn plant.
- CSS text checks: new theme tokens exist only in `theme.css`; `App.css` collapsed rule and panel `align-self` rule exist; the updated `App.layout.css.test.ts` assertions from fix F.
- `groupWarnings` (`groupWarnings.test.ts`): empty list gives `[]`; one warning gives one group with count 1; three identical warnings give one group with count 3; same plant and bed with different kinds give two groups; same plant and kind in different beds give two groups; same bed and kind with different plants give two groups; warnings that differ only in `placementId`, `message` or `detail` share a group and `first` is the earliest one; ids that contain `|` or `,` do not collide; the input array and its items are not changed.
- `WarningsPanel` (`WarningsPanel.group.test.tsx`): three identical warnings show one row containing "× 3"; a single warning shows no "×"; two groups show two rows in order of first occurrence; the header badge still shows the raw count; the empty state is unchanged.

### Property-Based Tests

- **`symbolFor` bounds** (extends `symbolFor.property.test.ts`): for any form, spread and seed, every coordinate of every layer is finite and within `spread / 2` of the origin. Determinism: same arguments give equal symbols. Seed variation: 20 seeds give at least two distinct symbols.
- **Sunlit offset is fixed**: for any form, spread and seed, the sunlit path's mean point is at `SUNLIT_OFFSET * R` within a tolerance; it has negative x and negative y, and the function takes no position or angle.
- **`formFor` totality**: for any string pair, the result is one of the six forms; a valid form is returned unchanged.
- **Tidy equal gaps**: for any rectangular bed and any list of plants that fit in one row, left wall gap = every inner gap = right wall gap, within 1 mm.
- **Tidy even rows**: for any rectangular bed and plants that need `R >= 2` rows, the gaps south wall to row 0, between consecutive rows and last row to the north wall are equal within 1 mm, and all plants in a row share one `v`.
- **Tidy invariants hold for any polygon**: for random convex polygons, results satisfy containment, no overlap, grouping, tallest south and idempotence. When `layoutRows` returns `null`, the result equals the old positions.
- **Tidy rotation**: the centring and spacing properties hold for any south vector (random unit vector), because they are measured in the `(u, v)` frame.
- **Fit beds**: for random designs with at least one bed or structure, the zoomed viewport keeps every bed and structure polygon inside the panel margin unless `ZOOM_MAX` is hit.
- **`groupWarnings` partition** (`groupWarnings.property.test.ts`, fast-check over arrays of warnings with small id and kind pools so that repeats are common):
  - the counts sum to the input length;
  - no two groups share a `(plantId, bedId, kind)` key;
  - every input warning's key appears in exactly one group;
  - each group's `count` equals the number of input warnings with that key;
  - groups are in order of first occurrence: the index of each group's `first` in the input is strictly increasing, and `first` is the earliest input warning with that key;
  - a group has `count === 1` exactly when no other input warning has its key;
  - the input is not mutated, and the function is deterministic (two calls give equal results);
  - permuting `placementId`, `message` and `detail` does not change the group keys, the counts or the order.
- **Display text** (a small pure helper is not needed): in `WarningsPanel.group.test.tsx`, a property over random arrays checks that the number of `<li>` rows equals the number of groups and that "× N" appears in a row exactly when its count is above 1.

### Integration Tests

- **MCP**: start the server in-process, `check_design` on a design with lavender and lemongrass, assert `plants.lavender.form === 'flowering'` and `plants.lemongrass.form === 'strappy'` and that the output validates against `checkDesignOutput`.
- **Arrange bed end to end**: the existing `server.arrangeBed.test.ts` plus a case for a centred row.
- **Band in `App`**: `App.layout.test.tsx` checks that the header wrapper is followed directly by the plan and chat elements, with no spacer element between them, in the chat-expanded and chat-collapsed states. The measured gap stays a manual browser check, because jsdom does no layout.
- **Grouped warnings end to end**: `App` with a `check_design` result that holds three identical warnings and one different one shows two rows in the Warnings panel, one with "× 3", while the header badge shows 4 and the reopen announcement says "4 warnings".
- **App**: `App.layout.test.tsx` with the chat collapsed shows the `app-layout--chat-collapsed` class; with a Warnings panel collapsed its root has the collapsed class; Tidy bed from the selection panel calls the API as before (`App.tidy.test.tsx`).
- **Visual check** (manual, after tasks complete): at night and day themes, the six reference symbols side by side on mulch; Tidy bed on a bed of mixed plants; chat collapsed at 1080 px height, and chat expanded, with the plan starting directly below the header in both; repeated warnings shown as one row with "× N"; Warnings or Shopping collapsed; grid on and off; Fit beds on a design with beds and on an empty design.
