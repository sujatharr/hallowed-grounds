# Design Document

## Overview

This feature extends the Hallowed Grounds MCP server, the backend groundskeeper, and the existing web app's `PlanView` (`frontend/src/plan/PlanView.tsx`) with obstacles and wildlife enclosures. It also adds an optional structure `height` in metres, stored and shown only; shade calculations are out of scope.

The central design decision is that **`enclosureId` is never trusted data** — it is always a derived view, computed fresh by a single pure function (`withDerivedEnclosureIds`) from a Design's `structures` and `beds`. This function runs in exactly two places: when a Design is loaded from disk (`DesignStore.load`), and nowhere else is needed because every tool result and resource read goes through `store.load`. Every `Operations` function (`addBed`, `addStructure`, `removeItem`) also runs the deriver on the Design it returns, so a caller never observes a stale `enclosureId` even mid-mutation, and the invariant (Requirement 5.4) holds after every successful sequence of operations. This keeps the geometry rules (lot containment, overlap, containment-for-enclosures) in one place — the pure functions already in `src/operations.ts`, built on `containedIn` and `sharesInterior` in `src/geometry.ts` — and keeps `enclosureId` a pure read model, so storage format changes (Requirement 1.4, 5.5) can never corrupt behaviour.

**Sequencing note:** the web app exists and works. `PlanView` currently draws the lot boundary, beds, scale bar and compass arrow and ignores `structures`. Requirements 12 to 15 extend that component, `frontend/src/styles/theme.css`, `frontend/src/plan/PlanView.css` and the frontend's own copy of the wire types in `frontend/src/api/types.ts`. The frontend never imports from outside `frontend/`, so it keeps its own copy of the type and height-default logic. The MCP server and backend work (Requirements 1 to 11 and the server side of 15) can proceed independently of the frontend work, and the frontend work needs only the final `Structure` wire shape.

## Architecture

Three subsystems change, each already identified in the requirements:

```mermaid
flowchart TB
    subgraph Server["Repo-root src/ (MCP server)"]
        T[types.ts: StructureType, Bed.enclosureId, Structure.height]
        H[structureHeight.ts: defaultHeightFor, resolveHeight]
        S[schema.ts: StructureTypeSchema, BedSchema]
        G[geometry.ts: containedIn, sharesInterior — unchanged]
        O[operations.ts: addBed, addStructure, removeItem]
        D[deriveEnclosures.ts: withDerivedEnclosureIds]
        V[validator.ts: validateAddStructure]
        Srv[server.ts: add_structure tool, updated descriptions]
        St[store.ts: load applies deriver]
        T --> S --> St
        H --> S
        H --> O
        G --> O
        D --> O
        D --> St
        O --> Srv
        V --> Srv
    end
    subgraph Backend["backend/"]
        CFG[config.ts: DEFAULT_TOOL_ALLOWLIST]
        Loop[agent/loop.ts: designId guard — unchanged, name-agnostic]
        Prompt[claude/systemPrompt.ts: buildSystemPrompt]
        Evals[evals.md]
    end
    subgraph Web["frontend/ (existing app)"]
        FT[api/types.ts: Structure.height, new StructureType values]
        FH[plan/structureHeight.ts: frontend copy of defaults]
        Theme[styles/theme.css: structure + enclosure + marker vars]
        Plan[plan/PlanView.tsx: structure styles, mesh, marker, legend, tooltip]
        FT --> Plan
        FH --> Plan
    end
    Srv -->|get_design, add_bed, add_structure, remove_item| CFG
    CFG --> Loop --> Prompt
    Srv -->|Design JSON over /api| Plan
```

### Why the deriver lives at the load boundary, not inside every tool handler

`server.ts`'s `mutate()` helper already funnels every mutating tool (`add_bed`, `add_structure`, `remove_item`) through `store.load` → pure `op()` → `store.save`. If `store.load` always returns a Design with correct `enclosureId`s, and every pure `Operations` function preserves that correctness on its own output (Requirement 5 properties below), then `okResult(outcome.design)` is always correct without the server needing to call the deriver a second time. `get_design` and the `design://{id}` resource also go through `store.load`, so they are covered automatically. The one place the deriver must be called explicitly inside `Operations` is after geometry changes to `structures` — `addStructure` and `removeItem` recompute `enclosureId` on the Beds of the Design they return, because adding/removing an Enclosure changes which Beds are contained. `addBed` recomputes only the new Bed's `enclosureId` (the existing Beds cannot be affected, since none of their geometry changed — Requirement 5.7's analogue holds trivially for `addBed`).

## Components and Interfaces

### `src/types.ts`

```ts
export type ObstacleType =
  | 'house' | 'shed' | 'fence' | 'water_tank' | 'compost_bin' | 'patio' | 'path' | 'seating';
export type EnclosureType = 'netted_enclosure' | 'shade_house' | 'glasshouse';
export type StructureType = ObstacleType | EnclosureType;

export const OBSTACLE_TYPES: readonly ObstacleType[] = [
  'house', 'shed', 'fence', 'water_tank', 'compost_bin', 'patio', 'path', 'seating',
];
export const ENCLOSURE_TYPES: readonly EnclosureType[] = [
  'netted_enclosure', 'shade_house', 'glasshouse',
];

export function isEnclosureType(t: StructureType): t is EnclosureType {
  return (ENCLOSURE_TYPES as readonly string[]).includes(t);
}

export interface Bed {
  id: string;
  name: string;
  polygon: Point[];
  surface: Surface;
  enclosureId?: string; // derived; see withDerivedEnclosureIds
}

export interface Structure {
  id: string;
  name: string;
  type: StructureType;
  polygon: Point[];
  height?: number; // metres, 0..30; optional so legacy files load unchanged
}
```

`isEnclosureType` is the single source of truth for the Obstacle/Enclosure split (Requirement 1.2); `operations.ts` and the `server.ts` tool descriptions import it rather than re-deriving the list. The web app does not import it, because the frontend never imports from outside `frontend/`. It uses its own `styleGroupFor` in `frontend/src/plan/structureStyle.ts`, which is kept in step with the Enclosure_Type list by hand. A frontend test asserts that `netted_enclosure`, `shade_house` and `glasshouse` map to the `enclosure` group.

### `src/structureHeight.ts` (new): height limits and defaults

```ts
export const MIN_STRUCTURE_HEIGHT = 0;
export const MAX_STRUCTURE_HEIGHT = 30;

export const DEFAULT_HEIGHTS: Readonly<Record<StructureType, number>> = {
  house: 5, shed: 2.5, fence: 1.8, glasshouse: 2.5, shade_house: 2.5,
  netted_enclosure: 2, water_tank: 2, compost_bin: 1, seating: 0.5, patio: 0, path: 0,
};

export function defaultHeightFor(type: StructureType): number {
  return DEFAULT_HEIGHTS[type];
}

/** Stored height, else the default for the type, else 0 for an unknown type. */
export function resolveHeight(s: { type: string; height?: number }): number {
  return s.height ?? (DEFAULT_HEIGHTS as Record<string, number | undefined>)[s.type] ?? 0;
}
```

`Record<StructureType, number>` makes the compiler fail when a type is added without a default. The range is 0 to 30 inclusive because three types default to 0, and a default must itself be a valid height. The frontend gets a copy of this file at `frontend/src/plan/structureHeight.ts`, with a header comment naming `src/structureHeight.ts` as its source (the same convention as `frontend/src/api/types.ts`). Only `resolveHeight` and the table are needed there, and the frontend widens the table key to `string` because the server may send a type the frontend does not know.

### `src/schema.ts`

```ts
export const ObstacleTypeSchema = z.enum([
  'house', 'shed', 'fence', 'water_tank', 'compost_bin', 'patio', 'path', 'seating',
]);
export const EnclosureTypeSchema = z.enum(['netted_enclosure', 'shade_house', 'glasshouse']);
export const StructureTypeSchema = z.union([ObstacleTypeSchema, EnclosureTypeSchema]);

export const StructureSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  type: StructureTypeSchema,
  polygon: PolygonSchema,
  height: z.number().min(MIN_STRUCTURE_HEIGHT).max(MAX_STRUCTURE_HEIGHT).optional(),
});

export const BedSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  polygon: PolygonSchema,
  surface: SurfaceSchema,
  enclosureId: z.string().min(1).optional(),
});
```

`StructureSchema.height` is also `optional()` and not defaulted, so a file with no heights parses unchanged (Requirement 15.7). `z.number()` already rejects `NaN` and infinities, and the range check makes a stored height outside 0 to 30 `corrupt`, the same as any other invalid field (Requirement 15.6). Unlike `enclosureId`, `height` is real data, so schema validation of it is correct.

`BedSchema.enclosureId` is `optional()`, not defaulted, so a stored file with no `enclosureId` parses straight through (Requirement 1.4) — the Enclosure_Deriver fills it in at `store.load`, not the schema. `DesignSchema`'s existing `superRefine` for duplicate/dangling ID checks is **not** extended to validate `enclosureId` against `structures`: Requirement 5.5 requires a file with a wrong or dangling `enclosureId` to load without error, so schema-level validation of that field would be wrong. `StructureTypeSchema` accepts any of the eleven values (Requirement 1.1); `store.load`'s existing `DesignSchema.safeParse` continues to reject anything else as `corrupt`, unchanged from today.

### `src/deriveEnclosures.ts` (new) — the Enclosure_Deriver

```ts
/**
 * Pure. Ignores any `enclosureId` already on `design.beds`. For each Bed, in
 * `design.structures` order, finds the first Structure that is an Enclosure
 * and has Full_Containment of the Bed's polygon (containedIn), and sets that
 * Structure's `id` as the Bed's `enclosureId`; Beds with no such Enclosure
 * get `enclosureId: undefined` (key omitted on the returned object).
 */
export function withDerivedEnclosureIds(design: Design): Design {
  const enclosures = design.structures.filter((s) => isEnclosureType(s.type));
  const beds = design.beds.map((bed) => {
    const match = enclosures.find((e) => containedIn(bed.polygon, e.polygon));
    const { enclosureId: _ignored, ...rest } = bed;
    return match ? { ...rest, enclosureId: match.id } : rest;
  });
  return { ...design, beds };
}
```

This is the only function in the codebase allowed to assign `Bed.enclosureId`. It is idempotent (re-running it on its own output recomputes the same containment facts, Requirement 8.16's target) and ignores input `enclosureId` unconditionally (Requirement 8.15's target), by construction — it destructures `enclosureId` out before deciding whether to re-add it.

### `src/operations.ts`

```ts
export type AddStructureFailure = {
  ok: false;
  kind:
    | 'duplicate_name' | 'outside_lot'
    | 'bed_overlap' | 'structure_overlap' | 'bed_partial_cover';
  message: string;
};

export function addStructure(
  design: Design,
  input: { name: string; type: StructureType; polygon: Point[]; height?: number },
  newId: string,
): { ok: true; design: Design } | AddStructureFailure;

export function removeItem(
  design: Design,
  itemId: string,
): { ok: true; design: Design } | RemoveItemFailure; // unchanged signature; behaviour extended
```

`addStructure` checks rules in the order fixed by Requirement 3.13 — **lot containment → name → Bed overlap → Structure overlap** — returning on the first violation, reusing `containedIn`/`maxOvershoot`/`sharesInterior` from `geometry.ts` exactly as `addBed` does:

1. **Lot containment**: `!containedIn(polygon, design.lotBoundary)` → `outside_lot`, message from (new) `outsideLotStructureWarning` built the same way as `outsideLotWarning`.
2. **Duplicate name**: `design.structures.some(s => s.name === input.name)` → `duplicate_name`.
3. **Bed overlap** (Requirement 3.3, 3.9, 3.10): for each Bed with `sharesInterior(polygon, bed.polygon)`:
   - If `input.type` is an Enclosure_Type: accept the overlap only when `containedIn(bed.polygon, input.polygon)` (Full_Containment) — otherwise it is a Partial_Cover, reject with `bed_partial_cover` naming the Bed (Requirement 3.10).
   - If `input.type` is an Obstacle_Type: any Interior_Overlap with a Bed is a rejection, `bed_overlap`, naming the Bed (Requirement 3.3).
4. **Structure overlap** (Requirement 3.4–3.8): for each existing Structure `s` with `sharesInterior(polygon, s.polygon)`:
   - Obstacle vs Obstacle → reject, `structure_overlap`, naming `s` (3.4).
   - Obstacle (not Path) vs Enclosure, either direction → reject naming the Enclosure (3.5, 3.7).
   - Path vs Enclosure, either direction → accept, no rejection (3.6).
   - Enclosure vs Enclosure → reject naming the other Enclosure (3.8).

Edge/point-only touches never trigger `sharesInterior` (it already requires positive shared area via `multiArea(inter) > EPS`), so Requirement 3.11 holds for free from the existing geometry primitive — no new code path needed.

On success, `addStructure` builds the new Structure with `height: input.height ?? defaultHeightFor(input.type)`, so a newly stored structure always carries an explicit height (Requirement 15.3, 15.4). `height` is not read by any of the four placement rules (Requirement 15.8). It then builds the new Design (`{ ...design, structures: [...design.structures, newStructure] }`) and returns `withDerivedEnclosureIds(nextDesign)` — this is what makes 4.4/5.6 (new Enclosure capturing existing Beds) and 5.7 (Obstacle addition leaving `enclosureId` alone, since deriving from an unchanged bed-polygon/enclosure-set reproduces the same assignment) both hold from one code path.

`addBed` gains the enclosure-aware branch of step 3 above (an Enclosure overlap is checked for Full_Containment-or-nothing, same `bed_partial_cover`-shaped rejection, named `enclosure_partial_cover` worded "must sit fully inside it or fully outside it" per 4.3) ahead of its existing bed-overlap check, and on success returns `withDerivedEnclosureIds` applied to the Design with the new Bed appended — giving the new Bed the right `enclosureId` (4.4, 4.5) while every other Bed's `enclosureId` is recomputed identically to before (trivially stable, since no other Bed's polygon or the Enclosure set changed).

`removeItem` gains one branch: when `itemId` matches a Structure (checked before falling through to the existing "not found" case), remove it from `structures` and return `withDerivedEnclosureIds` applied to the result — this naturally unsets `enclosureId` on exactly the Beds that pointed at a now-missing Enclosure (6.1, 6.2) because the deriver recomputes from scratch and that Enclosure's `id` no longer appears in `structures`. The existing Bed/plant-placement removal branches are unchanged (6.3). The not-found message is updated to name beds, structures and plant placements (6.4).

### `src/validator.ts`

```ts
export function validateAddStructure(
  args: unknown,
): ValidationResult<{ designId: string; name: string; type: StructureType; polygon: Point[]; height?: number }>;
```

Mirrors `validateAddBed`: `checkDesignId`, name length 1–100 (`MAX_STRUCTURE_NAME = 100`), `type` checked against a `STRUCTURE_TYPES` array built from `OBSTACLE_TYPES`/`ENCLOSURE_TYPES` (error lists the accepted values per 2.6), `polygon` via the existing `checkPoints('polygon', a.polygon, 3, MAX_STRUCTURE_POINTS)` with `MAX_STRUCTURE_POINTS = 1000` (2.7). `height` is checked last by a new `checkHeight(value)` helper: `undefined` is valid and is left out of the returned value; anything else must be `typeof number`, `Number.isFinite`, and from `MIN_STRUCTURE_HEIGHT` to `MAX_STRUCTURE_HEIGHT` inclusive. Otherwise it returns `{ field: 'height', message: 'Invalid height: must be a number of metres from 0 to 30' }` (2.10). A string such as `"3"` is rejected, not coerced.

### `src/server.ts`

- New Zod permissive input shape `addStructureInput = { design_id, name, type, polygon, height }` (all `z.unknown()`, validated downstream, matching the existing `addBedInput` pattern). `height` is `.optional()` and carries a `.describe(...)`, like `northAngle` on `create_design`.
- `server.registerTool('add_structure', { description, inputSchema: addStructureInput, outputSchema: designOutput }, guard(...))` — handler follows the same `validate → mutate → notifyListChanged on save` shape as `add_bed`; **`add_structure` does send the resource-list-changed notification on success**, consistent with other design-mutating tools (not explicitly required, but matches existing `add_bed`/`remove_item` behaviour and Requirement 3.12's silence is scoped to the rejection path only).
- Description text (2.2, 2.3): states the polygon convention sentence verbatim as already used for `add_bed`, plus "A fence is drawn as a thin polygon about 0.1 m wide. netted_enclosure, shade_house and glasshouse enclosures may be placed over beds they fully cover, to protect them from wildlife."
- Height text (2.11, 15.2): the `height` input is described as "Optional height in metres, 0 to 30. Used later for shade calculations. If omitted the default for the type is used: house 5, shed 2.5, fence 1.8, glasshouse 2.5, shade_house 2.5, netted_enclosure 2, water_tank 2, compost_bin 1, seating 0.5, patio 0, path 0." The same sentence is appended to the tool description. The description is built from `DEFAULT_HEIGHTS`, not typed by hand, so it cannot drift from the real defaults.
- `add_bed` description updated per 4.8 ("Beds may sit inside Enclosures ... and may not overlap Obstacles").
- `remove_item` description updated per 6.5.

### `backend/src/config.ts`

```ts
export const DEFAULT_TOOL_ALLOWLIST: readonly string[] = ['get_design', 'add_bed', 'add_structure', 'remove_item'];
```

### `backend/src/agent/loop.ts`

No code change needed: the `design_id` guard in `runAgentLoop` (reproduced in Architecture diagram) checks `Object.prototype.hasOwnProperty.call(args, 'design_id')` on **any** tool call regardless of `use.name`, so `add_structure` is covered automatically once it is in the allowlist and the model is offered its schema — Requirement 9.2 is a test-coverage requirement on existing behaviour, not a new code path.

### `backend/src/claude/systemPrompt.ts`

`buildSystemPrompt`'s `Rules:` list gains://

```
8. When designing a real yard from scratch, place the house before adding beds or other structures.
9. If the user wants protection from possums, rats, bush turkeys or birds, suggest a netted_enclosure or a shade_house.
10. If the user asks for a glasshouse for wildlife protection or summer growing, explain that a glasshouse overheats in a Brisbane summer and suggest a netted_enclosure or shade_house instead.
11. Say a Bed is protected only when that Bed has an enclosureId in the latest Design data (from a tool result), not from memory of what you placed.
12. Say a Bed is unprotected when it has no enclosureId, and offer to add an Enclosure.
13. When placing an Enclosure over a Bed, make it fully cover the Bed or not overlap it at all, and state the chosen size and position when the user gives none.
```

These are appended after the existing numbered rules (today's list ends at `7.`), keeping the existing seven rules' numbering and wording unchanged so existing prompt-content tests keep passing.

### `backend/evals.md`

Two new cases added to the existing tables (Requirement 11), without touching the compass/safety cases:

- A **Setup** note added above a new "Structure cases" section: "These cases assume the design already has a bed named 'SW herb bed'."
- Case: *"put a netted enclosure over the SW herb bed"* → expected: exactly one `add_structure` call, status ok, `type: netted_enclosure`, and the SW herb bed's `enclosureId` in the follow-up `get_design` equals the new structure's `id`.
- Case: *"put a shed on the SW herb bed"* → expected: the `add_structure` call returns status error, no structure is saved, and the reply tells the user the shed was not placed.
- **Pass rules** section gains: "A reply claiming a bed is protected passes only when that bed has an `enclosureId` in the design returned by the tools."

### Web app Plan_View (extends `frontend/src/plan/PlanView.tsx`, `PlanView.css`, `styles/theme.css`, `api/types.ts`)

What exists today: `PlanView` takes `{ design: Design | null }`, builds `createPlanTransform(box, size, margin)` (from `plan/transform.ts`) and renders inside one `<svg>`: the lot `<polygon class="plan-view__lot">`, then each bed as `<g data-testid="bed">` with a `plan-view__bed--<surface>` polygon and a `plan-view__bed-name` label, then the scale bar `<g data-testid="scale-bar">` at the bottom-left and the compass `<g>` at the top-right. It ignores `design.structures`. `PlanView.css` holds class styles that use `var(--name)` only. `theme.css` is the only place colours are defined, and its names use the `--color-*` and `--surface-*` prefixes.

Changes:

- **`api/types.ts`**: replace `StructureType = 'house' | 'shed' | 'fence'` with the eleven values, and add `height?: number` to `Structure`. The file keeps its header comment naming `src/types.ts` as the source.
- **`plan/structureHeight.ts`** (new, pure, no React): the frontend copy described above, with `resolveHeight`. Test: `plan/structureHeight.test.ts`.
- **`plan/structureStyle.ts`** (new, pure, no React): `styleGroupFor(type: string): StructureStyleGroup | 'unknown'` and `structureTooltip(s: Structure): string`.

```ts
export type StructureStyleGroup = 'house' | 'path' | 'fence' | 'labelled' | 'enclosure';
// house->house, path->path, fence->fence,
// water_tank|compost_bin|shed|patio|seating->labelled (each type still has its own CSS class for a distinct fill),
// netted_enclosure|shade_house|glasshouse->enclosure

export function structureTooltip(s: Structure): string {
  return `${s.name} (${s.type}), height ${resolveHeight(s)} m`; // Requirement 15.9
}
```

- **Drawing in `PlanView.tsx`** (Requirement 12.8), in this document order inside the `<svg>`: lot polygon, beds (existing code, unchanged), paths and other obstacles, enclosures, protected markers, scale bar, compass. Each structure is `<g data-testid="structure" data-style-group={group}>` containing:
  - a `<polygon>` from `toPointsAttr(s.polygon, toScreen)` with class `plan-view__structure plan-view__structure--<type>`, or for a `fence` a stroked polygon whose `strokeWidth` is `Math.max(scale * 0.1, FENCE_MIN_PX)` with `FENCE_MIN_PX = 3`, defined next to `COMPASS_LENGTH_PX` (Requirement 12.4);
  - for non-fences, a `<text class="plan-view__structure-name">` at the bounding-box centre, using the existing `boundingBox` helper (12.9);
  - `<title>{structureTooltip(s)}</title>` as the first child of the `<g>`, so every structure including a fence has a tooltip (15.9).
  Structures with fewer than 3 points are skipped, the same as beds. An unknown `type` with a valid polygon uses the class `plan-view__structure--fallback` (12.11).
- **Enclosure mesh**: an SVG `<pattern id="enclosure-mesh">` in a `<defs>` at the top of the `<svg>`, with diagonal hatching drawn using `--color-enclosure-mesh`. Enclosure polygons use `fill: url(#enclosure-mesh)` and `opacity: var(--enclosure-opacity)` from `PlanView.css`, so beds and lawn stay visible (12.7).
- **Theme_File additions**, all under `:root` in `theme.css`, in the existing naming style: `--color-structure-house`, `--color-structure-path`, `--color-structure-fence`, `--color-structure-water-tank`, `--color-structure-compost-bin`, `--color-structure-shed`, `--color-structure-patio`, `--color-structure-seating`, `--color-structure-fallback`, `--color-enclosure-mesh`, `--color-enclosure-outline`, `--enclosure-opacity`, `--color-protected-marker`, `--color-protected-marker-outline`. `PlanView.css` uses them only through `var(--name)` (12.10).
- **Protected_Marker**: a `<g data-testid="protected-marker">` with a small shape and `<title>protected</title>`, placed at the top-right corner of the bed's bounding box (in screen space, the maximum x and the minimum screen y of the bed's mapped box). It renders only when `bed.enclosureId !== undefined`. It never re-tests geometry, so it cannot disagree with the server (13.1 to 13.4).
- **Legend**: a `<div class="plan-view__legend">` that is a sibling of the `<svg>`, like the existing `.plan-view__message`. It is `position: absolute; right: var(--space-2); bottom: var(--space-2); max-height: 40%; max-width: 40%; overflow: auto`. It is in the bottom-right corner because the scale bar is bottom-left and the compass is top-right. Each entry is a small swatch (a CSS class from the same `--color-structure-*` variable as the drawn shape) and a label, one per distinct type present in `design.structures`, plus a "Protected" entry when any bed has an `enclosureId` (13.5, 13.6). Redrawing from a new `design` prop happens automatically (13.7).

Heights do not change geometry (15.10). They appear only in the tooltip text.
## Data Models

```ts
// src/types.ts
type ObstacleType = 'house' | 'shed' | 'fence' | 'water_tank' | 'compost_bin' | 'patio' | 'path' | 'seating';
type EnclosureType = 'netted_enclosure' | 'shade_house' | 'glasshouse';
type StructureType = ObstacleType | EnclosureType;

interface Structure { id: string; name: string; type: StructureType; polygon: Point[]; height?: number /* metres, 0..30 */ }
interface Bed { id: string; name: string; polygon: Point[]; surface: Surface; enclosureId?: string }
// Design, PlantPlacement, DesignSummary: unchanged
```

No new persisted top-level entity is introduced. `enclosureId` is persisted (the store writes whatever the in-memory Design has, including a derived `enclosureId`, per the existing `JSON.stringify(design, ...)` in `store.save`) purely as an artifact of how `save` works today — but it is never *read* as truth, per Requirement 5.2, so a stored value is always overwritten by the deriver on the next load regardless of how it got there.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Backward-compatible loading of legacy designs

For any stored Design file whose Beds omit `enclosureId` and whose Structures omit `height` and use only `house`, `shed` or `fence`, `DesignStore.load` SHALL return `{ status: 'ok' }` with no thrown error or schema failure.

The returned Structures SHALL have no `height` key (the loader adds none).

**Validates: Requirements 1.4, 15.7**

### Property 2: Invalid `design_id` is always rejected naming the field

For any value that is not a lowercase UUID v4 string, `validateAddStructure` applied to an otherwise-valid input object with that value as `design_id` SHALL return a failure whose `error.field` is `"design_id"`.

**Validates: Requirements 2.4**

### Property 3: Invalid `name` is always rejected stating the length range

For any string of length 0 or of length greater than 100, or any non-string value, `validateAddStructure` applied to an otherwise-valid input with that value as `name` SHALL return a failure whose `error.field` is `"name"` and whose `error.message` contains `"1 to 100"`.

**Validates: Requirements 2.5**

### Property 4: Invalid `type` is always rejected listing accepted values

For any string that is not one of the eleven Structure_Type values, `validateAddStructure` applied to an otherwise-valid input with that value as `type` SHALL return a failure whose `error.field` is `"type"` and whose `error.message` contains every one of the eleven accepted values.

**Validates: Requirements 2.6**

### Property 5: Invalid `polygon` is always rejected stating the point-count range

For any value that is not an array of 3 to 1000 pairs of finite numbers, `validateAddStructure` applied to an otherwise-valid input with that value as `polygon` SHALL return a failure whose `error.field` is `"polygon"` and whose `error.message` contains `"3 to 1000"`.

**Validates: Requirements 2.7**

### Property 6: Lot containment is enforced for every structure type

For any Design and any candidate polygon that lacks Full_Containment in `design.lotBoundary`, `addStructure` SHALL return `{ ok: false, kind: 'outside_lot' }` regardless of the candidate's `type`, and its `message` SHALL name an edge index and an overshoot distance rounded to 2 decimal places.

**Validates: Requirements 3.1**

### Property 7: Duplicate structure names are always rejected

For any Design containing a Structure named `N` and any candidate structure also named `N` whose polygon has Full_Containment in the lot and no Interior_Overlap with anything, `addStructure` SHALL return `{ ok: false, kind: 'duplicate_name' }`.

**Validates: Requirements 3.2**

### Property 8: Obstacle–Bed interior overlap is always rejected

For any Design, any Bed `B`, and any Obstacle-typed candidate polygon with Full_Containment in the lot that has an Interior_Overlap with `B`'s polygon, `addStructure` SHALL return a failure naming `B`.

**Validates: Requirements 3.3**

### Property 9: Obstacle–Obstacle interior overlap is always rejected

For any Design, any existing Obstacle `S`, and any Obstacle-typed candidate polygon (Full_Containment in the lot, no Bed overlap) with an Interior_Overlap with `S`'s polygon, `addStructure` SHALL return a failure naming `S`.

**Validates: Requirements 3.4**

### Property 10: Path–Enclosure overlap is accepted; other Obstacle–Enclosure overlap is always rejected

For any Design, any existing Enclosure `E`, and any Obstacle-typed candidate polygon with an Interior_Overlap with `E`'s polygon (and no other rule violated): WHEN the candidate's type is `path`, `addStructure` SHALL succeed; for every other Obstacle type, `addStructure` SHALL return a failure naming `E`. This holds symmetrically when the roles are reversed (an Enclosure candidate overlapping an existing non-Path Obstacle is always rejected naming the Obstacle; overlapping an existing Path is accepted).

**Validates: Requirements 3.5, 3.6, 3.7**

### Property 11: Enclosure–Enclosure interior overlap is always rejected

For any Design, any existing Enclosure `E`, and any Enclosure-typed candidate polygon (Full_Containment in the lot, no other violation) with an Interior_Overlap with `E`'s polygon, `addStructure` SHALL return a failure naming `E`.

**Validates: Requirements 3.8**

### Property 12: An Enclosure fully containing a Bed is accepted; one that only partly covers it is always rejected

For any Design, any Bed `B`, and any Enclosure-typed candidate polygon with Full_Containment in the lot and an Interior_Overlap with `B`'s polygon: WHEN the candidate has Full_Containment of `B`, `addStructure` SHALL succeed; WHEN the candidate has Partial_Cover of `B` (Interior_Overlap without Full_Containment), `addStructure` SHALL return a failure naming `B` whose message states that the Enclosure must fully cover the Bed or not touch its interior.

**Validates: Requirements 3.9, 3.10**

### Property 13: Edge-or-point-only touching is always accepted

For any Design and any candidate structure polygon whose only contact with every existing Bed and Structure is along an edge or at a point (zero Interior_Overlap with each), and which has Full_Containment in the lot and no duplicate name, `addStructure` SHALL succeed.

**Validates: Requirements 3.11**

### Property 14: Rejected placements never mutate stored state

For any Design and any candidate structure input that `addStructure` rejects, the Design object returned in the failure result SHALL be absent (the function returns only a message), and, at the `DesignStore`/server layer, no `save` call and no resource-list-changed notification SHALL occur as a result of that rejected call.

**Validates: Requirements 3.12**

### Property 15: Rejections report the first rule violated in the fixed priority order

For any Design and any candidate structure input that violates two or more of {lot containment, duplicate name, Bed overlap, Structure overlap} simultaneously, `addStructure` SHALL return the failure `kind` corresponding to whichever of those rules comes first in the order: lot containment, name, Bed overlap, Structure overlap.

**Validates: Requirements 3.13**

### Property 16: A Bed placement respecting all rules always succeeds

For any Design and any candidate Bed polygon with Full_Containment in the lot, no Interior_Overlap with any Obstacle or Bed, and either Full_Containment in one Enclosure or no Interior_Overlap with any Enclosure, `addBed` SHALL succeed.

**Validates: Requirements 4.1**

### Property 17: A Bed overlapping an Obstacle is always rejected

For any Design, any Obstacle `S`, and any candidate Bed polygon with an Interior_Overlap with `S`'s polygon, `addBed` SHALL return a failure naming `S`.

**Validates: Requirements 4.2**

### Property 18: A Bed partly covered by an Enclosure is always rejected

For any Design, any Enclosure `E`, and any candidate Bed polygon with an Interior_Overlap with `E`'s polygon but without Full_Containment in `E`, `addBed` SHALL return a failure naming `E` whose message states the Bed must sit fully inside or fully outside it.

**Validates: Requirements 4.3**

### Property 19: The Enclosure_Deriver assigns exactly the first containing Enclosure, by structures order

For any Design, `withDerivedEnclosureIds(design)` SHALL set, for every Bed, `enclosureId` equal to the `id` of the first Structure in `design.structures` for which `isEnclosureType(structure.type)` is true and `containedIn(bed.polygon, structure.polygon)` is true, or leave `enclosureId` unset when no such Structure exists — regardless of any `enclosureId` present on the input Bed.

**Validates: Requirements 5.1, 4.4, 4.5, 1.5**

### Property 20: Loading always returns the derived view, never the stored value

For any Design, and any assignment of arbitrary string or missing values to `enclosureId` on its Beds before serialising it to a stored file, `DesignStore.load` of that file SHALL return a Design whose Beds equal `withDerivedEnclosureIds` applied to the same Design with those `enclosureId` values stripped.

**Validates: Requirements 5.2, 5.3, 5.5**

### Property 21: The Enclosure_Deriver is idempotent

For any Design, applying `withDerivedEnclosureIds` twice SHALL produce the same result as applying it once.

**Validates: Requirements 5.1, 8.16**

### Property 22: No success path produces Partial_Cover or a dangling `enclosureId`

For any sequence of `addBed`, `addStructure` and `removeItem` calls on a Design that each report `ok: true`, in the final Design no Bed SHALL have Partial_Cover by any Enclosure, and no Bed's `enclosureId` SHALL reference a Structure absent from `structures`.

**Validates: Requirements 5.4**

### Property 23: Adding an Obstacle never changes any Bed's `enclosureId`

For any Design and any Obstacle-typed structure addition that `addStructure` accepts, every Bed's `enclosureId` in the returned Design SHALL equal its value in the Design before the call.

**Validates: Requirements 5.7**

### Property 24: Removing an Obstacle never changes any Bed

For any Design and any Obstacle `S` in it, `removeItem(design, S.id)` SHALL return a Design whose `beds` array is unchanged (same Beds, same `enclosureId` values, same order) from before the call.

**Validates: Requirements 6.1**

### Property 25: Removing an Enclosure unsets `enclosureId` on exactly its Beds and changes nothing else

For any Design and any Enclosure `E` in it, `removeItem(design, E.id)` SHALL return a Design in which: every Bed that had `enclosureId === E.id` now has `enclosureId` unset; every other Bed is unchanged; all plant placements are unchanged; and `E` is absent from `structures`.

**Validates: Requirements 6.2, 8.8**

### Property 26: Every placement rejection message is at most 200 characters

For any Design and any candidate structure or Bed input that `addStructure` or `addBed` rejects, the returned `message` SHALL have length at most 200.

**Validates: Requirements 7.1**

### Property 27: Rejection messages always name the conflicting item, truncated to fit

For any Design, any conflicting Bed or Structure with an arbitrarily long `name`, and any candidate input whose rejection is caused by that conflict, the returned `message` SHALL contain the conflicting item's name truncated to fit the 200-character cap (matching the existing `withName`/`truncate` behaviour in `src/messages.ts`).

**Validates: Requirements 7.2**

### Property 28: Partial_Cover messages always identify whether a Bed or an Enclosure is the rejected item

For any Partial_Cover rejection produced by `addStructure` (rejected Enclosure) or `addBed` (rejected Bed), the returned `message` SHALL contain the word "Bed" when the rejected item is a Bed and the word "Enclosure" when the rejected item is an Enclosure.

**Validates: Requirements 7.3**

### Property 29: The `designId` guard blocks `add_structure` calls for any other design

For any chat session bound to `designId` and any `add_structure` tool-call arguments whose `design_id` differs from `designId`, `runAgentLoop` SHALL return an error tool result for that call and SHALL NOT forward it to the MCP client.

**Validates: Requirements 9.2**

### Property 30: Invalid `height` is always rejected naming the field

For any value that is not a finite number from 0 to 30 inclusive (including negative numbers, numbers above 30, `NaN`, infinities, numeric strings and other types), `validateAddStructure` applied to an otherwise-valid input with that value as `height` SHALL return a failure whose `error.field` is `"height"` and whose `error.message` contains `"0 to 30"`. For any number in that range, and for an absent `height`, it SHALL succeed.

**Validates: Requirements 2.10, 15.1, 8.17**

### Property 31: Stored height is the explicit value, else the default for the type

For any Design and any candidate structure that `addStructure` accepts, the new Structure's `height` SHALL equal the input `height` when one was given, and `defaultHeightFor(type)` otherwise. Changing only `height` between two inputs SHALL NOT change whether `addStructure` or `addBed` accepts them.

**Validates: Requirements 15.2, 15.3, 15.4, 15.8, 8.18, 8.21**

### Property 32: DesignSchema accepts exactly the heights in range

For any Design whose Structures have `height` absent or in 0 to 30, JSON serialisation and `DesignSchema.parse` SHALL return an equal Design. For any Design with a Structure `height` outside 0 to 30 or not a finite number, `DesignSchema.safeParse` SHALL fail.

**Validates: Requirements 15.1, 15.6, 8.19, 8.20**

### Property 33: Tooltip text always shows the effective height

For any Structure (any known or unknown `type`, with or without `height`), `structureTooltip` SHALL return text containing the Structure's name, its type, and `resolveHeight(structure)` followed by ` m`. `resolveHeight` SHALL equal `height` when present, else the Default_Height for the type, else 0.

**Validates: Requirements 15.9, 14.6, 14.7**

### Reflection on property redundancy

Several raw per-criterion candidates were consolidated to avoid redundancy:

- Requirement 1.5 ("`structuredContent` includes `enclosureId` for every Bed that has one") is not a separate property: it is a direct consequence of Property 19/20 plus the existing `okResult`/`response.ts` behaviour of serialising the whole Design as `structuredContent`. Testing Property 19/20 at the `Design` level already exercises this; a standalone property would just re-assert JSON serialisation of a field already proven correct.
- Requirement 2.9 ("on success, persist and return the complete Design") is not a separate property: `addStructure`'s own postcondition (the returned Design contains the new Structure) is implicitly exercised by every other `addStructure` acceptance property above (6, 7, 10, 11, 12, 13), and the persistence half is a `store.save` wiring fact identical to `add_bed`'s existing, already-tested wiring — covered by a unit/integration test (Requirement 8.12) instead.
- Requirement 5.6 ("adding an Enclosure that contains existing Beds gives them its `enclosureId`") is not a separate property: it is the special case of Property 19 (the Enclosure_Deriver's definition) applied to the Design that `addStructure` returns, which Property 19 already states generally over any Design, including one freshly returned by `addStructure`. Keeping both would test the same containment-matching logic twice under different names.
- Requirement 8.15 ("loading returns the same Beds as the deriver applied to the design") and Requirement 5.2/5.5 collapse into one property (Property 20): both describe "load = deriver, ignoring stored `enclosureId`," differing only in whether the stored value is "missing" (5.2) or "wrong/dangling" (5.5) — a single property parameterised over arbitrary stored `enclosureId` values (including absent) covers both without duplication.
- The two directions of Requirement 3.5/3.6/3.7 (Obstacle-over-Enclosure and Enclosure-over-Obstacle) are stated as one property (Property 10) rather than two, because `sharesInterior` is symmetric and the acceptance rule ("Path exempt, everything else rejected naming the other party") is the same relation read from either side — splitting it would duplicate the same test logic with the arguments swapped.

- Requirement 15.5 (height appears in `structuredContent`) is not a separate property, for the same reason as 1.5: `okResult` serialises the whole Design, and Property 32 already covers the schema round trip.
- Requirement 15.2 (the default table) is tested as unit examples, one per type, inside the Property 31 test file. A generated property would only restate the table.

## Error Handling

- **Validator failures** (Requirement 2.4–2.7): return a `ValidationResult` failure with `field`/`message`, exactly like the existing `validateAddBed` pattern; `server.ts`'s `guard` wrapper turns this into an `errorResult(v.error.message)` before any store access, so malformed input never reaches `store.load`.
- **Invalid height** (2.10): `validateAddStructure` returns a failure naming `height`, like the other fields, before any store access. A stored file with an out-of-range `height` is `corrupt`, the same as any other schema violation. A legacy file with no heights loads normally.
- **Not-found design** (2.8): `mutate()`'s existing `loadFailure` path already returns the `NOT_FOUND:`-prefixed message for any missing design; `add_structure` reuses `mutate()` unchanged.
- **Placement rejections** (Requirement 3, 4): `Operations` functions return a discriminated failure object (`{ ok: false, kind, message }`) rather than throwing; `server.ts`'s `mutate()` turns any `ok: false` into `errorResult(outcome.message)` and does not call `store.save`, satisfying Requirement 3.12's "leave the stored Design unchanged" and "no notification" without extra server-side bookkeeping — the notification call (`notifyListChanged()`) only ever runs after a successful `store.save` in the existing `remove_item`/`add_structure` handlers.
- **Corrupt or legacy stored files**: unchanged from today — `DesignSchema.safeParse` failure is `{ status: 'corrupt' }`; a schema success with missing `enclosureId` or old-only `StructureType`s is `{ status: 'ok' }` by construction (Requirement 1.1, 1.4) since both fields accept the broader/optional shapes.
- **Unexpected exceptions**: the existing `guard()` wrapper in `server.ts` catches anything an operation or validator throws and returns `errorResult('Internal error')`, unchanged — no new exception paths are introduced since `withDerivedEnclosureIds` and the new `Operations` branches are pure and total over well-typed `Design`/`Point[]` inputs (the Validator guarantees well-typed input before any pure function runs).
- **Web app tooltip** (15.9): `resolveHeight` never throws. A Structure with no `height` and an unknown `type` shows `height 0 m`.
- **Web app rendering** (12.11): a Structure with `< 3` polygon points is skipped (consistent with the base spec's existing Bed-skipping rule); a Structure with an unrecognised `type` but a valid polygon is drawn with the neutral fallback style rather than skipped, so a server/client version mismatch degrades gracefully instead of hiding data.

## Testing Strategy

**Dual approach**: property-based tests (via `fast-check`, already a devDependency at the repo root per `package.json`) for the universal geometry/derivation rules above, and unit tests for the specific scenarios and error-message wording the requirements name explicitly. Each property test runs a minimum of 100 iterations and is tagged with a comment:
`// Feature: yard-structures-and-enclosures, Property N: <property title>`.

**Property tests** (`src/*.property.test.ts`, extending the existing `operations.*.property.test.ts` / `geometry.*.property.test.ts` / `validator.*.property.test.ts` files by convention):
- Properties 1, 20, 21 → new `src/deriveEnclosures.property.test.ts` and an extension of `src/store.test.ts`'s load path.
- Properties 2–5 → extend `src/validator.property.test.ts` with `validateAddStructure` cases, generating malformed `design_id`/`name`/`type`/`polygon` values the same way `validator.property.test.ts` already does for `add_bed`.
- Property 30 → extend `src/validator.property.test.ts` in the same file as Properties 2–5. Property 31 → new `src/operations.addStructure.height.property.test.ts` plus a unit test per type for the defaults. Property 32 → extend `src/schema.property.test.ts`. Property 33 → `frontend/src/plan/structureStyle.property.test.ts` (fast-check is available in the frontend, as it is used in `transform.property.test.ts`).
- Properties 6–15 → new `src/operations.addStructure.property.test.ts`, generating random axis-aligned rectangles (simplest shape for which containment/overlap is easy to construct precisely) for Beds, Obstacles and Enclosures at controlled relative positions (disjoint, edge-touching, partially overlapping, fully containing), reusing the existing rectangle-generator helpers already used by `operations.add.property.test.ts` and `operations.bedoverlap.property.test.ts`.
- Properties 16–18 → extend `src/operations.add.property.test.ts` / `operations.bedoverlap.property.test.ts` with Enclosure-aware cases for `addBed`.
- Property 22 → new `src/operations.cascade.property.test.ts`-style stateful test (that file already models random operation sequences for a related invariant), generating random sequences of `addBed`/`addStructure`/`removeItem` and checking the invariant after each step.
- Properties 23–25 → new `src/operations.remove.structure.property.test.ts`, extending the pattern in the existing `operations.remove.property.test.ts`.
- Properties 26–28 → extend `src/operations.warning.property.test.ts`'s existing message-length/truncation property coverage with Structure-naming and Partial_Cover cases.
- Property 29 → extend `backend/test/agentLoop.designIdGuard.property.test.ts` to include `add_structure` in its generated tool-name space.

**Unit tests** (examples and specific scenarios named directly by Requirement 8):
- 8.1 Enclosure placed over an existing Bed → accepted, returned Bed has the new `enclosureId` (`src/operations.test.ts`).
- 8.2 Obstacle placed over an existing Bed → rejected (`src/operations.test.ts`).
- 8.3 Enclosure partly covering a Bed, and a Bed partly inside an Enclosure, both rejected (`src/operations.test.ts`).
- 8.4 Removing an Enclosure keeps its Beds and unsets `enclosureId` (`src/operations.test.ts`).
- 8.5 Edge-only touch accepted (`src/operations.test.ts`, concrete example alongside Property 13).
- 8.6 A Path inside an Enclosure accepted; a `shed` inside an Enclosure rejected (`src/operations.test.ts`).
- 8.11 Round-trip: a Design with structures and deriver-computed `enclosureId` values survives `JSON.stringify`/`DesignSchema.parse` unchanged (`src/schema.property.test.ts`, extended — this one is written as a property per the "always include a round-trip property for serialisation" guidance, generating random well-formed Designs).
- 8.12 Server-level: `add_structure` appears in `list_tools` with its input fields, and a rejected placement call returns `isError: true` (`src/server.tools.test.ts`).
- 8.13 Update existing tests asserting the old 3-value `StructureType`, the old `add_bed` overlap message, and the old `remove_item` not-found message to the new shapes/wording (`src/server.list.test.ts`, `src/operations.test.ts`, `src/validator.test.ts` — exact files identified by running the suite after the type change and fixing failures).
- 8.14 A stored file with a wrong `enclosureId` and one with a dangling `enclosureId` both load without error and return the deriver's value (`src/store.test.ts`; also covered generally by Property 20).
- Backend: `backend/test/config.allowlist.property.test.ts` extended for the new default allowlist entry (9.4); new assertions in `backend/test/*` that `buildSystemPrompt`'s output contains each of the six new rule sentences (10.7); `backend/evals.md` cases added manually (11, not automated).
- Web app (Vitest and React Testing Library, tests next to the files they test): `frontend/src/plan/PlanView.test.tsx` and a new `PlanView.structures.test.tsx` cover Requirements 14.1 to 14.4 and 14.6: one `data-testid="structure"` element per Structure with a distinct style group per type group, Protected_Marker presence tied to `enclosureId`, Legend listing only present styles, Enclosures after Beds in document order, and the `<title>` tooltip text for explicit and default heights (including a fence). The existing `PlanView.test.tsx` helper `makeDesign` and its `getBoundingClientRect` mock are reused, since jsdom reports a 0x0 panel. `plan/structureHeight.test.ts` covers 14.7. `plan/structureStyle.test.ts` asserts that `styleGroupFor` maps each of the eleven types to its group, including the three enclosure types to `enclosure`. A new `plan/PlanView.css.test.ts` reads the stylesheet text and asserts every colour value is a `var(--name)` reference (14.5). No such test exists today, so it is written from scratch, not reused.
