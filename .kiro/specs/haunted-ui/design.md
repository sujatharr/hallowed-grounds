# Design Document

## Overview

This feature turns the Plan_View into a haunted night garden while keeping every spooky effect tied to a real warning from `check_design`. The work spans three code areas:

- **Root `src/`** (the MCP server and its pure logic): a new `winterShadows` field on `check_design`'s output, and a new `clear_plants` MCP tool.
- **`backend/`** (the Hono server): two new direct routes (`DELETE /api/designs/:id/items/:itemId`, `POST /api/designs/:id/clear-plants`) that call MCP tools without going through the model, following the existing `PUT /pets` pattern.
- **`frontend/`**: the bulk of the work — theme, fog, effects, legend, winter shadows rendering, zoom/pan, polish fixes, and (stretch) selection/removal.

The build order and Core/Stretch split in `requirements.md` ("Build Order and Scope") governs the order these are implemented and tested in; this design follows the same order in its Components and Testing Strategy sections.

A recurring design choice throughout: **pure logic lives in plain `.ts` files with no React import, next to a test file**, and components call that pure logic rather than embedding the decision inline. This is what makes Requirement 24.4's test list and this design's Correctness Properties possible.

### Open item carried from requirements

Requirement 23.1's "Chat refresh root cause" is unconfirmed (see `requirements.md`, section "Chat refresh root cause"). This design does not assume any of hypotheses A–D is the cause. The user verified that the Warnings_Panel already refreshes today after a chat removal, a pets toggle and a placement, because `useCheckResult` refetches whenever it receives a new design object. **That refetch is kept.** Nothing in this design removes or replaces it (Requirement 14.7, 23.11).

Build step 3 (Requirement 23) therefore starts with a regression test, not a fix: a test in which a chat reply carries a changed design and the Warnings_Panel shows the new warnings, covering a removal, a pets change and a placement (Requirement 23.9, 23.10). That test is written and must pass against the CURRENT `useCheckResult` before the hook is touched (Requirement 14.11). Only after that does the narrow double-fetch fix (Requirement 14.8–14.10) go in, and the same test must still pass afterwards. Tests for hypotheses A and B are added as examples, and their outcome is recorded in `requirements.md`. The extra Requirement 23.2–23.4 behaviour (refetch via `GET` when the response carries `design: null`) is added in `useChat`/`App`, not in `useCheckResult`.

### Commands

All test and build commands use npm: `npm test` (single run, never watch mode), `npm run build`, `npm run typecheck`, run in the package under test (root, `backend/`, `frontend/`). The design adds no other command (Requirement 24.7, 24.12).

## Architecture

```mermaid
graph TD
    subgraph "root src/ (MCP server)"
        CD[checkDesign.ts] -->|adds| WS[winterShadowsFor]
        WS --> SH[shadow.ts: shadowPolygon]
        WS --> SP[sunPosition.ts: sampleSunDay]
        OPS[operations.ts] -->|adds| CP[clearPlacements]
        SRV[server.ts] -->|registers| CPTOOL[clear_plants tool]
        SRV -->|not on| ALLOW[Tool_Allowlist in backend/config.ts]
        RESP[response.ts: errorResult with code] -->|_meta.code| SRV
    end

    subgraph "backend/ (Hono)"
        ROUTES[routes/designs.ts] -->|adds| DEL[DELETE /items/:itemId]
        ROUTES -->|adds| CLR[POST /clear-plants]
        DEL -->|calls directly| REMOVE[remove_item MCP tool]
        CLR -->|calls directly| CPTOOL
        CHAT[routes/chat.ts] -.->|diagnosed, not yet changed| CHATFIX[refresh fix per 23.2-23.4]
    end

    subgraph "frontend/src"
        W2E[plants/warningToEffect.ts] --> PV[plan/PlanView.tsx]
        FILL[plants/plantFill.ts] --> PV
        LEGEND[plan/legendEntries.ts] --> PV
        LABELFIT[plan/labelFitter.ts] --> PV
        NORTH[plan/northLabel.ts] --> PV
        ZOOM[plan/zoomMaths.ts] --> VIEWPORT[plan/useViewport.ts]
        VIEWPORT --> PV
        GUARD[api/requestGuard.ts] --> UCR[plants/useCheckResult.ts]
        GUARD --> UC[chat/useChat.ts]
        SEASON[plan/season.ts] --> PV
        SELECT[plan/selection.ts] --> PV
        SIZETEXT[plan/selectionSizeText.ts] --> SELPANEL[plan/SelectionPanel.tsx]
        DETECT[chat/designChangeDetection.ts] --> UC
        EQ[plants/designContentEqual.ts] --> UCR
        TL[chat/toolLabel.ts] --> STEPS[chat/ToolStepsSummary.tsx]
        SS[chat/stepSummary.ts] --> STEPS
        STEPS --> CP2[chat/ChatPanel.tsx]
        CONV[chat/conversation.ts: per-reply toolCalls] --> CP2
    end
```

### Why pure-function-first

Every effect, mapping, or decision that depends on data (warnings, viewport, labels, selection) is extracted into a pure `.ts` function before it touches a component. This lets Requirement 24.5's property tests exist, keeps the "never colour-only" and "same input → same output" acceptance criteria checkable, and matches the existing codebase convention (`frontend/src/plan/transform.ts`, `frontend/src/plan/structureStyle.ts`, `frontend/src/chat/conversation.ts` all already follow this pattern).

## Components and Interfaces

### 1. `warningToEffect` and `plantFill` (Core, build step 1 — Requirements 4, 5, 6, 7)

**`frontend/src/plants/warningToEffect.ts`**

```ts
export type Effect = 'skull' | 'bang' | 'wilt' | 'ghost' | 'eyes';

/** Pure, total, exhaustive map from Warning_Kind to Effect (Requirement 4). */
export function warningToEffect(kind: WarningKind): Effect;
```

Mapping: `pet_toxic→skull`, `pet_unlisted→bang`, `scorch→wilt`, `sulk→ghost`, `possum→eyes`, `crowding→bang`. `WarningKind` continues to live only in `frontend/src/api/types.ts` (Requirement 4.10); a test iterates `WARNING_KINDS`-equivalent literal list and asserts every value maps, so an un-mapped new kind fails loudly.

**`frontend/src/plants/plantFill.ts`**

```ts
export type PlantFill = 'brown' | 'ghost' | 'normal';

/** Pure priority function: scorch > sulk > normal (Requirement 5.10). */
export function plantFillFor(kinds: readonly WarningKind[]): PlantFill;
```

**`frontend/src/plants/warningTooltip.ts`** (supports Requirement 6.1–6.2)

```ts
/** Builds the tooltip text for a placement: every warning's message, and detail when present. */
export function warningTooltipText(warnings: readonly Pick<Warning, 'message' | 'detail'>[]): string;
```

**PlanView changes:** the plant circle's fill class is driven by `plantFillFor(placementWarnings.map(w => w.kind))` instead of the current fixed `plan-view__plant-circle` class; a `wilt`/`ghost` modifier class draws the brown/translucent fill and (Requirement 5.3) a visibly different outline so the wilt is not colour-only. The `eyes` effect (Requirement 5.5) is drawn as its own small glyph beside the plant, independent of the fill and of the skull/bang mark, so a plant can show eyes *and* a skull/bang *and* a fill simultaneously (Requirement 5.7). `placementMark` (existing `warningMarks.ts`) is extended to also recognise `possum` for the eyes glyph, OR a new `hasEyes(warnings)` pure predicate is added alongside it — the latter is chosen so `placementMark`'s existing skull/bang semantics are not disturbed (`crowding`, `pet_unlisted`, `pet_toxic`, `sulk`, `scorch` continue to produce bang/skull per existing logic once routed through `warningToEffect`'s bang/skull outputs, but `warningToEffect` itself must not be bypassed per Requirement 4.9 — see below).

**Reconciling `placementMark` with `warningToEffect` (Requirement 4.9):** `placementMark` currently hard-codes `pet_toxic → skull, else → bang`. This duplicates mapping logic outside `warningToEffect` and must be replaced. `placementMark` is rewritten to derive its answer from `warningToEffect`: it computes the set of Effects present via `warnings.map(w => warningToEffect(w.kind))`, draws the skull mark if `skull` is present, otherwise the bang "!" mark if `bang` is present, otherwise none. `eyes`, `wilt`, `ghost` are handled by the fill and eyes-glyph logic described above, not by `placementMark`.

### 2. Legend (Core, build step 1 — Requirement 7)

**`frontend/src/plan/legendEntries.ts`**

```ts
export interface EffectLegendEntry { effect: Effect; text: string; }

/** Effects present in a Check_Result's warnings, each with its fixed legend text, in a stable order. */
export function legendEntriesFor(warnings: readonly Pick<Warning, 'kind'>[]): EffectLegendEntry[];
```

This is a set built from `warningToEffect(w.kind)` over all warnings, deduplicated, ordered by a fixed `Effect` priority list, each paired with fixed text (the `eyes` entry text uses "enclosure", not "netted enclosure" — Requirement 7.8). The existing structure-type and Protected-marker legend entries in `PlanView.tsx` (`legendTypes`, `hasProtected`) are extended to render through the same CSS classes/swatch tokens the Plan_View itself uses (Requirement 7.7); no new swatch colours are introduced outside `theme.css`.

### 3. Theme, fog, reduced motion (Core, build step 4 — Requirements 1, 2, 3)

- `theme.css` gains a `--font-heading` gothic display font variable (with a generic fallback per 1.7) and a night palette already mostly present; colours are audited for ≥4.5:1 contrast on text tokens (`--color-text`, `--color-warnings-text`, etc.) against their backgrounds, adjusting values as needed. No new stylesheet introduces a literal colour; everything is `var(--name)` except the existing 800px breakpoint.
- A new `frontend/src/plan/FogLayer.tsx` (or an SVG `<g>` inside `PlanView`) renders behind the lot polygon, with `pointer-events: none`, `aria-hidden="true"`, and a CSS animation gated by `@media (prefers-reduced-motion: no-preference)` so the reduced-motion case naturally yields a static layer (Requirement 3.3) with no code branch needed.
- Reduced motion is read once via `window.matchMedia('(prefers-reduced-motion: reduce)')` and exposed as a small hook `frontend/src/plan/useReducedMotion.ts`; CSS `transition`/`animation` rules for anything that moves/fades/pulses are scoped under the `no-preference` media query rather than toggled by JS classes, so Requirement 3.1–3.2 hold by construction. Viewport changes (zoom/pan) always apply immediately in SVG attribute updates (no CSS transition on the pannable `<g>`), satisfying 3.4 for both motion settings; an optional transition is added only under `no-preference` if later desired.

### 4. Winter shadows (Core, build step 5 — Requirement 8)

**`src/sun/winterShadows.ts`** (new, root `src/`)

```ts
export interface StructureShadow { structureId: string; polygon: Point[]; }

/**
 * For each non-enclosure structure, the shadow polygon from shadowPolygon at the sun
 * sample with the highest altitude among 21 June's samples at the design's Location.
 * Empty polygon list when no sample is sunUp, or the structure's effective height is 0.
 */
export function winterShadowsFor(design: Design): StructureShadow[];
```

Implementation: reuse `bedSunHours`'s pattern — `locationForPostcode(design.postcode)`, `sampleSunDay(location, { year, month: 5, day: 21 })` (reusing `defaultAnalysisDates` for the year, taking its third element), pick the sample with the maximum `altitudeDeg` among samples with `sunUp === true` (if none, return `[]` for every structure); then for each `design.structures` where `!isEnclosureType(s.type)`, compute `shadowPolygon(s.polygon, resolveHeight(s), chosenSample, design.northAngle)`. This is the same `shadowPolygon` and `resolveHeight` the sun-hours path already uses (Requirement 8.5), called directly rather than reimplemented.

**`checkDesign.ts`**: add `winterShadows: winterShadowsFor(design)` to `CheckResult`. **`outputSchemas.ts`**: add a `StructureShadowSchema` and `winterShadows: z.array(StructureShadowSchema)` to `CheckResultSchema`; the existing `exact<>` check keeps the schema and type in lockstep, satisfying 8.6–8.7 (every existing field keeps its shape; TypeScript's structural typing plus the `exact` helper catches accidental removal).

**Backend**: `handleCheckDesign` in `backend/src/routes/designs.ts` needs no code change (8.8) — it forwards `extractPayload(result)` verbatim, so the new field passes through automatically once the MCP server emits it.

**Frontend**: `frontend/src/api/types.ts` gains:

```ts
// Source: src/checkDesign.ts (CheckResult.winterShadows) and src/sun/winterShadows.ts (StructureShadow)
export interface StructureShadow { structureId: string; polygon: Point[]; }
```

added to its `CheckResult` copy as `winterShadows?: StructureShadow[]` — optional, so a `CheckResult` from a stale cached response or an older backend build is still valid at the type level, which directly supports Requirement 8.11 (missing field ⇒ no Shadow_Layer, plain message, handled at render time: `checkResult?.winterShadows === undefined` renders the "winter shadows are unavailable" message instead of the Shadow_Layer group).

### 5. Season toggle and Shadow_Layer (Core, build step 5 — Requirement 9)

**`frontend/src/plan/season.ts`**

```ts
export type Season = 'summer' | 'winter';
export type SeasonAction = { type: 'toggle' } | { type: 'set'; season: Season } | { type: 'design_changed' };

/** Pure reducer: toggle flips, set forces a value, design_changed always resets to 'summer'. */
export function seasonReducer(current: Season, action: SeasonAction): Season;
export const INITIAL_SEASON: Season = 'summer';
```

`PlanView` (or a small `SeasonToggle.tsx`) uses `useReducer(seasonReducer, INITIAL_SEASON)` and dispatches `{ type: 'design_changed' }` in a `useLayoutEffect` keyed on `design?.id`. The toggle is a `role="group"` pair of buttons (or a single accessible toggle button) with `aria-pressed`, satisfying 9.8.

The Shadow_Layer is an SVG `<g>` of polygons from `checkResult.winterShadows`, rendered only `season === 'winter'`, positioned in the SVG child order after beds/lot and before labels/Effects/warning marks (9.5), with `pointer-events: none` (9.6). When Winter is selected, an extra legend row reading **"21 June, around midday"** is appended (9.7), reusing `legendEntriesFor`'s rendering slot but added by `PlanView` directly since it is season-conditional rather than warning-conditional.

### 6. Upright north label (Core, build step 2 — Requirement 10)

**`frontend/src/plan/northLabel.ts`**

```ts
export interface NorthLabelPlacement { x: number; y: number; rotation: 0; }

/** Position (beyond the arrow tip, in the arrow's direction) for the upright "N" label, for any northAngle. */
export function northLabelPlacement(northAngle: number, armLengthPx: number, labelOffsetPx: number): NorthLabelPlacement;
```

The compass arrow group still rotates by `northAngle` as today; the "N" `<text>` moves *outside* that rotated group, computed at the un-rotated point `(sin(northAngle)·dist, -cos(northAngle)·dist)` relative to the compass centre (page convention: clockwise from top), so its own `rotation` is always `0` (10.2) while its position still tracks the arrow tip for every `northAngle` (10.3, 10.5).

### 7. Label fitting (Core, build step 2 — Requirement 11)

**`frontend/src/plan/labelFitter.ts`**

```ts
export type LabelFit = 'full' | 'shortened' | 'hidden';
export interface LabelFitInput { fullLabel: string; itemSizePx: { width: number; height: number }; charWidthPx: number; }

export function fitLabel(input: LabelFitInput): { text: string; fit: LabelFit };

export interface PlacedLabel { id: string; itemAreaPx: number; boxPx: { x: number; y: number; width: number; height: number }; }
/** Among overlapping placed labels, returns the ids whose label should be hidden (smaller item loses). */
export function resolveLabelOverlaps(labels: readonly PlacedLabel[]): ReadonlySet<string>;
```

`fitLabel` measures against a conservative monospace-ish character width estimate (consistent with the existing `PLANT_LABEL_MAX` truncation approach) rather than canvas text metrics, keeping it pure and fast; `resolveLabelOverlaps` is a pure geometric overlap check (AABB intersection) that, among any mutually-overlapping cluster, keeps the largest-area item's label and hides the rest. `PlanView` calls `fitLabel` per bed/structure/plant label and then `resolveLabelOverlaps` across all currently-visible labels, hiding any id in the returned set; a hidden or shortened label keeps a `<title>` tooltip with the full name and sets `aria-label` to the full name (11.5).

### 8. Form reset, plain errors, one fetch per switch (Core, build step 2 — Requirements 12, 13, 14)

- **12**: `NewDesignForm.handleSubmit`'s success branch additionally resets `name/postcode/lotWidth/lotDepth/northAngle` to their initial values (it currently only calls `onCreated`); the failure branch is already a no-op on field state, matching 12.2.
- **13**: `frontend/src/api/errorMessage.ts` (new) extracts the status→message mapping already partly in `client.ts`'s `statusError`/`errors.ts`'s `DEFAULT_MESSAGES` into one pure function `mapErrorMessage(status, backendText)` that: never includes the literal strings `"404"` or `"not_found"` for 404s (13.1), distinguishes "design not found" vs "item not found" wording (13.2, matching Requirement 21.9's backend distinction), returns the Frontend's own message only when `backendText` is a substring/duplicate of it (13.3), and gives actionable text for 400/502/503 (13.4). `statusError` in `client.ts` is refactored to call this pure function so there is one source of truth.
- **14**: `useCheckResult` KEEPS its refetch on a new design object (Requirement 14.7). The double fetch on a design switch or new design (design id changes and the conversation resets in the same commit) is fixed by changing one thing only: the condition that decides whether to fetch (Requirement 14.8, 14.10). The hook records the design (`id` and content) for which the latest check request was issued, in a ref. On each run it calls the pure `designContentEqual(previous, next)`; it skips the request only when that returns `true`, that is, when both id and content equal those of the design behind the latest request. Everything else in the hook (response handling, `retry`, loading and error state, the effect's other dependencies) is left as it is.

  **`frontend/src/plants/designContentEqual.ts`** (Requirement 14.9)

  ```ts
  /** True only when ids are equal and beds, structures, plantPlacements, pets, location and northAngle are all deeply equal. */
  export function designContentEqual(a: Design, b: Design): boolean;
  ```

  Order of work (Requirement 14.11): (1) write the Requirement 23.9 regression test and see it pass on the current hook; (2) add `designContentEqual` with its tests; (3) switch the fetch condition; (4) re-run the regression test and the one-fetch-per-switch tests (Requirement 14.1–14.3). Because a chat reply with a changed design has different content, it still refetches, so Requirement 23.3 holds without extra code in the hook.

### 9. Design_Id_Guard (Core, cross-cutting — Requirements 14, 22, 23)

**`frontend/src/api/requestGuard.ts`**

```ts
/** True only when both the design id and the request sequence match the latest issued for that request kind. */
export function isFreshResponse(
  response: { designId: string; sequence: number },
  latest: { designId: string; sequence: number },
): boolean;
```

This single pure predicate adds the design id check to the response handling of check, design-fetch, chat, removal and clear requests (Requirements 14.4, 22.4, 23.6). In `useCheckResult` it is applied to the response together with the existing `seqRef` sequence check, and no other response handling changes (Requirement 14.10). The Conversation_Counter guard in `useChat` for chat-specific staleness remains, per the structure steering note. Each caller (`useCheckResult` for check fetches, `useChat`/App for chat and design fetches, the stretch removal/clear hooks) keeps a `useRef<number>` sequence counter per request kind, increments it when issuing a request, and calls `isFreshResponse` when a response arrives, discarding on `false`.

### 10. Zoom and pan (Core, build step 6 — Requirements 15, 16, 17)

**`frontend/src/plan/zoomMaths.ts`**

```ts
export interface Viewport { zoom: number; panX: number; panY: number; }
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 8;
export const DEFAULT_VIEWPORT: Viewport = { zoom: 1, panX: 0, panY: 0 };

/** Zooms by `factor` around the given screen point, keeping that point visually fixed. Clamped to [ZOOM_MIN, ZOOM_MAX]. */
export function zoomAround(viewport: Viewport, factor: number, screenPoint: { x: number; y: number }): Viewport;

/** Pans by a screen-pixel delta. */
export function panBy(viewport: Viewport, delta: { x: number; y: number }): Viewport;

/** Viewport that fits `box` (plan metres) into `panel` with `margin`, ignoring other content. Idempotent; returns DEFAULT_VIEWPORT for a zero-width/height box. */
export function fitViewport(box: BoundingBox, panel: PanelSize, margin: number): Viewport;
```

The existing `createPlanTransform`/`planTransformForLot` in `transform.ts` remains the single source of the *base* scale/offset (16.8); `Viewport` is composed on top: the effective `toScreen` becomes `baseToScreen` followed by `(x, y) => [(x - cx) * zoom + cx + panX, (y - cy) * zoom + cy + panY]` for a fixed anchor `(cx, cy)` (e.g., the panel centre), or equivalently folded into one combined transform function `withViewport(base, viewport)` added to `transform.ts`. `zoomAround` is defined purely in terms of `Viewport` numbers (no DOM), so it is trivially property-testable; `PlanView` wires wheel/pinch/drag/button events to call it and `fitViewport` and stores the result in a new `useViewport` hook (`frontend/src/plan/useViewport.ts`) that also resets to `fitViewport(...)` whenever `design.id` changes (15.8) and exposes `zoomIn()/zoomOut()/fit()` fixed-step helpers for the `+`/`−`/`Fit` buttons (15.3–15.5, keyboard-operable native `<button>`s, 15.9).

Marks, labels, and stroke widths stay sized in screen pixels (already how `px.skull`/`px.warningMark`/`FENCE_MIN_PX` work — they are not multiplied by the combined scale), satisfying 17.1 without new code; item geometry naturally scales because it always goes through the combined `toScreen` (17.2). The scale bar (`pickScaleBarLength`) is called with the *effective* pixels-per-metre (`baseScale * viewport.zoom`) so its displayed length stays accurate under zoom (17.3–17.4). `PlanView` re-invokes `fitLabel`/`resolveLabelOverlaps` whenever the viewport changes (17.5), and the compass, scale bar, legend, Season_Toggle, and zoom buttons are rendered as fixed-position overlay elements outside the pannable SVG `<g>` (17.6).

### 11. Stretch: selection (Requirement 18)

**`frontend/src/plan/selection.ts`**

```ts
export type SelectionTarget = { kind: 'plant' | 'bed' | 'structure'; id: string };

/** Topmost item at a plan point, in order plant > bed > structure, or null. */
export function hitTest(design: Design, planPoint: Point): SelectionTarget | null;

/** Whether `current` should be cleared given the new design (e.g., design switched, or item no longer exists). */
export function selectionStillValid(design: Design, current: SelectionTarget | null): boolean;
```

**`frontend/src/plan/selectionSizeText.ts`**

```ts
/** "W × D m (area m²)", with an "about" prefix when the shape is not a rectangle. */
export function sizeText(polygon: readonly Point[]): string;
/** Spread in metres, formatted, for a plant placement. */
export function plantSizeText(spreadMetres: number): string;
```

`PlanView` tracks `selection: SelectionTarget | null` in state, calls `hitTest` on click (empty-space clicks clear it per 18.7), clears it on `Escape` (18.8) and whenever `selectionStillValid` returns false after a design change (18.10), and renders a `SelectionPanel` showing the name and `sizeText`/`plantSizeText`. Selectable items get `tabIndex=0` and a keyboard activation handler (18.11). A drag-to-pan gesture is distinguished from a click by a small movement threshold so panning never changes selection (18.13).

### 12. Stretch: remove and clear plants (Requirements 19, 20, 21, 22)

**Root `src/operations.ts`**: new pure operation alongside `removeItem`/`addBed`:

```ts
/** Removes every plant placement; beds and structures are unchanged. No-op when there are none already. */
export function clearPlacements(design: Design): { ok: true; design: Design };
```

**Root `src/server.ts`**: a new `clear_plants` tool registered the same way as `remove_item`, using `mutate(designId, clearPlacements)`. It is **not** added to `backend/src/config.ts`'s `DEFAULT_TOOL_ALLOWLIST`, so the Groundskeeper's `tools` array (built from the allowlist in `backend/src/index.ts`) never exposes it — satisfying Requirement 21.3 by omission rather than a new exclusion list.

**`backend/src/routes/designs.ts`**: two new handlers following `handleSetPets`'s shape exactly:

```ts
export async function handleRemoveItem(c: Context, deps: { mcp: McpClientPort }): Promise<Response>;
export async function handleClearPlants(c: Context, deps: { mcp: McpClientPort }): Promise<Response>;
```

`handleRemoveItem` validates `:id` with the existing `DESIGN_ID_PATTERN`, validates `:itemId` by importing and calling the same check `validateRemoveItem` in `src/validator.ts` uses for `item_id` (extracted if necessary into a small shared exported helper so the Backend does not duplicate the regex/blank-check — Requirement 21.7), then calls `mcp.callTool('remove_item', { design_id, item_id })` directly, mapping the two 404 cases from the structured `code` of the MCP result, never from message text (21.9, 21.18): `code === 'design_not_found'` gives a 404 with a "design not found" message, and `code === 'item_not_found'` gives a 404 with a distinct "item not found" message. See "How the error code travels" below.

**How the error code travels (Requirements 21.9, 21.17–21.20).**

Findings from reading the code:

- `errorResult(message)` in `src/response.ts` returns `{ isError: true, content: [{ type: 'text', text }] }` and carries no structured field.
- The "design not found" case today is only a text convention: `loadFailure` in `src/server.ts` produces text starting with `NOT_FOUND:`, and `backend/src/mcp/designNotFound.ts` (`isDesignNotFound`) matches that prefix.
- `removeItem` in `src/operations.ts` already returns `RemoveItemFailure` with `kind: 'item_not_found'`, but `mutate` in `src/server.ts` flattens every failed operation to `errorResult(outcome.message)`, so the kind is lost.
- `McpCallResult` in `backend/src/mcp/types.ts` has `isError`, `content` and `structuredContent`, but no `_meta`. `McpClient.callTool` returns the SDK result cast to `McpCallResult` without copying fields, so any field the SDK result carries survives.
- Confirmation of Requirement 21.19's assumption: the two 404 cases already differ today (unknown design has the `NOT_FOUND:` text prefix, unknown item has no prefix), so they can be told apart. They are not yet distinguishable by a machine-readable code, which is what 21.17–21.19 require.

Design:

1. `errorResult(message, code?)` in `src/response.ts` gains an optional `code` and, when given, sets `_meta: { code }` on the `CallToolResult`. `_meta` is chosen over `structuredContent` because tool results with `isError: true` are not checked against the tool's `outputSchema` in the same way as successes, and `structuredContent` on an error would have to satisfy `designOutput`. Results without a code are unchanged, so every existing tool and test keeps its output (Requirement 21.20).
2. `mutate` takes failures of the form `{ ok: false; message: string; kind?: string }`. When `kind` is present it is passed on as `code`. `removeItem`'s `RemoveItemFailure.kind` (`'item_not_found'`) therefore becomes `_meta.code === 'item_not_found'`. The message text is unchanged.
3. `loadFailure` passes `code: 'design_not_found'` for the not-found status, and keeps the `NOT_FOUND:` text prefix so `isDesignNotFound` and its tests keep working. The `remove_item` handler returns this result, so an unknown design has a code that differs from `item_not_found` (Requirement 21.19).
4. `backend/src/mcp/types.ts` adds `_meta?: { code?: string } & Record<string, unknown>` to `McpCallResult`. A small helper `errorCode(result: McpCallResult): string | undefined` (new file `backend/src/mcp/errorCode.ts`, next to `designNotFound.ts`) returns `_meta.code` when `isError` is true and the value is a string. `handleRemoveItem` uses `errorCode` only. `handleClearPlants` keeps `isDesignNotFound`, or switches to `errorCode(...) === 'design_not_found'`; both give the same answer because step 3 keeps both signals.
5. Risk to check first: a test with the real MCP SDK client against `createServer` (in-process transport) asserts that `_meta.code` survives the round trip for both `remove_item` failures. If it does not, the fallback is `structuredContent: { code }` on the error result, with the same helper reading it. `handleClearPlants` validates `:id`, calls `clear_plants`, and returns its (possibly unchanged) Design with 200 (21.2, 21.11). Both reuse `withTimeout`/`MCP_CALL_TIMEOUT_MS`/`toErrorBody` exactly as the existing handlers do for 503/502 parity (21.14–21.16). Both routes are registered in `backend/src/app.ts` next to the existing design routes.

**Frontend**: `frontend/src/api/client.ts` gains `removeItem(designId, itemId)` and `clearPlants(designId)`; `frontend/src/plan/SelectionPanel.tsx` gets a "Remove" button and `frontend/src/plan/ConfirmDialog.tsx` (new, generic) handles the bed/enclosure confirmation text, counting plants-in-bed and beds-losing-protection with two small pure helpers (`plantsInBed(design, bedId)`, `bedsProtectedBy(design, enclosureId)`) that are the literal filter-counts described in Requirement 19.10. A "Clear plants" button lives in the header or Plan_View toolbar, disabled when `design.plantPlacements.length === 0` (20.2). After any successful removal/clear response, the same Design_Id_Guard (component 9) gates applying the result, the design is replaced, and the check is refetched once (22.1–22.2); if the removed item was the current Selection, `selectionStillValid` clears it (22.5, reusing component 11's function).

### 13. Chat refresh diagnostic and fix (Core, build step 3 — Requirement 23)

**Regression test first (Requirements 23.9–23.11, 14.11).** Before `useCheckResult` is touched, write `frontend/src/App.chatRefresh.regression.test.tsx`. It renders `App` (or a narrow harness around `useChat` + `useCheckResult` + `WarningsPanel`) with a mocked `postChat` and a mocked check endpoint, and has four cases: a removal reply, a pets-change reply, a placement reply, and a generic reply whose `design` differs from the current one. In each, the reply carries a changed design, the mocked check endpoint returns the matching new `CheckResult`, and the test asserts the Warnings_Panel shows the new warnings after the reply resolves. It must pass against the current code. The same test must pass after the Requirement 14 fetch-condition change.

**Diagnostic tests (examples, written alongside the regression test):**

- `backend/test/chat.finalGetDesignFails.test.ts` (new): a fake `McpClientPort` whose `get_design` succeeds on the first call (used for the system prompt lookup) and fails on the second (the post-loop lookup in `handleChat`). Asserts the route still returns 200 with `design: null` and a logged failure — this is the *existing* documented behaviour, confirming hypothesis A's precondition is reachable, not that it is *the* cause of the reported staleness.
- `frontend/src/App.staleAfterChat.test.tsx` (new): a variant of the regression test with a chat request still in flight when the conversation counter changes, to exercise hypothesis B. The "response has `design`" paths are already covered by the regression test; if they pass on today's code, hypothesis B is ruled out for them, which leaves the `design: null` path (hypothesis A) or the model not calling `remove_item` (hypothesis D, out of scope for frontend code).
- These tests are run with `npm test` (single run) (no manual repro steps, per the user's instruction and Requirement 24.7). Results are appended to `requirements.md`'s "Chat refresh root cause" section: which hypotheses the tests confirmed reachable, which they ruled out, and which remain genuinely open (most likely D, which needs a live model and cannot be settled by unit tests).

**Fix**, written after the regression and diagnostic tests run (it does not touch `useCheckResult`'s refetch on a new design object):

**`frontend/src/chat/designChangeDetection.ts`**

```ts
export const DESIGN_CHANGING_TOOLS = ['create_design', 'add_bed', 'add_structure', 'place_plant', 'remove_item', 'set_pets'] as const;
/** True iff at least one record has status 'ok' and a name in DESIGN_CHANGING_TOOLS. */
export function changedDesign(toolCalls: readonly ToolCallRecord[]): boolean;
```

`useChat` (or `App`'s chat-completion handler) is extended: on a chat response, if `response.design !== null`, replace the design (23.3); this is today's behaviour, and the check refetch comes from `useCheckResult` seeing a new design with different content, so no second fetch is issued from `useChat`; if `response.design === null` and `changedDesign(response.toolCalls)` is true, issue `getDesign(designId)` followed by one check refetch (23.4, covering hypothesis A directly regardless of whether it was *the* confirmed cause); if the post-chat check fetch fails, surface a plain error with Retry and do not keep showing the old `CheckResult` (23.8) — `useCheckResult`'s existing `error` state already supports this once it is triggered by the new retry path. All of these responses pass through the Design_Id_Guard (23.6).

### 14. Chat tool steps (Core, build step 2 — Requirement 28)

Current code (read): `ChatPanel.tsx` exports a `toolLabel` that covers five tools and falls back to the raw name, shows every step as "✓ Label (ok)" in an always-open `<ul aria-label="Tool steps">`, and shows steps only on the last assistant message from a single `toolSteps` value in `useChat`, reset on every send. This is replaced.

**`frontend/src/chat/toolLabel.ts`** (pure, no React; moved out of `ChatPanel.tsx`)

```ts
export const FALLBACK_TOOL_LABEL = 'Used a tool';
/** Total, deterministic. Own-property lookup so 'constructor' and '__proto__' fall back. */
export function toolLabel(name: string): string;
```

Table (Requirement 28.2): `get_design` "Looked at the design", `create_design` "Created a design", `add_bed` "Added a bed", `set_pets` "Updated the pets", `add_structure` "Added a structure", `remove_item` "Removed an item", `suggest_plants` "Found plants", `place_plant` "Placed a plant", `check_design` "Checked the design", `list_designs` "Listed designs". Lookup uses a `Map` or `Object.hasOwn`, so inherited keys never match. `ChatPanel` imports it from here and no other Tool_Label source remains (28.1).

**`frontend/src/chat/stepSummary.ts`** (pure)

```ts
/** "1 step" for 1, "N steps" otherwise (callers only render it when N >= 1). */
export function stepCountText(count: number): string;
export interface StepSummaryInfo { text: string; lastFailed: boolean; }
/** Returns null for an empty list (no summary shown). lastFailed is true iff the LAST step has status 'error'. */
export function summariseSteps(steps: readonly ToolCallRecord[]): StepSummaryInfo | null;
```

An earlier failed step followed by an `ok` last step gives `lastFailed: false` (28.23).

**Per-reply storage (28.26–28.29).** `conversation.ts` keeps its pure reducer. The message type becomes a Frontend-only `ConversationMessage = ChatMessage & { toolCalls?: ToolCallRecord[] }`, and the `receive_reply` action gains an optional `toolCalls`. A pure `toWireMessages(messages): ChatMessage[]` maps each message to `{ role, content }` only, and `useChat.send` uses it to build the `POST /api/chat` body, so the wire shape and the Backend do not change (28.27). The separate `toolSteps` state in `useChat` is removed. `reset` already empties `messages`, which discards all stored steps (28.28). A stale response never dispatches `receive_reply`, so it stores none (28.29). `ChatPanel` reads `m.toolCalls` for each assistant message, so a new user message leaves earlier summaries unchanged (28.26).

**`frontend/src/chat/ToolStepsSummary.tsx`** (component, one per reply)

- Local `useState(false)` for expanded, so each summary is independent (28.21) and starts collapsed (28.17).
- Renders nothing when `summariseSteps` returns `null` (28.10).
- A `<button type="button" aria-expanded={expanded}>` (a native button gives Enter and Space for free, 28.14–28.15) containing an `aria-hidden` "▸" or "▾" (28.16), the `text` ("1 step", "N steps"), and, when `lastFailed`, a visually-hidden "last step failed" (28.25).
- When expanded, a `<ul>` of every step in order, errors included (28.18, 28.20). Each `<li>` has an `aria-hidden` "✓" or "✗", the `toolLabel`, and a visually-hidden "succeeded" or "failed" (28.6, 28.7). The failed row also uses the "✗" mark so it differs by more than colour (28.8). The text "(ok)" and "(error)" is gone.
- Class `chat-panel__steps-toggle--failed` is set only when `lastFailed` (28.22–28.23), whether collapsed or expanded.

**Colour tokens (28.22, 28.24).** `theme.css` gets two chat-specific tokens next to the existing chat styling: `--color-chat-steps-ok: var(--color-text-muted)` and `--color-chat-steps-failed: var(--color-error)`. `--color-error` already exists and is a warning-red used by `ChatPanel.css` for failed steps. The aliases give the Requirement 1.5 contrast audit one named place to check against the chat panel background, and let the night palette change them without editing `ChatPanel.css`. `ChatPanel.css` uses `var(--name)` only. A visually-hidden utility class (clip-rect pattern) is added to `ChatPanel.css`, and uses no colour.

**Reduced motion (28.30).** Any expand/collapse transition in `ChatPanel.css` is declared only inside `@media (prefers-reduced-motion: no-preference)`; by default the list simply appears. Content is identical in both modes.

**Tests replaced (28.31).** In `ChatPanel.test.tsx` and any `useChat` test, remove the assertions on "(ok)"/"(error)" text, on the `Tool steps` list label, on `toolLabel` returning the raw name for unknown tools, and on steps showing only for the last reply. Replace them with: one summary per reply with steps and none for zero steps; "1 step" and "N steps"; collapsed by default and `aria-expanded` toggling with click, Enter and Space; independent summaries; failed summary has the failed class and "last step failed" text only when the last step failed; errors appear in the expanded list with "failed" text; earlier replies keep their summary after a new message; reset and stale response store no steps; the request body contains only `role` and `content`.

## Data Models

```ts
// root src/checkDesign.ts
export interface StructureShadow { structureId: string; polygon: Point[]; }
export interface CheckResult {
  beds: BedCheck[];
  warnings: Warning[];
  unknownPlantIds: string[];
  plants: Record<string, { commonName: string; botanicalName: string }>;
  location: Location;
  winterShadows: StructureShadow[]; // new
}

// frontend/src/api/types.ts (hand-kept copy, comment naming the source files)
export interface StructureShadow { structureId: string; polygon: Point[]; }
export interface CheckResult {
  // ...existing fields...
  winterShadows?: StructureShadow[]; // optional: absent ⇒ no Shadow_Layer (Req 8.11)
}

// frontend/src/plan/zoomMaths.ts
export interface Viewport { zoom: number; panX: number; panY: number; }

// frontend/src/plan/season.ts
export type Season = 'summer' | 'winter';

// frontend/src/plan/selection.ts
export type SelectionTarget = { kind: 'plant' | 'bed' | 'structure'; id: string };

// frontend/src/api/requestGuard.ts
export interface RequestTag { designId: string; sequence: number; }

// frontend/src/chat/conversation.ts (Frontend-only; stripped to { role, content } before POST /api/chat)
export type ConversationMessage = ChatMessage & { toolCalls?: ToolCallRecord[] };

// frontend/src/chat/stepSummary.ts
export interface StepSummaryInfo { text: string; lastFailed: boolean; }

// backend/src/mcp/types.ts (McpCallResult gains)
//   _meta?: { code?: string } & Record<string, unknown>
// MCP error codes used by remove_item: 'item_not_found' | 'design_not_found'
```

No change to the persisted `Design` shape anywhere in this feature — `winterShadows` is a derived field of `check_design`'s *output*, not of the stored Design, and `clear_plants` produces an ordinary `Design` via the existing save path.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: warningToEffect is total, exact, and deterministic

For all `WarningKind` values `k`, `warningToEffect(k)` returns exactly one `Effect`, the mapping matches the fixed table (`pet_toxic→skull`, `pet_unlisted→bang`, `scorch→wilt`, `sulk→ghost`, `possum→eyes`, `crowding→bang`), and calling it twice with the same `k` returns the same `Effect`.

**Validates: Requirements 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8**

### Property 2: Plant_Fill priority

For all non-empty lists of `WarningKind` values, `plantFillFor` returns exactly one `PlantFill`; if the list contains `scorch`, the result is `brown` regardless of whether `sulk` is also present or how many times either appears or in what order; if the list contains `sulk` but not `scorch`, the result is `ghost`; if it contains neither, the result is `normal`.

**Validates: Requirements 5.3, 5.4, 5.6, 5.10**

### Property 3: tooltip text contains every warning's message and detail

For all lists of warnings on a placement, `warningTooltipText` returns a string that contains every `message` in the list as a substring, and contains every `detail` that is present as a substring.

**Validates: Requirements 6.1, 6.2**

### Property 4: legend entries are exactly the effects present

For all lists of warnings, the set of `effect` values in `legendEntriesFor(warnings)` equals the set `{ warningToEffect(w.kind) | w in warnings }`, with no duplicates and no extra entries.

**Validates: Requirements 7.1, 7.2**

### Property 5: winterShadows excludes enclosures and matches shadowPolygon at the highest-altitude 21 June sample

For all designs, `winterShadowsFor(design)` contains exactly one entry per non-enclosure structure (no entry for any structure whose type is `netted_enclosure`, `shade_house`, or `glasshouse`), and for each such entry, its polygon equals `shadowPolygon(structure.polygon, resolveHeight(structure), sample, design.northAngle)` where `sample` is the one among 21 June's `sunUp` samples with the greatest `altitudeDeg` (or, when no sample is `sunUp`, every entry's polygon is `[]`).

**Validates: Requirements 8.2, 8.4, 8.5, 8.12**

### Property 6: season reducer always yields a valid season, and design_changed always resets to summer

For all current `Season` values and `SeasonAction` values, `seasonReducer` returns `'summer'` or `'winter'`; for all current `Season` values, `seasonReducer(current, { type: 'design_changed' })` returns `'summer'`; and for all current values, `seasonReducer(seasonReducer(current, { type: 'toggle' }), { type: 'toggle' })` returns `current`.

**Validates: Requirements 9.9, 9.10**

### Property 7: north label is always upright and at a constant distance

For all `northAngle` values from 0 to 359, `northLabelPlacement(northAngle, armLengthPx, labelOffsetPx).rotation` is `0`, and the Euclidean distance from the compass centre to the returned position is the same for every `northAngle` (given fixed `armLengthPx`/`labelOffsetPx`).

**Validates: Requirements 10.2, 10.3, 10.5**

### Property 8: label fitting is deterministic, prefers full over shortened over hidden correctly, and never lengthens

For all `LabelFitInput` values, calling `fitLabel` twice returns the same result; when the full label's measured width fits the item, the result is `full`; when it does not fit but the shortened form does, the result is `shortened`; when neither fits, the result is `hidden`; and the shortened text's length never exceeds the full label's length.

**Validates: Requirements 11.2, 11.3, 11.4, 11.7, 11.8**

### Property 9: label overlap resolution always keeps the larger item

For all sets of placed labels with at least one overlapping pair, every id in the set returned by `resolveLabelOverlaps` belongs to an item that has smaller `itemAreaPx` than at least one item it overlaps with, and no id with strictly the largest `itemAreaPx` in its overlap cluster is ever included.

**Validates: Requirements 11.6**

### Property 10: error message mapping never leaks raw status tokens and never duplicates backend text

For all backend text strings and status codes in `{400, 404, 502, 503}`, `mapErrorMessage(status, backendText)` does not contain the literal substrings `"404"` or `"not_found"` when `status` is 404, and when `backendText` is empty or already contains the Frontend's default phrase for that status, the result does not contain the Frontend phrase twice.

**Validates: Requirements 13.1, 13.2, 13.3, 13.4**

### Property 11: Design_Id_Guard accepts only on a double match

For all pairs of `RequestTag` values `response` and `latest`, `isFreshResponse(response, latest)` is `true` if and only if `response.designId === latest.designId` and `response.sequence === latest.sequence`.

**Validates: Requirements 14.4, 14.6, 22.4, 23.6**

### Property 12: zoom keeps the anchored plan point under the pointer

For all viewports, pointer positions, and zoom factors that do not hit the `ZOOM_MIN`/`ZOOM_MAX` clamp, let `p` be the plan point at the pointer before zooming; after `zoomAround(viewport, factor, pointer)`, converting `p` back to screen coordinates under the new viewport yields the same pointer position, within floating-point tolerance.

**Validates: Requirements 16.2**

### Property 13: zoom factor is always within range

For all viewports and requested zoom factors, the `zoom` field of the result of `zoomAround` lies within `[ZOOM_MIN, ZOOM_MAX]` inclusive.

**Validates: Requirements 16.3**

### Property 14: zoom in then out round-trips when not clamped

For all viewports, pointer positions, and factors `f` such that neither `zoomAround(v, f, p)` nor the subsequent `zoomAround(., 1/f, p)` is clamped, applying both in sequence returns a viewport equal to the original within floating-point tolerance.

**Validates: Requirements 16.4**

### Property 15: Fit keeps every lot vertex inside the panel, and is idempotent

For all non-degenerate bounding boxes and panel sizes, every vertex of the box, after `fitViewport` is applied and the combined transform is used, maps to a point within `[0, panel.width] x [0, panel.height]`; and `fitViewport` applied to the viewport that resulted from `fitViewport` returns an equal viewport.

**Validates: Requirements 16.5, 16.6**

### Property 16: degenerate lot boundary yields the default viewport

For all bounding boxes with zero width or zero height, `fitViewport` returns `DEFAULT_VIEWPORT`.

**Validates: Requirements 16.7**

### Property 17: hit testing always prefers plant, then bed, then structure, among overlapping items

For all designs and plan points, if `hitTest` returns a non-null target, no item of a higher-priority kind (plant over bed, bed over structure) that also contains that point exists in the design; and `hitTest` returns `null` only when no plant, bed, or structure contains the point.

**Validates: Requirements 18.1, 18.9**

### Property 18: selection size text never exceeds its "about" qualifier incorrectly

For all closed polygons, `sizeText` includes the prefix `"about "` if and only if the polygon is not an axis-aligned rectangle (within tolerance); and the `W × D m (area m²)` numbers in the text are computed from the polygon's bounding box.

**Validates: Requirements 18.4, 18.5**

### Property 19: plants-in-bed and beds-losing-protection counts match the literal definition

For all designs and bed ids, `plantsInBed(design, bedId)` equals the number of `plantPlacements` whose `bedId` equals the given id; for all designs and enclosure ids, `bedsProtectedBy(design, enclosureId)` equals the number of `beds` whose `enclosureId` equals the given id. Both are `0` when there are no matches.

**Validates: Requirements 19.4, 19.5, 19.8, 19.9, 19.10**

### Property 20: clearPlacements removes exactly the plant placements, and is idempotent

For all designs, `clearPlacements(design).design` has the same `beds` and `structures` (deep-equal, same order) as `design`, and `plantPlacements` is `[]`; applying `clearPlacements` to a design whose `plantPlacements` is already `[]` returns a design deep-equal to the input (beyond object identity).

**Validates: Requirements 20.6, 21.1, 21.2**

### Property 21: design-changing tool detection matches the literal definition

For all lists of `ToolCallRecord`, `changedDesign(toolCalls)` is `true` if and only if at least one record has `status === 'ok'` and `name` in `DESIGN_CHANGING_TOOLS`.

**Validates: Requirements 23.7**

### Property 22: new-warning detection is exactly the set difference by placementId and kind

For all pairs of warning lists `previous` and `next`, the set of `(placementId, kind)` pairs returned as "new" equals `{ (w.placementId, w.kind) | w in next } minus { (w.placementId, w.kind) | w in previous }`.

**Validates: Requirements 25.5**

### Property 23: design content comparison reports "unchanged" only for equal designs

For all designs `d`, `designContentEqual(d, d)` is `true` and `designContentEqual(d, structuredClone(d))` is `true`; for all designs `d` and any single change to its id, beds, structures, plantPlacements, pets flag, location or `northAngle`, `designContentEqual(d, changed)` is `false`; and `designContentEqual(a, b) === designContentEqual(b, a)`.

**Validates: Requirements 14.8, 14.9**

### Property 24: toolLabel is total and deterministic

For all strings `s`, including the empty string, `constructor`, `__proto__` and `toString`, `toolLabel(s)` does not throw, returns a non-empty string, and returns the same string when called twice with `s`.

**Validates: Requirements 28.4, 28.5**

### Property 25: toolLabel maps registered tools to their label and everything else to the fallback

For all strings `s`, `toolLabel(s)` equals the table label of `s` when `s` is one of the ten registered tool names, and equals `"Used a tool"` otherwise.

**Validates: Requirements 28.1, 28.2, 28.3**

### Property 26: step summary count text and last-step rule

For all lists of `ToolCallRecord` with at least one element, `summariseSteps(steps).text` is `"1 step"` when the length is 1 and `"N steps"` with `N` equal to the length otherwise, and `lastFailed` is `true` if and only if the last element has status `error`, whatever the statuses of earlier elements; for the empty list `summariseSteps` returns `null`.

**Validates: Requirements 28.9, 28.10, 28.11, 28.12, 28.13, 28.22, 28.23, 28.25**

### Property 27: wire messages carry only role and content

For all lists of `ConversationMessage`, `toWireMessages` returns a list of the same length and order in which every element has exactly the keys `role` and `content`, with the original values.

**Validates: Requirements 28.27**

## Error Handling

- **MCP/server errors** (winter shadows, clear_plants): follow the existing `guard`/`mutate` pattern in `src/server.ts` — unexpected exceptions become an `Internal error` `CallToolResult`; `winterShadowsFor` itself cannot throw for a well-formed `Design` (it is pure arithmetic over existing validated structures), so no new error path is introduced in `checkDesign`.
- **Backend routes** (`DELETE /items/:itemId`, `POST /clear-plants`): mirror `handleSetPets`/`handleCheckDesign` exactly — malformed design id → 400 before any MCP call; MCP unavailable → 503; MCP timeout/throw → 502 with `CALL_FAILED_MESSAGE`; design not found → 404 with a design-specific message; item not found (remove only) → 404 with a distinct item-specific message; success → 200 with the updated Design. All error bodies use the shared `toErrorBody` shape (Requirement 21.16).
- **Frontend network errors**: unchanged `ApiError` kinds (`bad_request`, `not_found`, `bad_gateway`, `unavailable`, `network`, `unreadable`) continue to drive `mapErrorMessage`; new call sites (`removeItem`, `clearPlants`) reuse the existing `request<T>` helper in `client.ts`, so no new error classification is needed.
- **Error codes from MCP**: a `remove_item` result with `isError` and no recognised `_meta.code` (for example validation failures, or an older server) is treated as a generic MCP failure: 502 with `CALL_FAILED_MESSAGE`. The Backend never falls back to matching message text for the two 404 cases (Requirement 21.18).
- **Unknown tool names in chat**: `toolLabel` returns "Used a tool", so a new or renamed tool never shows a raw name or throws.
- **Stale/guarded responses**: discarded silently by `isFreshResponse` — this is not a user-visible error, it is the correct behaviour of ignoring a response that no longer corresponds to the current design/request.
- **Missing `winterShadows` field**: treated as a normal, non-error condition (Requirement 8.11) — the Plan_View shows a plain status message rather than an error state.
- **Chat post-turn check-fetch failure** (Requirement 23.8): surfaced through `useCheckResult`'s existing `error`/`retry` contract; the Warnings_Panel's existing error branch (`WarningsPanel.tsx`) already renders a message and a Retry button, so no new UI error state is introduced, only a new trigger path into the existing one.

## Testing Strategy

**Unit and example-based tests** cover: UI rendering/composition for every requirement marked "no" or "example" in the prework (theme/contrast, fog aria/pointer-events, reduced-motion CSS scoping, Legend swatch fidelity and wording, Season_Toggle keyboard/ARIA and conditional rendering, form reset on success/failure, one-fetch-per-switch call counting with a mocked `fetch`, zoom/pan event wiring (wheel/pinch/drag/buttons), scale bar display, label re-fit on viewport change, fixed-overlay positioning, Selection_Panel outline/keyboard reachability, remove/clear confirm-dialog flows and focus management, Backend route branches for the two new endpoints and the `clear_plants` tool's allowlist exclusion, chat orchestration branches, reveal-animation timing, and Day/Night storage restore). These follow the existing patterns already in the repo (e.g. `PlanView.test.tsx`, `NewDesignForm.test.tsx`, `designs.routes.test.ts`, `chat.route.test.ts`).

**Property-based tests** (fast-check, already a frontend devDependency; the root `src/` already uses `fast-check` per its many `*.property.test.ts` files) implement each Correctness Property above as a single property test. Run counts follow Requirement 24.10 and 24.11: `numRuns: 20` for any property that builds a Design or calls the sun engine (Windows timeouts), `numRuns: 100` for small pure functions that do neither. Each test is tagged with a comment:

`// Feature: haunted-ui, Property N: <property text>`

Each lives next to the pure function it tests, per the repo convention (e.g. `warningToEffect.property.test.ts` beside `warningToEffect.ts`). Generators:

- `WarningKind`/`Effect`: `fc.constantFrom(...)` over the fixed literal arrays.
- Warnings/tool-call lists: `fc.array(fc.record({...}))` with constrained string/enum fields.
- Viewports/zoom factors/pointer positions: `fc.record` of bounded `fc.float`s, with a `fc.float({ min: ZOOM_MIN, max: ZOOM_MAX })` style constraint for anything that must avoid the clamp boundary in round-trip properties (Property 14), using a filter or a narrowed range rather than a post-hoc retry.
- Designs (for `winterShadowsFor`, `hitTest`, `plantsInBed`, `bedsProtectedBy`, `clearPlacements`): built from existing arbitraries already used by root `src/operations.*.property.test.ts` and `src/server.*.property.test.ts`, reused rather than reinvented, to stay consistent with the Disk-Touching-Tests-Windows-Conventions memory (these tests are all pure/in-memory, no filesystem, so that memory's concerns do not apply here).
- Strings for Property 24: `fc.oneof(fc.string(), fc.constantFrom('constructor', '__proto__', 'toString', 'hasOwnProperty', ''), fc.constantFrom(...registeredToolNames))`.
- Tool-call lists for Property 26: `fc.array(fc.record({ name: fc.string(), status: fc.constantFrom('ok', 'error') }), { minLength: 1 })`.
- Locations/dates for Property 5: reuse the existing `location.ts`/`sunPosition.ts` test fixtures and generators from `src/sun/*.property.test.ts` rather than writing new ones, since the sun-sample generation logic is already covered there — this property only needs to generate *designs* (postcode, structures, northAngle) and feed them through the real `locationForPostcode`/`sampleSunDay`.

**Property run counts (`numRuns`):**

| Property | numRuns | Reason |
|---|---|---|
| 1 warningToEffect, 2 plantFill, 3 tooltip, 4 legend | 100 | small pure functions over warning kinds |
| 5 winterShadows | 20 | builds Designs and calls the sun engine |
| 6 season reducer, 7 north label, 8 label fit, 9 label overlap | 100 | small pure functions |
| 10 error message mapping, 11 Design_Id_Guard | 100 | small pure functions |
| 12–16 zoom maths | 100 | numeric pure functions, no Design |
| 17 hitTest | 20 | builds Designs |
| 18 sizeText | 100 | polygon only, no Design |
| 19 plantsInBed / bedsProtectedBy | 20 | builds Designs |
| 20 clearPlacements | 20 | builds Designs |
| 21 changedDesign, 22 new-warning detection | 100 | small pure functions |
| 23 designContentEqual | 20 | builds Designs |
| 24–27 toolLabel, stepSummary, toWireMessages | 100 | small pure functions, no Design |

**Regression and diagnostic tests** (Requirement 23.9–23.11, see Components item 13): the regression test is written first and passes on the current `useCheckResult` before the hook is touched (Requirement 14.11). It must pass again after the fetch-condition change. Diagnostic tests are example-based, run with `npm test` (single run), and kept afterwards. Additional example tests: `useCheckResult` sends exactly one check request on a design switch and on a new design, still refetches when a new design object with different content arrives, and skips the request only when id and content are unchanged; the backend `DELETE` route returns the right 404 for `_meta.code` `item_not_found` and `design_not_found`, and does not return 404 for a result whose message text says "not found" but has no code; an in-process MCP SDK client round trip shows `_meta.code` survives for both `remove_item` failures; and the existing `designNotFound` tests still pass.

**Non-goals for PBT**: CSS/contrast/ARIA checks, exact wording, animation timing, and route-branch wiring are deliberately left as example-based tests per the prework's "no"/"example" classifications — their input spaces are small and fixed, and 100-iteration randomisation would not find more bugs than a handful of representative cases.
