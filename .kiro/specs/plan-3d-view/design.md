# Design Document

## Overview

This feature adds a view-only 3D rendering of the current Design, shown in place of the 2D `PlanView` when the user sets the `View_Toggle` to 3D. The 3D view never edits the Design: it is a read-only camera into the same data the 2D plan already reads from `Design` and `CheckResult`.

The work splits cleanly along the existing pure/React boundary used elsewhere in `frontend/src/plan/`:

- A pure **Scene_Builder** (`buildScene`) turns a `Design`, a `CheckResult`, a `Season` and a `ColourMap` (theme colours read from the Theme_File) into a plain-object `SceneSpec`. It contains the entire mapping from design items to 3D shapes, colours, heights and effects, and it imports no React and no Three.js. It is testable with plain unit and property tests, with no WebGL.
- A thin **Three_Layer** (`SceneView` + a renderer hook) walks a `SceneSpec` and creates/updates/disposes Three.js objects. It contains no yard-design logic: given the same `SceneSpec` twice it must produce the same scene.
- A small set of further pure helpers: `planToScene` / `sceneToPlan` (coordinate mapping), the Hero_View and Bedroom_View camera-preset maths, and the Scene_Summary text builder.

On the server, `check_design` (`src/checkDesign.ts`, exposed as the MCP tool and forwarded unchanged by the Hono backend) gains three new, optional, additive fields: `structureHeights`, `matureSpread`/`matureHeight` on each `plants` entry, and `sceneSun`. A fourth field, `windowViews`, is also added. None of these touch an existing field's name, type or meaning, so every existing consumer and golden test keeps working untouched.

This design follows the dependency order in the requirements: it assumes `landscape-elements` and `designer` are already implemented (structure types, `castsShade`, `resolveHeight`, `Tree`, `Window`, `siteWarnings`, `keptItems`, the designer `Design.brief` and drafts, all unused or passed through unchanged by this feature).

## Architecture

```mermaid
flowchart TB
    subgraph Frontend
        App[App.tsx: Season state, Design, CheckResult]
        Toggle[View_Toggle pill]
        PlanView[PlanView 2D]
        SceneViewLazy["SceneView (React.lazy)"]
        SceneBuilder["buildScene() — pure"]
        SceneMapping["planToScene / sceneToPlan — pure"]
        CameraPresets["heroView / bedroomView — pure"]
        SceneSummary["sceneSummaryFor() — pure"]
        ThreeLayer["ThreeRenderer (thin, Three.js)"]
    end
    subgraph Backend
        Hono["backend/src/routes/designs.ts GET /:id/check"]
    end
    subgraph MCP
        CheckDesign["checkDesign() in src/checkDesign.ts"]
        SunEngine["src/sun/* (sampleSunDay, compassToPage)"]
        HeightTable["src/structureHeight.ts resolveHeight"]
    end

    App --> Toggle
    Toggle -->|2D| PlanView
    Toggle -->|3D| SceneViewLazy
    SceneViewLazy --> SceneBuilder
    SceneBuilder --> SceneMapping
    SceneViewLazy --> CameraPresets
    SceneViewLazy --> SceneSummary
    SceneViewLazy --> ThreeLayer
    ThreeLayer -->|renders a SceneSpec only| SceneViewLazy
    App -->|fetch| Hono
    Hono --> CheckDesign
    CheckDesign --> SunEngine
    CheckDesign --> HeightTable
```

Data flow for a scene rebuild: `App.tsx` holds `Design`, `CheckResult` and `Season` (Season is lifted above both views, Requirement 12.7). `SceneView` receives these three as props, calls `buildScene(design, checkResult, season, colours)` with the `ColourMap` for the current Night/Day mode to get a `SceneSpec`, and the `ThreeRenderer` consumes only that `SceneSpec`. Nothing downstream of `buildScene` ever sees the `Design` or `CheckResult` directly (Requirement 3.8), which is what keeps the one-to-one correctness properties testable without Three.js.

## Components and Interfaces

### Module layout

```
frontend/src/scene/
├── sceneMapping.ts            # planToScene / sceneToPlan (pure)
├── sceneMapping.test.ts
├── sceneMapping.roundTrip.property.test.ts
├── surfaceLifts.ts            # Surface_Lifts constant table (pure)
├── sceneTypes.ts              # SceneSpec, SceneObject and related plain types
├── sceneBuilder.ts            # buildScene() (pure)
├── sceneBuilder.*.test.ts     # unit tests, split by concern (lot/beds/structures, plants, trees/windows, effects)
├── sceneBuilder.*.property.test.ts
├── cameraPresets.ts           # heroView(), bedroomView(), resetView() (pure)
├── cameraPresets.test.ts
├── cameraPresets.property.test.ts
├── sceneSummary.ts            # sceneSummaryFor() (pure)
├── sceneSummary.test.ts
├── sceneSummary.property.test.ts
├── pureImports.test.ts        # Property 17: the six pure files import neither 'three' nor React
├── sceneColours.ts            # reads CSS variables into a ColourMap (small, DOM-touching but no React/Three)
├── sceneColours.test.ts
├── useThemeMode.ts            # small hook: MutationObserver on data-theme, returns the current ColourMap and RendererPalette, disconnects on unmount
├── useThemeMode.test.tsx
├── SceneView.tsx              # React component: owns camera-preset buttons, Window select, Season control, hover label, a11y wiring
├── SceneView.test.tsx
├── ThreeRenderer.tsx          # thin component: SceneSpec -> three.js Scene, OrbitControls, raycasting, dispose
├── ThreeRenderer.test.tsx     # with a mocked 'three' module
└── SceneViewLazy.tsx          # React.lazy(() => import('./SceneView')) wrapper + loading/error UI
```

This satisfies Requirement 15.2 ("its own concern folder... pure logic in plain `.ts` files separate from React components, and tests next to the files they test"). The requirements text names the folder `frontend/src/scene/` (Glossary, Requirement 13.5i, Requirement 15.2), and this design uses the same folder throughout.

`sceneColours.ts` is the one file that touches `document` (reading `getComputedStyle(document.documentElement)` for CSS variables) but imports no React and no Three.js; it is exercised with jsdom unit tests, not property tests, because it is a DOM-reading adapter, not a transformation with a meaningful input space.

Night and Day: the Scene_View adds no Day/Night control and follows the existing `DayNightToggle` (Requirement 9.5). `SceneView` reads the mode from the `data-theme` attribute that `applyTheme` sets on `document.documentElement`, and a `MutationObserver` on that attribute triggers a re-read of the `ColourMap` and `RendererPalette` (Requirements 9.9, 9.10). The observer lives in a small hook, `frontend/src/scene/useThemeMode.ts`, which creates it in an effect and calls `observer.disconnect()` in the effect cleanup, so nothing is observed after `SceneView` unmounts. Because the Theme_File defines its tokens per `data-theme`, `sceneColours.ts` reads the same token names in both modes and gets the night palette and night fog under Night (Requirement 9.6) and the day tokens under Day, including a lighter fog colour than Night (Requirement 9.7). The Day fog is lighter through its Theme_File token only; the fog distances still come from the lot size (Requirement 9.3). Effect objects (`skull`, `bang`, `eyes`, brown wilt, ghost opacity) are built the same way in both modes and take their colours from tokens defined for both, so every Effect stays visible in Night and Day (Requirement 9.8). A theme change re-applies colours and fog only; it does not change the Design, the Check_Result, the Season or the camera pose (Requirement 9.9).

### `sceneMapping.ts`

```ts
export interface SceneMappingOrigin {
  /** Centre of the lot boundary's bounding box, in plan metres. */
  centreX: number;
  centreY: number;
}

/** Centre of the bounding box of a polygon's points, in plan metres. */
export function boundingBoxCentre(points: readonly Point[]): SceneMappingOrigin;

/** Plan (x right, y up the page) -> scene (x right, z into page becomes -y-plan). */
export function planToScene(point: Point, origin: SceneMappingOrigin): { x: number; z: number };

/** Inverse of planToScene for the same origin. */
export function sceneToPlan(scene: { x: number; z: number }, origin: SceneMappingOrigin): Point;

/** Height in metres -> scene y, with no offset or scaling (Requirement 4.3). */
export function heightToSceneY(heightMetres: number): number;
```

`planToScene` implements Requirement 4.2 exactly: `x_scene = x - centreX`, `z_scene = -(y - centreY)`. `sceneToPlan` is the algebraic inverse. `buildScene` computes one `SceneMappingOrigin` from `design.lotBoundary` and threads it through every placement call; it never repeats the formula (Requirement 4.6).

### `surfaceLifts.ts`

```ts
export const SURFACE_LIFTS = {
  ground: 0,
  lawn: 0.01,
  poolWater: 0.015,
  flatPatioOrPath: 0.02,
} as const;
```

One frozen table, the single source of the four fixed y-offsets in Requirement 6.21. `buildScene` reads these for the ground, every `lawn` structure, every `pool` water surface and every flat (`height === 0`) `patio`/`path`, and defines no other lift for these surfaces.

### `sceneTypes.ts` — the `SceneSpec` / `Scene_Object` data model

```ts
export type SceneObjectKind = 'ground' | 'bed' | 'structure' | 'plant' | 'tree' | 'window' | 'effect';
export type SceneShape =
  | 'polygon_flat'       // ground, lawn, pool water, flat patio/path, deck top
  | 'polygon_extrusion'  // beds, most structures
  | 'railing'            // pool_fence
  | 'roof_slab'          // louvred_roof, gazebo
  | 'canopy_on_trunk'    // plant canopy / flowering / tree broadleaf
  | 'mound'              // plant herb
  | 'blade_fan'          // plant strappy
  | 'disc'               // plant groundcover
  | 'frond_set'          // plant fern, palm crown
  | 'cone_layers'        // conifer
  | 'panel'              // window
  | 'skull' | 'bang' | 'eyes'; // effect glyphs

export interface SceneObject {
  id: string;            // for bed/structure/plant/tree/window: the source Item's id; for ground: 'ground'; for effect: `${placementId}:${effect}`
  kind: SceneObjectKind;
  shape: SceneShape;
  /** Scene-space position (already through planToScene / heightToSceneY). */
  position: { x: number; y: number; z: number };
  /** Footprint polygon in scene x/z, when the shape is a polygon-based one; undefined otherwise. */
  footprint?: Array<{ x: number; z: number }>;
  dimensions: { width?: number; depth?: number; height?: number; diameter?: number };
  colour: string;          // resolved CSS colour string, never a literal chosen by the builder
  opacity?: number;        // 0..1; undefined means fully opaque
  wireframe?: boolean;
  zeroArea?: boolean;       // bed polygon with < 3 points (Requirement 6.9)
  unattached?: boolean;     // window whose house is missing (Requirement 6.17a)
  material?: 'grass' | 'mulch' | 'paving' | 'roofHatch' | 'water' | 'timber' | 'none';
  edging?: { colour: string; riseM: number } | undefined;
  castsShadow: boolean;
  receivesShadow: boolean;
  keep?: boolean;
  effects: Effect[];         // from warningToEffect; empty for non-plant kinds
  fill?: 'brown' | 'ghost' | 'normal'; // plant only
  drooping?: boolean;                   // plant only, set with 'brown' fill
  sourceId: string;          // placementId / structure id / tree id / window id this object was built from
  label: {
    name: string;
    extra?: string[];        // type+height, kind+height+spread, facing, warnings, 'keep', etc. (Requirement 13.6/13.7)
  };
}

export interface SceneSunDescription {
  available: boolean;          // false when checkResult.sceneSun is missing (Requirement 5.13)
  sunUp: boolean;
  /** Horizontal direction unit vector in scene x/z, derived from pageAngleDeg via planToScene's rotation. */
  direction?: { x: number; y: number; z: number };
  altitudeDeg?: number;
}

export interface SceneSpec {
  objects: SceneObject[];
  sun: SceneSunDescription;
  fog: { near: number; far: number }; // derived from lot size (Requirement 9.3)
  lotBoundingBox: { minX: number; minY: number; maxX: number; maxY: number }; // plan metres, for camera presets
  northPageAngleDeg: number;
  warnings: Warning[]; // carried through unchanged, for Scene_Summary (Requirement 5.9 forbids mutating the input, this is a reference/shallow copy)
}
```

`SceneSpec` and `SceneObject` are plain data (Requirement 5.2): no functions, no class instances, no Three.js types. The `ThreeRenderer` is the only file allowed to turn a `shape` into a concrete `THREE.BufferGeometry`.

### `sceneBuilder.ts`

```ts
export function buildScene(design: Design, checkResult: CheckResult | null, season: Season, colours: ColourMap): SceneSpec;
```

`colours` is required and has no default, so `sceneBuilder.ts` holds no colour literal (Requirements 6.8, 9.1). In the running app `SceneView` passes the `ColourMap` that `sceneColours.ts` read for the current `data-theme`; tests pass a fixture `ColourMap` defined in the test files.

Internally `buildScene`:

1. Computes `origin = boundingBoxCentre(design.lotBoundary)` once.
2. Builds the one `ground` `SceneObject` (Requirement 5.7, 6.1).
3. Maps `design.beds` → one `bed` object each, carrying `edging` from `Bed.edging` as a field of that object (Requirement 5.14, 6.16), and `zeroArea` when `polygon.length < 3` (Requirement 6.9).
4. Maps `design.structures` → one `structure` object each, with shape chosen by `structureShapeFor(type)` (Requirement 6.3–6.15, 6.19–6.22), height from `resolvedHeightFor(structure, checkResult)` (below), and `castsShadow` from the mirrored `castsShade` (Requirement 11.3a/3b).
5. Maps `design.plantPlacements` → one `plant` object each (Requirement 5.11 covers the no-catalogue-entry case), plus zero or more `effect` objects per placement from its `Warning`s (Requirement 8).
6. Maps `design.trees ?? []` → one `tree` object each (Requirement 5.5a).
7. Maps `design.windows ?? []` → one `window` object each, flagged `unattached` when `structureId` resolves to no structure (Requirement 6.17a).
8. Ignores `design.areas` entirely (Requirement 5.15).
9. Builds `sun` from `checkResult?.sceneSun?.[season]` via `sceneSunToDescription` (Requirement 5.13, 11.1–11.4).
10. Builds `fog` from the lot's bounding box diagonal (Requirement 9.3).

`buildScene` never mutates `design` or `checkResult` (Requirement 5.9); every derived array is a fresh array built with `.map`/`.filter`, and the function reads but never writes any input field.

#### Height resolution (`resolvedHeightFor`)

```ts
function resolvedHeightFor(structure: Structure, checkResult: CheckResult | null): number {
  const fromServer = checkResult?.structureHeights?.[structure.id];
  return fromServer !== undefined ? fromServer : resolveHeight(structure); // frontend/src/plan/structureHeight.ts
}
```

This is the only place `resolveHeight` is called in the Scene_Builder (Requirement 5.12, 5.12a, 6.18, 10.14).

#### Plant shape, size and fill

```ts
const entry = checkResult?.plants[placement.plantId];
const shape = shapeForForm(formFor(entry?.form, undefined)); // Requirement 7.1, 7.1a — no category ever read
const diameter = placement.spread;                            // Requirement 7.2 — never matureSpread
const height = entry?.matureHeight ?? NEUTRAL_DEFAULT_HEIGHT;  // Requirement 7.3, 5.11
const fill = plantFillFor(warningsFor(placement).map((w) => w.kind)); // frontend/src/plants/plantFill.ts
const effects = [...new Set(warningsFor(placement).map((w) => warningToEffect(w.kind)))]; // Requirement 8.1, 8.9
```

`NEUTRAL_DEFAULT_HEIGHT` is a small Scene_Builder constant (e.g. 0.5 m) used only when a placement's plant id has no catalogue entry in `checkResult.plants` (Requirement 5.11); the footprint still uses the placement's own `spread` regardless.

#### Louvred roof and gazebo

```ts
function louvredRoofShape(structure: Structure): { shape: 'roof_slab'; solid: boolean } {
  return { shape: 'roof_slab', solid: structure.louvreState === 'closed' };
}
```

`solid` drives both the `ThreeRenderer`'s choice between a slatted mesh and a wireframe outline (Requirement 6.14) and is never used for `castsShadow`, which is computed independently from `castsShade` (kept as one shared parity check, see Property 6 below) — the two happen to agree by construction because both branch on the same `louvreState === 'closed'` test, but the design keeps them as two separate, explicitly-named computations so a future change to one does not silently change the other.

### `cameraPresets.ts`

```ts
export interface CameraPose {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

/** Pure function of the lot's bounding box and northPageAngleDeg. Identical for the same lot (Req 13.5a). */
export function heroView(box: LotBoundingBox, northPageAngleDeg: number): CameraPose;

/** Camera at the bottom edge of the page looking up the page, ~35° elevation, framing the lot (Req 13.3). */
export function resetView(box: LotBoundingBox): CameraPose;

/**
 * Camera at the Window's mapped position, moved 0.3 m outward along the horizontal direction
 * of pageAngleDeg, at Eye_Height (1.5 m), looking level along that same direction (Req 13.5d).
 */
export function bedroomView(windowScenePosition: { x: number; z: number }, pageAngleDeg: number): CameraPose;

export const EYE_HEIGHT_M = 1.5;
export const BEDROOM_OUTWARD_OFFSET_M = 0.3;
export const HERO_ELEVATION_DEG = 35;
export const HERO_ASPECT = 16 / 9;
```

`heroView` places the camera on the line from the box centre in the page direction given by `northPageAngleDeg` (Requirement 13.5), at `HERO_ELEVATION_DEG` above the ground, at a distance computed from the box's diagonal and `HERO_ASPECT` so the whole boundary fits; when `northPageAngleDeg` is 0 this puts the camera at the top of the page looking down the page (Requirement 13.5b), matching the coordinate convention's page-direction-to-scene mapping in `sceneMapping.ts`. `bedroomView` converts `pageAngleDeg` to a horizontal unit vector with the same page-angle-to-scene-direction helper the sun direction uses (`pageAngleToSceneDirection`, exported from `sceneMapping.ts`), so there is one formula for "a page angle as a scene direction," shared by the sun and by both camera presets that need a facing direction.

### `sceneSummary.ts`

```ts
export function sceneSummaryFor(design: Design, checkResult: CheckResult | null, season: Season): string;
```

A pure function (not `SceneSpec`-only, because it also needs plain-text facts like Design name that `SceneSpec` does not carry) producing one accessible text block: Design name, Season, counts of beds/structures/plants/trees (incl. palms)/windows, Warning count, each Warning's message, each Tree's name+kind, each Window's name+facing, each louvred roof's name+Louvre_State, and the name of every kept item (Requirement 14.2, 14.3, 14.3a, 14.3b). When `checkResult` is null or has no `sceneSun`, the summary includes the sentence "Sun position is unavailable" (Requirement 11.6).

### `SceneView.tsx` (React, thin orchestration)

Props: `design: Design | null`, `checkResult: CheckResult | null`, `season: Season`, `onSeasonChange: (a: SeasonAction) => void`, `reducedMotion: boolean`.

Responsibilities kept out of `ThreeRenderer`:
- Builds the `SceneSpec` via `useMemo(() => buildScene(design, checkResult, season, colours), [design, checkResult, season, colours])`, where `colours` is read once from `sceneColours.ts` and re-read on a `data-theme` attribute mutation by calling the `useThemeMode` hook (its `MutationObserver` on `document.documentElement` is disconnected on unmount, matching Requirement 9.10's instruction to read `data-theme` because theme mode is private to `DayNightToggle`).
- Owns the camera-preset buttons ("Reset view", "Hero view", "From the bedroom"), the Window `<select>`, and the Season control pill row (Requirement 13.5h), all native elements with accessible names (Requirement 13.11).
- Owns hover/focus label state (text content), fed by a `onHover(object: SceneObject | null)` callback the `ThreeRenderer` calls after its own raycast; `SceneView` turns that into the label text per Requirement 13.6/13.7, so hit-testing lives in the Three.js layer but label *wording* is pure/testable in `SceneView` via a small exported `hoverLabelFor(object: SceneObject): string` helper placed in `sceneSummary.ts` (also plain `.ts`, tested without React).
- Renders the accessible `<canvas aria-label=... role="img" aria-describedby="scene-summary">` wrapper and the visually-hidden `<p id="scene-summary">{sceneSummaryFor(...)}</p>` (Requirement 14.1, 14.4, 14.8 — the summary paragraph is a sibling of the canvas, not inside the `ThreeRenderer`, so it stays visible even if the `ThreeRenderer` throws and is caught by an error boundary).
- Wraps `ThreeRenderer` in a small class error boundary so a WebGL failure (Requirement 2.7) degrades to a plain-text message while the summary and 2D option remain available.

### `ThreeRenderer.tsx` (thin, Three.js only)

Props: `scene: SceneSpec`, `cameraPose: CameraPose`, `onCameraChange`, `onHover`, `reducedMotion: boolean`, `designId: string`.

- Builds one `THREE.Group` per `SceneObject`, choosing geometry/material from `shape`/`material`/`colour`/`opacity`/`wireframe` — a single `geometryFor(shape, dimensions, footprint)` switch and one `materialFor(object, reducedMotion)` switch, each a plain function colocated in this file (not exported outside it, since they return live Three.js objects and so cannot live in a pure `.ts` file per Requirement 15.2 / "no Three.js import" in the pure files).
- On every prop change to `scene`, disposes every geometry/material/texture of the previous build before swapping in the new group (Requirement 3.4); on unmount, disposes everything, disposes the renderer, removes its listeners and cancels the animation frame (Requirement 3.5). A small `disposeObject3D(root: THREE.Object3D)` helper walks the tree disposing `geometry`, `material` (including arrays) and any texture found on common material fields.
- Keeps the current camera across a scene rebuild (Requirement 3.6) by storing camera position/target in a `ref` that only `cameraPose` prop changes (not scene rebuilds) write to; `SceneView` only passes a new `cameraPose` when the user presses a preset button, when `design.id` changes (Requirement 3.7: jump to `heroView`), or when `reducedMotion` is irrelevant since there is no animated transition anyway (Requirement 13.12/13.13 — camera changes, including presets, are applied with no damping, no animated transition and no auto-rotation, always, not only under reduced motion, since the requirements only state the Scene_View must never auto-rotate and must apply changes immediately while reduced motion is on; outside reduced motion the implementation may optionally animate, but to keep this feature inside budget this design applies camera changes immediately in both modes and leaves a short eased transition as a non-blocking enhancement that is explicitly out of scope).
- Imports `OrbitControls` from `three/examples/jsm/controls/OrbitControls.js`, which ships inside the `three` package (Requirement 2.2 is therefore respected: no new dependency). Configures `minPolarAngle`/`maxPolarAngle` so the camera cannot go under the ground, `minDistance`/`maxDistance` from the lot's bounding box diagonal (Requirement 13.2), `enableDamping: false` and `autoRotate: false` always (Requirement 13.13).
- Raycasts on `pointermove` against the meshes tagged with their source `SceneObject`, calling `onHover` with the hit object or `null` (Requirement 13.6, 13.8).
- Shadow setup: the directional light (built from `scene.sun`) has `castShadow = scene.sun.available && scene.sun.sunUp`; every mesh with `object.castsShadow === true` gets `mesh.castShadow = true`; the ground, beds and flat surfaces get `mesh.receiveShadow = true` (Requirement 11.3). The shadow camera's frustum is sized from `scene.lotBoundingBox` (Requirement 11.5).
- Reads theme colours only through the `ColourMap` baked into the `SceneSpec`'s `colour` fields plus a small number of renderer-level colours (background, fog, ambient) passed as a separate `RendererPalette` prop built by `sceneColours.ts`, so no colour literal appears in this file either (Requirement 9.1).
- `reducedMotion` forces any Effect animation (used by the stretch moon-glow pulse, and by any future animated effect) to a static frame and skips `requestAnimationFrame` loops beyond the one needed for `OrbitControls` damping/render-on-demand (Requirement 8.11).

### `SceneViewLazy.tsx`

```tsx
const SceneView = lazy(() => import('./SceneView'));

export function SceneViewLazy(props: SceneViewProps) {
  return (
    <ErrorBoundaryForChunkLoad fallback={<ChunkLoadError onRetry={...} />}>
      <Suspense fallback={<p role="status">Loading 3D view…</p>}>
        <SceneView {...props} />
      </Suspense>
    </ErrorBoundaryForChunkLoad>
  );
}
```

This satisfies Requirement 2.3–2.6: a dynamic `import()` puts `SceneView.tsx` (and therefore `ThreeRenderer.tsx`, and therefore `three`) in its own chunk (Vite's default code-splitting behaviour for a dynamic import needs no extra config); the chunk is requested only once `View_Toggle` is first set to 3D, because `SceneViewLazy` is only mounted then; `Suspense`'s fallback is the loading message; the `ErrorBoundaryForChunkLoad` catches a failed dynamic import and shows a retry button.

### View_Toggle and App-level wiring

`PlanView`'s existing `season`/`dispatchSeason` `useReducer(seasonReducer, INITIAL_SEASON)` (currently local to `PlanView.tsx`, `frontend/src/plan/PlanView.tsx:645`) moves up to `App.tsx`, alongside a new `const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d')`. `App.tsx` passes `season`/`dispatchSeason` down to both `PlanView` (as new optional props, defaulting to an internal reducer only if absent, to avoid breaking `PlanView`'s own tests that render it standalone) and `SceneViewLazy`. The `View_Toggle` itself is a small pill rendered by `PlanView`'s existing wrapper markup (next to the Fit/Fit beds pills, Requirement 1.9), so `PlanView` keeps owning the pill row's DOM and CSS, but the state it reads/writes is lifted. `viewMode` resets are not needed on design change (Requirement 1.7 keeps the toggle's current option), only `season` resets on design change, exactly as today.

## Data Models

### Backend additions to `CheckResult` (`src/checkDesign.ts`)

```ts
export interface SceneSunEntry {
  altitudeDeg: number;
  pageAngleDeg: number; // compassToPage(azimuthDeg, design.northAngle), normalised to [0, 360)
  sunUp: boolean;
}

export interface CheckResult {
  // ...unchanged existing fields: beds, warnings, unknownPlantIds, plants (extended below),
  // location, winterShadows, siteWarnings, keptItems...
  structureHeights?: Record<string, number>;               // Requirement 10.1
  sceneSun?: { summer: SceneSunEntry; winter: SceneSunEntry }; // Requirement 10.3-10.6, 10.11
  windowViews?: Record<string, number>;                    // Requirement 10.15-10.17
  plants: Record<string, {
    commonName: string; botanicalName: string; category: Category; form: Form;
    matureSpread?: number; matureHeight?: number;            // Requirement 10.2
  }>;
}
```

All four additions are optional, so an older cached result or an older client still validates against the updated `CheckResultSchema` in `src/outputSchemas.ts` (Requirement 10.8). `matureSpread`/`matureHeight` are optional on each `plants` entry for the same reason, even though in practice `checkDesign` always has a catalogue hit when it creates an entry (it only creates an entry when `catalogue.getPlant` succeeds, see `src/checkDesign.ts:148-154`) — the `?` keeps the schema permissive for a result produced by an older server build.

`checkDesign` computes the three new top-level fields alongside the existing ones:

```ts
structureHeights: Object.fromEntries(design.structures.map((s) => [s.id, resolveHeight(s)])),
sceneSun: {
  summer: sceneSunFor(design, summerDate, locationForPostcode(design.postcode)),
  winter: sceneSunFor(design, winterDate, locationForPostcode(design.postcode)),
},
windowViews: Object.fromEntries(
  (design.windows ?? []).map((w) => [w.id, compassToPage(FACING_BEARING[w.facing], design.northAngle)]),
),
```

where `sceneSunFor` reuses the exact "highest-altitude sample of the day" rule already implemented in `winterShadowsFor` (`src/sun/winterShadows.ts:24-28`):

```ts
function sceneSunFor(design: Design, date: AnalysisDate, location: Location): SceneSunEntry {
  const samples = sampleSunDay(location, date);
  let best: SunSample | undefined;
  for (const s of samples) if (best === undefined || s.altitudeDeg > best.altitudeDeg) best = s;
  return {
    altitudeDeg: best!.altitudeDeg,
    pageAngleDeg: compassToPage(best!.azimuthDeg, design.northAngle),
    sunUp: best!.altitudeDeg > 0,
  };
}
```

Note this picks the overall-highest-altitude sample regardless of `sunUp` (so a design at a location/date with no daylight sample still gets a defined `altitudeDeg`/`pageAngleDeg`, with `sunUp: false`), matching Requirement 10.11. `winterShadowsFor`'s own `best` selection additionally requires `s.sunUp`; `sceneSunFor` is intentionally a separate, slightly more permissive helper, not a shared one, because the two call sites have different edge-case needs (shadows need a real sun-up sample to cast a shadow from; `sceneSun` needs an answer even when the sun never rises). `FACING_BEARING` is a small local constant mapping the eight `Facing` values to compass degrees (`north: 0, north_east: 45, ...`), matching Requirement 10.15's explicit table.

`outputSchemas.ts`'s `CheckResultSchema` gains the three fields as `.optional()`, and the `plants` record's value schema gains `matureSpread: z.number().optional()` and `matureHeight: z.number().optional()`. The compile-time `exact<z.infer<typeof CheckResultSchema>, CheckResult>(true)` guard in that file keeps the schema and the type from drifting apart, so this change does not add a new testing requirement — it is enforced at `tsc` time already.

### Frontend mirror (`frontend/src/api/types.ts`)

```ts
// Additions mirroring src/checkDesign.ts (structureHeights, sceneSun, windowViews) and
// src/plants/types.ts (Plant.matureSpread, Plant.matureHeight projected onto CheckResult.plants).
export interface SceneSunEntry {
  altitudeDeg: number;
  pageAngleDeg: number;
  sunUp: boolean;
}

export interface CheckResult {
  beds: BedCheck[];
  warnings: Warning[];
  unknownPlantIds: string[];
  plants: Record<string, {
    commonName: string; botanicalName: string; category?: Category; form?: Form;
    matureSpread?: number; matureHeight?: number;
  }>;
  location: Location;
  winterShadows?: StructureShadow[];
  structureHeights?: Record<string, number>;
  sceneSun?: { summer: SceneSunEntry; winter: SceneSunEntry };
  windowViews?: Record<string, number>;
}
```

(`siteWarnings` and `keptItems` are added to the frontend's `CheckResult` by the `landscape-elements` spec already; this design does not touch those.) The Backend (`backend/src/routes/designs.ts:165-186`) forwards the MCP `check_design` JSON payload byte-for-byte, so Requirement 10.13 needs no backend code change — the new fields simply appear in the already-passed-through object.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Scene_Mapping round trip

For all plan points and all lot-boundary bounding boxes, `sceneToPlan(planToScene(point, origin), origin)` equals the original point.

**Validates: Requirements 4.2, 4.3, 4.4, 4.5**

### Property 2: One Scene_Object per item, uniquely keyed

For all Designs (random beds, structures of every type including `pool`, `pool_fence`, `garage`, `deck`, `gazebo`, `louvred_roof`, `lawn`, plant placements, trees and windows, with `trees`/`areas`/`windows` sometimes absent), `buildScene` produces exactly one `ground` object, exactly one `bed` object per bed, exactly one `structure` object per structure, exactly one `plant` object per plant placement, exactly one `tree` object per tree, exactly one `window` object per window, and no two of these objects share the same `kind` and `sourceId`.

**Validates: Requirements 5.3, 5.4, 5.5, 5.6, 5.7**

Also validates lettered criterion 5.5a (trees and windows).

### Property 3: Scene_Builder is deterministic and non-mutating

For all Designs, Check_Results and Seasons, calling `buildScene` twice with the same arguments produces deep-equal `SceneSpec`s, and the `Design` and `CheckResult` objects passed in are deep-equal to themselves before and after the call.

**Validates: Requirements 5.8, 5.9**

### Property 4: Structure height resolution

For all structures and for an optional `structureHeights` map, the height of a structure's `SceneObject` equals `structureHeights[structure.id]` when that entry is present, and otherwise equals `resolveHeight(structure)` from `frontend/src/plan/structureHeight.ts`.

**Validates: Requirements 5.12, 6.18, 10.14**

Also validates lettered criterion 5.12a (the `resolveHeight` fallback).

### Property 5: Surface lift ordering

For all Designs whose structures include at least one `lawn`, one `pool` and one flat (height-0) `patio` or `path`, the y-position of the ground is less than every lawn's y, which is less than every pool water surface's y, which is less than every flat patio/path surface's y, and these values match the `SURFACE_LIFTS` constants exactly.

**Validates: Requirements 6.21, 6.22**

### Property 6: Louvred-roof solidity and shade agree with Louvre_State

For all structures of type `louvred_roof` with `louvreState` `closed`, `open`, or absent, the Scene_Object's roof-slab solidity flag and its `castsShadow` flag are both true exactly when `louvreState` is `closed`, and both false otherwise, matching `castsShade` from `frontend/src/plan/castsShade.ts` for every other structure type.

**Validates: Requirements 6.14**

Also validates lettered criteria 11.3a and 11.3b (the cast-shadow flag).

### Property 7: Plant shape parity with `formFor`

For all plant placements and catalogue entries, including placements whose plant id has no entry in `checkResult.plants` or whose `form` is missing or invalid, the shape chosen for that plant's Scene_Object corresponds to `formFor(entry?.form, undefined)`.

**Validates: Requirements 7.1**

Also validates lettered criterion 7.1a (missing or invalid form).

### Property 8: Effect set parity with `warningToEffect`

For all Designs and Check_Results, for every plant Scene_Object, the set of Effect flags attached to it equals the set of `warningToEffect(kind)` over the Warnings of that placement.

**Validates: Requirements 8.1, 8.2, 8.5, 8.6, 8.8, 8.9**

### Property 9: Plant fill parity with `plantFillFor`

For all sets of Warning kinds on a plant placement, the fill (`brown`, `ghost` or `normal`) and opacity/drooping flags on that plant's Scene_Object match `plantFillFor` applied to that placement's Warning kinds, including the case of both a `scorch` and a `sulk` Warning together resolving to `brown`.

**Validates: Requirements 8.3, 8.4, 8.7**

Also validates lettered criterion 8.1a (fill chosen only by `plantFillFor`).

### Property 10: Sun direction round trip through Scene_Mapping

For all `altitudeDeg`/`pageAngleDeg` pairs and Seasons, the horizontal direction of the sun in the `SceneSpec`, after applying the inverse of the page-angle-to-scene-direction mapping, points at the original `pageAngleDeg` within 0.001 degrees.

**Validates: Requirements 11.1, 11.2, 11.7**

### Property 11: `structureHeights` is complete and correct

For all Designs, `checkDesign`'s `structureHeights` map has exactly one entry for every structure in the Design, and each value equals `resolveHeight` of that structure.

**Validates: Requirements 10.1, 10.9, 10.10**

### Property 12: `sceneSun` matches the highest-altitude sample

For all Designs, postcodes and years, each `sceneSun` entry's `altitudeDeg` and `pageAngleDeg` equal the altitude and `compassToPage`-converted azimuth of the sample with the highest altitude on that Season's `defaultAnalysisDates` date, and `sunUp` equals `altitudeDeg > 0`.

**Validates: Requirements 10.3, 10.4, 10.5, 10.6, 10.11**

### Property 13: `windowViews` is complete and correct

For all Designs with zero or more windows, the `windowViews` map has exactly one entry for every Window in the Design, and each value equals `compassToPage` of that Window's `facing` bearing and the Design's `northAngle`, normalised to [0, 360).

**Validates: Requirements 10.15, 10.16, 10.17**

### Property 14: Backward-compatible `check_design` fields

For all Designs, the six pre-existing `CheckResult` fields (`beds`, `warnings`, `unknownPlantIds`, `plants`'s `commonName`/`botanicalName`/`category`/`form`, `location`, `winterShadows`) produced by the updated `checkDesign` equal those produced before this feature's additive fields were introduced, for the same Design, catalogue and year.

**Validates: Requirements 10.7, 10.8, 10.13**

### Property 15: Hero_View and Bedroom_View are pure and deterministic

For all lot bounding boxes and `northAngle` values, `heroView` returns the same `CameraPose` for the same inputs (and places the camera at the top of the page looking down the page when `northAngle` is 0); for all window scene-positions and `windowViews` page angles, `bedroomView` places the camera at the window's scene position moved 0.3 m outward along the page-angle direction, at `EYE_HEIGHT_M`, looking level along that same direction.

**Validates: Requirements 13.4, 13.5**

Also validates lettered criteria 13.5a, 13.5b and 13.5d (Hero_View determinism, `northAngle` 0 orientation, Bedroom_View pose).

### Property 16: Scene_Summary completeness

For all Designs and Check_Results, the text returned by `sceneSummaryFor` states counts equal to the number of beds, structures, plants, trees and windows in the Design, contains every Warning's message, names every Tree with its kind, every Window with its `facing`, every louvred roof with its Louvre_State, and the name of every item with `keep` set to true.

**Validates: Requirements 14.2, 14.3**

Also validates lettered criteria 14.3a and 14.3b (trees, windows, louvred roofs and kept items).

### Property 17: Pure scene files import neither Three.js nor React

For all files in the pure-file list `frontend/src/scene/sceneMapping.ts`, `surfaceLifts.ts`, `sceneTypes.ts`, `sceneBuilder.ts`, `cameraPresets.ts` and `sceneSummary.ts`, every import specifier in the file (static `import ... from`, `export ... from`, and dynamic `import()`) is neither `three`, a path starting with `three/`, `react`, a path starting with `react/`, nor `react-dom`. The test reads each listed file's source text and checks every specifier against this rule, and it fails if a listed file is missing so that a rename cannot hide a violation.

**Validates: Requirements 4.1, 5.1, 5.2, 14.4, 15.2**

## Error Handling

| Condition | Where handled | Behaviour |
|---|---|---|
| `checkResult.sceneSun` absent (older cached result, or an MCP build predating this feature) | `buildScene` | `sun.available = false`; `ThreeRenderer` uses a fixed, non-shadow-casting ambient light; `SceneView`/`sceneSummaryFor` states "Sun position is unavailable" (Req 5.13, 11.6) |
| Current Season's `sceneSun.sunUp` is `false` | `buildScene` | `sun.available = true`, `sun.sunUp = false`; `ThreeRenderer` renders a dim night light with no shadow-casting directional light (Req 11.4) |
| `checkResult` is `null` (not yet loaded, or failed) | `buildScene` | Treated the same as "no sceneSun, no structureHeights, no plant catalogue entries": every plant falls back to the neutral default size/shape, every structure falls back to `resolveHeight`, and the sun is unavailable |
| `three` chunk fails to load (network, parse error) | `SceneViewLazy`'s `ErrorBoundaryForChunkLoad` | Plain error message plus a "Retry" button that remounts `Suspense`; the `View_Toggle`'s 2D option stays usable (Req 2.6) |
| `WebGL` context creation fails inside `ThreeRenderer` | `ThreeRenderer` constructor try/catch, surfaced via a prop callback to `SceneView` | `SceneView` shows "3D is unavailable in this browser" instead of the canvas; `sceneSummaryFor` text remains visible (Req 2.7, 14.8) |
| A Window's `structureId` matches no structure | `buildScene` | The Window's Scene_Object is still produced, flagged `unattached` (Req 6.17a); hover label omits a house reference |
| A Warning's `placementId` matches no plant placement | `buildScene` | The Warning is skipped when building plant effects, but is still included in `sceneSummaryFor`'s warning list because the summary reads `checkResult.warnings` directly, not the Scene_Objects (Req 8.10) |
| A bed polygon has fewer than 3 points | `buildScene` | One `bed` Scene_Object is still produced, flagged `zeroArea`; `ThreeRenderer` skips extrusion geometry for it and renders nothing visible, consistent with the equivalent 2D behaviour (Req 6.9) |
| Design has no Window | `SceneView` | "From the bedroom" button disabled, reason text "Add a window to the house to use this view." (Req 13.5f) |
| `checkResult.windowViews` has no entry for the selected Window | `SceneView` | "From the bedroom" button disabled for that Window, reason text "This window has no view direction yet." (Req 13.5g) |

## Testing Strategy

**Unit tests** (example-based, next to the file they test):
- `sceneMapping.test.ts`: fixed-example checks of `planToScene`/`heightToSceneY` against hand-computed values, including the page-orientation example in Requirement 4.7 (house at the top of the page ends up at the far side of the scene from the default camera).
- `sceneBuilder.*.test.ts`: the empty-Design case (Requirement 5.10: only ground and sun), the missing-`sceneSun` case, the `pool_fence` gate placement, the `louvred_roof`/`gazebo` roof-slab shapes, the Window-panel sizing and clamping (Requirement 6.20), and the material/texture tag per structure type (Requirement 6.19).
- `cameraPresets.test.ts`: the `northAngle = 0` Hero_View orientation (Requirement 13.5b) and a worked Bedroom_View example.
- `sceneSummary.test.ts`: a worked example with one of each item kind.
- `ThreeRenderer.test.tsx`: with `three` mocked, assert `dispose()` is called once per previous geometry/material on rebuild (Requirement 3.4) and on unmount, including the renderer and its event listeners (Requirement 3.5); assert the camera is *not* reset on an ordinary rebuild (Requirement 3.6) but *is* reset to Hero_View when `designId` changes (Requirement 3.7).
- `useThemeMode.test.tsx` (both tests are required): (a) render a component that uses the hook, set `document.documentElement`'s `data-theme` attribute from `night` to `day` (and back), and expect the hook to return the new scene colours (the `ColourMap` and `RendererPalette` read for that mode); (b) spy on `MutationObserver.prototype.disconnect` (or a stubbed `MutationObserver`), unmount the component, and expect `disconnect` to have been called.
- `SceneView.test.tsx` / `App` integration tests: `View_Toggle` keyboard operability and ARIA state (Requirement 1.3), Season state shared between `PlanView` and `SceneView` across a toggle switch (Requirement 12.1–12.3, 12.6), hover label content (Requirement 13.6, 13.7), Warnings_Panel staying visible and unchanged under 3D (Requirement 1.8, 14.5).
- Backend: `checkDesign.sceneView.test.ts` (or similarly named) with 2–3 concrete Designs verifying `structureHeights`, `sceneSun` and `windowViews` shapes and the `outputSchemas.ts` schema accepting a result with and without the new fields present (Requirement 10.8).

**Property tests** (fast-check, `numRuns: 20` for every property test in this spec, with no exceptions, per Requirement 15.6):
- One property test per Correctness Property above, each tagged `Feature: plan-3d-view, Property {n}: {property text}`, implemented with `fast-check` (already a frontend devDependency; the MCP-server package already uses `fast-check` throughout `src/`, so no new library is introduced in either package).
- Property 17 (pure files import neither `three` nor React) is implemented as `scene/pureImports.test.ts`: it reads the six listed files with Node `fs`, extracts every static, re-export and dynamic import specifier, and asserts none matches `three`, `three/*`, `react`, `react/*` or `react-dom`. It quantifies over the fixed file list rather than generated inputs, so it runs once, with no fast-check.
- Property 14 (backward compatibility) is implemented as a differential test: build the six pre-existing fields with `checkDesign` both before and after this feature's change is conceptually applied — in practice, this is realised by asserting the six fields' shape and values against the existing golden-style fixtures already used in `src/golden.preservation.test.ts`, extended to also assert that `structureHeights`, `sceneSun` and `windowViews` do not appear in the pre-feature baseline's key set and that their presence does not alter the pre-existing six fields' values when compared key-by-key.

**Why PBT does not cover everything**: lifecycle/disposal (Requirement 3), lazy-loading and chunk-splitting (Requirement 2), DOM/CSS-variable reading (Requirement 9), and interactive accessibility (Requirement 1, 13, 14) are side-effecting or UI-structural concerns verified by example-based unit/integration tests with mocked `three` objects and React Testing Library, not by "for all inputs" properties, per the PBT applicability guidance.

## Notes on sequencing and open items

- This design assumes the user has already run `npm install three @types/three` in `frontend/` manually (Requirement 2.1); the tasks that follow this design must not include an install step.
- Implementation must not start until `landscape-elements` and `designer` are fully implemented and `npm test`, `npm run typecheck` and `npm run build` pass in the root, `backend/` and `frontend/` (requirements "Dependencies and Order").
- `docs/hallowed-grounds-3d-sketch.html` was read only as a visual reference, per Requirement 15.9; no code or markup from it is reused.
- **Stretch, out of the ~5-hour core budget**: Requirement 16 (floating bed labels reusing the haunted-ui `Label_Fitter` rule) and Requirement 17 (moon-glow pulse on warned plants, respecting Reduced_Motion_Setting and cancelling its animation frame on unmount) are both deferred; the data model already carries everything they need (`SceneObject.label`, `SceneObject.effects`) so they can be added later without reshaping `SceneSpec`.
