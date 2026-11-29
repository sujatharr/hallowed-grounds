# Design Document: enclosure-transmission

## Overview

Enclosures reduce a bed's sun hours by light transmission and cast no shadow. The code that expresses "an enclosure casts no shadow" currently lives in two places:

- `src/sun/sunHours.ts`: `bedSunHours` marks each shadow caster with `isEnclosure: isEnclosureType(s.type)`, and `shadowsPerSample` skips casters where `isEnclosure` is true. Enclosures are then applied as a multiplier on each sample point (`fixedTransmission` for the bed's assigned enclosure, otherwise `transmissionAt(point)`).
- `src/sun/winterShadows.ts`: `winterShadowsFor` filters with `!isEnclosureType(s.type)`.

This design:

1. Adds one predicate, `castsShade(type)`, in `src/types.ts` beside `isEnclosureType`. Both code paths call it. The planned 3D view must call the same predicate to decide which structures get a shadow mesh. Nothing is built for the 3D view in this feature.
2. Adds an exported helper `shadowCastersFor(design)` and `activeShadowCasters(casters)` in `src/sun/sunHours.ts`, so tests can observe which structures the sun-hours code treats as shadow casters.
3. Adds four optional fields to `BedCheck` (`openSkySummerHours`, `openSkyWinterHours`, `enclosureType`, `transmission`), present only when the bed's `enclosureId` resolves to an enclosure. The backend already forwards the payload unchanged, so it needs a test and no code change.
4. Adds a pure frontend formatter that turns those fields into the text "Summer 12.6 h (14.0 h open sky; netting lets through 90%), Winter 6.5 h (7.3 h open sky; netting lets through 90%)". The Beds list in `WarningsPanel.tsx` uses the formatter.

Transmission values (`shade_house` 0.5, `netted_enclosure` 0.9, `glasshouse` 1.0) do not change. A glasshouse therefore reads "glass lets through 100%" and its open-sky hours equal its reported hours.

### Verified behaviour of the current code

- `shadowsPerSample` skips any caster with `isEnclosure`, so enclosures never contribute a shadow polygon to `bedSunHours`. The user's example (14.0 h to 12.6 h summer, 7.3 h to 6.5 h winter) is the 0.9 factor of `netted_enclosure`.
- `bedSunHours` uses `fixedTransmission` when `enclosureId` matches an enclosure structure. When `enclosureId` is undefined or dangling, the per-point `transmissionAt` applies instead, which returns the first enclosure polygon that contains the point.
- `winterShadowsFor` returns one entry per non-enclosure structure, with an empty polygon when no sample is sun-up or the effective height is 0.
- `backend/src/routes/designs.ts` `handleCheckDesign` returns `extractPayload(result)` with `c.json(payload, 200)` after only an is-object check. New fields pass through without code changes.
- `suggest_plants` in `src/server.ts` also calls `bedSunHours` and returns `bed: { id, name, summerHours, winterHours }`. The `bedSunHours` signature and return value stay unchanged, so that tool is unaffected.

## Architecture

```mermaid
flowchart LR
  T[types.ts: castsShade] --> S[sunHours.ts: shadowCastersFor, activeShadowCasters]
  T --> W[winterShadows.ts: winterShadowsFor]
  T -.future.-> V[3D view]
  S --> B[bedSunHours]
  S --> D[bedSunDetail]
  D --> C[checkDesign: BedCheck + Open_Sky_Fields]
  W --> C
  C --> O[outputSchemas.ts: BedCheckSchema]
  C --> BE[backend handleCheckDesign: passthrough]
  BE --> FT[frontend api/types.ts copy]
  FT --> F[plants/bedSunText.ts]
  F --> P[WarningsPanel Beds list]
```

### Design decisions

- **Predicate location.** `src/types.ts` already holds `isEnclosureType` and `ENCLOSURE_TYPES`, and both sun files already import from it. A new module would add an import for no gain.
- **Predicate polarity.** `castsShade` is positive ("casts shade"), so call sites read as `filter(s => castsShade(s.type))`. It is defined as `!isEnclosureType(type)`, so adding a new non-shading type later is one edit.
- **Keep `ShadowCaster.isEnclosure`.** `pointSunHours` is public and takes caller-built casters. `bedSunHours` sets `isEnclosure: !castsShade(type)` and `activeShadowCasters` filters on it. The public shape stays the same.
- **Open-sky hours by the same calculation.** `bedSunHours` keeps its exact summation. A new exported `bedSunDetail` runs the same loop with the same lit-sample counts and returns `{ hours, openSkyHours }`, where `hours` is accumulated exactly as today (so numbers are unchanged) and `openSkyHours` accumulates with transmission 1. `bedSunHours` returns `bedSunDetail(...).hours`.
- **When the fields appear.** The four fields are set when `bed.enclosureId` is set and refers to a structure with an enclosure type in the design. The requirement is "present only when enclosureId is set". A dangling `enclosureId` has no enclosure type or transmission to report, so those beds omit the fields and the frontend shows plain hours. Designs that pass through `withDerivedEnclosureIds` never have a dangling id.
- **Server owns transmission.** The frontend gets `transmission` from the response and holds only the word map (netting, shade cloth, glass).

## Components and Interfaces

### `src/types.ts`

```ts
/** True when a structure of this type casts a shadow. Enclosures only filter light (see TRANSMISSION). */
export function castsShade(t: StructureType): boolean {
  return !isEnclosureType(t);
}
```

Note for the 3D view: use `castsShade(type)` to decide which structures get a shadow, and `TRANSMISSION` for how much light an enclosure lets through.

### `src/sun/sunHours.ts`

```ts
export interface ShadowCaster {
  id?: string;           // new and optional, so existing callers that build casters still compile
  polygon: Point[];
  effectiveHeight: number;
  isEnclosure: boolean;
}

export function shadowCastersFor(design: Design): ShadowCaster[];      // one per structure, isEnclosure = !castsShade(type)
export function activeShadowCasters(c: readonly ShadowCaster[]): ShadowCaster[]; // those shadowsPerSample uses
export function bedSunDetail(bedPolygon: Point[], enclosureId: string | undefined, design: Design, date: AnalysisDate): { hours: number; openSkyHours: number };
export function bedSunHours(...): number;                              // unchanged signature, returns bedSunDetail(...).hours
```

`id` is optional because existing tests and `pointSunHours` callers build `ShadowCaster` literals without it. `shadowCastersFor` always sets it. `shadowsPerSample` uses `activeShadowCasters(casters)` in place of its inline `if (c.isEnclosure) continue`.

### `src/sun/winterShadows.ts`

The filter becomes `.filter((s) => castsShade(s.type))`. Output is unchanged.

### `src/checkDesign.ts`

```ts
export interface BedCheck {
  id: string; name: string; summerHours: number; winterHours: number; enclosureId?: string;
  /** Set only when enclosureId refers to an enclosure in the design. */
  openSkySummerHours?: number;
  openSkyWinterHours?: number;
  enclosureType?: EnclosureType;
  transmission?: number; // 0..1, from TRANSMISSION
}
```

For each bed, `checkDesign` calls `bedSunDetail` for the summer and winter dates. It sets `summerHours` and `winterHours` from `hours`. When the bed's `enclosureId` resolves to an enclosure structure `e`, it also sets `openSkySummerHours`, `openSkyWinterHours`, `enclosureType = e.type` and `transmission = TRANSMISSION[e.type]`. Warning logic keeps using `summerHours` and `winterHours`.

### `src/outputSchemas.ts`

`BedCheckSchema` gains `openSkySummerHours: z.number().optional()`, `openSkyWinterHours: z.number().optional()`, `enclosureType: EnclosureTypeSchema.optional()` (imported from `./schema.js`) and `transmission: z.number().min(0).max(1).optional()`. The `exact<z.infer<typeof CheckResultSchema>, CheckResult>(true)` guard must still compile, so the field types must match `BedCheck` exactly.

### Backend

No code change. `handleCheckDesign` forwards the payload.

### `frontend/src/api/types.ts`

`BedCheck` gains the same four optional fields. `enclosureType` uses the existing `StructureType` union narrowed by a new `EnclosureType = 'netted_enclosure' | 'shade_house' | 'glasshouse'`. The header comment already names `src/checkDesign.ts` for `BedCheck`; extend that line to say "incl. Open_Sky_Fields".

### `frontend/src/plants/bedSunText.ts` (pure, no React)

```ts
export function enclosureWord(t: EnclosureType): 'netting' | 'shade cloth' | 'glass';
/** Text for a bed's hours. Plain "Summer X h, Winter Y h" unless all four fields are present and valid. */
export function bedSunText(bed: BedCheck): string;
```

`bedSunText` checks: `openSkySummerHours` and `openSkyWinterHours` are finite numbers, `transmission` is a finite number in [0, 1], and `enclosureType` is one of the three enclosure types. If any check fails it returns `Summer ${summerHours.toFixed(1)} h, Winter ${winterHours.toFixed(1)} h`, which is the exact current text. Otherwise it returns:

`Summer S h (O h open sky; WORD lets through P%), Winter S h (O h open sky; WORD lets through P%)` with `P = Math.round(transmission * 100)`.

### `frontend/src/plants/WarningsPanel.tsx`

The bed row's second `<span>` renders `{bedSunText(bed)}` instead of the inline template. No new class or colour is added, so no theme token changes are needed. The empty-state, list structure and class names stay the same.

## Data Models

`BedCheck` as above. Wire example for an enclosed bed:

```json
{ "id": "b1", "name": "Lily pilly", "summerHours": 12.6, "winterHours": 6.5,
  "enclosureId": "e1", "openSkySummerHours": 14.0, "openSkyWinterHours": 7.3,
  "enclosureType": "netted_enclosure", "transmission": 0.9 }
```

An open bed has exactly the same shape as today.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Winter shadows and sun-hours casters agree

For any design, the structure ids returned by `winterShadowsFor(design)` equal, in order, the ids of `activeShadowCasters(shadowCastersFor(design))`, both equal the ids of the structures with `castsShade(type)` true, and no enclosure id appears in either list.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**

### Property 2: An enclosure changes hours only by its transmission

For any valid design without the new enclosure, any enclosure type, and any bed: after adding an enclosure that shares no interior with the bed, the bed's summer and winter hours are unchanged. After adding an enclosure that fully contains the bed (and setting the bed's `enclosureId` to it), the bed's hours equal the hours before the addition multiplied by `TRANSMISSION[type]`, to within 1e-9 h.

**Validates: Requirements 2.1, 2.2**

### Property 3: Open-sky fields appear only for enclosed beds

For any design and year, `checkDesign` returns, for each bed, all four Open_Sky_Fields exactly when `bed.enclosureId` refers to an enclosure structure in the design, and none of them otherwise. When present, `enclosureType` equals the enclosure's type and `transmission` equals `TRANSMISSION[enclosureType]`, which is in [0, 1].

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 4: Reported hours equal open-sky hours times transmission

For any design and any enclosed bed, `summerHours` equals `openSkySummerHours × transmission` and `winterHours` equals `openSkyWinterHours × transmission`, each to within 1e-9 h. For any bed, `summerHours` and `winterHours` equal what `bedSunHours` returns for the same inputs.

**Validates: Requirements 3.4, 3.5, 3.6, 2.3**

### Property 5: The shown percentage is the rounded transmission

For any valid enclosed `BedCheck` (any enclosure type, any `transmission` in [0, 1], any non-negative hours), the text from `bedSunText` contains the substring `lets through ${Math.round(transmission * 100)}%` twice (once per season), contains the matching reason word for the enclosure type, and contains each of the four hours values formatted with `toFixed(1)`.

**Validates: Requirements 5.1, 5.2, 5.3, 5.7**

### Property 6: Missing or invalid fields fall back to plain text

For any `BedCheck` where at least one Open_Sky_Field is missing, or `transmission` is NaN, infinite or outside [0, 1], or `enclosureType` is not an enclosure type, `bedSunText` returns exactly `Summer ${summerHours.toFixed(1)} h, Winter ${winterHours.toFixed(1)} h`.

**Validates: Requirements 5.4, 5.5**

Properties 1 to 4 run in the root package. Properties 5 and 6 run in `frontend/`.

## Error Handling

- A bed whose `enclosureId` does not resolve to an enclosure gets no Open_Sky_Fields. Its hours still use `transmissionAt` as today.
- A response from an older backend has no Open_Sky_Fields. `bedSunText` returns the plain text.
- A malformed `transmission` (NaN, below 0 or above 1) or unknown `enclosureType` returns the plain text. The formatter does not throw.
- `checkDesign` and `bedSunDetail` raise no new errors. `bedSunDetail` returns `{ hours: 0, openSkyHours: 0 }` when the bed has no sample points, as `bedSunHours` returns 0 today.

## Testing Strategy

PBT applies to the sun and formatting logic, which is pure and varies with input. It does not apply to the backend passthrough (I/O wiring) or to the panel markup, which use example tests.

Library: fast-check (already used in the repo). Each property test runs at least 100 iterations, implements one property, and carries a comment `// Feature: enclosure-transmission, Property N: <title>`. Each sun-hours run computes a full day of samples, so keep generated designs small (few structures, one bed) to hold the 100 iterations to a reasonable time.

| Test | File | Kind |
| --- | --- | --- |
| `castsShade` true for every obstacle type, false for every enclosure type | `src/types.castsShade.test.ts` | unit |
| Property 1 | `src/sun/shadeAgreement.property.test.ts` | property |
| Property 2 | `src/sun/enclosureTransmission.property.test.ts` | property |
| Property 3 and Property 4 | `src/checkDesign.enclosure.property.test.ts` | property |
| Schema accepts enclosed and open beds and rejects `transmission` 1.5 | `src/outputSchemas.test.ts` (extend or add next to it) | unit |
| Backend passthrough of the fields and of a payload without them | `backend/test/designs.check.enclosure.test.ts` | example |
| Property 5 and Property 6, plus the word map and the user's 12.6 / 14.0 / 90% example | `frontend/src/plants/bedSunText.test.ts` | property and unit |
| WarningsPanel: enclosed bed, open bed, older-backend bed | `frontend/src/plants/WarningsPanel.test.tsx` | example (render) |

Preservation is checked by running the existing suites unedited (root 492, backend 267, frontend 468 tests before this feature). Existing tests in `src/sun/sunHours.test.ts`, `src/sun/sunHours.property.test.ts`, `src/sun/winterShadows.property.test.ts` and `src/checkDesign.test.ts` pin the unchanged numbers and shadow output.

Test design notes:

- Property 1 generates designs with a mix of obstacle and enclosure structures (polygons need not satisfy operation-level overlap rules, since the property is about structure lists). A fixed year keeps `winterShadowsFor` deterministic.
- Property 2 builds designs by hand: a lot, a few obstacles that do not overlap the bed, one rectangular bed, and an added rectangular enclosure that either contains the bed or lies apart from it. The "before" design has no enclosure. For the contained case the "after" design sets `enclosureId`. The enclosure gets a height of at least 2 m so that a wrongly cast shadow would change the numbers.
- Property 3 and 4 use the same builder with `enclosureId` set, unset or dangling.
- The property tests in `src/` use fixed analysis dates through `defaultAnalysisDates(year)`.
