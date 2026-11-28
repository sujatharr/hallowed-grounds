# Design Document

## Overview

This feature adds a plant catalogue, a sun/shade engine and three MCP tools (`suggest_plants`, `place_plant`, `check_design`) to the Hallowed Grounds Server, wires the new tools into the Groundskeeper backend, and surfaces warnings, plant circles and a shopping list in the web app.

The Server already has a working pattern for adding a mutating tool (`add_bed`, `add_structure`): a permissive Zod input schema, a `Validator` function that turns malformed input into a named `Error_Result`, a pure `operations.ts` function that applies business rules and returns either an updated `Design` or a typed failure, and a thin `server.ts` registration that wires validation, the operation, persistence and the resource-list-changed notification together. This design follows that pattern for `place_plant`, and follows the `get_design`/`list_designs` read-only pattern for `suggest_plants` and `check_design`.

**Note on "Validator" in Requirements 8.4, 8.5 and 9.3**: the requirements document uses the term "Validator" without defining it in the Glossary. This design interprets "THE Validator" as exactly the same validation layer that handles `add_bed` and `add_structure` today — a function in `src/validator.ts`, following the existing `validateAddBed`/`validateAddStructure` shape, that runs before any store or catalogue access and returns a named `Error_Result` for a malformed field. `validateSuggestPlants`, `validatePlacePlant` and `validateCheckDesign` are added to that same file alongside the existing validators.

Two new pure modules are added at the repo root, alongside `src/operations.ts` and `src/geometry.ts`:
- `src/plants/` — the catalogue data, the `PlantCatalogue` interface, `JsonPlantCatalogue`, and plant-side pure helpers (sun-band fit, search filtering).
- `src/sun/` — the location lookup, sun-position sampling, compass/page conversion, shadow geometry and Sun_Hours aggregation. All pure, no I/O (Requirement 19).

**Pet safety.** The feature also tracks pets. A Plant's `toxicToPets` is a Pet_Status record (`status` of `toxic`, `non_toxic` or `not_listed`, plus `note`, `checkedAgainst` and `checkedOn`) checked against the ASPCA list. `verified` true means only "pet status checked against ASPCA". The Design gets an optional `hasPets` boolean (absent means false). A fourth tool, `set_pets`, sets it, and `create_design` takes an optional `has_pets`. `check_design` always warns `pet_toxic` for `toxic` Plants, and warns `pet_unlisted` for `not_listed` Plants only when `hasPets` is true. `suggest_plants` with `pet_safe` true returns only `non_toxic` Plants. The web app shows a skull mark for `pet_toxic` Warnings and a "Pets" checkbox in the header. The checkbox calls `PUT /api/designs/:id/pets`, which calls `set_pets` directly, so chat and checkbox share one tool. The committed `src/plants/catalogue.json` (37 Plants, all `verified: true`) is supplied by the user. The implementation uses it as is and never edits or regenerates it.

Nothing in this feature makes a network request or starts a background process, timer or child process. Sun position comes from the [suncalc](https://www.npmjs.com/package/suncalc) npm package (MIT licence, no dependencies), which runs in-process and makes no network requests; the location lookup is a static table keyed by postcode. Both run synchronously inside the existing MCP tool call.

## Architecture

```mermaid
graph TD
    subgraph "Server (repo root src/)"
        ST[server.ts] --> VAL[validator.ts]
        ST --> OPS[operations.ts]
        OPS --> GEO[geometry.ts]
        OPS --> PCAT[plants/PlantCatalogue]
        ST --> CHK[checkDesign.ts]
        CHK --> SUN[sun/ engine]
        CHK --> PCAT
        ST --> SP2[set_pets via mutate]
        SP2 --> DSG[Design.hasPets]
        CHK --> DSG
        ST --> SUG[suggestPlants.ts]
        SUG --> PCAT
        SUG --> CHK
        SUN --> LOC[sun/location.ts]
        PCAT --> JSON[plants/catalogue.json]
    end
    subgraph Backend
        CFG[config.ts allowlist] --> MCP[mcp/client.ts]
        MCP --> ST
        RT[routes/designs.ts check and pets endpoints] --> MCP
        SP[systemPrompt.ts] --> CFG
    end
    subgraph Frontend
        PV[plan/PlanView.tsx] --> API[api/client.ts]
        WP[plants/WarningsPanel] --> API
        SL[plants/ShoppingListPanel] --> API
        PT[header/PetsToggle] --> API
        API --> RT
    end
```

### Data flow for a placement and a check

1. The Groundskeeper (or a direct backend call) invokes `suggest_plants` for a Bed; the Server loads the Design, builds the Location from `postcode`, computes Summer_Hours/Winter_Hours for that one Bed via the Sun_Engine, filters and scores the Catalogue, and returns suggestions without touching the store's save path.
2. The Groundskeeper invokes `place_plant`; the Server validates input, loads the Design under its per-design lock (same `mutate` helper `add_bed` uses), runs the pure `placePlant` operation (geometry + catalogue lookups), saves on success, sends the resource-list-changed notification, and includes the subset of `check_design`'s Warnings that concern the new placement.
3. The Groundskeeper or the web app invokes `check_design`; the Server loads the Design (no lock needed, read-only) and computes the full `Check_Result` as a pure function of `(design, catalogue, year)`.
4. The backend's `GET /api/designs/:id/check` calls `check_design` on the Server directly, bypassing the model, exactly as described in Requirement 11.4.
5. The web app fetches the Check_Result whenever a Design loads or is replaced by a chat reply or by a pets response, and renders Plant_Circles, the Warnings_Panel and the Shopping_List_Panel from it.
6. When the user says they have pets (or none), the Groundskeeper invokes `set_pets`; the Server runs it through the same `mutate` helper as `add_bed`, saves, notifies and returns the Design. When the user toggles the "Pets" checkbox, the web app calls `PUT /api/designs/:id/pets`, and the backend calls the same `set_pets` tool directly, without the model, as the check endpoint does for `check_design`. The web app replaces its Design with the response (unless the response is for a different design than the current one, in which case it is discarded), and replacing the Design re-runs the design check by refetching the Check_Result, so `pet_unlisted` Warnings appear or disappear.

## Components and Interfaces

### `src/plants/` (Server)

**`src/plants/types.ts`**
```ts
export type Category = 'herb' | 'vegetable' | 'fruit' | 'flowering' | 'native' | 'shrub' | 'groundcover' | 'shade';
export type Tag = 'fragrant' | 'flowering' | 'fruiting' | 'edible' | 'bee_friendly' | 'bird_friendly' | 'native';
export type SunClass = 'full' | 'part' | 'shade';
export type WaterNeed = 'low' | 'medium' | 'high';

export type PetStatus = 'toxic' | 'non_toxic' | 'not_listed';

export interface ToxicToPets {
  status: PetStatus;
  note: string;            // 1-200 characters
  checkedAgainst: 'ASPCA';
  checkedOn: string;       // ISO date YYYY-MM-DD, a real calendar date
}

export interface Plant {
  id: string;
  commonName: string;
  botanicalName: string;
  category: Category;
  sun: SunClass;
  matureSpread: number; // metres
  matureHeight: number; // metres
  water: WaterNeed;
  edible: boolean;
  toxicToPets: ToxicToPets;
  possumFavourite: boolean;
  brisbaneNotes: string;
  sources: string[]; // https URLs
  verified: boolean;
  tags: Tag[];
}

export interface PlantSearchQuery {
  sun?: SunClass;
  category?: Category;
  tags?: Tag[];
  petSafe?: boolean;  // true selects only Plants whose toxicToPets.status is 'non_toxic'
  edible?: boolean;
  native?: boolean;
  lowWater?: boolean;
  maxSpread?: number;
}

export interface PlantCatalogue {
  getPlant(id: string): Plant | undefined;
  searchPlants(query: PlantSearchQuery): Plant[];
}
```

**`src/plants/sunBand.ts`** — pure helpers shared by `suggest_plants` and `check_design`:
```ts
export const SUN_BANDS: Record<SunClass, { min: number; max: number }> = {
  full: { min: 6, max: 24 }, part: { min: 3, max: 6 }, shade: { min: 0, max: 3 },
};
export function sunFit(sun: SunClass, summerHours: number, winterHours: number): 'good' | 'marginal' | 'none';
```

**`src/plants/validatePlant.ts`** — the per-Plant shape/consistency rules of Requirement 1 (criteria 5–15, excluding 1.13 which is an authoring policy, not a runtime check), exposed as a pure function:
```ts
export type PlantValidationResult = { ok: true } | { ok: false; field: string; message: string };
export function validatePlant(candidate: unknown): PlantValidationResult;
```
`JsonPlantCatalogue`'s constructor calls `validatePlant` on every entry at startup and throws (failing Server startup, Requirement 1.16) naming the first invalid `id` and field.

Pet_Status rules in `validatePlant` (Requirements 1.10, 1.11, 1.12, 1.17):
- `toxicToPets.status` is one of `toxic`, `non_toxic`, `not_listed`; `note` is 1 to 200 characters; `checkedAgainst` is exactly `"ASPCA"`; `checkedOn` matches `^\d{4}-\d{2}-\d{2}$` and round-trips through `Date.UTC` as a real calendar date (so `2024-02-30` is rejected). The "real calendar date" check is a design choice beyond the bare format in the request.
- Every Plant needs at least one `https` source. A `toxic` or `non_toxic` Plant also needs at least one source that passes `isAspcaUrl`. A `not_listed` Plant needs no ASPCA source.
- `isAspcaUrl(url)` parses the URL with `new URL`, and accepts it only when the protocol is `https:` and the host is `www.aspca.org` or `aspca.org`. Lookalike hosts such as `aspca.org.example.com` or `notaspca.org` are rejected.
- `verified` is only checked to be a boolean. The validator does not tie `verified` to the other fields.

`searchPlants` with `petSafe: true` keeps only Plants whose `toxicToPets.status` is `non_toxic`.

**`src/plants/jsonPlantCatalogue.ts`**
```ts
export class JsonPlantCatalogue implements PlantCatalogue {
  constructor(plants: readonly Plant[]); // throws on the first invalid Plant
  getPlant(id: string): Plant | undefined;
  searchPlants(query: PlantSearchQuery): Plant[]; // id-ordered, matches every given field
}
export function loadCatalogue(path?: string): JsonPlantCatalogue; // reads catalogue.json, the only reader of the file
```
`index.ts` calls `loadCatalogue()` once at startup (mirroring how `DesignStore` is constructed) and passes the resulting `PlantCatalogue` into `createServer`, satisfying the dependency-injection requirement (2.7) and keeping `catalogue.json` access confined to this one function (2.6).

**`src/plants/catalogue.json`** — the committed data file, 36–44 entries meeting the category/tag minimums of Requirement 1. Not under `data/` (which is for runtime-generated Design files only).

### `src/sun/` (Server)

**`src/sun/location.ts`**
```ts
export interface Location { lat: number; lon: number; fallback: boolean; }
export function locationForPostcode(postcode: string): Location; // pure, Requirement 3
```
A static, ordered list of `{ min: number; max: number; lat: number; lon: number }` ranges (Brisbane first for 4000–4179, then the other state/territory ranges and capitals from Requirement 3.2) is scanned in order; no match falls back to Brisbane with `fallback: true`.

**Dependency.** `suncalc` is added to `dependencies` in the root `package.json` (the package that hosts `src/sun/`; its other runtime dependencies are `@modelcontextprotocol/sdk`, `polygon-clipping` and `zod`). Because suncalc ships no TypeScript types, `@types/suncalc` is added to `devDependencies`. The package is a pure calculation library: it reads no files and makes no network requests, so Requirement 19 still holds. The import-boundary test (`src/plants/importBoundary.test.ts`, Requirement 19.6) must allow `suncalc` and still reject network modules, `fetch` and `child_process`.

**`src/sun/azimuth.ts`**
```ts
export function suncalcAzimuthToCompass(azimuthRad: number): number; // (toDegrees(az) + 180) mod 360, normalised to [0, 360)
```
suncalc returns azimuth in radians measured from south towards west. This single pure function converts it to compass degrees clockwise from north. It is the only place the conversion happens; `sunPosition.ts` and every other caller use it. Normalisation uses `((x % 360) + 360) % 360` so negative and large inputs land in [0, 360).

**`src/sun/utcOffset.ts`**
```ts
export function utcOffsetHours(location: Location): number; // 10 for Brisbane; otherwise location.lon / 15
```
Brisbane is UTC+10 with no daylight saving, so the Brisbane Location (postcodes 4000 to 4179 and the Brisbane fallback) uses exactly 10. For every other Location the offset is approximated as `lon / 15` hours. This approximation ignores daylight saving and political time zones. Only the sampling window depends on it, so the effect on Sun_Hours is small.

**`src/sun/sunPosition.ts`**
```ts
export interface SunSample { minutesFromMidnight: number; altitudeDeg: number; azimuthDeg: number; sunUp: boolean; }
export function sampleSunDay(location: Location, date: AnalysisDate): SunSample[]; // 48 samples, pure
export function defaultAnalysisDates(year: number): AnalysisDate[]; // 12-21, 3-21, 6-21
```
`sampleSunDay` covers the local calendar day at the Location. Local midnight is `Date.UTC(year, month, day) - utcOffsetHours(location) * 3_600_000`. For each of the 48 steps `i` (0 to 47) the sample time is local midnight plus `i * 30` minutes. At each time it calls `SunCalc.getPosition(time, location.lat, location.lon)`, takes `altitudeDeg` as `toDegrees(altitude)` and `azimuthDeg` as `suncalcAzimuthToCompass(azimuth)`, and sets `sunUp` to `altitudeDeg > 0`. `minutesFromMidnight` is local clock minutes (`i * 30`). All times are built with UTC arithmetic, so the result does not depend on the machine's time zone. Nothing reads a file or makes a network call.

**`src/sun/pageDirection.ts`**
```ts
export function compassToPage(azimuthDeg: number, northAngleDeg: number): number; // (azimuth + northAngle) mod 360, Requirement 4.3
```

**`src/sun/shadow.ts`**
```ts
export function shadowPolygon(structurePolygon: Point[], effectiveHeight: number, sample: SunSample, northAngle: number): Point[]; // [] when sun is down, height is 0, or the structure is an Enclosure (caller's responsibility to skip enclosures)
```
Projects each vertex by `effectiveHeight / tan(altitudeRad)` in the page direction given by `compassToPage`, capping the projection distance at 200 m when `altitudeDeg < 1` (Requirement 5.5), and returns the convex union hull of the original polygon and the projected polygon (the "swept area" of Requirement 5.1) using `polygon-clipping`'s union, the same library `geometry.ts` already depends on.

**`src/sun/sunHours.ts`**
```ts
export interface EnclosureInfo { polygon: Point[]; transmission: number; }
export function samplePoints(bedPolygon: Point[]): Point[]; // vertices + <=0.5m grid, or centroid when grid is empty (Requirement 6.4-6.5)
export function pointSunHours(point: Point, structures: readonly { polygon: Point[]; effectiveHeight: number; isEnclosure: boolean }[], enclosures: readonly EnclosureInfo[], location: Location, date: AnalysisDate): number;
export function bedSunHours(bedPolygon: Point[], enclosureId: string | undefined, design: Design, date: AnalysisDate): number; // average over samplePoints
export const TRANSMISSION: Record<EnclosureType, number> = { shade_house: 0.5, netted_enclosure: 0.9, glasshouse: 1.0 };
```

### `src/checkDesign.ts` (Server, new pure module)

```ts
export interface BedCheck { id: string; name: string; summerHours: number; winterHours: number; enclosureId?: string; }
export type WarningKind = 'scorch' | 'sulk' | 'crowding' | 'pet_toxic' | 'pet_unlisted' | 'possum';
export const PET_UNLISTED_TEXT = 'No ASPCA data — check with your vet';
export interface Warning { plantId: string; kind: WarningKind; message: string; detail?: string; placementId: string; bedId: string; }
export interface CheckResult {
  beds: BedCheck[];
  warnings: Warning[];
  unknownPlantIds: string[];
  plants: Record<string, { commonName: string; botanicalName: string }>;
  location: Location;
}
export function checkDesign(design: Design, catalogue: PlantCatalogue, year: number): CheckResult; // pure, Requirement 9.18
```
`checkDesign` computes `bedSunHours` for every Bed, then for every Plant_Placement looks up its Plant (or records it in `unknownPlantIds`), computes its Overlap_Fraction against every other placement via `geometry`-style circle intersection (`src/plants/overlap.ts`, see below), and derives the six Warning kinds. Warnings are sorted by `placementId` then by the fixed `kind` order (scorch, sulk, crowding, pet_toxic, pet_unlisted, possum) before returning.

Pet rules, by `toxicToPets.status`:

| status | `pet_toxic` | `pet_unlisted` |
|---|---|---|
| `toxic` | always, message includes the `note` | never |
| `not_listed` | never | only when `design.hasPets === true` |
| `non_toxic` | never | never |

An absent `hasPets` counts as false. A `pet_unlisted` Warning has `message` equal to `PET_UNLISTED_TEXT` exactly and `detail` equal to the Plant's `toxicToPets.note` as stored. The note is never truncated, dropped or changed, so the rule is deterministic. The note is 1 to 200 characters by the catalogue rule, so `detail` is too, and the fixed `message` is far under the 200-character cap. This replaces the earlier "append the note only if it fits" rule.

`detail` is optional on `Warning` and is set only by `pet_unlisted`. Every other kind leaves it unset (the property is absent, not `undefined`-valued, so deep-equality and JSON output stay clean). `pet_toxic` keeps the note in its `message` as before. The `Warning` type exists in two places: `src/checkDesign.ts` (Server) and `frontend/src/api/types.ts` (the frontend copy). The backend has no copy: it passes the Check_Result through as JSON.

**`src/plants/overlap.ts`**
```ts
export function overlapFraction(a: { center: Point; diameter: number }, b: { center: Point; diameter: number }): number; // intersection area / smaller circle area, closed form (two-circle intersection), no polygon-clipping needed
export function inscribedCircleDiameter(polygon: Point[]): number; // approximation within 0.1 m, used by place_plant's 8.17 message
```

### `src/suggestPlants.ts` (Server, new pure module)

```ts
export interface PlantSuggestion {
  id: string; commonName: string; botanicalName: string; category: Category; sun: SunClass;
  matureSpread: number; toxicToPets: ToxicToPets; possumFavourite: boolean; verified: boolean; // verified true = pet status checked against ASPCA
  score: number; fit: { sunFit: 'good' | 'marginal'; sizeFit: 'fits' };
}
export function suggestPlants(
  bed: Bed, summerHours: number, winterHours: number, catalogue: PlantCatalogue,
  filters: { petSafe?: boolean; edible?: boolean; native?: boolean; lowWater?: boolean; tags?: Tag[] },
): PlantSuggestion[]; // filtered, scored, sorted, capped at 10
```

### `src/operations.ts` additions

```ts
export type PlacePlantFailure = {
  ok: false;
  kind: 'bed_not_found' | 'plant_not_found' | 'outside_bed' | 'too_large_for_bed' | 'overlap';
  message: string;
};
export function placePlant(
  design: Design,
  input: { bedId: string; plantId: string; position: Point },
  catalogue: PlantCatalogue,
  newId: string,
): { ok: true; design: Design } | PlacePlantFailure;
```
Checks run in the fixed order of Requirement 8.16: Bed exists → Plant exists → circle fully inside the Bed (using `containedIn` from `geometry.ts`, and distinguishing "doesn't fit anywhere" via `inscribedCircleDiameter` for the 8.17 message) → Overlap_Fraction ≤ 0.2 against every other placement in the Design. All messages go through the existing `messages.ts` `withName`/truncate helpers so they stay ≤ 200 characters (reusing, not duplicating, Requirement 8.18's machinery).

### `src/validator.ts` additions

```ts
export function validateSuggestPlants(args: unknown): ValidationResult<{ designId: string; bedId: string; petSafe?: boolean; edible?: boolean; native?: boolean; lowWater?: boolean; tags?: Tag[] }>;
export function validatePlacePlant(args: unknown): ValidationResult<{ designId: string; bedId: string; plantId: string; position: Point }>;
export function validateCheckDesign(args: unknown): ValidationResult<{ designId: string }>;
```
Each follows the existing `checkDesignId` / `fail(field, message)` pattern. `tags` is validated against the `Tag` union the same way `validateAddStructure` validates `type` against `StructureType`.

```ts
export function validateSetPets(args: unknown): ValidationResult<{ designId: string; hasPets: boolean }>;
```
`validateSetPets` checks `design_id` first, then requires `has_pets` to be a boolean (`typeof === 'boolean'`) and names `has_pets` otherwise. The existing `create_design` validation gains an optional `has_pets` check: when present and not a boolean it fails naming `has_pets`.

### `src/server.ts` additions

Three `server.registerTool` calls follow the existing shape:
- `suggest_plants`: `annotations: { readOnlyHint: true }`, loads the Design (no lock), finds the Bed, computes `bedSunHours` for both Analysis_Dates, calls `suggestPlants`, returns `okResult` with suggestions, bed hours and Location — without saving.
- `place_plant`: no `readOnlyHint`; uses the same `mutate` helper as `add_bed`/`add_structure`, calling `placePlant`; on success it also calls `checkDesign` on the saved Design and filters Warnings to the new `placementId` before returning them alongside the Design; sends `notifyListChanged()` only when saved.
- `check_design`: `annotations: { readOnlyHint: true, idempotentHint: true }`, loads the Design, calls `checkDesign`, returns `okResult` with the `CheckResult` in `structuredContent`.

- `set_pets`: inputs `design_id` and `has_pets`; no `readOnlyHint`. It validates with `validateSetPets`, then uses the same `mutate` helper as `add_bed` to set `hasPets` on the Design (a pure `setPets(design, hasPets)` in `operations.ts` returns the Design with only that field changed), saves, calls `notifyListChanged()` only when saved, and returns the complete Design. Its description says that `has_pets` true makes `check_design` warn about placed plants with no ASPCA data, and that toxic-plant warnings apply regardless.
- `create_design`: gains the optional `has_pets` input and stores it as `hasPets`. When omitted, the new Design loads with `hasPets` false. Its description mentions `has_pets`.
- The `suggest_plants` description is reworded: `verified` true means pet status checked against ASPCA, and `pet_safe` true returns only `non_toxic` Plants.

The `remove_item` tool description is updated per Requirement 10.3.

### `src/types.ts` and `src/schema.ts` (Server)

`Design` gains `hasPets?: boolean`. In `DesignSchema`, `hasPets` is `z.boolean().default(false)`, so parsing a stored Design with no `hasPets` yields `hasPets: false` and existing stored files still load. A non-boolean value is rejected. Because the default fills in the field, a parsed Design always carries `hasPets`; the JSON round-trip property (Requirement 20.4) therefore uses Designs that already carry a boolean `hasPets`. Test fixtures that build Designs without `hasPets` and compare to parsed output must account for the added `hasPets: false`.

### Backend (`backend/`)

- `backend/src/config.ts`: `DEFAULT_TOOL_ALLOWLIST` gains `'suggest_plants'`, `'place_plant'`, `'check_design'`, `'set_pets'`.
- `backend/src/agent/loop.ts`: no code change needed — the existing `design_id` guard in `runAgentLoop` already applies to every tool call whose arguments carry a `design_id` field, which the four new tools do (Requirement 11.2).
- `backend/src/validation/setPets.ts` (new): pure `validateSetPetsBody(body: unknown)` that accepts a body only if it is a plain object whose `hasPets` is a boolean, and returns `{ ok: true; hasPets } | { ok: false; message }`. A missing `hasPets`, a non-boolean `hasPets` and a non-object body are all rejected. It follows the shape of `validation/createDesign.ts`.
- `backend/src/routes/designs.ts`: a new `handleSetPets(c, deps)` checks the id with `DESIGN_ID_PATTERN`, the lowercase UUID v4 pattern the other `/:id` routes use (400 for a malformed id, no Server call), parses the JSON body and validates it with `validateSetPetsBody` (400, no Server call), then calls `deps.mcp.callTool('set_pets', { design_id: id, has_pets })` and returns the Design with status 200. It reuses `extractPayload`, `isDesignNotFound` and the existing mapping: 404 for not-found, 502 for an error result or call failure, 503 when `deps.mcp.available` is false. `app.ts` registers `app.put('/api/designs/:id/pets', ...)`.
- `backend/src/routes/designs.ts`: a new `handleCheckDesign(c, deps)` calls `deps.mcp.callTool('check_design', { design_id: id })`, reusing `extractPayload`, `isDesignNotFound` and the existing status-code conventions (400 for an invalid id — reusing the same id-shape check `handleGetDesign`'s route performs, 404 for not-found, 502/503 for Server failure/unavailability).
- `backend/src/app.ts`: registers `app.get('/api/designs/:id/check', (c) => handleCheckDesign(c, deps))`.
- `backend/src/claude/systemPrompt.ts`: `buildSystemPrompt`'s `Rules` list gains the instructions of Requirement 12 (criteria 1–7 and 9), appended in the same numbered style as the existing 13 rules. The "unverified" rule is reworded to say that pet status has not been checked against the ASPCA list. A new rule says that when the user mentions having pets, or says they have none, the Groundskeeper calls `set_pets` with `has_pets` true or false (Requirement 12.9). A further rule is the verbatim line "If the design has pets, call suggest_plants with pet_safe" (Requirement 12.11). Both rules are added; neither replaces the other or the pet rule of Requirement 12.4.
- **Design_Snapshot and `hasPets`** (Requirement 12.12). The snapshot is built in `backend/src/claude/systemPrompt.ts`: `buildSystemPrompt` does `JSON.stringify(design, null, 2)` on the Design that `backend/src/routes/chat.ts` reads with `get_design` (`fetchDesign` and `extractDesign`). No other file builds it. The `PromptDesign` type gains `hasPets?: boolean`. `buildSystemPrompt` serialises `{ ...design, hasPets: design.hasPets === true }`, so the snapshot always carries `hasPets`, whatever the Design from `get_design` holds. `chat.ts` needs no change.
- `backend/evals.md`: five new rows/cases added per Requirement 13, appended to existing tables without altering existing rows. Case 13.1 expects no suggested Plant whose status is not `non_toxic`.

### Frontend (`frontend/`)

- `frontend/src/api/types.ts`: adds `PlantPlacement` (already mirrored at the `Design` level but not yet exposed in isolation — no change needed there since `Design.plantPlacements` already exists), plus new `CheckResult`, `BedCheck`, `Warning`, `WarningKind` types mirroring `src/checkDesign.ts` and `src/plants/types.ts`, with a comment naming those source files.
- `frontend/src/api/types.ts` also gains `'pet_unlisted'` in `WarningKind`, an optional `detail?: string` on `Warning` and an optional `hasPets?: boolean` on `Design`, with the source-file comment.
- `frontend/src/api/client.ts`: adds `getCheckResult(id: string): Promise<CheckResult>` calling `GET /api/designs/:id/check`, following the existing `request<T>` helper, and `setPets(id: string, hasPets: boolean): Promise<Design>` calling `PUT /api/designs/:id/pets` with the JSON body `{ hasPets }`.
- `frontend/src/plan/PlanView.tsx`: draws one `<g data-testid="plant">` circle per `Plant_Placement`, after Beds and Structures, labelled from the latest `CheckResult.plants` map (falling back to `plantId`), with a warning style driven by whether the `CheckResult.warnings` list contains an entry for that `placementId`. The mark on the circle comes from `placementMark` (below): the `SkullMark` for `skull`, the ordinary "!" for `bang`, nothing for `none`.
- `frontend/src/plants/` (new folder): 
  - `checkResult.ts` / a small `useCheckResult.ts` hook that fetches the Check_Result on Design load and on every chat reply, tagged with the same conversation counter `useChat.ts` already uses, discarding stale responses.
  - `WarningsPanel.tsx` + `.css`: lists Bed hours and Warnings, with loading/error/empty states. When a Warning has a `detail`, the panel shows it in full under the `message` (a separate element with its own theme-variable styling); with no `detail` only the message shows.
  - `warningMarks.ts`: pure function `placementMark(warnings: readonly { kind: WarningKind }[]): 'skull' | 'bang' | 'none'`. It returns `'skull'` when any Warning has kind `pet_toxic`, otherwise `'bang'` when there is at least one Warning, otherwise `'none'`. `pet_unlisted` never gives a skull.
  - `SkullMark.tsx` + `.css`: a small inline SVG skull with `role="img"` and `aria-label="toxic to pets"` (plus a `<title>`). Its fill, stroke and size come from theme variables (for example `--skull-fill`, `--skull-stroke`, `--skull-size`). It has no animation or transition. `PlanView` renders it inside the plant `<g>`, and `WarningsPanel` renders it at the start of a `pet_toxic` row.
  - `shoppingList.ts`: pure function `buildShoppingList(placements, plants): ShoppingListRow[]`.
  - `nurseryLink.ts`: pure function `buildNurseryLinkUrl(postcode: string): string`.
  - `ShoppingListPanel.tsx` + `.css`: renders rows and the Nursery_Link.
- `frontend/src/header/PetsToggle.tsx` + `.css` (new): a checkbox labelled "Pets", controlled by `design.hasPets === true`. It takes the current Design (or none), an `onChange` that returns a promise, and shows an error message. Local state tracks `pending` and `error`. On toggle it calls `onToggle(next)`; while pending it is `disabled`; on rejection it leaves the checked state as it was (the displayed value always derives from `design.hasPets`, so nothing needs undoing) and shows the error with `role="alert"`. With no Design it is disabled. The header renders it next to `DesignSelector`.
- `frontend/src/styles/theme.css`: new CSS variables for plant-circle colours/opacity, the warning mark, the skull mark, the Pets checkbox and error text, and the Warnings/Shopping panels.
- `frontend/src/App.tsx`: wires the new `useCheckResult` hook alongside `currentDesign`, passing the Check_Result down to `PlanView`, `WarningsPanel` and `ShoppingListPanel`. A `handleSetPets(next)` calls `setPets(design.id, next)`. When the response arrives it compares `response.id` with the id of the current Design, read from a ref that always holds the latest `currentDesign` (not from the closure captured at call time). If the ids differ, the response is discarded: `currentDesign` is not touched, no error is shown, and `handleSetPets` resolves normally so `PetsToggle` clears its pending state and the checkbox is enabled again. Otherwise it replaces `currentDesign` with the response. Replacing the Design triggers the same Check_Result refetch as a chat reply, which re-runs the design check. A rejected call is rethrown to `PetsToggle` so it can show the error.

**Deliberate exception to the stale-response convention.** The structure convention in `.kiro/steering/structure.md` says chat requests carry a conversation counter and that design ids are not compared. That convention is unchanged: chat and the Check_Result fetch still use the counter. The pets response is the one place that compares design ids, because the pets request is tied to the one design it was sent for, and the check that matters is whether that design is still the current one. The pets request does not read or increment the conversation counter.

## Data Models

`src/types.ts`'s `PlantPlacement` already has the required shape (`id`, `plantId`, `bedId`, `position`, `spread`) and needs no change. `Design.plantPlacements` already exists and is already covered by `DesignSchema` (`src/schema.ts`), including the `bedId`-references-a-Bed check and the global-uniqueness-of-ids check — so Requirement 10.5 ("loads without error" for stored Designs with Plant_Placements) is already satisfied by existing code; this feature adds no schema change.

The one schema change is `Design.hasPets` (optional boolean, default false on load), described under `src/types.ts` and `src/schema.ts` above. The statement above that no schema change is needed applies to `plantPlacements` only.

New data shapes, summarised (full TypeScript shown in Components and Interfaces above):

| Type | Where | Fields |
|---|---|---|
| `Plant` | `src/plants/types.ts` | `id, commonName, botanicalName, category, sun, matureSpread, matureHeight, water, edible, toxicToPets{status,note,checkedAgainst,checkedOn}, possumFavourite, brisbaneNotes, sources[], verified, tags[]` |
| `Location` | `src/sun/location.ts` | `lat, lon, fallback` |
| `SunSample` | `src/sun/sunPosition.ts` | `minutesFromMidnight, altitudeDeg, azimuthDeg, sunUp` |
| `CheckResult` | `src/checkDesign.ts` | `beds[], warnings[], unknownPlantIds[], plants{}, location` |
| `Warning` | `src/checkDesign.ts` | `plantId, kind (scorch, sulk, crowding, pet_toxic, pet_unlisted, possum), message, detail?, placementId, bedId` |
| `Design.hasPets` | `src/types.ts`, `src/schema.ts` | optional `boolean`, `false` when absent |
| `PlantSuggestion` | `src/suggestPlants.ts` | `id, commonName, botanicalName, category, sun, matureSpread, toxicToPets, possumFavourite, verified, score, fit{sunFit,sizeFit}` |

Frontend mirrors (`frontend/src/api/types.ts`): `CheckResult`, `BedCheck`, `Warning`, `WarningKind`, matching the Server shapes above field-for-field, with the source-file comment the existing file already carries for `Design`/`Bed`/etc.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Plant validator accepts only well-shaped Plants

For any candidate object, `validatePlant` accepts it if and only if it has a unique-shaped `id` (lowercase letters, digits, underscores), non-empty `commonName` and `botanicalName`, exactly one valid `category`, a `tags` array drawn from the Tag values with no duplicates, a valid `sun` and `water` value, finite `matureSpread` and `matureHeight` greater than 0, a `toxicToPets` object with a `status` of `toxic`, `non_toxic` or `not_listed`, a 1–200 character `note`, a `checkedAgainst` equal to `"ASPCA"` and a `checkedOn` in the form `YYYY-MM-DD` that is a real calendar date, and `sources` as a non-empty array of absolute `https` URLs.

**Validates: Requirements 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.12**

### Property 2: Pet status determines whether an ASPCA source is required

For any candidate Plant that is otherwise valid (including at least one `https` source), `validatePlant` accepts it if and only if its `toxicToPets.status` is `not_listed`, or at least one entry in `sources` is an ASPCA_Source (an `https` URL whose host is `www.aspca.org` or `aspca.org`). Hosts such as `aspca.org.example.com` and `http://` URLs do not count.

**Validates: Requirements 1.11, 1.12, 1.17**

### Property 3: Edible tag matches the edible field

For any candidate Plant, `validatePlant` rejects it if and only if the presence of the `edible` Tag in `tags` differs from the Plant's `edible` boolean field.

**Validates: Requirements 1.14**

### Property 4: Native category implies the native tag

For any candidate Plant whose `category` is `native`, `validatePlant` accepts it only if `tags` includes the `native` Tag.

**Validates: Requirements 1.15**

### Property 5: Startup validation names the first invalid Plant

For any array of candidate Plants containing exactly one invalid entry at some index, constructing `JsonPlantCatalogue` with that array throws an error naming that entry's `id` and the specific invalid field.

**Validates: Requirements 1.16**

### Property 6: getPlant round-trips through searchPlants

For any `PlantCatalogue` and any Plant returned by `searchPlants` for any query, calling `getPlant` with that Plant's `id` returns an equal Plant.

**Validates: Requirements 2.8**

### Property 7: getPlant resolves exactly the catalogue's ids

For any `PlantCatalogue` built from a set of Plants and any `id`, `getPlant(id)` returns the Plant with that `id` when one exists in the set, and `undefined` otherwise.

**Validates: Requirements 2.2, 2.3**

### Property 8: searchPlants matches every query field, both ways

For any `PlantCatalogue` and any `PlantSearchQuery`, `searchPlants` returns exactly the set of Plants that satisfy every given field of the query (no returned Plant fails any field, and no Plant satisfying every field is omitted).

**Validates: Requirements 2.4**

### Property 9: Empty query returns everything in id order

For any `PlantCatalogue`, `searchPlants({})` returns every Plant in the catalogue, ordered by `id` ascending.

**Validates: Requirements 2.5**

### Property 10: Brisbane postcode range resolves to Brisbane

For any four-digit postcode from 4000 to 4179, `locationForPostcode` returns the Brisbane latitude and longitude with `fallback` false, and that latitude is between -28 and -26 and that longitude is between 152 and 154.

**Validates: Requirements 3.1, 3.6**

### Property 11: Other state postcode ranges resolve to that state's capital

For any four-digit postcode in a named non-Queensland state or territory range from Requirement 3.2, `locationForPostcode` returns that state's capital latitude and longitude with `fallback` false.

**Validates: Requirements 3.2**

### Property 12: Unrecognised postcodes fall back to Brisbane, flagged

For any value that is not a four-digit postcode within any known range, `locationForPostcode` returns the Brisbane latitude and longitude with `fallback` true.

**Validates: Requirements 3.3**

### Property 13: A day yields 48 samples with sun-up matching altitude

For any Location and Analysis_Date, `sampleSunDay` returns exactly 48 Sun_Samples spaced 30 minutes apart over the local day at the Location, each with a compass azimuth in [0, 360), and each sample's `sunUp` flag is true if and only if its `altitudeDeg` is greater than 0.

**Validates: Requirements 4.1, 4.2, 4.6**

### Property 14: Compass-to-page conversion is the stated formula and round-trips

For any compass azimuth from 0 to 359 and any `northAngle` from 0 to 359, `compassToPage(azimuth, northAngle)` equals `(azimuth + northAngle) mod 360`, and converting then subtracting `northAngle` (mod 360) returns the original azimuth.

**Validates: Requirements 4.3, 4.4, 4.5, 4.9**

### Property 15: Default Analysis_Dates are fixed, for any year

For any year, `defaultAnalysisDates(year)` returns exactly the three dates 21 December of that year, 21 March of that year and 21 June of that year, in that order.

**Validates: Requirements 4.7**

### Property 16: Effective_Height, not stored height, drives shadow length

For any Structure polygon and any Sun_Sample where the sun is up, a Structure with no stored `height` produces the same Shadow_Polygon as an otherwise-identical Structure whose stored `height` equals the type's default height.

**Validates: Requirements 5.2**

### Property 17: Shadows vanish when the sun is down or the structure is flat

For any Structure and Sun_Sample, the Shadow_Polygon is empty when the Sun_Sample's altitude is not greater than 0, or when the Structure's Effective_Height is 0.

**Validates: Requirements 5.3, 5.4**

### Property 18: Low-altitude shadows are capped at 200 metres

For any Structure and Sun_Sample with altitude strictly between 0 and 1 degree, the shadow's projection distance from the original polygon is at most 200 metres.

**Validates: Requirements 5.5**

### Property 19: Enclosures cast no shadow

For any Structure whose type is an Enclosure type, the Sun_Engine computes an empty Shadow_Polygon for it at every Sun_Sample, regardless of height.

**Validates: Requirements 5.6**

### Property 20: A structure's own polygon lies within its shadow

For any Structure and any Sun_Sample where the sun is up and Effective_Height is greater than 0, every vertex of the Structure's own polygon lies inside or on the boundary of its Shadow_Polygon at that Sun_Sample.

**Validates: Requirements 5.7**

### Property 21: Shadows fall on the side facing away from the sun

For any Structure and Sun_Sample where the sun is up, the dot product of the offset from the Structure's centroid to any Shadow_Polygon vertex and the sun's Page_Direction vector is not greater than 0.

**Validates: Requirements 5.8**

### Property 22: Point Sun_Hours equals sunlit half-hours times transmission

For any point, set of Structures, set of Enclosures, Location and Analysis_Date, the computed Sun_Hours for the point equals the count of Sun_Samples that are sun-up and unshadowed for that point, multiplied by 0.5, multiplied by the Transmission of the Enclosure containing the point (or 1 when no Enclosure contains it).

**Validates: Requirements 6.1, 6.2, 9.13**

### Property 23: Sample_Points cover the bed's vertices and a bounded interior grid

For any Bed polygon, `samplePoints` returns a set that includes every vertex of the polygon, plus only interior grid points spaced at most 0.5 metres apart that lie inside the polygon; when no such interior grid point exists, the polygon's centroid is included instead.

**Validates: Requirements 6.4, 6.5**

### Property 24: Bed Sun_Hours is the average of its Sample_Points

For any Bed, Design and Analysis_Date, the Bed's Sun_Hours equals the arithmetic mean of the Sun_Hours of its Sample_Points.

**Validates: Requirements 6.6**

### Property 25: Sun_Hours stays within the day's bounds

For any Design, Bed and Analysis_Date, the computed Sun_Hours for that Bed is between 0 and 24 inclusive.

**Validates: Requirements 6.8**

### Property 26: Rotating the lot moves shadows to the matching side

For any Design and any `northAngle` value (checked at 0, 90, 180, 270 and additional random angles), changing only `northAngle` moves each Structure's Shadow_Polygon so that it still lies on the side of the Structure facing away from the sun for the new Page_Direction (per Property 21, re-evaluated at the new angle).

**Validates: Requirements 6.10**

### Property 27: Removing structures never reduces a bed's sun hours

For any Design without Enclosures, any Bed's Sun_Hours is less than or equal to that Bed's Sun_Hours in the same Design with all Structures removed.

**Validates: Requirements 6.11**

### Property 28: suggest_plants returns only Plants satisfying every active filter

For any Catalogue, Bed and combination of `petSafe`, `edible`, `native`, `lowWater` and `tags` filters, every Plant returned by `suggestPlants` satisfies every active filter, where `petSafe` true means the Plant's `toxicToPets.status` is `non_toxic` (so Plants with status `toxic` or `not_listed` are never returned), and adding another active filter never adds a Plant that was not already in the result.

**Validates: Requirements 7.7, 7.8, 7.9, 7.10, 7.11**

### Property 29: sunFit reflects sun-band proximity within one hour

For any Bed's Summer_Hours and Winter_Hours and any Plant, `suggestPlants` classifies that Plant's `sunFit` as `good` when both hours are within 1 hour of the Plant's Sun_Band, `marginal` when exactly one of them is, and excludes the Plant when neither is.

**Validates: Requirements 7.13**

### Property 30: sizeFit reflects circle containment in the bed

For any Bed and any Plant, `suggestPlants` includes that Plant with `sizeFit` of `fits` when a circle of diameter equal to the Plant's `matureSpread`, centred anywhere, can fit inside the Bed polygon, and excludes the Plant otherwise.

**Validates: Requirements 7.14**

### Property 31: Suggestions are ordered by score then id, capped at 10

For any Catalogue, Bed and filter combination, `suggestPlants`'s result is sorted by `score` descending (with `good` sun fit scoring above `marginal`), ties broken by `id` ascending, and contains at most 10 entries.

**Validates: Requirements 7.15, 7.19**

### Property 32: suggest_plants never changes the stored Design

For any Design and valid `suggest_plants` call that succeeds, the stored Design after the call is deep-equal to the stored Design before the call.

**Validates: Requirements 7.18**

### Property 33: Unknown bed_id or plant_id is rejected and named

For any Design and Catalogue, and any `bed_id` not present in the Design's Beds or `plant_id` not present in the Catalogue, `placePlant` rejects the placement with a message naming the missing id.

**Validates: Requirements 8.7, 8.8**

### Property 34: A circle outside the bed is rejected with the overshoot

For any Bed polygon and any circle not fully contained in or on the boundary of it, `placePlant` rejects the placement with a message stating the overshoot in metres, rounded to 2 decimal places.

**Validates: Requirements 8.9**

### Property 35: Overlap above 0.2 is rejected, at or below 0.2 is accepted

For any two Plant_Circles, `placePlant` rejects a new placement whose Overlap_Fraction with an existing placement exceeds 0.2 (naming the other plant and the rounded overlap percentage), and accepts it when every Overlap_Fraction with existing placements is 0.2 or less (and no other rule is violated).

**Validates: Requirements 8.10, 8.11**

### Property 36: An accepted placement is added with the right shape

For any Design, Catalogue and valid placement input that is accepted, the resulting Design's `plantPlacements` gains exactly one new entry with a new id in the existing id format, the given `plant_id`, `bed_id` and `position`, and a `spread` equal to the Plant's `matureSpread`.

**Validates: Requirements 8.12**

### Property 37: A rejected placement leaves the Design unchanged

For any Design, Catalogue and placement input that `placePlant` rejects, the returned Design (or, at the tool level, the stored Design) is deep-equal to the Design before the call.

**Validates: Requirements 8.14**

### Property 38: Rejection checks run in a fixed order

For any Design, Catalogue and placement input that violates two or more of {missing Bed, missing Plant, circle not contained in Bed, Overlap_Fraction above 0.2}, `placePlant` reports the first violated rule in that fixed order.

**Validates: Requirements 8.16**

### Property 39: A plant too large for the bed names both diameters

For any Bed and any Plant whose `matureSpread` exceeds the Bed's largest inscribed circle diameter at every position, `placePlant`'s rejection message states the Plant's `matureSpread` and the Bed's largest inscribed circle diameter, each rounded to 2 decimal places and within 0.1 metres of the exact value.

**Validates: Requirements 8.17**

### Property 40: Every rejection message fits the 200-character cap

For any Design, Catalogue and placement input that `placePlant` rejects, including inputs with very long Bed, Structure or Plant names, the rejection message is at most 200 characters.

**Validates: Requirements 8.18**

### Property 41: An accepted placement's warnings match check_design

For any Design and Catalogue, when a placement is accepted, the Warnings included in the `place_plant` result are exactly the Warnings that `checkDesign` on the resulting Design reports for that new `placementId`.

**Validates: Requirements 8.19**

### Property 42: Scorch and sulk warnings are produced if and only if their hour conditions hold

For any Bed's Summer_Hours and Winter_Hours and any placed Plant, `checkDesign` reports a `scorch` Warning (message containing "will scorch") if and only if Summer_Hours exceeds the Plant's Sun_Band upper limit by more than 1 hour, and reports a `sulk` Warning (message containing "will sulk") if and only if the lower of Summer_Hours and Winter_Hours is below the Sun_Band lower limit by more than 1 hour.

**Validates: Requirements 9.7, 9.8**

### Property 43: Crowding warnings appear for both placements if and only if they overlap too much

For any two Plant_Placements in a Design, `checkDesign` reports a `crowding` Warning for both of them if and only if their Overlap_Fraction exceeds 0.2.

**Validates: Requirements 9.9**

### Property 44: pet and possum warnings match their conditions

For any Design (with `hasPets` true, false or absent) and any placed Plant, `checkDesign` reports a `pet_toxic` Warning containing the Plant's toxicity note if and only if `toxicToPets.status` is `toxic`, whatever `hasPets` is. It reports a `pet_unlisted` Warning if and only if the status is `not_listed` and `hasPets` is true, and that Warning's `message` is exactly "No ASPCA data — check with your vet" (at most 200 characters) and its `detail` equals the Plant's `note` as stored. Warnings of every other kind have no `detail`. A `non_toxic` Plant gets neither pet Warning. It reports a `possum` Warning if and only if `possumFavourite` is true and the placement's Bed has no `enclosureId`.

**Validates: Requirements 9.6, 9.10, 9.11, 9.21, 9.22, 9.23, 9.24, 9.25**

### Property 45: Unknown plantId placements skip plant warnings but are listed and still measured for crowding

For any Plant_Placement whose `plantId` is absent from the Catalogue, `checkDesign` produces no scorch, sulk, pet_toxic or possum Warning for it, lists that `plantId` in `unknownPlantIds`, and still includes it when computing Overlap_Fraction against other placements using its stored `spread`.

**Validates: Requirements 9.12**

### Property 46: check_design is a pure, deterministic function of its inputs

For any Design, Catalogue and year, calling `checkDesign` twice with the same arguments returns deep-equal results.

**Validates: Requirements 9.14**

### Property 47: Warnings are ordered by placement then kind

For any Design, `checkDesign`'s Warnings are sorted by `placementId` ascending, and within equal `placementId` by `kind` in the order scorch, sulk, crowding, pet_toxic, pet_unlisted, possum.

**Validates: Requirements 9.15**

### Property 48: check_design never changes the stored Design

For any Design and valid `check_design` call, the stored Design after the call is deep-equal to the stored Design before the call.

**Validates: Requirements 9.16**

### Property 49: The plants map covers exactly the catalogue-known placements

For any Design, `checkDesign`'s `plants` map contains an entry for every distinct `plantId` used by a Plant_Placement that is present in the Catalogue (with that Plant's `commonName` and `botanicalName`), and no other entries.

**Validates: Requirements 9.20**

### Property 50: No placements means no warnings

For any Design whose `plantPlacements` is empty, `checkDesign` returns an empty `warnings` list.

**Validates: Requirements 9.19**

### Property 51: Shopping list quantities always sum to the placement count

For any list of Plant_Placements and a name map, `buildShoppingList`'s rows have quantities that sum to exactly the number of Plant_Placements, and each row's quantity equals the number of placements sharing that row's `plantId`.

**Validates: Requirements 16.3, 16.4**

### Property 52: Shopping list rows are ordered by common name

For any list of Plant_Placements and a name map, `buildShoppingList`'s rows are sorted by common name ascending.

**Validates: Requirements 16.5**

### Property 53: Nursery link encodes the postcode losslessly

For any four-digit postcode string, decoding the postcode segment of `buildNurseryLinkUrl`'s output returns the original postcode.

**Validates: Requirements 16.8, 16.10**

### Property 54: suncalc azimuth converts to a compass bearing in range

For any finite azimuth in radians, `suncalcAzimuthToCompass` returns a value in [0, 360) that equals `(toDegrees(az) + 180) mod 360` normalised, so that a suncalc azimuth of 0 (south) gives 180, π/2 (west) gives 270, π (north) gives 0 and -π/2 (east) gives 90.

**Validates: Requirements 4.2**

### Property 55: Samples cover the local day at the Location

For any Location and Analysis_Date, the 48 samples from `sampleSunDay` have `minutesFromMidnight` values 0, 30, …, 1410 in local time, and the instant of sample `i` equals local midnight plus `i * 30` minutes, where local midnight is the UTC midnight of the date minus `utcOffsetHours(location)` hours. `utcOffsetHours` returns 10 for the Brisbane Location and `lon / 15` for every other Location.

**Validates: Requirements 4.1**

### Property 56: hasPets round-trips and defaults to false

For any Design with a boolean `hasPets`, serialising it to JSON and parsing it with `DesignSchema` returns an equal Design. For any Design with no `hasPets`, parsing returns the same Design with `hasPets` false. For any Design whose `hasPets` is not a boolean, `DesignSchema` rejects it.

**Validates: Requirements 20.1, 20.2, 20.3, 20.4, 21.12**

### Property 57: set_pets changes only hasPets

For any stored Design and any boolean `has_pets`, a successful `set_pets` returns a Design equal to the original except that `hasPets` equals `has_pets`, the stored Design equals the returned Design, and calling `set_pets` again with the same value returns an equal Design. For any non-boolean `has_pets`, `set_pets` returns an Error_Result naming `has_pets` and the stored Design is unchanged.

**Validates: Requirements 21.4, 21.6, 21.8, 21.9**

### Property 58: The mark for a placement follows its Warning kinds

For any list of Warnings for a Plant_Placement, `placementMark` returns `skull` if and only if at least one Warning has kind `pet_toxic`, returns `none` if and only if the list is empty, and returns `bang` otherwise.

**Validates: Requirements 23.1, 23.2, 23.3, 23.7**

### Property 59: The pets body validator accepts exactly objects with a boolean hasPets

For any JSON value, `validateSetPetsBody` accepts it if and only if it is a plain object whose `hasPets` is a boolean, and it returns that boolean.

**Validates: Requirements 22.4, 22.9**

## Property Reflection

The prework identified several groups of overlapping properties, consolidated as follows:
- Requirement 6.1 ("sun-up and unshadowed counts as sunlit") is subsumed by Property 22, which already states the full Sun_Hours formula in terms of sunlit sample counts.
- Requirement 4.3's formula and Requirement 4.9's round-trip are a single property (Property 14): the round-trip is a direct corollary of the stated formula, so one property test covers both, with 4.4/4.5's concrete angles kept as unit examples rather than separate properties.
- Requirement 9.13 (enclosure transmission applied to its Beds) is folded into Property 22 (the point Sun_Hours formula), since 9.13 is the Bed-level restatement of the same transmission rule already covered by generating a point inside an Enclosure.
- Requirements 7.12 and 7.16 (suggestion/result shape) are not given standalone properties: they are checked as part of the example-based unit test for `suggest_plants`'s success case, since "the result object has these fields" is a fixed shape fact, not a varying-input property.
- Requirements 8.13 and 8.15 (success persists, returns the Design, and notifies) remain example-based tool-level tests, following the existing `add_bed`/`add_structure` convention, rather than properties — persistence and notification wiring do not vary meaningfully with input.

- The pet changes add Properties 56 to 59 and rewrite Properties 1, 2, 28, 44 and 47. Requirement 9.21 to 9.24 are covered by Property 44, so they get no separate property. The catalogue counts (37 Plants, 8 `non_toxic`, 10 `toxic`, 19 `not_listed`, all `verified`) are facts about one data file, so they are example tests and not properties. The Pets_Checkbox behaviour (calls the API, disables while pending, reverts on error) and the skull rendering are UI behaviour and are example-based component tests.

## Error Handling

All four new tools follow the Server's existing two-layer error model:

1. **Validation layer** (`src/validator.ts`): malformed `design_id`, `bed_id` absence from the request shape, non-numeric `position`, or an unrecognised `tags` entry are caught before any store or catalogue access and returned as an `errorResult` naming the field, exactly like `validateAddBed`.
2. **Operation layer** (`src/operations.ts`, `src/suggestPlants.ts`, `src/checkDesign.ts`): once a `design_id` is syntactically valid, a missing Design yields the shared `NOT_FOUND_MESSAGE` (`NOT_FOUND: No design with the given design_id exists.`), consistent with `get_design`. A missing `bed_id` or `plant_id`, geometry violations (outside the Bed, too large for the Bed, overlapping another plant) are reported by the pure operation as a typed failure (`PlacePlantFailure`) and turned into an `errorResult` by `server.ts`'s existing `guard`/`mutate` wrapper, which also catches unexpected exceptions and turns them into a generic `Internal error` result — nothing new is needed here, as the existing `guard` wrapper already covers it.

Within `place_plant`, the four possible rejection reasons are checked in the fixed order of Requirement 8.16 so only the first violated rule is ever reported, matching how `addBed`/`addStructure` already check duplicate name, then outside-lot, then overlaps in a fixed order.

`set_pets` follows the same two layers: `validateSetPets` names `design_id` or `has_pets`, a missing Design gives `NOT_FOUND_MESSAGE`, and an error saves nothing and sends no notification. In `PUT /api/designs/:id/pets`, a bad id or body returns 400 before any Server call, and the Server outcomes map to 404, 502 and 503 as for the check endpoint. In the web app, a failed pets request leaves the Design unchanged, so the checkbox (which always shows `design.hasPets`) reverts, and the header shows an error message. A pets response whose design id differs from the current Design's id is discarded, shows no error, and leaves the checkbox enabled again. A malformed id or a body with a missing or non-boolean `hasPets` returns 400 from the Pets_Endpoint with no Server call.

Catalogue startup failure (Requirement 1.16) is a fatal, synchronous error thrown by `JsonPlantCatalogue`'s constructor, caught by `index.ts`'s existing `main().catch(...)` handler, which logs and exits — the same path already used for other startup failures.

Backend-side errors for the new `GET /api/designs/:id/check` route reuse `toErrorBody` and the existing status-code conventions from `handleGetDesign` (400 for invalid id shape, 404 for not-found via `isDesignNotFound`, 502 for a Server error result or call failure, 503 when `deps.mcp.available` is false).

## Testing Strategy

**Property-based testing applies** to this feature: the sun engine, the plant catalogue, the placement/check logic and the shopping-list/nursery-link pure functions are all pure functions over a large input space (random Designs, Plants, postcodes, angles, dates), which is exactly where PBT is most valuable. UI rendering (Plan_View, Warnings_Panel, Shopping_List_Panel as React components) and backend wiring (allowlist, routes, system prompt text) are tested with example-based unit/integration/component tests instead, following the existing conventions already used elsewhere in this codebase (e.g. `config.allowlist.property.test.ts` generalises allowlist membership, while `server.tools.test.ts` checks tool registration by example).

**Library**: [fast-check](https://github.com/dubzzz/fast-check), already a devDependency of the Server (`package.json`) and used throughout `src/*.property.test.ts`. The frontend adds `fast-check` as a devDependency for `shoppingList.property.test.ts` and `nurseryLink.property.test.ts`, following the pattern already used by `frontend/src/plan/transform.property.test.ts` and `structureStyle.property.test.ts` (confirm `fast-check` is already present there; if not already a frontend devDependency, add it).

**Configuration**: every property test runs a minimum of 100 iterations (`fc.assert(fc.property(...), { numRuns: 100 })`), except the Sun_Hours-over-random-Designs properties (Properties 25, 26, 27), which Requirement 17.14 caps at 25 runs with an explicit 30 second timeout per test, since each run evaluates 48 Sun_Samples times the structure count times the Sample_Points of every Bed. Each property test is tagged in a comment immediately above it:

```ts
// Feature: plants-and-sun, Property 25: For any Design, Bed and Analysis_Date, Sun_Hours is between 0 and 24 inclusive.
```

**Server test additions** (new files alongside the existing `src/*.test.ts` / `src/*.property.test.ts`):
- `src/plants/validatePlant.property.test.ts` — Properties 1–4 (updated for Pet_Status and the ASPCA source rule), with unit examples for `isAspcaUrl` (accepts `https://www.aspca.org/...` and `https://aspca.org/...`; rejects `http://`, `aspca.org.example.com` and `notaspca.org`).
- `src/plants/jsonPlantCatalogue.property.test.ts` — Properties 5–9.
- `src/plants/catalogue.test.ts` — unit test that the user-supplied `catalogue.json` passes `validatePlant` for every entry, has exactly 37 Plants (8 `non_toxic`, 10 `toxic`, 19 `not_listed`), and has `verified` true on every entry, per Requirement 17.9. It also keeps the size, category/tag minimum and uniqueness checks. The old "verified false on every entry" assertions are removed. The test never writes the file.
- `src/schema.hasPets.property.test.ts` — Property 56; plus unit tests that a stored Design file with no `hasPets` loads with `hasPets` false.
- `src/server.pets.test.ts` — Property 57 and the `set_pets` examples (success, invalid `design_id`, non-boolean `has_pets`, not found, no notification on error, `set_pets` is not `readOnlyHint`), and `create_design` with and without `has_pets`.
- `src/sun/location.property.test.ts` — Properties 10–12; plus a unit test for Brisbane boundary postcodes 4000/4179 and one capital per other state/territory (Requirement 17.8).
- `src/sun/sunPosition.property.test.ts` — Properties 13, 15, 55.
- `src/sun/azimuth.test.ts` and `src/sun/azimuth.property.test.ts` — unit tests of `suncalcAzimuthToCompass` (0 → 180, π/2 → 270, π → 0, -π/2 → 90) and Property 54.
- `src/sun/utcOffset.test.ts` — Brisbane gives 10; a non-Brisbane Location gives `lon / 15`.
- `src/sun/sunPosition.reference.test.ts` — reference tests for Brisbane (lat -27.47, lon 153.03). For each date it takes `solarNoon` from `SunCalc.getTimes` and calls `SunCalc.getPosition` at that instant, with the azimuth converted by `suncalcAzimuthToCompass`:
  - 21 December: altitude is 86 ± 1.5 degrees, and the compass azimuth is within 20 degrees of 0/360 (the sun is to the north).
  - 21 June: altitude is 39 ± 1.5 degrees, and the compass azimuth is within 5 degrees of north (0/360).
  
  The azimuth check uses the circular distance `min(az, 360 - az)`, so 359 and 1 both count as near north.
- `src/sun/pageDirection.property.test.ts` — Property 14; plus the four fixed-angle unit examples from Requirement 17.13.
- `src/sun/shadow.property.test.ts` — Properties 16–21.
- `src/sun/sunHours.property.test.ts` — Properties 22–25, 27, run at 25 iterations / 30 s timeout for the Design-level properties; a unit test for the three Transmission constants (Requirement 17.6); a unit example that a Bed on the shady side of a tall house gets fewer Winter_Hours than the same Bed with no house (Requirement 17.2).
- `src/sun/shadow.rotation.property.test.ts` — Property 26, checked at 0/90/180/270 plus random angles (Requirement 17.3).
- `src/suggestPlants.property.test.ts` — Properties 28–31; a unit test for one success and one error case at the tool level (`src/server.tools.test.ts` extension) per Requirement 17.5.
- `src/suggestPlants.invariant.property.test.ts` — Property 32.
- `src/operations.placePlant.property.test.ts` — Properties 33–40, following the existing `operations.reject.property.test.ts` / `operations.bedoverlap.property.test.ts` style.
- `src/operations.placePlant.warnings.property.test.ts` — Property 41.
- `src/checkDesign.property.test.ts` — Properties 42–50; unit tests for each Warning kind (including `pet_unlisted` with `hasPets` true, false and absent, its fixed `message` and its `detail` equal to the full note even at 200 characters, no `detail` on other kinds, and `pet_toxic` with each) using an in-memory `PlantCatalogue` (Requirements 17.7, 17.17).
- `src/schema.plantPlacement.property.test.ts` — round-trip property that a Design with Plant_Placements survives `JSON.stringify`/`DesignSchema.parse` unchanged (Requirement 17.12), following `src/schema.property.test.ts`'s existing pattern.
- `src/server.plants.test.ts` — the four new tools are listed, `suggest_plants`/`check_design` have `readOnlyHint` true, `place_plant` and `set_pets` do not (Requirement 17.11).
- `src/plants/importBoundary.test.ts` — static-source-scan test that no module under `src/plants/` or `src/sun/` imports a network module, `fetch`, or `child_process` (Requirement 19.6).

**Backend test additions**:
- Extend `backend/test/config.allowlist.property.test.ts` so the default-allowlist property generator includes the four new tool names (`set_pets` included).
- Extend `backend/test/agentLoop.designIdGuard.property.test.ts` so the `design_id` guard property covers `suggest_plants`, `place_plant`, `check_design` and `set_pets`.
- New `backend/test/setPets.validation.property.test.ts` — Property 59.
- New `backend/test/designs.pets.route.test.ts`: PUT returns the updated Design with 200 for `true` and `false`, 400 for a malformed id (no Server call), 400 for a body with `hasPets` missing (no Server call), 400 for a body with a non-boolean `hasPets` (no Server call), 404, 502 and 503, and the Server receives `set_pets` with `design_id` and `has_pets`.
- New `backend/test/designs.check.route.test.ts`: example tests that the Check_Endpoint returns the `CheckResult` with status 200, 404 for an unknown Design, 400 for an invalid id, and 502/503 for Server failure/unavailability (Requirement 11.8).
- Extend `backend/test/*systemPrompt*` (or add `backend/test/systemPrompt.plants.test.ts`) with string-content assertions for the new Rules (Requirement 12.8), plus a test that the prompt contains the `set_pets` line (Requirement 12.10), a test that it contains the line "If the design has pets, call suggest_plants with pet_safe" verbatim, and tests that the Design_Snapshot in the built prompt includes `hasPets` for a Design with `hasPets` true, with `hasPets` false and with none (Requirement 12.13).

**Frontend test additions**:
- `frontend/src/plan/PlanView.plants.test.tsx` — component test: one circle per Plant_Placement sized by `spread * scale`, drawn after Beds/Structures, labelled and tooltipped from the `plants` map (falling back to `plantId`), warning style and text alternative present only when the placement has a Warning (Requirement 18.1).
- `frontend/src/plants/WarningsPanel.test.tsx` — lists Warnings and Bed hours, shows empty/loading/error+retry states (Requirement 18.2).
- `frontend/src/plants/useCheckResult.test.ts` (or integrated into `App.stale.test.tsx`) — fetches after Design load and after each chat reply, discards stale responses by conversation counter (Requirement 18.3).
- `frontend/src/plants/warningMarks.property.test.ts` — Property 58.
- `frontend/src/plants/SkullMark.test.tsx` and additions to `PlanView.plants.test.tsx` and `WarningsPanel.test.tsx` — skull on `pet_toxic` circles and rows with the text alternative "toxic to pets"; "!" for `pet_unlisted` and other kinds; skull wins when a placement has both (Requirements 18.8, 18.9).
- `frontend/src/header/PetsToggle.test.tsx` — reflects `design.hasPets` (absent is unchecked), calls the API with the new value, is disabled while pending, reverts and shows an error when the call fails, and is enabled again when the handler resolves without a replaced Design (Requirements 18.7, 23.17). Tests in `App` (or `App.stale.test.tsx`) check that a success replaces the Design and refetches the Check_Result, so a `pet_unlisted` Warning appears with `hasPets` true and disappears with false (Requirement 18.10), and that a pets response whose design id differs from the current Design's id is discarded, the current Design is unchanged and the checkbox is enabled again (Requirement 18.11). These tests do not touch the conversation counter.
- `frontend/src/plants/WarningsPanel.test.tsx` also checks that a Warning with a `detail` shows the full detail text under its message (including a 200-character note) and that a Warning without one shows none (Requirements 15.13, 15.14, 18.2).
- `frontend/src/api/client.test.ts` addition — `setPets` sends `PUT /api/designs/:id/pets` with body `{ hasPets }` on a relative path.
- `frontend/src/plants/shoppingList.property.test.ts` — Properties 51–52.
- `frontend/src/plants/shoppingList.test.ts` — unit test for the empty-placements message and that the Nursery_Link still renders (Requirement 16.6).
- `frontend/src/plants/nurseryLink.property.test.ts` — Property 53.
- `frontend/src/plants/nurseryLink.test.ts` — unit test for link text, `target="_blank"`, `rel="noopener noreferrer"` (Requirement 18.5).
- `frontend/src/plants/theme.property.test.ts` (or extend `PlanView.css.test.ts`'s pattern) — the new stylesheets, including the skull and the Pets checkbox, reference colours, fonts and spacing only through `var(--name)`, with the 800 px media query as the only exception (Requirement 18.6).

**Unit vs. property balance**: property tests carry the weight of input-space coverage (catalogue validation, geometry, sun math, filtering, scoring, warnings); unit tests are kept to one success and one error case per tool, one example per fixed string/content requirement (tool descriptions, system prompt text, eval cases), and the handful of scenario-specific checks Requirement 17 calls out explicitly (shady-house-vs-open-lot, transmission constants, boundary postcodes, fixed-angle conversions) — avoiding duplicate coverage of what the properties above already guarantee.
