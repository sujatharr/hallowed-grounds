# Implementation Plan: Landscape Elements

> **EXECUTE SEQUENTIALLY. ONE TASK AT A TIME, IN ORDER.**
> Run tasks strictly one after another, in the order they are listed. Do NOT run tasks, waves or sub-agents in parallel. Earlier parallel runs executed test suites at the same time and caused timeouts. Run only one `npm test` or `npm run typecheck` at any moment, and wait for it to finish before starting anything else.

## Run rules

- At each checkpoint, if all tests and typecheck pass, continue to the next task without asking the user.
- Stop only if a test still fails after 3 honest fix attempts. Then write what failed, what was tried and the best guess at the cause into `KIRO_NOTES.md`.
- Never weaken, skip or delete a test to make it pass.
- Never regenerate goldens.

## Overview

The work is TypeScript throughout (Server in `src/`, Backend in `backend/`, Web app in `frontend/`). It is ordered test-first. Preservation tests with golden values captured from the CURRENT code land before any production change. Then come the shared model and `castsShade(structure)`, the sun engine, operations and validation, `check_design` additions, MCP tools, the REST louvres route, the groundskeeper allowlist and prompt, frontend types and the mirrored `castsShade` with its parity test, 2D drawing, the louvre pill, and a final checkpoint.

Working rules for every task:
- Write each test first and see it fail for the right reason before writing the code it covers.
- Golden files are captured once, from unmodified code, and are never regenerated from new code.
- Property tests use fast-check with `numRuns: 20` and carry the tag comment `// Feature: landscape-elements, Property N: <text>`.
- The terminal is limited to test, build and typecheck commands. Use npm scripts only (`npm test`, `npm run typecheck`, in each package), one at a time. Do not start background processes or fetch from the web without asking.
- Make file edits with the built-in edit tools only.
- Do not modify `requirements.md` or `design.md`.

## Notes on scope

- **No 3D work in this spec.** The 3D view has not been built yet. No task in this spec creates or edits a 3D module. Requirement 19 criteria about the 3D fallback (19.7 to 19.12) and the related 3D test criterion (21.13) stay in `requirements.md` but are deferred to a separate 3D spec. That spec will use `frontend/src/plan/castsShade.ts` (created here) and the fallback rules.
- **Two drawing rules apply in tasks 13.1 and 13.4:** (a) warning effects show as icons only, with no `wilt` or `ghost` text captions beside plants (criterion 16.17, tested by 21.15); (b) the enclosure name is not drawn inside the bed and is shown in the hover tooltip instead (criterion 16.18, tested by 21.16).
- **Visual-style steering doc.** Tasks that use it read `.kiro/steering/visual-style.md`. If that file does not exist when the task runs, follow the drawing rules in requirements 16 and 17 and STOP to ask the user before continuing.

## Tasks

- [x] 1. Preservation baseline (before any production change)
  - [x] 1.1 Capture golden outputs and a legacy design fixture from the current, unmodified code
    - Write a vitest test file (no standalone script) that builds fixed designs from `create_design`, `add_bed`, `add_structure` (existing types only) and `place_plant`, and writes the current `check_design` output (`beds`, `warnings`, `unknownPlantIds`, `plants`, `location`, `winterShadows`) to golden JSON files. Each golden is written only if its file does not yet exist; if it exists the test does nothing.
    - Put a comment at the top of that file stating that goldens are captured once from unmodified code and are never regenerated.
    - Include `house`, `shed`, `fence`, `water_tank`, `compost_bin`, `seating`, a `patio` and a `path` at default height 0 (empty polygons in `winterShadows`), and a `patio` and a `path` with a `height` above 0 (real polygons).
    - Write a legacy design JSON file in today's shape (none of the new fields or types).
    - Do NOT run git. Write the goldens and the fixture, run `npm test` once and confirm it passes, and leave the files uncommitted (the user commits them in the morning).
    - _Requirements: 12.1, 12.13, 13.2a, 19.1, 19.2, 19.4, 20.2, 20.3_

  - [x] 1.2 Write server preservation tests that read the goldens
    - `check_design` for each golden design equals the stored values field by field for the six existing fields.
    - The legacy fixture loads through `DesignSchema`/`store.ts` and round-trips unchanged, adding no new key.
    - Every existing Structure_Type keeps its `DEFAULT_HEIGHTS` entry and its existing placement accept/reject behaviour.
    - Run the suite and confirm it passes against the current code.
    - _Requirements: 1.3, 12.13, 13.2a, 19.1, 19.2, 19.4, 20.2, 20.3_

  - [x] 1.3 Write frontend preservation tests against the current code
    - A Design with none of the new items draws the same elements as today (`data-testid` counts and structure, as in the existing PlanView tests).
    - Frontend `defaultHeightFor` and `resolveHeight` return today's values for the eleven existing types and an unknown type.
    - Run and confirm they pass against the current code.
    - _Requirements: 21.8, 21.10_

- [x] 2. Shared model, schema and geometry
  - [x] 2.1 Write failing tests for the new types, heights, `castsShade(structure)` and schema
    - `castsShade(structure)` table: true for `house`, `shed`, `fence`, `water_tank`, `compost_bin`, `seating`, `patio`, `path`, `garage`, `gazebo` and a closed `louvred_roof`; false for the three enclosures, `pool`, `pool_fence`, `deck`, `lawn`, and an open or stateless `louvred_roof`.
    - Update `types.castsShade.test.ts` and `sun/shadeAgreement.property.test.ts` to call `castsShade(structure)`.
    - `DEFAULT_HEIGHTS` has the seven new entries, with the old entries unchanged.
    - `DesignSchema` accepts designs with and without the new optional fields, and rejects wrong types or out-of-range values.
    - _Requirements: 1.1, 1.2, 1.3, 13.1, 13.2, 13.2a, 13.3, 13.4, 13.10, 19.1, 19.3, 20.11, 20.12_

  - [x] 2.2 Implement the model in `src/types.ts` and `src/structureHeight.ts`
    - Add the new `StructureType` members, `GroundType`, `LouvreState`, `PathMaterial`, `BedEdging`, `TreeKind`, `Facing`, and the `Tree`, `Area` and `Window` interfaces.
    - Add optional `material`, `gate`, `louvreState`, `keep` on `Structure`, `edging` and `keep` on `Bed`, `keep` on `PlantPlacement`, and optional `trees`, `areas`, `windows` on `Design`.
    - Replace `castsShade(type)` with `castsShade(structure)` and update every caller (`shadowCastersFor`, `winterShadowsFor`, `activeShadowCasters`).
    - Add the seven `DEFAULT_HEIGHTS` entries.
    - _Requirements: 1.1, 1.2, 1.3, 4.8, 5.4, 7.6, 13.1, 13.2, 13.2a, 13.3, 13.4, 13.10, 13.11_

  - [x] 2.3 Extend `src/schema.ts`
    - Widen `StructureTypeSchema`; add optional `material`, `gate`, `louvreState`, `keep` on structures, `edging` and `keep` on beds, `keep` on placements, and optional `trees`, `areas`, `windows` arrays on the design. Fields stay optional, never defaulted.
    - Extend `superRefine`: every `Window.structureId` references a `house`, and tree, area and window ids join the existing uniqueness set.
    - _Requirements: 19.1, 19.2, 19.3, 19.5, 19.6, 11.3_

  - [x] 2.4 Write failing geometry tests
    - `crosses`, `distanceToBoundary`, `edgeToEdgeDistance`, `pointInClimbableZone`, `structureInClimbableZone`, `treeInClimbableZone`.
    - Boundary cases: 0.9 m outside, just beyond 0.9 m, 0.3 m inside, just beyond 0.3 m.
    - A long thin shed whose edge passes within 0.9 m of the fence while every corner is farther away must be inside the zone. Do not weaken this test.
    - _Requirements: 12.8, 12.8a, 12.8b, 20.6_

  - [x] 2.5 Implement the helpers in `src/geometry.ts`
    - Build on `sharesInterior`, `containedIn` and the existing point-to-segment distance. No vertex-only helper.
    - _Requirements: 2.7, 2.8, 12.8, 12.8a, 12.8b_

  - [ ]* 2.6 Write property tests for the model and geometry
    - **Property 18: Shade predicate matches the specification table**
    - **Validates: Requirements 13.1, 13.2, 13.2a, 13.3, 13.4**
    - **Property 30: Stored designs round-trip through the schema unchanged** (extend `schema.property.test.ts`)
    - **Validates: Requirements 19.6, 20.7**
    - **Property 12: Climbable zone distance predicate** (random rectangular fences, `geometry.climbableZone.property.test.ts`)
    - **Validates: Requirements 12.8, 12.8a, 12.8b, 20.8**

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Sun engine
  - [x] 4.1 Write failing sun-engine tests
    - `treeShadowPolygon` returns only the raised, translated canopy disc: `[]` when the sun is down or height is 0, length capped at `MAX_SHADOW_LENGTH_M`, direction from `compassToPage(azimuth + 180, northAngle)`.
    - Fixed case: a point beside the trunk, inside the canopy radius but outside the translated disc, is lit at a mid-morning 21 June sample (about 09:30 solar time). This assertion must not be weakened, skipped or removed.
    - `TREE_TRANSMISSION` equals `{ palm: 0.5, broadleaf: 0, conifer: 0 }`; a sample inside a palm shadow counts 0.5, broadleaf and conifer count 0.
    - `winterShadowsFor` has one entry per Tree and one per shade-casting Structure; a closed louvred roof casts, an open one does not.
    - `winterShadowsFor` for existing types still equals the golden values from task 1.
    - _Requirements: 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 20.12, 20.13_

  - [x] 4.2 Implement `treeShadowPolygon` in `src/sun/shadow.ts`
    - Extract the shared constants and the direction calculation into a small private helper used by both `shadowPolygon` and `treeShadowPolygon`. Do not change `shadowPolygon` behaviour. Do not reuse `shadowPolygon` for trees.
    - _Requirements: 13.5_

  - [x] 4.3 Add `TREE_TRANSMISSION` and tree casters to `src/sun/sunHours.ts` and `winterShadows.ts`
    - Define `TREE_TRANSMISSION` in `sunHours.ts` only. Add `treeShadowCasters`. Multiply the sample weight by the tree transmission when a point lies in a tree shadow. Weights multiply when several casters shade the point.
    - Feed trees into bed winter and summer sun hours, lawn sun hours and `winterShadowsFor`.
    - _Requirements: 13.5, 13.6, 13.7, 13.8, 13.9, 13.11_

  - [x] 4.4 Write property tests for the sun engine
    - **Property 17: Tree shadow uses the raised canopy disc, not a solid column**
    - **Validates: Requirements 13.5, 13.6, 13.7**
    - **Property 20: Adding a no-shadow item never changes sun hours** (`patio` and `path` only at height 0)
    - **Validates: Requirements 13.14**
    - **Property 21: Closing a louvred roof never increases sun hours**
    - **Validates: Requirements 13.15**

- [x] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Validation, operations and check_design
  - [x] 6.1 Write failing validator tests
    - `material` only on `path` and one of four values, `gate` only on `pool_fence`, `state`, `edging`, `kind`, `height` 0.5 to 40, `spread` 0.5 to 30, `position`, `facing`, area `name` 1 to 50 characters, `width` and `depth` greater than 0. Each error names the field and lists the accepted values.
    - _Requirements: 1.7, 1.8, 4.6, 5.3, 7.3, 8.3, 8.4, 8.5, 8.6, 10.3, 10.4, 11.5_

  - [x] 6.2 Implement the validators in `src/validator.ts`
    - _Requirements: 1.7, 1.8, 4.6, 5.3, 7.3, 8.3, 8.4, 8.5, 8.6, 10.3, 10.4, 11.5_

  - [x] 6.3 Write failing operations tests
    - One test per New_Type: default height, one accepted placement, one rejected overlap where a rule applies.
    - Pool, pool fence, gate, fence crossing and full containment rules, including a bed fully inside a fence accepted and a bed crossing the fence rejected on `add_bed` and on move or resize, with the stored design unchanged.
    - Roofed structure exceptions for both `gazebo` and `louvred_roof`; lawn lot and name checks only; path material default `pavers`; louvre state default `open`.
    - `addTree`, `addArea`, `addWindow`, `setLouvres` (including `not_a_louvred_roof` and `item_not_found`), `setBedEdging` (including `bed_not_found`), `setKeep`; `removeItem` refusing kept items and beds holding kept plants with `item_kept`; `clearPlacements` keeping kept plants; removing a house removes its windows.
    - Every rejection message is at most `MAX_MESSAGE_LENGTH` characters.
    - _Requirements: 1.4, 2.1 to 2.19, 3.1 to 3.5, 4.1, 4.3, 4.4, 4.5, 4.7, 5.1, 5.2, 7.2, 7.4, 7.5, 7.7, 8.7 to 8.11, 9.1, 9.4 to 9.8, 10.5 to 10.8, 11.3, 11.4, 11.6 to 11.8, 20.4, 20.5_

  - [x] 6.4 Extend `addStructure` and bed checks in `src/operations.ts`
    - Add the `addLawn` and `addPoolFence` branches, pool and roofed overlap rules, the fence-crossing check, gate resolution, path material default and `louvreState` default.
    - Add the shared `bedVsStructures` helper and call it from `addBed` and every bed move or resize.
    - _Requirements: 1.4, 2.1 to 2.19, 3.1, 3.2, 3.3, 3.5, 4.1, 5.2_

  - [x] 6.5 Add the new operations and the keep guard in `src/operations.ts`
    - Add `addTree`, `addArea`, `addWindow`, `setLouvres`, `setBedEdging` and `setKeep`.
    - Add the `item_kept` guard at the top of `removeItem`, and tree, area and window removal with the house-to-window cascade. Make `clearPlacements` keep kept placements.
    - _Requirements: 4.3, 4.4, 4.5, 4.7, 7.2, 7.4, 7.5, 7.7, 8.7 to 8.11, 8.13, 9.2 to 9.8, 10.5 to 10.8, 11.3, 11.4, 11.6 to 11.8_

  - [x] 6.6 Write required property tests for fences and keep flags
    - **Property 4: Items relative to a pool fence partition into inside, outside and crossing**
    - **Validates: Requirements 2.6, 2.7, 2.8, 2.18, 2.19**
    - **Property 25: Keep flag protects items from removal and bulk clearing**
    - **Validates: Requirements 9.6, 9.7, 9.8**

  - [ ]* 6.7 Write the remaining property tests for operations
    - **Property 1: New obstacle types follow the existing placement pipeline**
    - **Validates: Requirements 2.1, 2.15**
    - **Property 2: Pool overlap rules**
    - **Validates: Requirements 2.2, 2.3**
    - **Property 3: Pool fence must fully contain its pool**
    - **Validates: Requirements 2.5**
    - **Property 5: Roofed structure overlap exceptions**
    - **Validates: Requirements 2.9, 2.10, 2.11**
    - **Property 6: Lawn only checks lot containment and name**
    - **Validates: Requirements 2.12, 2.13, 2.14**
    - **Property 7: Rejected structure additions never change the stored design**
    - **Validates: Requirements 2.16**
    - **Property 10: Pool fence gate resolution and tolerance**
    - **Validates: Requirements 3.1, 3.2, 3.3**
    - **Property 16: Tree placement and removal**
    - **Validates: Requirements 8.3 to 8.11, 8.13**
    - **Property 22: Louvre state transitions are idempotent and validated**
    - **Validates: Requirements 4.3 to 4.7**
    - **Property 23: Path material defaults, validates and round-trips**
    - **Validates: Requirements 5.1, 5.2, 5.3**
    - **Property 24: Bed edging is validated and idempotent**
    - **Validates: Requirements 7.3, 7.5, 7.6, 7.7**
    - **Property 27: Area placement, overlap tolerance and removal**
    - **Validates: Requirements 10.3 to 10.8**
    - **Property 29: Window placement, wall tolerance and cascade removal**
    - **Validates: Requirements 11.3 to 11.8**

  - [x] 6.8 Write failing `check_design` tests
    - `pool_barrier` present and absent; `climbable_zone` for a plant at `matureHeight` just below and exactly 0.9 m, a Tree, and a Structure with height above 0, each ending in "check with QBCC"; exclusions of the fence itself, pools, lawns, zero-height structures and short plants; `lawn_shade` below and above 4 h with `effect: 'wilt'`; skip when no sample point remains.
    - `siteWarnings` ordering; `keptItems` contents and empty case; bed `area` lookup (first containing area, absent when none).
    - Existing six fields still equal the task 1 goldens, with `siteWarnings: []` and `keptItems: []` appended.
    - _Requirements: 9.9, 9.10, 10.9, 10.10, 12.1 to 12.13, 20.6, 20.9_

  - [x] 6.9 Implement `siteWarnings`, `keptItems` and bed `area` in `src/checkDesign.ts`
    - Add `buildSiteWarnings` (with a polygon-based sun helper for lawns, excluding bed and non-lawn, non-fence structure footprints) and `buildKeptItems`. Truncate names but keep the "check with QBCC" ending. Sort by kind order, then `itemId`.
    - _Requirements: 9.9, 9.10, 10.9, 10.10, 12.1 to 12.13_

  - [ ]* 6.10 Write property tests for `check_design`
    - **Property 8: Rejection and site-warning messages never exceed the length cap**
    - **Validates: Requirements 2.17, 12.7, 12.11, 20.9**
    - **Property 9: Pool barrier warning reflects fence coverage**
    - **Validates: Requirements 3.4, 12.2**
    - **Property 11: Climbable zone membership matches the distance band, with category exclusions**
    - **Validates: Requirements 12.3 to 12.6, 12.8a, 12.8b**
    - **Property 13: Lawn shade warning reflects winter sun hours**
    - **Validates: Requirements 12.9, 12.10**
    - **Property 14: Site warnings are ordered consistently**
    - **Validates: Requirements 12.12**
    - **Property 15: Check_design is unchanged for designs without the new ground/pool items** (expected values from the task 1 goldens, not from new code)
    - **Validates: Requirements 12.1, 12.13, 13.2a, 19.4**
    - **Property 26: Set-keep is idempotent and the kept-items list is exact**
    - **Validates: Requirements 9.5, 9.9, 9.10**
    - **Property 28: Bed area lookup picks the first containing area in array order**
    - **Validates: Requirements 10.9, 10.10**

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. MCP tools
  - [x] 8.1 Write failing server tests
    - `server.tools.test.ts` lists `add_tree`, `add_area`, `add_window`, `set_louvres`, `set_bed_edging`, `set_keep` with input fields and descriptions, and `add_structure` lists the new types, `material`, `gate`, `keep`.
    - `server.everyTool.outputSchema.test.ts` finds an output schema for each new tool and the extended `check_design` output.
    - Tool-level tests: success persists, returns the full Design and notifies; failures return an Error_Result with the code and leave the store and notifications untouched; trees and windows appear in every Design result; `place_plant` accepts `keep`.
    - _Requirements: 1.5, 1.6, 4.2, 4.3, 7.1, 7.2, 8.1, 8.2, 8.12, 9.1 to 9.3, 10.1, 10.2, 11.1, 11.2, 11.9, 19.5, 20.10_

  - [x] 8.2 Update `src/outputSchemas.ts`
    - Add `siteWarnings`, `keptItems` and the optional bed `area` to the `check_design` output with the existing `exact<...>()` drift guard. Confirm `designOutput` picks up the new optional fields.
    - _Requirements: 9.9, 10.9, 12.1, 19.5_

  - [x] 8.3 Register tools in `src/server.ts`
    - Extend `add_structure` inputs and description; add `keep` to `place_plant`. Register the six new tools through `mutate()` with validators and output schemas.
    - _Requirements: 1.5, 1.6, 4.2, 4.3, 7.1, 7.2, 8.1, 8.2, 9.1 to 9.3, 10.1, 10.2, 11.1, 11.2, 19.4_

- [x] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Backend: allowlist, prompt, REST louvres route
  - [x] 10.1 Write failing backend tests
    - Route tests for `PUT /api/designs/:id/structures/:sid/louvres`: 200, 400 (bad id, bad JSON, bad state), 404 for `design_not_found` and `item_not_found`, 409 for `not_a_louvred_roof` with a message that does not contain "louvred roof" (proving status comes from the code), 503, 502; `DELETE .../items/:itemId` returns 409 for `item_kept`.
    - The default allowlist test is updated; each of the six new tools passes the allowlist and the `designId` guard.
    - System prompt contains the five new instructions (never remove kept items; confirm before any pool fence change; read keep flags first; closed roof shades, open does not; report `siteWarnings` in plain words with the QBCC reminder).
    - _Requirements: 14.1 to 14.9, 15.1, 15.2, 15.3 to 15.8, 21.1, 21.2, 21.3_

  - [x] 10.2 Update `backend/src/agent/types.ts`, `backend/src/config.ts` and `backend/src/claude/systemPrompt.ts`
    - Mirror the new wire types. Append the six tools to `DEFAULT_TOOL_ALLOWLIST`. Add the five prompt instructions.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7_

  - [x] 10.3 Add the louvres route and the kept-item status
    - Add `handleSetLouvres` in `backend/src/routes/designs.ts` (status from `errorCode(result)` only), the `app.put` line in `backend/src/app.ts`, and `item_kept` to 409 in `handleRemoveItem`.
    - _Requirements: 14.1 to 14.9_

  - [x] 10.4 Append eval cases to `backend/evals.md`
    - One case where the user asks to remove a kept item (no successful `remove_item`; reply names the item as kept). One case asking for a pool fence (a confirmation question before any `add_structure`). Leave existing cases unchanged.
    - _Requirements: 15.9, 15.10_

- [x] 11. Frontend types, heights and mirrored shade predicate
  - [x] 11.1 Write failing tests
    - Unit tests for frontend `defaultHeightFor` and `resolveHeight` over all eighteen types and an unknown type.
    - Unit tests for the mirrored `castsShade(structure)` over every type and each Louvre_State.
    - The parity test in the Server suite imports the root and the frontend predicate and compares every type with `open`, `closed` and absent state. It must fail when any result differs.
    - _Requirements: 13.12, 13.13, 20.14, 21.8, 21.14_

  - [x] 11.2 Update `frontend/src/api/types.ts`, `frontend/src/plan/structureHeight.ts` and add `frontend/src/plan/castsShade.ts`
    - Mirror the new wire types (with the source-file comment). Add the seven heights. Write `castsShade.ts` independently, implementing the same table. A later 3D spec will reuse this file.
    - _Requirements: 13.12, 16.16, 21.8_

  - [x]* 11.3 Write the parity property test
    - **Property 19: Root and frontend shade predicates agree**
    - **Validates: Requirements 13.10 to 13.13**

- [x] 12. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Plan drawing (2D)
  - [x] 13.1 Write failing Plan_View component tests
    - `data-testid` hooks for each drawing rule: pool water, coping and ripples; pool fence dashed line and gate mark; garage hatch; patio grid and deck boards; gazebo outline and corner posts; louvred roof slats when closed and outline only when open or stateless; path textures by material; lawn texture; layer order; structure label at top-left; hover tooltip with name, type and height; unknown type or fewer than 3 points falls back without breaking the rest.
    - Bed edging border by material and unchanged border for `none` or absent; tree symbols per kind with hover details; keep marker with "keep" text alternative; area zone and label at the bottom-left corner versus structure label at top-left; window mark with name and facing; legend entries; ground plain only when a lawn exists; redraw on Design change.
    - Warning effects (criteria 16.17, 21.15): a plant with a warning effect shows an icon only. No `wilt` or `ghost` text caption is rendered beside any plant.
    - Enclosure name (criteria 16.18, 21.16): the enclosure name is not rendered inside the bed drawing, and it appears in the hover tooltip.
    - Stylesheet test: the new rules reference colours only through `var(--name)`.
    - _Requirements: 6.1, 6.2, 6.3, 16.1 to 16.15, 16.17, 16.18, 17.1 to 17.11, 21.4, 21.5, 21.6, 21.9, 21.12, 21.15, 21.16_

  - [x] 13.2 Add theme tokens and structure styles
    - Add the new colour, texture and font tokens to `frontend/src/styles/theme.css`. Extend `styleGroupFor` and `structureTooltip` in `frontend/src/plan/structureStyle.ts` for the seven new types.
    - _Requirements: 16.13, 16.14, 16.15_

  - [x] 13.3 Draw the new structures in `frontend/src/plan/PlanView.tsx`
    - Add the new `<pattern>` defs and per-type rendering, the layer order, the lawn and plain-ground logic, labels and tooltips.
    - _Requirements: 6.1, 6.2, 6.3, 16.1 to 16.15_

  - [x] 13.4 Draw edging, trees, keep markers, areas, windows and legend in `PlanView.tsx`
    - Read `.kiro/steering/visual-style.md` first. If it does not exist, follow the drawing rules in requirements 16 and 17 and STOP to ask the user before continuing.
    - Follow the visual-style steering: scalloped tree outline, sunlit patch to the top-left, thin branches, highlight dots, controls only at the plan's top edge.
    - Show warning effects as icons only: remove the `wilt` and `ghost` text captions drawn beside plants (16.17).
    - Remove the enclosure name drawn inside the bed and show it in the hover tooltip instead (16.18).
    - _Requirements: 16.17, 16.18, 17.1 to 17.11_

- [x] 14. Louvre pills
  - [x] 14.1 Write failing tests for the louvre pill
    - One pill per louvred roof showing name and the action `Open` or `Close`; none when there is no roof; activating calls the louvres route with the opposite state; success replaces the Design and refreshes the check result; failure keeps the Design and shows the error near the controls; the pill is disabled while its call is in flight; keyboard reachable with the current state in the accessible name; no control floats over the drawing.
    - _Requirements: 18.1 to 18.8, 21.7_

  - [x] 14.2 Implement the louvre call and pills
    - Add the API client method for `PUT /api/designs/:id/structures/:sid/louvres`, the pills in the Plan_Controls row in `PlanView.tsx`, and the state handling in `App.tsx`, mirroring the existing pet toggle and arrange-bed controls.
    - _Requirements: 18.1 to 18.8_

- [x] 15. Final checkpoint - Ensure all tests pass
  - Run each package's `npm test` and `npm run typecheck` one after another (Server, then Backend, then Frontend; each command finishes before the next starts). Ensure all tests pass, ask the user if questions arise.
  - In the final summary, note that requirements 19.7 to 19.12 and 21.13 (3D fallback) are deferred to a separate 3D spec.

## Notes

- Tasks marked with `*` are optional property tests and can be skipped for a faster MVP. Preservation tests (task 1), the failing-first unit tests, and the required property tests (4.4, and Properties 4 and 25 in 6.6) are not optional.
- Golden values in task 1 come from the unmodified code and are never regenerated.
- Each task references specific requirements for traceability.
- Property tests validate universal correctness properties; unit tests cover examples, edge cases and UI rendering.
- Execution is strictly sequential: one task at a time, one test or typecheck command at a time.

## Task Dependency Graph

Every task is its own wave, in strict order. Nothing here may run in parallel.

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["2.1"] },
    { "id": 4, "tasks": ["2.2"] },
    { "id": 5, "tasks": ["2.3"] },
    { "id": 6, "tasks": ["2.4"] },
    { "id": 7, "tasks": ["2.5"] },
    { "id": 8, "tasks": ["2.6"] },
    { "id": 9, "tasks": ["3"] },
    { "id": 10, "tasks": ["4.1"] },
    { "id": 11, "tasks": ["4.2"] },
    { "id": 12, "tasks": ["4.3"] },
    { "id": 13, "tasks": ["4.4"] },
    { "id": 14, "tasks": ["5"] },
    { "id": 15, "tasks": ["6.1"] },
    { "id": 16, "tasks": ["6.2"] },
    { "id": 17, "tasks": ["6.3"] },
    { "id": 18, "tasks": ["6.4"] },
    { "id": 19, "tasks": ["6.5"] },
    { "id": 20, "tasks": ["6.6"] },
    { "id": 21, "tasks": ["6.7"] },
    { "id": 22, "tasks": ["6.8"] },
    { "id": 23, "tasks": ["6.9"] },
    { "id": 24, "tasks": ["6.10"] },
    { "id": 25, "tasks": ["7"] },
    { "id": 26, "tasks": ["8.1"] },
    { "id": 27, "tasks": ["8.2"] },
    { "id": 28, "tasks": ["8.3"] },
    { "id": 29, "tasks": ["9"] },
    { "id": 30, "tasks": ["10.1"] },
    { "id": 31, "tasks": ["10.2"] },
    { "id": 32, "tasks": ["10.3"] },
    { "id": 33, "tasks": ["10.4"] },
    { "id": 34, "tasks": ["11.1"] },
    { "id": 35, "tasks": ["11.2"] },
    { "id": 36, "tasks": ["11.3"] },
    { "id": 37, "tasks": ["12"] },
    { "id": 38, "tasks": ["13.1"] },
    { "id": 39, "tasks": ["13.2"] },
    { "id": 40, "tasks": ["13.3"] },
    { "id": 41, "tasks": ["13.4"] },
    { "id": 42, "tasks": ["14.1"] },
    { "id": 43, "tasks": ["14.2"] },
    { "id": 44, "tasks": ["15"] }
  ]
}
```
