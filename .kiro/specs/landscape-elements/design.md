# Design Document: Landscape Elements

## Overview

This feature adds the remaining parts a landscape designer works with — new structure types (pool, pool fence, garage, deck, gazebo, louvred roof, lawn), trees, named yard areas, window markers, bed edging, and a "keep" flag — to the Server (`src/`), extends the Backend's allowlist/prompt/REST surface (`backend/`), and extends the Web_App's plan drawing and 3D fallback (`frontend/`).

Nothing here designs a yard automatically. Every new item is added one call at a time, the same way `add_bed` and `add_structure` work today. The work is almost entirely additive: new Structure_Types slot into the existing `addStructure` pipeline, new warnings slot into `checkDesign` as a sibling array, and new Shadow_Casters slot into the existing sun engine through the same `castsShade` seam that already separates casters from enclosures.

The guiding design principle, stated in the requirements: **extend, do not duplicate**. Concretely:

- `add_structure` grows to accept 7 more `type` values and 3 more optional inputs (`material`, `gate`, `keep`), instead of a second "add special structure" tool.
- `addStructure` in `operations.ts` grows a handful of type-specific branches; the lot/name/bed/structure overlap checks it already runs are reused for every new type except `lawn` and `pool_fence`, which get their own, narrower rules.
- `castsShade` changes shape from `(type) => boolean` to `(structure) => boolean`, because a Louvred_Roof's shade now depends on its `louvreState`, not just its `type`. Every caller (`shadowCastersFor`, `winterShadowsFor`, the frontend mirror, the 3D view) is updated to pass the whole structure. This is the one call-site-breaking change in the feature, and it is made once, centrally.
- `checkDesign` grows a new `siteWarnings` array and a new `keptItems` array; the existing `beds`, `warnings`, `unknownPlantIds`, `plants`, `location` and `winterShadows` fields keep their current shape and values for designs without new items.
- `DEFAULT_HEIGHTS` grows 7 entries; `resolveHeight` is untouched.
- The frontend's mirrored `structureHeight.ts` and the new `castsShade.ts` follow the same pattern as today's frontend/backend duplication, with a parity test holding them together.

## Architecture

```mermaid
graph TD
    subgraph Server["Server (src/)"]
        Types[types.ts<br/>StructureType, castsShade]
        Height[structureHeight.ts<br/>DEFAULT_HEIGHTS]
        Ops[operations.ts<br/>addStructure, addTree, addArea,<br/>addWindow, setLouvres, setBedEdging, setKeep]
        Check[checkDesign.ts<br/>siteWarnings, keptItems]
        Sun[sun/sunHours.ts, shadow.ts,<br/>winterShadows.ts]
        Schema[schema.ts<br/>DesignSchema]
        Srv[server.ts<br/>MCP tool registration]
    end
    subgraph Backend["Backend (backend/)"]
        Allow[config.ts<br/>DEFAULT_TOOL_ALLOWLIST]
        Prompt[claude/systemPrompt.ts]
        Routes[routes/designs.ts<br/>louvres route]
        WireTypes[agent/types.ts]
    end
    subgraph Frontend["Frontend (frontend/)"]
        ApiTypes[api/types.ts]
        PlanView[plan/PlanView.tsx]
        Mirror[plan/structureHeight.ts<br/>plan/castsShade.ts]
        ThreeD[3D fallback]
        Controls[Plan_Controls<br/>louvre pill]
    end

    Ops --> Types
    Ops --> Height
    Check --> Sun
    Sun --> Types
    Srv --> Ops
    Srv --> Check
    Srv --> Schema
    Allow --> Srv
    Prompt --> Srv
    Routes --> Srv
    PlanView --> ApiTypes
    PlanView --> Mirror
    ThreeD --> Mirror
    Controls --> Routes
```

### Extension points reused

| Existing mechanism | What already does the work | What this feature adds |
|---|---|---|
| `addStructure` lot/name/bed/structure overlap checks | `operations.ts` | 7 new types flow through the same function; `lawn` and `pool_fence` opt out of the generic structure/bed overlap checks via early branches |
| `isEnclosureType` / Obstacle vs Enclosure split | `types.ts` | New types other than `lawn` are treated as Obstacles (never Enclosures); `pool_fence` is neither — it has its own containment rule |
| `castsShade(type)` | `types.ts`, consumed by `sunHours.ts`, `winterShadows.ts`, frontend | Becomes `castsShade(structure)`; same signature shape (predicate, single source, mirrored copy) |
| `TRANSMISSION` enclosure table | `sun/sunHours.ts` | Sibling table `TREE_TRANSMISSION`, same file, same lookup pattern |
| `shadowPolygon` (structure polygon + height → shadow) | `sun/shadow.ts` | Not reused for Trees (it would sweep a solid column). A sibling `treeShadowPolygon` in the same file returns only the raised, translated Canopy disc and shares its constants and direction helper; see Components section 5 |
| `withDerivedEnclosureIds` | `deriveEnclosures.ts` | Unchanged; Areas use a separate, simpler "first containing rectangle" lookup in `checkDesign.ts`, by analogy |
| `MAX_MESSAGE_LENGTH` + `withName` truncation | `messages.ts` | Reused for every new rejection and Site_Warning message |
| `mutate()` load/apply/save helper | `server.ts` | Reused unchanged for every new mutating tool (`add_tree`, `add_area`, `add_window`, `set_louvres`, `set_bed_edging`, `set_keep`) |
| `DEFAULT_TOOL_ALLOWLIST` | `backend/src/config.ts` | 6 new entries appended |
| `design_id` guard in `agent/loop.ts` | unchanged logic, keyed on `Object.prototype.hasOwnProperty.call(args, 'design_id')` | Applies automatically to the 6 new tools because they all take `design_id` the same way |
| REST error-code-to-status mapping (`errorCode(result)`) | `routes/designs.ts` | Reused for the new louvres route |
| `styleGroupFor` / `structureTooltip` | `frontend/src/plan/structureStyle.ts` | Grows new groups (`water`, `roofed`, `ground`) for the new types |

## Components and Interfaces

### 1. Types (`src/types.ts`)

```ts
export type ObstacleType =
  | 'house' | 'shed' | 'fence' | 'water_tank' | 'compost_bin' | 'patio' | 'path' | 'seating'
  | 'pool' | 'pool_fence' | 'garage' | 'deck' | 'gazebo' | 'louvred_roof';
export type EnclosureType = 'netted_enclosure' | 'shade_house' | 'glasshouse';
export type GroundType = 'lawn';
export type StructureType = ObstacleType | EnclosureType | GroundType;

export const OBSTACLE_TYPES: readonly ObstacleType[] = [
  'house', 'shed', 'fence', 'water_tank', 'compost_bin', 'patio', 'path', 'seating',
  'pool', 'pool_fence', 'garage', 'deck', 'gazebo', 'louvred_roof',
];
export const GROUND_TYPES: readonly GroundType[] = ['lawn'];

export type LouvreState = 'open' | 'closed';
export type PathMaterial = 'pavers' | 'gravel' | 'stepping_stones' | 'concrete';
export type BedEdging = 'none' | 'steel' | 'brick' | 'timber' | 'stone';
export type TreeKind = 'palm' | 'broadleaf' | 'conifer';
export type Facing = 'north' | 'north_east' | 'east' | 'south_east' | 'south' | 'south_west' | 'west' | 'north_west';

export function isGroundType(t: StructureType): t is GroundType { ... }
export function isPoolFence(s: Pick<Structure, 'type'>): boolean { return s.type === 'pool_fence'; }

/** Reads the whole Structure (not just its type) so louvreState is respected. Single source; see frontend/src/plan/castsShade.ts. */
export function castsShade(structure: Pick<Structure, 'type' | 'louvreState'>): boolean {
  switch (structure.type) {
    // true: existing non-enclosure types, exactly as before this feature
    case 'house': case 'shed': case 'fence': case 'water_tank': case 'compost_bin':
    case 'patio': case 'path': case 'seating':
    // true: new types that cast shade
    case 'garage': case 'gazebo':
      return true;
    case 'louvred_roof':
      return (structure.louvreState ?? 'open') === 'closed'; // open or undefined: false
    // false: enclosures
    case 'netted_enclosure': case 'shade_house': case 'glasshouse':
    // false: new types that cast no shade
    case 'pool': case 'pool_fence': case 'deck': case 'lawn':
      return false;
  }
}
```

The table the sketch implements (Requirements 13.1, 13.2, 13.2a, 13.3, 13.4):

| `castsShade(structure)` | Structure types |
|---|---|
| `true` | `house`, `shed`, `fence`, `water_tank`, `compost_bin`, `seating`, `patio`, `path`, `garage`, `gazebo`, and `louvred_roof` with `louvreState` `closed` |
| `false` | `netted_enclosure`, `shade_house`, `glasshouse`, `pool`, `pool_fence`, `deck`, `lawn`, and `louvred_roof` with `louvreState` `open` or `undefined` |

Decision: `patio` and `path` stay `true`, exactly as today. They keep appearing in `winterShadows`: with an empty polygon at their default height 0, and with a real shadow polygon when the Structure has a `height` above 0. `seating` keeps its real polygon at 0.5 m. Switching `patio` or `path` to `false` would remove their `winterShadows` entries and change existing `check_design` output (Requirement 13.2a). `deck` is a new type and is `false`.

`Structure` gains `material?`, `gate?`, `louvreState?`, `keep?`. `Bed` gains `edging?`, `keep?`. `PlantPlacement` gains `keep?`. `Design` gains `trees?: Tree[]`, `areas?: Area[]`, `windows?: Window[]`.

```ts
export interface Tree {
  id: string; name: string; position: Point; height: number; spread: number;
  kind: TreeKind; castsShade: true; keep?: boolean;
}
export interface Area {
  id: string; name: string; x: number; y: number; width: number; depth: number;
}
export interface Window {
  id: string; name: string; structureId: string; position: Point; facing: Facing;
}
```

Each of `Design.trees`, `Design.areas`, `Design.windows` is `undefined` on legacy designs, and `server.ts`/`checkDesign.ts` always read it as `design.trees ?? []` etc. (never assume the array exists), matching how `hasPets?: boolean` is already read as `design.hasPets === true` elsewhere.

### 2. Default heights (`src/structureHeight.ts`)

```ts
export const DEFAULT_HEIGHTS: Readonly<Record<StructureType, number>> = {
  house: 5, shed: 2.5, fence: 1.8, glasshouse: 2.5, shade_house: 2.5,
  netted_enclosure: 2, water_tank: 2, compost_bin: 1, seating: 0.5, patio: 0, path: 0,
  pool: 0, pool_fence: 1.2, garage: 3, deck: 0.3, gazebo: 2.7, louvred_roof: 2.7, lawn: 0,
};
```

`resolveHeight` is unchanged — it already falls back through `height ?? DEFAULT_HEIGHTS[type] ?? 0`, so it needs no new logic for the new types.

### 3. Geometry helpers (`src/geometry.ts`)

Two new pure functions, built the same way `containedIn`/`sharesInterior` are (via `polygon-clipping`):

```ts
/** True when `inner`'s interior has points both inside and outside `outer` (neither fully contained nor fully disjoint). */
export function crosses(inner: Point[], outer: Point[]): boolean {
  return sharesInterior(inner, outer) && !containedIn(inner, outer) && !containedIn(outer, inner);
}

/** Minimum distance from a point to a polygon's boundary (its ring of edges), in metres. */
export function distanceToBoundary(point: Point, polygon: Point[]): number { ... } // reuses pointSegmentDistance
```

`crosses` backs Fence_Crossing (Requirement 2) directly: "fully inside, or fully outside, does not cross" is exactly `containedIn(inner, outer) || containedIn(outer,... )`'s negation combined with non-disjointness. `distanceToBoundary` backs the Wall_Tolerance checks for gates (Requirement 3) and windows (Requirement 11), and the Climbable_Zone band (Requirement 12).

Climbable_Zone tests use edge distances, never vertices only (Requirements 12.8, 12.8a, 12.8b). Further helpers in `geometry.ts`:

```ts
/** Minimum distance between the edges of polygon `a` and the edges of polygon `b`.
 *  Segment-to-segment distance over all edge pairs, so a long edge that passes close to the
 *  fence while every corner is far away is measured correctly. */
export function edgeToEdgeDistance(a: Point[], b: Point[]): number { ... }

/** Plant placement position. 0.9 m outside the fence line, 0.3 m inside it. */
export function pointInClimbableZone(p: Point, fence: Point[]): boolean {
  const d = distanceToBoundary(p, fence);
  return isInside(p, fence) ? d <= 0.3 : d <= 0.9;
}

/** Structure: minimum edge-to-edge distance to the fence line, plus inside/outside (12.8a). */
export function structureInClimbableZone(poly: Point[], fence: Point[]): boolean {
  if (crosses(poly, fence)) return true;                    // straddles the fence line
  const d = edgeToEdgeDistance(poly, fence);
  return containedIn(poly, fence) ? d <= 0.3 : d <= 0.9;
}

/** Tree: distanceToBoundary(centre) minus spread / 2, same bounds (12.8b). */
export function treeInClimbableZone(position: Point, spread: number, fence: Point[]): boolean {
  const d = distanceToBoundary(position, fence) - spread / 2;
  return isInside(position, fence) ? d <= 0.3 : d <= 0.9;
}
```

There is no vertex-only helper. A Structure whose edge passes within the band while all its corners lie farther away is still reported.


### 4. Operations (`src/operations.ts`)

`addStructure` grows branches ahead of (lawn) and around (pool, pool_fence, roofed) the existing checks, keeping the existing order — lot containment, name, beds, structures — for every type that isn't `lawn` or `pool_fence`:

```ts
export function addStructure(design, input, newId) {
  if (input.type === 'lawn') return addLawn(design, input, newId);       // only lot + name checks
  if (input.type === 'pool_fence') return addPoolFence(design, input, newId); // its own rule set

  // existing lot-containment check (unchanged)
  // existing duplicate-name check (unchanged)

  for (const b of design.beds) {
    if (!sharesInterior(input.polygon, b.polygon)) continue;
    if (input.type === 'path') continue;
    if (isInsideAnyPoolFence(design, b.polygon)) continue;     // Requirement 2.6
    ... // existing enclosure/obstacle branch, unchanged
  }

  for (const s of design.structures) {
    if (!sharesInterior(input.polygon, s.polygon)) continue;
    if (s.type === 'pool_fence' && containedIn(input.polygon, s.polygon)) continue; // 2.6
    if (input.type === 'pool_fence') continue; // handled by addPoolFence's own path, unreachable here
    if (isRoofedOverlapException(input.type, s.type) || isRoofedOverlapException(s.type, input.type)) continue; // 2.9
    if (input.type === 'pool' || s.type === 'pool') { ... } // 2.2 / 2.3
    if (isRoofed(input.type) || isRoofed(s.type)) { ... reject naming the other, except patio/deck/path ... } // 2.10 / 2.11
    ... // existing branch, unchanged
  }

  // Fence_Crossing check against every existing pool_fence (2.8)
  for (const f of design.structures.filter((s) => s.type === 'pool_fence')) {
    if (crosses(input.polygon, f.polygon)) return { ok: false, kind: 'structure_overlap', message: fenceCrossingWarning(f.name) };
  }

  // build structure, defaulting height, louvreState ('open' for louvred_roof), material (for path) ...
}
```

`addLawn` applies only lot-containment and duplicate-name (Requirement 2.12–2.14). `addPoolFence` applies lot-containment and duplicate-name first (2.4), then: reject if it has Interior_Overlap with a Pool it does not fully contain (2.5), skip the bed/structure overlap checks for anything fully inside it (2.6), and reject any Fence_Crossing with an existing Bed or Structure (2.7), then resolve the Gate (explicit point validated against Wall_Tolerance, or the first-edge midpoint) per Requirement 3.1–3.3.

**Beds and the pool fence (Requirements 2.18, 2.19).** `pool_fence` is in `OBSTACLE_TYPES`, so the existing bed-versus-obstacle check in `addBed` would reject every bed inside the pool area. The check gets an explicit exemption. A shared helper `bedVsStructures(design, bedPolygon)` is called by `addBed` and by every bed move or resize (`arrangeBed` and any resize path that re-validates a polygon):

```ts
for (const s of design.structures) {
  if (!sharesInterior(bedPolygon, s.polygon)) continue;
  if (s.type === 'pool_fence') {
    if (containedIn(bedPolygon, s.polygon)) continue;          // fully inside the fenced area: accepted (2.18)
    return reject(fenceCrossingMessage(s.name));               // crosses the fence line: rejected, names the fence (2.19)
  }
  ... // existing obstacle/enclosure branch, unchanged for every other type
}
```

A bed fully outside a fence never shares interior with it, so the normal rules apply. Other obstacles inside the fenced area (a pool, a seat) still reject an overlapping bed through the existing branch. The same helper applies to the pool fence's own check against existing beds (2.7).

New sibling operations, each following the exact shape of `addBed`/`addStructure` (validate → check rules → build → `{ ok: true, design }` or a typed failure):

```ts
export function addTree(design, input: { name, position, height, spread, kind, keep? }, newId): AddTreeResult
export function addArea(design, input: { name, x, y, width, depth }, newId): AddAreaResult
export function addWindow(design, input: { name, structureId, position, facing }, newId): AddWindowResult
export function setLouvres(design, structureId, state): SetLouvresResult      // idempotent, item_not_found / not_a_louvred_roof
export function setBedEdging(design, bedId, edging): SetBedEdgingResult        // idempotent, bed_not_found
export function setKeep(design, itemId, keep): SetKeepResult                   // idempotent, item_not_found
```

`removeItem` gains, at its top, a Kept_Item guard that runs before the existing bed/plant/structure branches:

```ts
export function removeItem(design, itemId) {
  const kept = findKeptItem(design, itemId);           // checks plantPlacements, trees, structures, beds
  if (kept) return { ok: false, kind: 'item_kept', message: itemKeptMessage(kept.name) };
  if (isBed(itemId)) {
    const bed = design.beds.find((b) => b.id === itemId)!;
    const keptPlant = design.plantPlacements.find((p) => p.bedId === itemId && p.keep === true);
    if (keptPlant) return { ok: false, kind: 'item_kept', message: itemKeptMessage(plantName(keptPlant)) };
    ... // existing removal, unchanged
  }
  ... // existing branches for tree/area/window added alongside plant/structure, each simply filtering the matching array
}
```

`clearPlacements` changes from "drop everything" to "drop everything that is not a Kept_Item":

```ts
export function clearPlacements(design) {
  return { ok: true, design: { ...design, plantPlacements: design.plantPlacements.filter((p) => p.keep === true) } };
}
```

### 5. Sun engine (`src/sun/`)

`shadowCastersFor` is unchanged in shape but now calls `castsShade(s)` (whole structure) instead of `castsShade(s.type)`:

```ts
export function shadowCastersFor(design: Design): ShadowCaster[] {
  return design.structures.map((s) => ({ id: s.id, polygon: s.polygon, effectiveHeight: resolveHeight(s), isEnclosure: !castsShade(s) }));
}
```

Trees become a second, parallel list of casters, added wherever `shadowCastersFor`'s output is consumed (`bedSunDetail`, `winterShadowsFor`, and a new `lawnSunDetail` used for Requirement 12.9/12.10):

```ts
export const TREE_TRANSMISSION: Record<TreeKind, number> = { palm: 0.5, broadleaf: 0, conifer: 0 };

/**
 * Shadow of a Tree for one sun sample: ONLY the canopy disc (a 24-sided polygon of radius
 * spread / 2 centred on the trunk position), translated by height / tan(altitude) away from
 * the sun. No union with the footprint, no swept band, no quads.
 * Same conventions as shadowPolygon: [] when the sun is down or height <= 0; length capped at
 * MAX_SHADOW_LENGTH_M; below LOW_ALTITUDE_DEG the length is MAX_SHADOW_LENGTH_M; direction
 * from compassToPage(azimuthDeg + 180, northAngle).
 */
export function treeShadowPolygon(tree: Tree, sample: SunSample, northAngle: number): Point[] { ... }

/** Tree casters, kept separate from structure casters. */
export function treeShadowCasters(design: Design): TreeCaster[] {
  return (design.trees ?? []).filter((t) => t.castsShade).map((t) => ({ tree: t, kind: t.kind }));
}
```

**Why `shadowPolygon` is not reused for trees.** Reading `src/sun/shadow.ts` confirms that `shadowPolygon` unions the original polygon, the projected copy and one quad per edge. Fed a canopy disc, it would return the whole band from the trunk to the tip: a solid column. A point beside the trunk, under the canopy but not under the translated disc, would then be shaded. Real sun does not do that for a raised canopy, and Requirement 13.5 forbids it. `treeShadowPolygon` therefore lives beside `shadowPolygon` in `src/sun/shadow.ts` and shares its constants (`MAX_SHADOW_LENGTH_M`, `LOW_ALTITUDE_DEG`) and its direction calculation (`compassToPage(azimuthDeg + 180, northAngle)`), by extracting those few lines into a small private helper that both functions call. The existing `shadowPolygon` behaviour is not changed.

**Sun-hours integration.** In `src/sun/sunHours.ts` the per-sample shade test gains a second loop over tree casters. For each sample, `treeShadowPolygon(tree, sample, northAngle)` is computed once and each sample point is tested for containment in it. A point inside a Tree's shadow multiplies that sample's sunlit weight by `TREE_TRANSMISSION[kind]` (the same mechanism the enclosure `TRANSMISSION` table uses), while every structure caster stays all-or-nothing. When several casters shade the same point, the weights multiply. `bedSunDetail`, the summer sun hours, the lawn sun detail and `winterShadowsFor` all use this one path. `winterShadowsFor` adds one entry per Tree, using the Tree `id` and the `treeShadowPolygon` output at the same winter sample it uses for structures.

`winterShadowsFor` adds one entry per Tree alongside its existing one entry per shade-casting Structure, using the Tree's `id`.

### 6. Site warnings (`src/checkDesign.ts`)

`checkDesign` grows two new computations appended to the existing ones, with the existing computations and their inputs untouched:

```ts
export interface CheckResult {
  beds: BedCheck[];
  warnings: Warning[];
  unknownPlantIds: string[];
  plants: Record<string, ...>;
  location: Location;
  winterShadows: StructureShadow[];
  siteWarnings: SiteWarning[];   // new
  keptItems: KeptItem[];         // new
}

export type SiteWarningKind = 'pool_barrier' | 'climbable_zone' | 'lawn_shade';
export interface SiteWarning {
  kind: SiteWarningKind; message: string; itemId: string;
  itemType: 'structure' | 'tree' | 'plant' | 'bed';
  effect?: 'wilt';
}
export interface KeptItem { id: string; name: string; kind: 'plant' | 'tree' | 'structure' | 'bed'; }
```

`buildSiteWarnings(design, catalogue, year)`:
1. For each Pool, if no Pool_Fence has `containedIn(pool.polygon, fence.polygon)`, push a `pool_barrier` warning naming the Pool.
2. For each Pool_Fence, for each candidate item (plant placements whose plant's `matureHeight >= 0.9`, Trees, Structures with `resolveHeight > 0`, excluding the fence itself, Pools and Lawns), push one `climbable_zone` warning per (item, fence) pair where `pointInClimbableZone` (plant), `structureInClimbableZone` (Structure) or `treeInClimbableZone` (Tree) holds. Message ends with `"check with QBCC"`.
3. For each Lawn, sample points inside the lawn polygon and outside every Bed/Structure footprint other than a Lawn or Pool_Fence (reusing `samplePoints` + a point-exclusion filter), compute mean winter sun hours the same way `bedSunDetail` does (reusing the same shadow machinery via a new `areaSunDetail`-style helper that takes an arbitrary polygon instead of requiring a `Bed`), and push a `lawn_shade` warning with `effect: 'wilt'` when the result is below 4, skipping entirely when no sample point remains.
4. Truncate every message to `MAX_MESSAGE_LENGTH` via the existing `withName`/`truncate` helpers, keeping the `"check with QBCC"` suffix intact for `climbable_zone` (suffix-preserving truncation, same pattern `plantOutsideBedMessage` already uses).
5. Sort by `(kindOrder[kind], itemId)`.

`buildKeptItems(design)` walks `plantPlacements`, `trees`, `structures`, `beds` once and collects every item whose `keep === true` into `{ id, name, kind }`, returning `[]` when none exist. Plant placements have no `name` field today, so `KeptItem.name` for a `kind: 'plant'` entry uses the catalogue's `commonName` (falling back to `plantId`), matching the `nameOf` helper already in `checkDesign.ts`.

### 7. Schema (`src/schema.ts`)

`StructureTypeSchema` becomes the union of the existing `ObstacleTypeSchema` (extended with the 6 non-lawn new types), `EnclosureTypeSchema` (unchanged) and a new `GroundTypeSchema = z.literal('lawn')`. `StructureSchema` gains `.optional()` fields `material`, `gate`, `louvreState`, `keep`, each validated narrowly (e.g. `gate: PointSchema.optional()`), so a legacy file with none of them still parses to the same object shape it does today (the Zod fields are optional, not defaulted, so no key is invented on load). `BedSchema` gains `edging` and `keep`, both optional. `DesignSchema` gains `trees`, `areas`, `windows`, each `z.array(...).optional()`. The `superRefine` block gains two checks, following the existing `bedId` cross-reference pattern: every `Window.structureId` must reference a `house`-type Structure in the same design, and tree/area/window ids join the existing uniqueness `Set` alongside structures/beds/placements.

### 8. MCP tools (`src/server.ts`)

`add_structure`'s `inputSchema` gains `material`, `gate`, `keep` (all `z.unknown().optional()`, validated by the Validator as today). Six new `server.registerTool` calls — `add_tree`, `add_area`, `add_window`, `set_louvres`, `set_bed_edging`, `set_keep` — each following the existing shape: a `*Description` string, an `*Input` record of `z.unknown()` fields with `.describe(...)`, a `validate*` call into `validator.ts`, the `mutate()` helper for persistence + notification, and an `outputSchema` from `outputSchemas.ts`. `set_louvres` and `set_keep` need an `item_id`/`structure_id` lookup across more than one array, so they use `mutate()` with the design-level operation doing that lookup internally (same as how `arrange_bed` already looks up a bed inline before calling its operation).

### 9. Output schemas (`src/outputSchemas.ts`)

`designOutput` is `DesignSchema.shape`, so it automatically reflects the new optional `trees`/`areas`/`windows` once `DesignSchema` is updated — no separate edit needed there. `checkDesignOutput` grows `siteWarnings` and `keptItems` schemas mirroring `SiteWarning`/`KeptItem`, with the same `exact<...>()` compile-time drift guard the file already uses for `CheckResultSchema`.

### 10. Backend (`backend/`)

- `config.ts`: `DEFAULT_TOOL_ALLOWLIST` appends `'add_tree', 'set_bed_edging', 'add_area', 'add_window', 'set_louvres', 'set_keep'`.
- `agent/types.ts`: mirrors the new `Structure`/`Bed`/`Design` fields and the new `SiteWarning`/`KeptItem` types, matching the existing hand-maintained mirroring convention (the file header already states it mirrors `src/types.ts`).
- `claude/systemPrompt.ts`: `buildSystemPrompt` appends five new instruction sentences (never remove a Kept_Item via `remove_item`/`clear_plants`; ask and wait before touching a Pool_Fence; read `keep` before removing anything; describe a closed louvred roof as shading, open as not; report `siteWarnings` in plain words with the QBCC reminder). These are plain string additions to the existing joined-array return value.
- `routes/designs.ts`: new `handleSetLouvres(c, deps)` following the exact shape of `handleSetPets` (validate `:id`, parse+validate body, call `set_louvres` via `deps.mcp.callTool`, map `errorCode(result)` to status: `design_not_found`→404, `item_not_found`→404, `not_a_louvred_roof`→409, else the generic 502/503 paths). `handleRemoveItem` adds a status line: `errorCode(result) === 'item_kept'` → 409 (reusing the function's existing code→status pattern, no new branching style introduced).
- `app.ts`: one new route, `app.put('/api/designs/:id/structures/:sid/louvres', (c) => handleSetLouvres(c, deps))`.
- `evals.md`: two new cases appended, following the file's existing case format.

### 11. Frontend (`frontend/`)

- `api/types.ts`: mirrors the new wire types (`Structure` gains `material?`, `gate?`, `louvreState?`, `keep?`; `Bed` gains `edging?`, `keep?`; `Design` gains `trees?`, `areas?`, `windows?`; `CheckResult` gains `siteWarnings?`/`keptItems?` — the file already states it keeps its own copy of backend types with a comment naming the source).
- `plan/structureHeight.ts`: `DEFAULT_HEIGHTS` gains the same 7 entries as the backend copy.
- `plan/castsShade.ts` (new file, beside `structureHeight.ts`): the mirrored `castsShade(structure)`, written independently from `src/types.ts`'s implementation (not re-exported, per the "frontend imports nothing from outside frontend/" rule) but checked against it by a parity test in the Server's test suite (Requirement 13.13) that imports both and compares every Structure_Type with each Louvre_State (`open`, `closed` and absent/`undefined`). It implements the same table as the root predicate (Components section 1): `true` for `house`, `shed`, `fence`, `water_tank`, `compost_bin`, `seating`, `patio`, `path`, `garage`, `gazebo` and a closed `louvred_roof`; `false` for the three enclosures, `pool`, `pool_fence`, `deck`, `lawn` and an open or absent-state `louvred_roof`. The 3D fallback uses this copy.
- `plan/structureStyle.ts`: `styleGroupFor` grows cases for the 7 new types, returning new groups (e.g. `'water'` for pool, `'fence'`-like `'pool_fence'`, `'roofed'` for gazebo/louvred_roof, `'ground'` for lawn) consumed by `PlanView.tsx`'s existing per-group rendering switch.
- `plan/PlanView.tsx`: new rendering branches per Requirements 16–18, each adding an SVG fragment keyed by the existing `data-testid="structure"` pattern (or a new `data-testid="tree"` / `"area"` / `"window"` for the new item kinds), new `<pattern>` defs in the existing `<defs>` block for the lawn/paving/timber/stone textures, and the Plan_Controls row gaining one pill per Louvred_Roof that calls the new REST route and replaces the Design on success (mirroring how the existing pet toggle / arrange-bed controls call their routes and replace state).
- 3D view: the simple fallback (wherever it currently extrudes structures — same module that already calls the frontend `resolveHeight`) adds the flat/thin-wall/roof-slab special cases from Requirement 19.7–19.12, using the mirrored `castsShade`/`resolveHeight`.

## Data Models

```mermaid
classDiagram
    class Design {
      +string id
      +string name
      +string postcode
      +number northAngle
      +Point[] lotBoundary
      +Structure[] structures
      +Bed[] beds
      +PlantPlacement[] plantPlacements
      +boolean hasPets?
      +Tree[] trees?
      +Area[] areas?
      +Window[] windows?
    }
    class Structure {
      +string id
      +string name
      +StructureType type
      +Point[] polygon
      +number height?
      +PathMaterial material?
      +Point gate?
      +LouvreState louvreState?
      +boolean keep?
    }
    class Bed {
      +string id
      +string name
      +Point[] polygon
      +Surface surface
      +string enclosureId?
      +BedEdging edging?
      +boolean keep?
    }
    class PlantPlacement {
      +string id
      +string plantId
      +string bedId
      +Point position
      +number spread
      +boolean keep?
    }
    class Tree {
      +string id
      +string name
      +Point position
      +number height
      +number spread
      +TreeKind kind
      +true castsShade
      +boolean keep?
    }
    class Area {
      +string id
      +string name
      +number x
      +number y
      +number width
      +number depth
    }
    class Window {
      +string id
      +string name
      +string structureId
      +Point position
      +Facing facing
    }
    Design "1" --> "*" Structure
    Design "1" --> "*" Bed
    Design "1" --> "*" PlantPlacement
    Design "1" --> "*" Tree
    Design "1" --> "*" Area
    Design "1" --> "*" Window
    Window --> Structure : structureId (house)
```

`CheckResult` gains `siteWarnings: SiteWarning[]` and `keptItems: KeptItem[]` as shown in Components §6. All distances and coordinates follow the project coordinate convention: metres, `(0,0)` at the lot's bottom-left as drawn, `x` right, `y` up, `northAngle` clockwise degrees from the top of the page to true north.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The prework above found a rich input space behind nearly every acceptance criterion — the new types, the new rule-crossing structures (pool/fence, gazebo/louvred_roof overlap exceptions), the climbable-zone geometry, the keep flag, and the tree shadow model are all parameterized over type, geometry, or state in ways that make 100-input property testing far more effective than a handful of examples. The reflection pass below removes duplicate coverage before the final list.

### Redundancy reflection

- Requirement 2.1's "existing rules generalized to every New_Type" and 2.15's "treated as Obstacle" describe the same mechanism from two requirement angles; **Property 1** below covers both.
- Requirement 3.4 ("Pool counted as enclosed when fully contained by a fence") and Requirement 12.2 ("pool_barrier warning present iff no fence fully contains it") are the same existential condition stated as a definition and as a warning; **Property 9** covers both, and 3.4 needs no separate property.
- Requirement 9.1 ("`keep` accepted on `add_structure`/`add_tree`/`place_plant`") is subsumed by **Properties 5, 10 and 16**, each of which already asserts the stored object echoes every accepted input field, including `keep`; no separate property is needed.
- Requirements 2.6 (items fully inside a fence are exempt from overlap checks) and 2.7/2.8 (Fence_Crossing is rejected) are two sides of the same partition (fully inside / fully outside / crossing); **Property 4** states all three outcomes of one partition in a single property rather than splitting it in two.
- Requirements 12.3, 12.4 and 12.5 (climbable_zone for a plant, a Tree, a Structure) differ only in which kind of item is being tested; **Property 11** is written once, generically over "item shape", and exercised with all three item kinds by the test's generator, rather than as three near-identical properties.

### Property 1: New obstacle types follow the existing placement pipeline

*For any* New_Type other than `lawn` and `pool_fence`, and any Design, adding a Structure of that type SHALL be rejected with the same kind and message format as an existing Obstacle_Type when it lies outside the Lot_Boundary, duplicates a Structure name, overlaps a Bed (unless the overlap is with a Pool/Roofed_Structure exception or the Bed lies fully inside a Pool_Fence), or overlaps another Structure (subject to the same exceptions) — and SHALL be accepted otherwise, in the order lot containment, name, beds, other structures.

**Validates: Requirements 2.1, 2.15**

### Property 2: Pool overlap rules

*For any* Design, a Pool SHALL be rejected when its polygon has an Interior_Overlap with any Structure that is not a Pool_Fence fully containing it, and any other Structure (other than a Pool_Fence) SHALL be rejected when it has an Interior_Overlap with an existing Pool; both rejections name the other Structure.

**Validates: Requirements 2.2, 2.3**

### Property 3: Pool fence must fully contain its pool

*For any* Pool_Fence polygon and Pool polygon that have an Interior_Overlap, the Pool_Fence SHALL be accepted if and only if it has Full_Containment of the Pool.

**Validates: Requirements 2.5**

### Property 4: Items relative to a pool fence partition into inside, outside and crossing

*For any* Pool_Fence and any Bed or Structure polygon, exactly one of the following holds: it lies fully inside the fence (addition accepted, with no bed-overlap or structure-overlap rule applied between the two), it lies fully outside the fence (the normal overlap rules apply as if the fence were not there), or it makes a Fence_Crossing with the fence (the Bed, Structure, or the Pool_Fence itself, whichever is being added, is rejected, naming the other).

The partition applies to `add_bed` and to every Bed move or resize exactly as it does to `add_structure`: a Bed fully inside a Pool_Fence is accepted, and a Bed that crosses the fence line is rejected with a message naming the Pool_Fence.

**Validates: Requirements 2.6, 2.7, 2.8, 2.18, 2.19**

### Property 5: Roofed structure overlap exceptions

*For any* Roofed_Structure (`gazebo` or `louvred_roof`) and any other Structure with an Interior_Overlap with it, the overlap SHALL be accepted when the other Structure's type is `patio`, `deck`, `path` or `pool_fence`, and SHALL be rejected (naming the other Structure) in every other case, regardless of which of the two Structures is being added.

**Validates: Requirements 2.9, 2.10, 2.11**

### Property 6: Lawn only checks lot containment and name

*For any* Design and any Lawn polygon contained in the Lot_Boundary with a name not used by another Structure, adding the Lawn SHALL succeed regardless of whether its polygon overlaps any Bed or other Structure; and for any Lawn polygon that is not contained in the Lot_Boundary, or whose name duplicates an existing Structure's name, adding it SHALL be rejected with the corresponding existing-style message.

**Validates: Requirements 2.12, 2.13, 2.14**

### Property 7: Rejected structure additions never change the stored design

*For any* Design and any `add_structure` input that is rejected for any reason in Properties 1-6 or Requirement 1.7/1.8, the Design returned by a subsequent `get_design` SHALL be identical to the Design before the call, and no resource list changed notification SHALL be sent.

**Validates: Requirements 2.16**

### Property 8: Rejection and site-warning messages never exceed the length cap

*For any* name or combination of names (including names at or near `MAX_STRUCTURE_NAME`/`MAX_BED_NAME` characters) that produces a rejection message from `add_structure`, `add_bed`, `add_tree`, `add_area` or `add_window`, or a Site_Warning message from `check_design`, the resulting message length SHALL be at most `MAX_MESSAGE_LENGTH`, and a `climbable_zone` message SHALL still end with "check with QBCC" after truncation.

**Validates: Requirements 2.17, 12.11, 12.7**

### Property 9: Pool barrier warning reflects fence coverage

*For any* Design containing one Pool and zero or more Pool_Fences, the Check_Design result SHALL contain exactly one `pool_barrier` Site_Warning naming that Pool if and only if no Pool_Fence has Full_Containment of the Pool's polygon.

**Validates: Requirements 3.4, 12.2**

### Property 10: Pool fence gate resolution and tolerance

*For any* Pool_Fence creation input, the stored Gate SHALL equal the supplied `gate` point when one is given and lies within Wall_Tolerance of the fence line, SHALL equal the midpoint of the polygon's first edge when no `gate` is given, and the creation SHALL be rejected when the supplied `gate` point lies farther than Wall_Tolerance from the fence line.

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 11: Climbable zone membership matches the distance band, with category exclusions

*For any* Pool_Fence and any plant placement, Tree or Structure, a `climbable_zone` Site_Warning for that item and that fence SHALL appear if and only if: the item is not the fence itself, not a Pool, not a Lawn, and (for a plant placement) its catalogue plant's `matureHeight` is at least the Plant_Height_Threshold, or (for a Structure) its Effective_Height is above 0; and the item lies within the band, measured as follows: a plant placement by its position; a Structure by the minimum edge-to-edge distance between its polygon and the fence line, together with whether it lies inside or outside the fence (not by vertices only); a Tree by `distanceToBoundary(centre) - spread / 2`. The bands are at most 0.9 m outside the fence line and at most 0.3 m inside it.

**Validates: Requirements 12.3, 12.4, 12.5, 12.6, 12.8a, 12.8b**

### Property 12: Climbable zone distance predicate

*For any* rectangular Pool_Fence and any point, the point SHALL be reported as within the Climbable_Zone if and only if its distance to the fence line is at most 0.9 m when the point lies outside the fence, or at most 0.3 m when the point lies inside it. *For any* rectangular Pool_Fence and any rectangular Structure fully outside it, `structureInClimbableZone` SHALL be true if and only if the minimum edge-to-edge distance is at most 0.9 m, and *for any* Tree, `treeInClimbableZone` SHALL be true if and only if `distanceToBoundary(centre) - spread / 2` is within the same bound for its side.

**Validates: Requirements 12.8, 12.8a, 12.8b**

### Property 13: Lawn shade warning reflects winter sun hours

*For any* Design containing a Lawn, a `lawn_shade` Site_Warning with `effect: 'wilt'` for that Lawn SHALL appear if and only if the Lawn's Winter_Sun_Hours, computed from its sample points excluding any point inside a Bed or a non-Lawn, non-Pool_Fence Structure footprint, are below 4 — and no warning (and no error) SHALL be produced when every sample point is excluded.

**Validates: Requirements 12.9, 12.10**

### Property 14: Site warnings are ordered consistently

*For any* Design producing more than one Site_Warning, the `siteWarnings` array SHALL be ordered first by `kind` in the sequence `pool_barrier`, `climbable_zone`, `lawn_shade`, and then by `itemId` within the same `kind`.

**Validates: Requirements 12.12**

### Property 15: Check_design is unchanged for designs without the new ground/pool items

*For any* Design built only from `create_design`, `add_bed`, `add_structure` (existing types only), and `place_plant` (i.e. with no Pool, Pool_Fence, Lawn, Tree, Area or Window), `check_design`'s `siteWarnings` array SHALL be empty, its `keptItems` array SHALL be empty, and its `beds`, `warnings`, `unknownPlantIds`, `plants`, `location` and `winterShadows` fields SHALL equal the values `check_design` produced for that same Design before this feature. The generator MUST include `patio` and `path` Structures (with and without a `height` above 0) and `seating`, because those types already appear in `winterShadows` (an empty polygon at default height 0, a real polygon with a height above 0, and a real polygon for `seating` at 0.5 m). The expected values are computed by a frozen copy of the pre-feature `winterShadowsFor` and `checkDesign` captured from the current code before any change, not by the new code.

**Validates: Requirements 12.1, 12.13, 13.2a, 19.4**

### Property 16: Tree placement and removal

*For any* Design and any valid `add_tree` input (position inside the Lot_Boundary, not inside a Structure other than `lawn`, `patio`, `deck`, `path` or `pool_fence`, a `height` from 0.5 to 40, a `spread` from 0.5 to 30, a `kind` of `palm`, `broadleaf` or `conifer`, and a name not used by another Tree), the Tree SHALL be added with `castsShade` true and its `keep` field equal to the input's `keep` (or absent when omitted); for any invalid `position`, out-of-range `height`/`spread`, invalid `kind`, or duplicate name, the Tree SHALL be rejected naming the offending field or Structure; and removing a Tree by `id` SHALL remove exactly that Tree and change nothing else, including when the Tree's Canopy extends over a Structure, Bed or the Lot_Boundary edge.

**Validates: Requirements 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11, 8.13**

### Property 17: Tree shadow uses the raised canopy disc, not a solid column

*For any* Tree and any sun sample with the sun up, `treeShadowPolygon` SHALL equal the canopy disc polygon (radius `spread / 2` at the trunk position) translated by `min(height / tan(altitude), MAX_SHADOW_LENGTH_M)` away from the sun, and nothing else. Consequently, any point that lies inside the canopy radius but not inside the translated disc SHALL NOT be counted as shaded by the Tree at that sample; and any point inside the translated disc SHALL be counted as `TREE_TRANSMISSION[kind]` of a sunlit sample (0.5 for `palm`, 0 for `broadleaf` and `conifer`).

The test MUST include this fixed case alongside the generated ones: a point next to the trunk, inside the canopy radius but not inside the translated disc, is lit at a mid-morning winter sample (21 June, about 09:30 local solar time, sun altitude low enough that the translated disc has moved clear of that point). This assertion MUST NOT be weakened, loosened, skipped or removed to make the test pass. If it fails, the implementation is wrong (most likely `shadowPolygon` was reused and sweeps a solid column), and the implementation is what must change.

**Validates: Requirements 13.5, 13.6, 13.7**

### Property 18: Shade predicate matches the specification table

*For any* Structure_Type and any Louvre_State (`open`, `closed` or absent/`undefined`), `castsShade(structure)` SHALL return `true` exactly for: `house`, `shed`, `fence`, `water_tank`, `compost_bin`, `seating`, `patio`, `path`, `garage`, `gazebo`, and `louvred_roof` with Louvre_State `closed`; and `false` exactly for `netted_enclosure`, `shade_house`, `glasshouse`, `pool`, `pool_fence`, `deck`, `lawn`, and `louvred_roof` with Louvre_State `open` or absent. `patio` and `path` are in the `true` list regardless of height.

**Validates: Requirements 13.1, 13.2, 13.2a, 13.3, 13.4**

### Property 19: Root and frontend shade predicates agree

*For all* eighteen Structure_Types, each combined with each of the Louvre_States `open`, `closed` and absent (`undefined`), the root `castsShade(structure)` in `src/types.ts` and the mirrored `castsShade(structure)` in `frontend/src/plan/castsShade.ts` SHALL return the same result. The test enumerates the full type-by-state product, so it is exhaustive rather than sampled, and it fails when any single result differs. Both copies implement the table in Property 18.

**Validates: Requirements 13.10, 13.11, 13.12, 13.13**

### Property 20: Adding a no-shadow item never changes sun hours

*For any* Design and any new Structure whose type is `pool`, `pool_fence`, `deck` or `lawn`, or any new Louvred_Roof with Louvre_State `open` (or absent), the Sun_Engine SHALL report the same sun hours for every bed and lawn sample point before and after the addition. These are the types for which `castsShade(structure)` is `false` (Requirement 13.2, 13.4).

`patio` and `path` are NOT in the `castsShade`-false list. They may also appear in this property's generator only at their default height 0, and only because their shadow polygon is empty at height 0, so they change no sun hours. A `patio` or `path` with a `height` above 0 does produce a shadow and is excluded from this property.

**Validates: Requirements 13.14**

### Property 21: Closing a louvred roof never increases sun hours

*For any* Design containing a Louvred_Roof and any point, the sun hours the Sun_Engine reports for that point SHALL be no greater when the roof's Louvre_State is `closed` than when it is `open`.

**Validates: Requirements 13.15**

### Property 22: Louvre state transitions are idempotent and validated

*For any* Design with a Louvred_Roof, calling `set_louvres` twice in a row with the same `state` SHALL leave the Design exactly as the first call left it (idempotence), and `set_louvres` SHALL be rejected when `structure_id` does not match any Structure, when it matches a Structure that is not a Louvred_Roof, or when `state` is not `open` or `closed`.

**Validates: Requirements 4.3, 4.4, 4.5, 4.6, 4.7, 14.6**

### Property 23: Path material defaults, validates and round-trips

*For any* `add_structure` call creating a `path`, the stored Path_Material SHALL equal the supplied `material` when it is one of `pavers`, `gravel`, `stepping_stones` or `concrete`; SHALL be rejected naming the `material` field for any other value; and SHALL default to `pavers` when `material` is omitted.

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 24: Bed edging is validated and idempotent

*For any* Design and Bed, `set_bed_edging` SHALL store exactly the supplied `edging` value when it is `none`, `steel`, `brick`, `timber` or `stone`, and leave every other field of the Bed, every plant placement and every Structure unchanged; SHALL be rejected naming the `edging` field for any other value; and setting the Bed's current Edging again SHALL return the Design unchanged as a success.

**Validates: Requirements 7.3, 7.5, 7.6, 7.7**

### Property 25: Keep flag protects items from removal and bulk clearing

*For any* Design and any plant placement, Tree, Structure or Bed whose Keep_Flag is `true`, `remove_item` on that item's `id` (or, for a plant placement, on its containing Bed's `id`) SHALL fail with code `item_kept` naming the item and leave the Design unchanged; and `clear_plants` SHALL retain exactly the plant placements whose Keep_Flag is `true` and remove every other placement.

**Validates: Requirements 9.6, 9.7, 9.8**

### Property 26: Set-keep is idempotent and the kept-items list is exact

*For any* Design, calling `set_keep` twice with the same `keep` value for the same item SHALL leave the Design exactly as the first call left it; and the Check_Design result's `keptItems` array SHALL list exactly the plant placements, Trees, Structures and Beds whose Keep_Flag is `true`, with the correct `kind`, and SHALL be empty when no item is kept.

**Validates: Requirements 9.5, 9.9, 9.10**

### Property 27: Area placement, overlap tolerance and removal

*For any* Design and any `add_area` input with a `name` of 1 to 50 characters not used by another Area, positive `width` and `depth`, and a rectangle contained in the Lot_Boundary, the Area SHALL be added even when its rectangle overlaps another Area; for any rectangle not contained in the Lot_Boundary, or a duplicate name, or a non-positive `width`/`depth`, the Area SHALL be rejected naming the offending field or the Lot_Boundary; and removing an Area by `id` SHALL remove exactly that Area and change nothing else.

**Validates: Requirements 10.3, 10.4, 10.5, 10.6, 10.7, 10.8**

### Property 28: Bed area lookup picks the first containing area in array order

*For any* Design with any number of Areas and any Bed, the Check_Design result's `area` field for that Bed SHALL equal the `name` of the first Area (in `Design.areas` order) whose rectangle contains the Bed polygon's centroid, and SHALL be absent when no Area contains that centroid.

**Validates: Requirements 10.9, 10.10**

### Property 29: Window placement, wall tolerance and cascade removal

*For any* Design and any `add_window` input, the Window SHALL be added when `structure_id` matches a `house` Structure, `position` lies within Wall_Tolerance of that house's polygon boundary, `facing` is one of the eight Facing values, and `name` is not used by another Window; it SHALL be rejected (naming the appropriate reason) otherwise; removing a Window by `id` SHALL remove exactly that Window; and removing its house SHALL also remove every Window whose `structureId` is that house.

**Validates: Requirements 11.3, 11.4, 11.5, 11.6, 11.7, 11.8**

### Property 30: Stored designs round-trip through the schema unchanged

*For any* Design value, including one that uses every new field (`trees`, `areas`, `windows`, Structure `material`/`gate`/`louvreState`/`keep`, Bed `edging`/`keep`, plant placement `keep`), validating it with `DesignSchema`, serializing it to JSON and parsing it again SHALL produce a Design that is deep-equal to the original.

**Validates: Requirements 19.6**

## Error Handling

All new failure paths follow the two error-reporting conventions the codebase already has:

1. **Operations-level rejections** (`add_structure`, `add_tree`, `add_area`, `add_window`, `set_louvres`, `set_bed_edging`, `set_keep`, `remove_item`) return a discriminated `{ ok: false, kind, message }` value from the pure function in `operations.ts`. `server.ts`'s `mutate()` helper turns this into an `errorResult(message, kind)` — an MCP `CallToolResult` with `isError: true` and `_meta.code = kind` — without saving or notifying. New `kind` values introduced: `item_kept`, `item_not_found` (reused for `set_louvres`/`set_keep` lookups), `bed_not_found` (reused for `set_bed_edging`), and `not_a_louvred_roof` for `set_louvres` called on a Structure that is not a Louvred_Roof (Requirement 4.5). The `not_a_louvred_roof` message names the structure and says it is not a louvred roof. `setLouvres` returns `{ ok: false, kind: 'not_a_louvred_roof', message }` and `errorResult` puts the kind in `_meta.code`.
2. **Validator-level rejections** (malformed `material`, `gate`, `state`, `edging`, `kind`, `height`, `spread`, `name`, `facing`, `width`/`depth`) return `{ ok: false, error: { field, message } }` from `validator.ts`, turned into `errorResult(message)` with no code, exactly like every existing validator failure.

The REST layer (`routes/designs.ts`) keeps deciding HTTP status from `errorCode(result)` only, never from message text (Requirement 14.8), by extending the existing `code === '...'` chain in `handleSetLouvres` (`design_not_found` and `item_not_found` → 404, `not_a_louvred_roof` → 409, Requirement 14.6) and adding one line to `handleRemoveItem` for `item_kept` → 409 (Requirement 14.9). The 409 for `not_a_louvred_roof` is chosen from the code in `_meta.code`. The message is passed through to the response body and is never inspected. Unavailable/timeout/call-failure handling (503/502) is the existing `deps.mcp.available`/`withTimeout` logic, reused verbatim.

Schema-level errors (a stored file with a new field of the wrong type or value) are caught by `DesignSchema`'s existing Zod parse in `store.ts`'s load path, which already reports a parse failure as the corrupt-file case (`CORRUPT_MESSAGE` in `server.ts`); no new error path is introduced there, only new fields to validate.

The frontend's louvre pill follows Requirement 18.5/18.6: a failed `PUT .../louvres` call leaves the current Design in place, surfaces the error message near the Plan_Controls (reusing whatever inline-error component the existing pet-toggle/arrange-bed controls use), and the pill is disabled only while its own call is in flight, matching the existing per-action disabled-state pattern already used elsewhere in `App.tsx`.

## Testing Strategy

Tests are written before the implementation they exercise, and every new test must fail for the right reason (missing type, missing tool, missing warning) before any production code for that behavior exists — matching the project's existing TDD convention, visible from the paired `*.ts`/`*.test.ts` and `*.property.test.ts` files already in `src/`. Suites continue to run serially via npm scripts, never in parallel (Requirement 20.15).

### Preservation tests (backward compatibility) — written first

These lock down "nothing that worked before breaks", and should be the very first tests added, before any new type or field exists:

- A fixture Design JSON file written in today's shape (no `trees`/`areas`/`windows`/new Structure or Bed fields) continues to load via `DesignSchema`/`store.ts` and round-trips unchanged (extends the existing `store.extra.test.ts` / `server.pathTouching.preservation.test.ts` pattern).
- `check_design` run against that fixture (and against a handful of existing designs built purely from `add_bed`/`add_structure`/`place_plant`) returns `beds`, `warnings`, `unknownPlantIds`, `plants`, `location` and `winterShadows` byte-identical to golden values captured from the CURRENT code before any change is made (the capture is the first commit of the work, and the golden files are never regenerated from new code). The golden designs MUST include a `patio` and a `path` at default height 0 (each appears in `winterShadows` with an empty polygon), a `patio` and a `path` with a height above 0 (real polygons), and `seating` (a real polygon at 0.5 m), alongside `house`, `shed`, `fence`, `water_tank` and `compost_bin`, with `siteWarnings: []` and `keptItems: []` appended (this is also Property 15, run additionally as a fixed-fixture example test for a human-readable regression baseline).
- Every existing Structure_Type keeps its `DEFAULT_HEIGHTS` entry and its existing placement acceptance/rejection behaviour (extends `operations.addStructure.height.property.test.ts`).
- The frontend's existing PlanView/App test suites (snapshot- and `data-testid`-based) continue to pass unmodified against a Design with none of the new items (Requirement 21.10).

### Unit and example tests

- Bed and pool fence (Requirements 2.18, 2.19): `add_bed` fully inside a Pool_Fence is accepted; `add_bed` that crosses the fence line is rejected with a message naming the fence; moving or resizing a Bed so that it ends fully inside is accepted and so that it crosses is rejected naming the fence, leaving the stored Design unchanged.
- Climbable zone, long shed (Requirements 12.8a): a long, thin `shed` whose edge passes within 0.9 m of the fence line while every one of its corners is farther than 0.9 m from the fence line produces a `climbable_zone` warning. A vertex-only implementation fails this test, so it must not be weakened.
- Tree shadow, lit beside the trunk (Requirement 13.5): the fixed case in Property 17, which must not be weakened to pass.
- `set_louvres` on a non-louvred-roof Structure returns code `not_a_louvred_roof`, and the route test checks the 409 with a message that does not contain the words "louvred roof" to prove the status comes from the code (Requirements 4.5, 14.6).
- One test per new Structure_Type (7 total) showing its `DEFAULT_HEIGHTS` entry, one accepted placement, and one rejected overlap where a rule applies (Requirement 20.4).
- `set_louvres`, `set_bed_edging`, `set_keep`, `add_tree`, `add_area`, `add_window`: happy path, not-found codes, and (where applicable) validation-error examples, following the shape of `operations.test.ts`/`validator.test.ts`.
- Each new MCP tool is listed by `server.tools.test.ts` (extended) with its input fields/descriptions and a matching output schema (`server.everyTool.outputSchema.test.ts`, extended) — Requirement 20.10.
- `castsShade(structure)` unit tests: false for an open or stateless Louvred_Roof, true for a closed one; true for every existing non-enclosure type including `patio` and `path`; false for the three enclosures, `pool`, `pool_fence`, `deck` and `lawn`; `winterShadowsFor` output for Designs with only existing types equals the stored expected output; `TREE_TRANSMISSION` equals `{ palm: 0.5, broadleaf: 0, conifer: 0 }` (Requirement 20.12). A Tree shadow unit test covers a point next to the trunk being lit, and a `palm` sample counting 0.5 while `broadleaf` and `conifer` count 0 (Requirement 20.13). The parity test iterates every Structure_Type with `open`, `closed` and absent Louvre_State (Requirements 13.13, 20.14). Existing `types.castsShade.test.ts` and `sun/shadeAgreement.property.test.ts` are updated to call `castsShade(structure)` instead of `castsShade(type)` (Requirement 20.11).
- Backend: route status tests for every case in Requirement 14 (`handleSetLouvres`), an allowlist test that all 6 new tools pass the allowlist and the `design_id` guard, and a system-prompt test asserting the 5 new instruction sentences are present (Requirement 21.1-21.3).
- Frontend: component tests with `data-testid` hooks for every drawing rule in Requirements 16-18 (pool water/ripples, pool fence dashed line + gate mark, garage roof hatch, patio/deck textures, gazebo posts, louvred roof slats vs outline, path materials, lawn texture, layer order, bed edging border, tree symbols per kind, keep marker, area label at its own corner vs structure label at its corner, window mark, louvre pill including disabled/error states), plus a stylesheet test that new rules reference colours only via `var(--name)`, plus 3D-fallback tests for the flat/thin-wall/roof-slab special cases. These are rendering/interaction behaviors and are deliberately **not** property-based, per the project's PBT applicability rules; component/snapshot tests with concrete fixtures are the right tool.

### Property-based tests

Each property below is implemented as a single property-based test using **fast-check** (the library already used throughout `src/*.property.test.ts`), with `numRuns: 20` as required by Requirements 20.7-20.9 and 21.11, and a comment tag of the form:

`// Feature: landscape-elements, Property N: <property text>`

| # | Property | Primary file(s) |
|---|---|---|
| 1 | New obstacle types follow the existing placement pipeline | `operations.newTypes.property.test.ts` |
| 2 | Pool overlap rules | `operations.pool.property.test.ts` |
| 3 | Pool fence must fully contain its pool | `operations.poolFence.containment.property.test.ts` |
| 4 | Items relative to a pool fence partition into inside/outside/crossing | `operations.poolFence.crossing.property.test.ts` |
| 5 | Roofed structure overlap exceptions | `operations.roofed.property.test.ts` |
| 6 | Lawn only checks lot containment and name | `operations.lawn.property.test.ts` |
| 7 | Rejected structure additions never change the stored design | `operations.reject.property.test.ts` (extended) |
| 8 | Messages never exceed the length cap | `messages.length.property.test.ts` (extended) |
| 9 | Pool barrier warning reflects fence coverage | `checkDesign.poolBarrier.property.test.ts` |
| 10 | Pool fence gate resolution and tolerance | `operations.poolFence.gate.property.test.ts` |
| 11 | Climbable zone membership | `checkDesign.climbableZone.property.test.ts` |
| 12 | Climbable zone distance predicate | `geometry.climbableZone.property.test.ts` |
| 13 | Lawn shade warning | `checkDesign.lawnShade.property.test.ts` |
| 14 | Site warnings ordering | `checkDesign.siteWarnings.order.property.test.ts` |
| 15 | Check_design unchanged for designs without new ground/pool items | `checkDesign.preservation.property.test.ts` |
| 16 | Tree placement and removal | `operations.addTree.property.test.ts` |
| 17 | Tree shadow uses the raised canopy disc | `sun.treeShadow.property.test.ts` |
| 18 | Shade predicate matches the specification table | `types.castsShade.property.test.ts` |
| 19 | Root and frontend shade predicates agree | `sun/shadeAgreement.property.test.ts` (extended) |
| 20 | Adding a no-shadow item never changes sun hours | `sun.noShadowMetamorphic.property.test.ts` |
| 21 | Closing a louvred roof never increases sun hours | `sun.louvreMetamorphic.property.test.ts` |
| 22 | Louvre state transitions are idempotent and validated | `operations.setLouvres.property.test.ts` |
| 23 | Path material defaults, validates and round-trips | `operations.pathMaterial.property.test.ts` |
| 24 | Bed edging is validated and idempotent | `operations.setBedEdging.property.test.ts` |
| 25 | Keep flag protects items from removal and bulk clearing | `operations.keep.remove.property.test.ts` |
| 26 | Set-keep is idempotent and kept-items list is exact | `operations.setKeep.property.test.ts`, `checkDesign.keptItems.property.test.ts` |
| 27 | Area placement, overlap tolerance and removal | `operations.addArea.property.test.ts` |
| 28 | Bed area lookup picks the first containing area | `checkDesign.areaLookup.property.test.ts` |
| 29 | Window placement, wall tolerance and cascade removal | `operations.addWindow.property.test.ts` |
| 30 | Stored designs round-trip through the schema unchanged | `schema.roundTrip.property.test.ts` (extended from existing `schema.property.test.ts`) |

Generators reuse the existing helpers already built for `addBed.polygon.preservation.property.test.ts`, `operations.addStructure.property.test.ts` and `geometry.property.test.ts` (random simple polygons, random points inside/outside/crossing a polygon, random lot boundaries) rather than duplicating polygon-generation logic, consistent with the "extend, don't duplicate" principle applied to the test code itself.

### Dual coverage rationale

Unit/example tests catch concrete, named bugs (a specific overlap rejected with the wrong message, a specific tool missing from the allowlist) and cover UI rendering, which property testing is not suited for. Property tests catch the cases a fixed example would miss — a polygon that just barely crosses a fence line, a name that is exactly `MAX_MESSAGE_LENGTH` characters after truncation, a Tree whose canopy just touches a Climbable_Zone boundary — across the wide, continuous geometry and string-length input spaces this feature introduces. Both run in the same CI invocation; neither replaces the other.
