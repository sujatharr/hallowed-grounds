# Design Document

## Overview

Plan_Visuals turns the Plan_View from a diagram of circles and polygons into something closer to a landscape plan: plants carry a symbol shaped by their Category, beds and structures carry a surface Texture, and the plant name reveals itself only when the homeowner asks (hover or focus). It adds one new layout tool, "Tidy bed" (`arrangeBed` / `arrange_bed`), that lays out a bed's plants in south-facing rows. It also merges in the panel-controls requirements from the companion UI-scope work: a collapsible Chat_Panel, auto-reopening Warnings_Panel and Shopping_Panel, and Rulers plus a 1 m Grid on the plan.

All of this is additive to the existing architecture. No new dependency, no new runtime, no change to the coordinate convention. The MCP_Server stays the only place that turns a compass direction into a page direction (via the existing `compassToPage`); the Frontend only ever receives already-resolved page positions.

The work splits into five independent slices that share one requirements document but touch different layers:

1. **Plant symbols** (Req 1-4): a pure generator `symbolFor` in the Frontend, wired into `PlanView`, plus one new field (`category`) added to `check_design`'s output so the Frontend never needs its own plant catalogue.
2. **Textures** (Req 5): SVG `<pattern>` fills added to `PlanView`, theme-driven only.
3. **Hover labels** (Req 6): remove the always-on plant label, add a Hover_Card driven by pointer and focus events.
4. **Tidy bed** (Req 7-11): a pure `arrangeBed` function in the MCP root `src/`, a new `arrange_bed` MCP tool, a direct Backend route, a Groundskeeper allowlist/prompt entry, and a button in `SelectionPanel`.
5. **Panel controls** (Req 13-17): collapsible Chat/Warnings/Shopping panels. Collapsing the chat shrinks it to a slim bar and widens the plan. The Warnings panel reopens only for a new (`placementId`, `kind`) pair, decided by the existing `newWarnings`. The Shopping panel never reopens by itself. Panel state is remembered in `localStorage` through the pure, injectable `loadPanelState` / `savePanelState`. Rulers and a 1 m Grid are drawn on `PlanView` via a pure `rulerTicks` function.

## Architecture

```mermaid
flowchart TB
    subgraph MCPServer["MCP_Server (src/)"]
        arrangeBed["arrangeBed(design, bedId, heights)"]
        arrangeBedTool["arrange_bed tool"]
        checkDesign["checkDesign() -- adds category"]
        pageDirection["compassToPage() (existing)"]
        arrangeBedTool --> arrangeBed
        arrangeBedTool --> pageDirection
    end

    subgraph Backend["Backend (backend/)"]
        route["POST /designs/:id/beds/:bedId/arrange"]
        allowlist["DEFAULT_TOOL_ALLOWLIST += arrange_bed"]
        prompt["buildSystemPrompt() += tidy rule"]
        route --> arrangeBedTool
    end

    subgraph Frontend["Frontend (frontend/src/)"]
        symbolFor["plants/symbolFor.ts"]
        newWarnings["plants/newWarnings.ts (existing)"]
        panelStorage["plants/panelStorage.ts"]
        panelState["plants/panelState.ts (reducer)"]
        rulerTicks["plan/rulerTicks.ts"]
        PlanView["plan/PlanView.tsx"]
        SelectionPanel["plan/SelectionPanel.tsx (Tidy button)"]
        App["App.tsx (panel open state)"]
        ChatPanel["chat/ChatPanel.tsx"]
        WarningsPanel["plants/WarningsPanel.tsx"]
        ShoppingPanel["plants/ShoppingListPanel.tsx"]
        symbolFor --> PlanView
        rulerTicks --> PlanView
        newWarnings --> App
        panelState --> App
        panelStorage --> App
        App --> ChatPanel
        App --> WarningsPanel
        App --> ShoppingPanel
        SelectionPanel --> PlanView
    end

    PlanView -->|GET /check| checkDesign
    SelectionPanel -->|POST /arrange| route
```

## Components and Interfaces

### 1. `symbolFor` (new) — `frontend/src/plants/symbolFor.ts`

```ts
export type SymbolStyle = 'canopy' | 'flowering_canopy' | 'leaf_cluster' | 'stipple_patch' | 'fronds';

export interface PlantSymbol {
  /** Local frame in metres, origin at the plant centre. */
  body: string;
  centre: string; // '' when the style has no centre
  detail: string; // '' when the style has no detail
}

export function styleFor(category: string): SymbolStyle; // Req 1.1, 1.2
export function symbolFor(category: string, spread: number, seed: string): PlantSymbol; // Req 1, 2
```

- Pure, no React/DOM import (Req 1.11).
- `styleFor` maps `shrub | fruit | native -> canopy`, `flowering -> flowering_canopy`, `herb | vegetable -> leaf_cluster`, `groundcover -> stipple_patch`, `shade -> fronds`, anything else -> `canopy` (Req 1.1, 1.2).
- All path geometry is generated from a small seeded PRNG (`mulberry32` over a string hash of `seed`, both inline — no new dependency, Req 2.1, 12.4). The same algorithm already exists nowhere else in the repo, so it lives entirely in this file.
- `spread` invalid (not finite or `<= 0`) short-circuits to `{ body: '', centre: '', detail: '' }` (Req 1.9) before the PRNG is touched, so it stays pure and cheap.
- Every generated point is clamped so its distance from the origin never exceeds `spread / 2` (Req 1.8); the generator picks radii as fractions of `spread / 2` directly, so no post-hoc clamping distorts the shape.

### 2. `PlanView` plant rendering (modified) — `frontend/src/plan/PlanView.tsx`

- Replaces the `<circle className="plan-view__plant-circle">` body with a `<path>` for `body`, optional `<path>` for `centre`, optional `<path>`/`<circle>` group for `detail`, each scaled from the local metre frame to screen pixels by `scale` and translated to `toScreen(position)` (Req 3.1, 3.2). A `transform="translate(cx cy) scale(scale)"` on a wrapping `<g>` keeps the path data itself independent of zoom, matching the existing "plan scale independent of plant count" invariant (Req 3.9).
- A `<filter>`-free soft drop shadow for `canopy`/`flowering_canopy` styles only, drawn as a second blurred-looking copy underneath using an existing SVG `feGaussianBlur` filter defined once in `<defs>` (Req 3.3). This is a `<filter>` primitive already supported by SVG with no new library.
- `data-testid="plant"`, `data-fill`, `data-warning-count`, hit-test, and the selection outline stay exactly as today (Req 3.8); the wilt/ghost fill classes move from `plan-view__plant-circle` to the new `plan-view__plant-symbol` root class, keeping the same class-suffix convention (Req 3.5, 3.6).
- Style selection reads `checkResult.plants[plantId].category`; absent category (older backend, Req 4.4) falls back to `'canopy'` the same way an unknown category does (Req 3.4).
- Skull, eyes, "!" and the reveal animation keep rendering as siblings of the symbol, unchanged in position math (Req 3.7).

### 3. `category` on `CheckResult.plants` (modified)

- `src/checkDesign.ts`: the `plants` map entry becomes `{ commonName, botanicalName, category }`, filled from `catalogue.getPlant(id).category` (Req 4.1).
- `src/outputSchemas.ts`: `checkDesignOutput.plants` value schema adds `category: z.enum(CATEGORIES)` (Req 4.2).
- `backend/src/routes/designs.ts`: `handleCheckDesign` forwards the payload unchanged already (it round-trips the JSON structuredContent), so no backend code change is needed beyond the type — Req 4.3 is satisfied by the existing pass-through.
- `frontend/src/api/types.ts`: `CheckResult.plants` value gets `category?: Category` (a new local `Category` union mirroring `src/plants/types.ts`'s `CATEGORIES`), optional for backward compatibility (Req 4.4). No other `CheckResult` field changes (Req 4.5).

### 4. Textures (new, inside `PlanView.tsx`)

Four `<pattern>` elements added to the existing `<defs>` block, each sized in screen pixels (a `patternUnits="userSpaceOnUse"` pattern with a fixed pixel `width`/`height`, independent of `scale`, satisfies Req 5.8):

| id | Texture_Surface | Visual | Colour source |
|----|----|----|----|
| `texture-lawn` | lawn | short diagonal grass-blade ticks | `var(--texture-lawn-color)` |
| `texture-bed` | bed (mulch) | scattered stipple dots | `var(--texture-bed-color)` |
| `texture-paving` | paving | crosshatch grid | `var(--texture-paving-color)` |
| `texture-roof` | roof | diagonal hatch | `var(--texture-roof-color)` |

- The lot polygon fill becomes `fill="var(--color-lawn)" ` plus a second polygon (or the same polygon with the pattern as an overlay fill using `fill="url(#texture-lawn)"`) layered on top, so the existing lawn colour is kept and the texture sits "over" it (Req 5.2).
- Bed fill: `mulch` surface gets `url(#texture-bed)` layered over the existing `plan-view__bed--mulch` fill; `gravel` is untouched (Req 5.3, 5.4).
- Structure fill: `patio` and `path` get `url(#texture-paving)`; `house` gets `url(#texture-roof)`; every other type (including the enclosure mesh, which already has its own pattern) is unchanged (Req 5.5, 5.6).
- Legend swatches for `house`, `patio`, `path` reuse the same `fill="url(#...)"` the plan uses, not a re-derived copy (Req 5.10).
- Beds, structures, selection outlines and the winter shadow layer keep their current paint order (after the lawn/texture layer, before plants) — no z-order change required beyond inserting the new pattern fills (Req 5.11).
- Pattern ids are namespaced `texture-*`, distinct from the existing `enclosure-mesh` id (Req 5.9).
- New CSS variables (`--texture-lawn-color`, `--texture-bed-color`, `--texture-paving-color`, `--texture-roof-color`, plus stroke widths) go in `theme.css` only (Req 5.7, 12.1).

### 5. Hover_Card and Highlight (new) — inside `PlanView.tsx`, small new component `frontend/src/plants/HoverCard.tsx`

```ts
export interface HoverCardProps {
  id: string;           // element id for aria-describedby target
  name: string;          // common name, or plantId when no Check_Result entry
  botanicalName?: string;
  spread: number;
  warnings: { effect: Effect; glyph: string; name: string; message: string }[];
  anchor: { x: number; y: number };
  panelBounds: { width: number; height: number };
}
```

- `PlanView` tracks `hoveredPlantId: string | null` and `focusedPlantId: string | null`; the Hover_Card is shown for `focusedPlantId ?? hoveredPlantId` (Req 6.4-6.7), satisfying "at most one Hover_Card" (Req 6.13) because it is one piece of derived state, not per-plant state.
- Plant label text (`renderFittedLabel('plan-view__plant-label', ...)`) is removed from the default render path and from `fitAllLabels`'s plant-label requests entirely (Req 6.1, 6.3); bed/structure label fitting is untouched (Req 6.2).
- Pointer handlers (`onPointerEnter`/`onPointerLeave`) and focus handlers (`onFocus`/`onBlur`) are added to each plant's existing selectable `<g>`. Escape, when no item is selected and a Hover_Card is shown, hides it via the existing window `keydown` listener pattern already used for Delete/Escape (Req 6.8).
- `HoverCard` is positioned by clamping `anchor` into `[0, panelBounds.width] x [0, panelBounds.height]` minus its own measured/estimated box size (Req 6.14), reusing the margin-clamp idea already used for the legend placement.
- `aria-describedby` is added to the plant `<g>` only while its Hover_Card id is active; the accessible name (`aria-label`) is untouched (Req 6.16).
- Panning/pinch-zoom (`panning` state, already tracked) hides the Hover_Card via a `useEffect` that clears hover/focus-derived display (but not the DOM focus itself) while `panning` is true (Req 6.15).
- `useReducedMotion()` (existing hook) gates a CSS transition class on the Hover_Card and the Highlight outline (Req 6.17).

### 6. `arrangeBed` (new) — `src/arrangeBed.ts`

```ts
export type ArrangeBedResult = { ok: true; design: Design } | { ok: false; kind: 'does_not_fit'; message: string };

export function arrangeBed(
  design: Design,
  bedId: string,
  heights: Record<string, number>, // plantId -> matureHeight metres
  southVector: Point,              // unit vector in page coordinates
): ArrangeBedResult;
```

- Lives beside `operations.ts` and follows its pattern: pure, synchronous, no I/O (Req 7.13).
- Algorithm:
  1. Find the Bed; if its polygon has `< 3` points or (via the existing `boundingBox`/shoelace area helper in `geometry.ts`) zero area, return `does_not_fit` (Req 8.4).
  2. Collect the Bed's `PlantPlacement`s. If there are none, return `{ ok: true, design }` unchanged (Req 7.11).
  3. Sort plants by `(heights[plantId] ?? 0)` descending, tie-broken by `plantId` ascending then placement `id` ascending (Req 7.7-7.9).
  4. Greedily lay out Rows perpendicular to `southVector`: walk the sorted list, placing each plant's circle into the current Row while it fits beside its neighbour (gap ≥ sum of radii) and the whole Row stays inside the Bed's bounding extent along the perpendicular axis; start a new Row (stepping along `southVector` by the max radius of the previous Row plus the max radius of the next) when the current Row is full. This reuses the same `circleOvershoot`-style polygon containment check from `geometry.ts` to confirm each placed circle is fully inside the Bed polygon (Req 7.4-7.6).
  5. If any plant cannot be placed inside the Bed polygon under the row/column search (bounded by the Bed's `inscribedCircleDiameter`-derived scan, reusing `plants/overlap.ts` helpers), return `does_not_fit` (Req 8.1).
  6. Round every resulting position's `x` and `y` to the nearest millimetre (`Math.round(v * 1000) / 1000`) and re-verify the spacing/containment invariants still hold post-rounding, nudging inward by the rounding epsilon if a rounding pushed a circle outside by less than 1 mm (Req 7.10).
  7. Return a new `Design` with only the Bed's placements' `position` fields replaced; every other field of those placements, every placement of other beds, and the rest of the Design, are the same object references (Req 7.2, 7.3).
- Idempotence (Req 7.12): because the algorithm is a deterministic function of `(sorted plant list, bed polygon, southVector)` and the sorted order is stable under the position change (positions are not a sort key), calling `arrangeBed` again on its own successful output reproduces the same Row assignment and the same rounded positions.

### 7. `arrange_bed` MCP tool (new) — `src/server.ts`

```ts
server.registerTool('arrange_bed', {
  description: /* states page-not-compass, tallest-south, no-op on does_not_fit — Req 9.8 */,
  inputSchema: { design_id: z.unknown(), bed_id: z.unknown() },
  outputSchema: designOutput,
}, guard(async (args) => { /* see below */ }));
```

- A new `validateArrangeBed` in `src/validator.ts`, mirroring `validateRemoveItem`'s shape: missing/non-string `design_id` or `bed_id` names the field (Req 9.6).
- Handler: `store.load` to find the Design (for `northAngle` and to resolve the catalogue heights map) is unnecessary as a separate step — it reuses the existing `mutate()` helper (load under lock, apply pure op, save) exactly like `add_bed`/`remove_item` do, with one addition: heights are built once per call from `catalogue.getPlant(plantId)?.matureHeight ?? 0` for every placement in the Design, and `southVector = pageUnitVector(compassToPage(180, design.northAngle))` is computed from the loaded Design before calling `arrangeBed` (Req 9.2, 9.3). A small local helper `pageUnitVector(angleDeg)` converts the page-angle-from-top into a unit `[x, y]` vector in the page/plan coordinate frame (clockwise-from-top to the existing x-right/y-up convention), used only here.
- Bed-not-found is checked before calling `arrangeBed` (so the error message can list bed ids, Req 9.5); `design_not_found` comes from the existing `loadFailure` path (Req 9.4).
- On `does_not_fit`, `mutate`'s pure-op contract (`{ ok: false, message, kind }`) is reused unchanged — `arrangeBed`'s `ArrangeBedResult` maps directly onto it, so `store.save` is never called and `notifyListChanged` is skipped (Req 8.2, 8.3, 9.7 only fires on success).
- All other tools, schemas and descriptions are untouched (Req 9.9).

### 8. Backend direct route (new) — `backend/src/routes/designs.ts`

```ts
export async function handleArrangeBed(c: Context, deps: { mcp: McpClientPort }): Promise<Response>
```

Registered as `POST /api/designs/:id/beds/:bedId/arrange` in `backend/src/app.ts` (Req 10.6). Follows `handleRemoveItem`'s exact shape:
- `DESIGN_ID_PATTERN` check on `:id` → 400 (Req 10.7).
- Blank `:bedId` → 400 (Req 10.7).
- `mcp.available === false` → 503 (Req 10.11).
- Calls `callTool('arrange_bed', { design_id, bed_id })`.
- `errorCode(result) === 'design_not_found'` → 404 (Req 10.8).
- `errorCode(result) === 'bed_not_found'` (a new code set alongside `arrange_bed`'s bed-missing error, via `errorResult(msg, 'bed_not_found')`) → 404 (Req 10.9).
- `errorCode(result) === 'does_not_fit'` → 409, body built from `toErrorBody` carrying the tool's message (Req 10.10).
- Decisions come from `errorCode`, never message text, matching every other route (Req 10.12).

### 9. Frontend API client and Tidy button

- `frontend/src/api/client.ts`: `arrangeBed(designId, bedId): Promise<Design>` POSTs to the new route with an empty body — no compass or ordering data (Req 11.5, 11.10).
- `frontend/src/plan/SelectionPanel.tsx`: new optional prop `onTidy?: () => void` and `tidyDisabled?: boolean`; renders a "Tidy bed" button only when the selection kind is `bed` (Req 11.1, 11.2). `PlanView` passes `onTidy` only when a Bed with `plantsInBed(design, bed.id) > 0` is selected, and `tidyDisabled` while `editBusy` (Req 11.3, 11.4, 11.9 — the button is a native `<button>`, picking up the existing visible-focus CSS already applied to `plan-view__selection-remove`-style buttons).
- `App.tsx`: a new edit action alongside `handleRemoveItem`/`handleClearPlants`, built on the same `runEdit` helper (Req 11.6-11.8, 11.11 — the shared `editSeq`/`isFreshResponse` guard already discards a stale response on design switch). A `does_not_fit` response is distinguished by the `ApiError` message from `mapErrorMessage`'s 409 case (new case added) and rendered through the existing `editError` alert region with the fixed phrasing "The plants in `<bed name>` do not fit in rows. Nothing was moved." (Req 11.7); any other failure uses the existing plain-message fallback (Req 11.8).

### 10. Groundskeeper access (modified)

- `backend/src/config.ts`: `DEFAULT_TOOL_ALLOWLIST` gains `'arrange_bed'` (Req 10.1).
- `backend/src/claude/systemPrompt.ts`: one new numbered rule appended to the `Rules:` list (Req 10.2-10.5), e.g. "27. When the user asks to tidy, straighten or arrange the plants of a Bed, call `arrange_bed`. If it reports `does_not_fit`, tell the user the plants did not fit and nothing changed; otherwise report success only when the result reports success, then call `check_design` and report any change in Warnings."

### 11. Collapsible panels and remembered panel state (new)

**Pure modules** (plain `.ts`, no React, tests next to each file):

```ts
// frontend/src/plants/panelState.ts
export type PanelId = 'chat' | 'warnings' | 'shopping';
export type PanelState = Record<PanelId, boolean>; // true = open
export type PanelAction =
  | { type: 'toggle'; panel: PanelId }
  | { type: 'open'; panel: PanelId };
export const INITIAL_PANEL_STATE: PanelState; // all true (Req 13.9, 14.3, 17.4)
export function panelReducer(state: PanelState, action: PanelAction): PanelState; // Req 16.5

// frontend/src/plants/panelStorage.ts
export const PANEL_STORAGE_KEY = 'hallowed-grounds:panel-state'; // Req 17.8
export interface PanelStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export function loadPanelState(storage: PanelStorage | null | undefined): PanelState;
export function savePanelState(storage: PanelStorage | null | undefined, state: PanelState): void;
```

- `loadPanelState` returns `INITIAL_PANEL_STATE` (all open) when `storage` is missing, `getItem` throws, the value is `null`, is not valid JSON, is not an object, or has a missing or non-boolean `chat`, `warnings` or `shopping` field (Req 17.4, 17.5). The whole read is in one try/catch (Req 17.3).
- `savePanelState` writes `JSON.stringify({ chat, warnings, shopping })` under `PANEL_STORAGE_KEY` inside try/catch and returns without error when `setItem` throws (Req 17.1, 17.3, 17.6). It writes only the three booleans, so a state object with extra fields is not persisted as-is.
- Neither function touches `window`, `localStorage` or React. Only `App.tsx` passes `window.localStorage` (read inside its own try/catch, since merely reading the property can throw) (Req 17.8).
- Reducer and storage are separate files because the storage functions depend on the state type only, and the reducer needs no storage knowledge.

**`App.tsx` wiring**

- `const [panels, dispatch] = useReducer(panelReducer, undefined, () => loadPanelState(safeLocalStorage()))` loads the state once on page load (Req 13.9, 14.3, 17.2).
- A `useEffect` on `panels` calls `savePanelState(safeLocalStorage(), panels)` whenever any of the three flags changes (Req 17.1). Design switches and new designs do not dispatch any panel action, so open state and stored state stay unchanged (Req 13.6, 14.6, 17.9).
- `ChatPanel`, `WarningsPanel` and `ShoppingListPanel` each receive `open` and `onToggle`. A new shared `PanelHeader` (`frontend/src/components/PanelHeader.tsx`) renders a `button` with an accessible name, `aria-expanded` and `aria-controls` naming the body id (Req 13.7, 14.1). For Warnings and Shopping it also shows the Item_Count (Req 14.2). The Shopping_Panel header shows the shopping list count only, and no other badge.
- A collapsed body gets `hidden` plus `inert`, so it leaves the tab order (Req 13.8). The Chat_Panel's conversation, draft and in-flight request live in `useChat` and `ChatPanel` state that the `open` flag does not unmount, so they survive collapse (Req 13.5). The body is hidden, not unmounted.
- The collapse and expand transition is capped at 200 ms through a `--panel-transition-duration: 200ms` theme token. It is switched off while `useReducedMotion()` is true (Req 13.10).

**Warnings reopen rule (identity, not count)**

- `App.tsx` keeps a `previousWarnings` ref holding the last successful Check_Result warnings (as `{ placementId, kind }` pairs) together with the design id they belong to, and a `hasBaseline` flag.
- When a new Check_Result arrives, `App.tsx` calls the existing `newWarnings(previousWarnings, nextWarnings)` directly, with no wrapper and no `shouldReopen` (Req 14.4, 14.7). If the result has at least one entry and the Warnings_Panel is collapsed, it dispatches `{ type: 'open', panel: 'warnings' }`.
- The rule uses only (`placementId`, `kind`) identity. A rise in count through repeated pairs, a reordering, a message change or a fall in count returns no entry, so the panel state is left alone (Req 14.5).
- The first Check_Result after a design switch or a new design only sets the baseline. Switching the design clears `hasBaseline`, so that result never reopens the panel (Req 14.6).
- While `check.loading` or `check.error` is set, the effect does nothing, so neither the baseline nor any panel changes (Req 14.9).
- The Shopping_Panel and the Chat_Panel have no reopen path. Their `open` flag changes only through the `toggle` action from the user (Req 14.8).
- After a reopen, a visually hidden `role="status" aria-live="polite"` region gets a message naming the Warnings panel and the new Item_Count, for example "Warnings panel reopened: 3 warnings" (Req 14.10). No focus call is made, so focus stays where it was (Req 14.11).

**Layout: chat collapse widens the plan**

- The app layout grid takes the Chat_Column width from a modifier class on the layout root, `app-layout--chat-collapsed`. In the expanded state the column keeps today's width. In the collapsed state the `aside` column shrinks to a slim fixed width from a new `--chat-collapsed-width` theme token (Req 13.4).
- The plan region sits in the `1fr` column, so it widens by the width the Chat_Column gave up. This is a real change of the grid track, not only an in-column resize (Req 13.4).
- The Chat_Panel renders as the Collapsed_Bar in that slim column: it holds only the Panel_Toggle (the expand button), with the heading shown as a vertical or abbreviated label. The expanded body is hidden but mounted.
- At 800 px wide and below, the existing stacking rules apply in both states: the collapsed Chat_Panel is a full-width header row with its toggle still reachable (Req 16.3). The 800 px breakpoint is the only literal in the media query (Req 16.1).
- Collapsing the Warnings_Panel or the Shopping_Panel shrinks only that panel's own region to its header height. The existing grid areas and no-overlap rules stay (Req 14.12, 16.2, 16.4).
- The three layout tests keep every expanded-state assertion unchanged and gain collapsed-state cases:
  - `App.layout.test.tsx`: with the Chat_Panel collapsed, the aside is narrower than when expanded, the plan region is wider, and no two region rectangles overlap.
  - `App.layout.css.test.ts`: the CSS holds a `app-layout--chat-collapsed` rule that sets the aside column from `var(--chat-collapsed-width)`.
  - `App.layout.theme.css.test.ts`: the new tokens exist in `theme.css`, and no colour, font or spacing literal appears outside it (Req 12.16).

### 12. Rulers and Grid (new)

```ts
// frontend/src/plan/rulerTicks.ts
export interface Tick { value: number; position: number; major: boolean }
export function rulerTicks(extentMetres: number, scale: number, minSpacingPx: number): Tick[];
```
Pure, no React/DOM (Req 15.6). Steps through candidate whole-metre steps `[1, 2, 5, 10, 20, 50, 100]`, picking the first whose `step * scale >= minSpacingPx`; returns one Tick per multiple of that step from `0` up to `extentMetres`, `major: true` on every 5th metre of the *base* numbering (i.e. `value % 5 === 0`) regardless of which step was chosen, so a 2 m step still marks 10 m major (Req 15.3, 15.4). Returns `[]` when `extentMetres` or `scale` is not finite and `> 0` (Req 15.5); positions are `value * scale`, always finite and increasing (Req 15.5).

`PlanView` renders two `<g>` groups (top and left Rulers) positioned from `composed` (the existing `outcome`/viewport-composed transform), each calling `rulerTicks(lotWidthOrHeight, scale, MIN_TICK_SPACING_PX)` (Req 15.1, 15.2, 15.13). A `Grid_Toggle` button (new, in the zoom/season control cluster) holds `gridOn` state (default `true`, Req 15.15) in `PlanView`; the Grid itself is drawn as a `<g aria-hidden="true" pointerEvents="none">` of `<line>`s at the step `rulerTicks` resolved for an 8 px minimum spacing (Req 15.8, 15.9, 15.11, 15.18), inserted in the SVG between the lawn/bed/structure fills and the plants group (Req 15.10). Labels draw above the Grid: bed labels, structure labels and Ruler marks and labels live in a separate `label-layer` group (`pointer-events` none) that renders after the plants, so the Grid never covers a label. The Hover_Card stays an HTML sibling above the SVG. The Grid is redrawn whenever `composed` changes (Req 15.13 — it is plain derived JSX, not memoised across viewport changes). Stroke widths are plain pixel values from new `--grid-stroke-width`/`--ruler-stroke-width` theme tokens (Req 15.14). Rulers sit outside the lot polygon's drawable area but inside the same `<svg>`, in a fixed-size strip whose size is subtracted from the margin already reserved for the scale bar/compass, so `planTransformForLot`'s scale computation is untouched (Req 15.12). The Rulers and the Grid assume the lot starts at (0,0): tick value 0 is placed at the lot's bottom-left corner and values count metres from it. The Grid and Rulers are excluded from `labelRequests`, from `hitTest`, and from the Hover_Card anchor clamp box (Req 15.17).

## Data Models

No changes to `src/types.ts` (`Design`, `Bed`, `Structure`, `PlantPlacement`). The only wire-format addition is `category` on `CheckResult.plants[id]` (Req 4). `arrangeBed` introduces no new persisted shape; its result is a `Design` with modified `PlantPlacement.position` values, saved through the existing `DesignSchema`/`store.save` path unchanged.

New pure, in-memory frontend shapes: `PlantSymbol`, `Tick`, `PanelAction`. They never reach `localStorage` or the backend.

The one persisted frontend shape is `PanelState`, stored in `localStorage` under `hallowed-grounds:panel-state` as `{ "chat": boolean, "warnings": boolean, "shopping": boolean }` (Req 17). It is never sent to the backend. Warnings are compared as `{ placementId, kind }` pairs through the existing `newWarnings`, and no new warning type is added.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: symbolFor determinism

For any Category, any finite spread greater than 0, and any Seed string, calling `symbolFor` twice with the same arguments returns PlantSymbols that are deeply equal.

**Validates: Requirements 1.10, 2.2**

### Property 2: symbolFor paths are finite and bounded by spread / 2

For any Category, any finite spread greater than 0, and any Seed string, every numeric coordinate in the `body`, `centre` and `detail` path data returned by `symbolFor` is finite, and every point described by those paths lies within `spread / 2` of the local origin.

**Validates: Requirements 1.8**

### Property 3: symbolFor varies across seeds

For any Category and any finite spread greater than 0, calling `symbolFor` with 20 distinct Seed strings produces at least 2 distinct PlantSymbols.

**Validates: Requirements 2.3**

### Property 4: symbolFor rejects invalid spread

For any Category and any Seed, when the spread is not a finite number greater than 0, `symbolFor` returns a PlantSymbol whose `body`, `centre` and `detail` are all the empty string.

**Validates: Requirements 1.9**

### Property 5: symbolFor style shape invariants

For any finite spread greater than 0 and any Seed, when the resolved Symbol_Style is `canopy` or `flowering_canopy` the `body` path has at least 6 lobes and `centre` is non-empty; when it is `flowering_canopy` the `detail` path has at least 3 flower dots; when it is `leaf_cluster` the `body` path has at least 3 separate leaf shapes; when it is `stipple_patch` the `body` path is a single patch outline and `detail` has at least 8 dots; when it is `fronds` the `body` path has at least 5 fronds.

**Validates: Requirements 1.3, 1.4, 1.5, 1.6, 1.7**

### Property 6: category-to-style mapping is total and defaults safely

For any string, `styleFor` returns `canopy` when the string is not one of the known Categories, and otherwise returns the Symbol_Style specified by the Requirement 1.1 mapping table.

**Validates: Requirements 1.1, 1.2**

### Property 7: Warnings reopen depends only on new (placementId, kind) pairs

For any previous warning list and any next warning list, the Warnings_Panel reopen decision (`newWarnings(previous, next).length > 0`) is true exactly when `next` holds at least one (`placementId`, `kind`) pair that is not in `previous`. Permuting `next`, changing message text, repeating pairs, or removing entries without adding a new pair never makes the decision true. Adding one entry with a pair that is absent from `previous` always makes it true. The returned entries are distinct by pair and keep the order of `next`.

**Validates: Requirements 14.4, 14.5, 14.7**

### Property 8: loadPanelState and savePanelState round-trip

For any valid panel state (three booleans) and any fake storage, `loadPanelState` applied to the same storage after `savePanelState` returns a panel state equal to the saved one. The only key written is `hallowed-grounds:panel-state`.

**Validates: Requirements 17.1, 17.2, 17.7, 17.8**

### Property 9: loadPanelState defaults to all open for invalid storage

For any stored string that is not a JSON object with boolean `chat`, `warnings` and `shopping` fields (arbitrary text, arrays, numbers, `null`, objects with a missing or non-boolean field), and for a storage whose `getItem` throws, `loadPanelState` returns all three panels open without throwing. For any storage whose `setItem` throws, `savePanelState` returns without throwing.

**Validates: Requirements 17.3, 17.4, 17.5, 17.6**

### Property 10: rulerTicks produces valid, ordered, spaced ticks

For any finite `extentMetres` greater than 0, finite `scale` greater than 0, and finite `minSpacingPx` greater than 0, `rulerTicks` returns ticks in strictly increasing order of `value`, every `position` is finite, every tick's `value` is a non-negative multiple of the chosen step up to `extentMetres`, consecutive tick positions are at least `minSpacingPx` apart, and `major` is true exactly for values that are multiples of 5.

**Validates: Requirements 15.3, 15.4, 15.5**

### Property 11: rulerTicks returns nothing for invalid input

For any value of `extentMetres` or `scale` that is not a finite number greater than 0, `rulerTicks` returns an empty array.

**Validates: Requirements 15.5**

### Property 12: arrangeBed keeps other beds and non-position fields unchanged

For any Design with at least one other Bed containing placements, and for any arrangement of the target Bed, `arrangeBed` either returns a Design in which every PlantPlacement outside the target Bed is reference-equal to the input, and every PlantPlacement inside the target Bed keeps its `id`, `plantId`, `bedId` and `spread`, or returns a `does_not_fit` result with no Design.

**Validates: Requirements 7.2, 7.3**

### Property 13: arrangeBed produces non-overlapping, contained circles

For any Design, Bed and heights map for which `arrangeBed` succeeds, every resulting plant circle (its rounded `position` as centre, `spread` as diameter) lies fully inside the Bed polygon, and every pair of circles in the Bed is separated by at least the sum of their radii.

**Validates: Requirements 7.5, 7.6, 7.10**

### Property 14: arrangeBed orders plants by Southness and height

For any Design, Bed and heights map for which `arrangeBed` succeeds, for any two plants placed in the result, if the first has strictly greater Southness (dot product with the South_Vector) than the second, then the first's mature height (from the heights map, defaulting to 0) is greater than or equal to the second's; and among plants with equal mature height, the one earlier in sort order (smaller `plantId`, then smaller placement `id`) is placed first and so has Southness greater than or equal to the later one. Within a Row, plants of equal height and `plantId` form a contiguous block.

**Validates: Requirements 7.7, 7.8, 7.9**

### Property 15: arrangeBed is idempotent

For any Design, Bed and heights map for which `arrangeBed` succeeds, applying `arrangeBed` again to its own resulting Design with the same bed id, heights map and South_Vector succeeds and returns the same positions.

**Validates: Requirements 7.12**

### Property 16: arrangeBed reports does_not_fit without mutating

For any Design and Bed whose polygon cannot accommodate its plant circles without overlap (including a polygon with fewer than 3 points or zero area), `arrangeBed` returns a `does_not_fit` result, and the caller observes no change to any PlantPlacement of that Design.

**Validates: Requirements 8.1, 8.4**

## Error Handling

- **`arrangeBed` no-fit**: returns a typed `{ ok: false, kind: 'does_not_fit', message }` rather than throwing; `arrange_bed`'s handler maps this straight onto the existing `mutate()` failure path, so `store.save` is skipped and the design file is untouched (Req 8.2).
- **`arrange_bed` validation**: `validateArrangeBed` returns field-naming errors for a missing/non-string `design_id` or `bed_id`, exactly like `validateRemoveItem` (Req 9.6); a `bed_id` that does not match any Bed returns an error result (`errorResult(msg, 'bed_not_found')`) listing valid bed ids, without saving (Req 9.5).
- **Backend route**: `handleArrangeBed` reuses `withTimeout`/`extractPayload`/`toErrorBody` exactly as `handleRemoveItem` does, so an MCP timeout or malformed payload becomes a 502 `CALL_FAILED_MESSAGE`, consistent with every other direct route; status codes are decided from `errorCode(result)` only (Req 10.12).
- **Frontend Tidy button**: a `does_not_fit` 409 is translated by a new `mapErrorMessage` case into the fixed sentence used for the alert (Req 11.7); any other error (network, 502, 503, 404) falls through to the existing generic message path already used by `removeItem`/`clearPlants`, shown in the same `plan-view__edit-error` region (Req 11.8). The design is left untouched because `runEdit` only calls `setCurrentDesign` on a fresh, successful response.
- **Hover_Card with no Check_Result entry**: shows `plantId` in place of names and no warning list, matching the existing `info ? ... : p.plantId` fallback pattern already used elsewhere in `PlanView` (Req 6.12).
- **Rulers/Grid with a degenerate lot**: `rulerTicks` returning `[]` for a non-finite or non-positive extent means `PlanView` simply renders no ticks/grid lines for that axis; this mirrors the existing `outcome === null` "no plan" fallback and needs no special-case code in `PlanView` beyond mapping an empty array to no `<line>`s.
- **Panel reopen during a failed or loading check**: `App.tsx` does not call `newWarnings`, update the previous-warnings baseline or dispatch `open` while `check.loading || check.error`, so a transient fetch failure cannot flip a panel open or lose the last known warnings (Req 14.9).
- **First Check_Result after a design switch**: it sets the baseline only and never reopens the Warnings_Panel, so opening another design cannot pop the panel open (Req 14.6).
- **`localStorage` unavailable or corrupt**: `loadPanelState` returns all panels open when the storage is missing, `getItem` throws, or the value is not valid JSON, not an object, or has a missing or non-boolean field. `savePanelState` swallows a throwing `setItem`, and the app keeps working with in-memory state. `App.tsx` reads `window.localStorage` inside its own try/catch, because a blocked storage can throw on property access (Req 17.3-17.6).
- **Stale arrange response**: a response for a previous design is dropped by the existing `editSeq` / `isFreshResponse` guard (Req 11.11).

## Testing Strategy

**Property tests** (fast-check, already used elsewhere in the repo's property-test files such as `src/geometry.property.test.ts`, so no new dependency):

- `frontend/src/plants/symbolFor.property.test.ts` — Properties 1-6, `numRuns: 100` minimum (symbol generation is a pure in-memory function, so the full 100+ iteration bar applies, exceeding the "at least 20" floor in Req 12.6).
- `frontend/src/plants/newWarnings.reopen.property.test.ts` — Property 7, `numRuns: 20` (Req 12.12). It tests the existing `newWarnings` as the reopen rule, with generators for permutation, repeated pairs, message changes, removals and one added new pair. No `shouldReopen` function or test exists.
- `frontend/src/plants/panelStorage.property.test.ts` — Properties 8-9, `numRuns: 20`, with an in-memory fake storage and fake storages whose `getItem` or `setItem` throws (Req 12.12, 17.10).
- `frontend/src/plan/rulerTicks.property.test.ts` — Properties 10-11, `numRuns: 20` (Req 12.12).
- `src/arrangeBed.property.test.ts` — Properties 12-16, `numRuns: 20` (Req 12.7; geometry/search-heavy like the existing `operations.*.property.test.ts` files, so a lower iteration count matches sibling tests in this codebase). It also covers that plants with the same mature height and the same `plantId` are adjacent within a Row.

Each property test is tagged in a comment: `// Feature: plan-visuals, Property N: <text>`.

**Unit / example tests** (Vitest + Testing Library, matching existing conventions):

- `symbolFor.test.ts` (if any edge cases need a concrete example beyond the properties, e.g. the exact `canopy` fallback for an unrecognised string).
- `PlanView.plants.test.tsx` additions: renders a symbol path (not a circle) per plant; keeps every existing Effect/mark/testid assertion; `data-testid="plant"` with `category` missing still renders a `canopy`-shaped path.
- `PlanView.labels.test.tsx` updates: no plant label by default; Hover_Card appears on `pointerenter`/`focus` with name, botanical name, spread, and warning list (or none); hides on `pointerleave`/`blur` unless the other input still holds it; Escape hides it when nothing is selected; `aria-describedby` wiring; hidden during `panning`.
- `PlanView.css.test.ts`/texture tests: pattern ids exist in `<defs>`, bed/structure fill `url(#...)` matches surface/type, legend swatch matches plan fill, every new colour is a `var(--name)` reference.
- `designs.arrangeBed.route.test.ts` (backend) mirroring `designs.removeClear.route.test.ts`: 400 for bad design/bed id, 404 for `design_not_found` and `bed_not_found`, 409 for `does_not_fit` with the message in the body, 503 when the MCP is unavailable, 200 with the updated Design otherwise.
- `server.arrangeBed.test.ts` (MCP root) covering: successful arrange saves and notifies list-changed; `does_not_fit` leaves the stored file unchanged (byte-for-byte) and returns the `does_not_fit` code; missing/blank `bed_id` names the field; unknown `bed_id` lists valid ids.
- `config.allowlist` and `systemPrompt` test additions: `DEFAULT_TOOL_ALLOWLIST` contains `arrange_bed`; `buildSystemPrompt(...)` output contains the new rule text (Req 12.10).
- `App.layout.test.tsx`, `App.layout.css.test.ts`, `App.layout.theme.css.test.ts` — extended to cover both the expanded and the collapsed Chat_Panel. Every existing expanded-state assertion stays unchanged. New cases: the collapsed aside is narrower and the plan wider, no regions overlap, the collapsed CSS rule uses `var(--chat-collapsed-width)`, the 800 px stacking holds in both states, and the new tokens live only in `theme.css` (Req 12.16, 16.2, 16.3).
- `panelState.test.ts`: `toggle` flips one panel and leaves the others, `open` is idempotent, `INITIAL_PANEL_STATE` is all open.
- `panelStorage.test.ts` (fake storage): missing key, invalid JSON, non-object value, wrong field type, throwing `getItem`, throwing `setItem` (Req 17.10).
- `PanelHeader` and panel component tests: each Collapsible_Panel collapses and expands; `aria-expanded`/`aria-controls` are correct; the collapsed body is out of the tab order; Warnings and Shopping show the Item_Count while collapsed; collapsing the chat keeps the draft text and conversation (Req 12.13, 13.5).
- `App` reopen tests: a collapsed Warnings_Panel reopens only when a new (`placementId`, `kind`) pair arrives; it stays collapsed for a reorder, a higher count from repeated pairs, and a lower count; the first Check_Result after a design switch or new design does not reopen it; the Shopping_Panel and Chat_Panel never reopen by themselves when their count or conversation changes; focus is unchanged and the live region names the Warnings panel and the new count (Req 12.13, 14.4-14.11).
- `App` persistence test: panel state is written to `hallowed-grounds:panel-state` on change, read on load, and unchanged by a design switch (Req 17.1, 17.2, 17.9).
- `server.arrangeBed.test.ts` example test (Req 12.15): a Design with `northAngle` 90 and one Bed holding plants of different mature heights is passed to `arrange_bed`. In the saved Design, the tallest plant has the smallest `x` of all plants in that Bed, because south is the left side of the page. This confirms that the page conversion happens in the MCP_Server through `compassToPage` and that the Frontend does no compass maths.
- `designs.ts`/`client.ts` additions for `arrangeBed()`: builds the right URL and method, surfaces a 409 body message through `ApiError`.

**Why PBT does not cover everything**: the Hover_Card, Textures, panel collapse/expand and chat layout, and Rulers/Grid rendering are UI/DOM-rendering concerns (snapshot-equivalent assertions on rendered SVG/DOM structure), so they use example-based Testing-Library tests per the workflow's PBT-applicability rule, not property tests. `arrangeBed`, `symbolFor`, `newWarnings`, `loadPanelState` / `savePanelState` and `rulerTicks` are pure functions with wide input spaces and clear universal properties, so they get property tests.
