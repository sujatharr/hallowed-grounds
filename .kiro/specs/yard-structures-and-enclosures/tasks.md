# Implementation Plan: Yard Structures and Enclosures

## Overview

The plan runs in three stages: the MCP server (repo-root `src/`), then the backend (`backend/`), then the web app (`frontend/`). All code is TypeScript. The server stage adds the types, schema, height defaults, the pure Enclosure_Deriver, the validator, the `Operations` changes and the `add_structure` tool. The backend stage adds the allowlist entry, prompt rules and eval cases. The frontend stage extends `PlanView` to draw structures, protected markers, a legend and tooltips. Property tests sit next to the code they check, and each carries the comment `// Feature: yard-structures-and-enclosures, Property N: <title>` and runs at least 100 iterations.

## Tasks

- [x] 1. Server types, height defaults and schema
  - [x] 1.1 Extend types and add height defaults
    - In `src/types.ts` add `ObstacleType`, `EnclosureType`, `StructureType`, `OBSTACLE_TYPES`, `ENCLOSURE_TYPES`, `isEnclosureType`, `Bed.enclosureId?` and `Structure.height?`
    - Create `src/structureHeight.ts` with `MIN_STRUCTURE_HEIGHT`, `MAX_STRUCTURE_HEIGHT`, `DEFAULT_HEIGHTS` (a `Record<StructureType, number>`), `defaultHeightFor` and `resolveHeight`
    - _Requirements: 1.1, 1.2, 1.3, 15.1, 15.2_

  - [x] 1.2 Update `src/schema.ts`
    - Add `ObstacleTypeSchema`, `EnclosureTypeSchema` and `StructureTypeSchema`
    - Add `height` (finite number, 0 to 30, optional) to `StructureSchema`
    - Add an optional `enclosureId` to `BedSchema`
    - Do not validate `enclosureId` against `structures` in `DesignSchema.superRefine`
    - _Requirements: 1.1, 1.3, 1.4, 5.5, 15.1, 15.6, 15.7_

  - [x] 1.3 Write property tests for the schema
    - Extend `src/schema.property.test.ts`
    - **Property 32: DesignSchema accepts exactly the heights in range**
    - Add the round-trip property for Designs with structures, derived `enclosureId` values and heights in range
    - **Validates: Requirements 15.1, 15.6, 8.11, 8.19, 8.20**

- [x] 2. Enclosure deriver and load-time derivation
  - [x] 2.1 Create `src/deriveEnclosures.ts`
    - Implement `withDerivedEnclosureIds(design)` as in the design: ignore any input `enclosureId`, pick the first Enclosure in `structures` order that fully contains the Bed (`containedIn`), and omit the key when none does
    - _Requirements: 1.2, 5.1_

  - [x] 2.2 Write property tests for the deriver
    - New `src/deriveEnclosures.property.test.ts`
    - **Property 19: The Enclosure_Deriver assigns exactly the first containing Enclosure, by structures order**
    - **Property 21: The Enclosure_Deriver is idempotent**
    - **Validates: Requirements 5.1, 4.4, 4.5, 1.5, 8.16**

  - [x] 2.3 Apply the deriver in `DesignStore.load`
    - In `src/store.ts`, run `withDerivedEnclosureIds` on every successfully parsed Design
    - Leave `corrupt` handling unchanged
    - _Requirements: 5.2, 5.3, 5.5_

  - [x] 2.4 Write store tests for derived loading
    - Extend `src/store.test.ts`
    - **Property 20: Loading always returns the derived view, never the stored value**
    - **Property 1: Backward-compatible loading of legacy designs**
    - Add unit tests: a wrong `enclosureId` and a dangling `enclosureId` both load `ok` with the derived value; structures without `height` load without gaining one; a `height` outside 0 to 30 is `corrupt`
    - **Validates: Requirements 1.4, 5.2, 5.5, 15.7, 8.14, 8.15, 8.19**

- [x] 3. Validator
  - [x] 3.1 Add `validateAddStructure` to `src/validator.ts`
    - Check `design_id`, `name` (1 to 100), `type` (error lists all eleven values), `polygon` via `checkPoints` (3 to 1000), then `height` through a new `checkHeight` helper (absent is valid, otherwise a finite number from 0 to 30; strings are not coerced)
    - Add `MAX_STRUCTURE_NAME` and `MAX_STRUCTURE_POINTS` constants
    - _Requirements: 2.4, 2.5, 2.6, 2.7, 2.10_

  - [x] 3.2 Write property tests for `validateAddStructure`
    - Extend `src/validator.property.test.ts`
    - **Property 2: Invalid `design_id` is always rejected naming the field**
    - **Property 3: Invalid `name` is always rejected stating the length range**
    - **Property 4: Invalid `type` is always rejected listing accepted values**
    - **Property 5: Invalid `polygon` is always rejected stating the point-count range**
    - **Property 30: Invalid `height` is always rejected naming the field**
    - **Validates: Requirements 2.4, 2.5, 2.6, 2.7, 2.10, 15.1, 8.17**

- [x] 4. Operations
  - [x] 4.1 Implement `addStructure` in `src/operations.ts`
    - Check rules in the order lot containment, name, Bed overlap, Structure overlap, returning the first failure
    - Apply the Obstacle and Enclosure overlap matrix from design (Path exempt from Enclosure overlap, Enclosure may fully contain a Bed, Partial_Cover rejected)
    - Add `outsideLotStructureWarning` and the new rejection messages in `src/messages.ts`, each at most 200 characters, naming the conflicting item and saying whether a Bed or an Enclosure is rejected
    - Store `height ?? defaultHeightFor(type)`, never read `height` in a rule, and return `withDerivedEnclosureIds` of the new Design
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.13, 5.6, 5.7, 7.1, 7.2, 7.3, 15.3, 15.4, 15.8_

  - [x] 4.2 Make `addBed` enclosure-aware
    - Reject overlap with any Obstacle, naming it
    - Reject Partial_Cover by an Enclosure ("must sit fully inside it or fully outside it")
    - Keep the existing duplicate-name, lot-containment and Bed-overlap rules unchanged
    - Return `withDerivedEnclosureIds` of the new Design
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 7.1, 7.2, 7.3_

  - [x] 4.3 Extend `removeItem` to structures
    - Remove a matching Structure and return `withDerivedEnclosureIds` of the result
    - Leave the Bed and plant-placement branches unchanged
    - Update the not-found message to name beds, structures and plant placements
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

  - [x] 4.4 Write property tests for `addStructure` placement rules
    - New `src/operations.addStructure.property.test.ts`, using rectangle generators
    - **Property 6: Lot containment is enforced for every structure type**
    - **Property 7: Duplicate structure names are always rejected**
    - **Property 8: Obstacle–Bed interior overlap is always rejected**
    - **Property 9: Obstacle–Obstacle interior overlap is always rejected**
    - **Property 10: Path–Enclosure overlap is accepted; other Obstacle–Enclosure overlap is always rejected**
    - **Property 11: Enclosure–Enclosure interior overlap is always rejected**
    - **Property 12: An Enclosure fully containing a Bed is accepted; one that only partly covers it is always rejected**
    - **Property 13: Edge-or-point-only touching is always accepted**
    - **Property 15: Rejections report the first rule violated in the fixed priority order**
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.13, 8.9, 8.10**

  - [x] 4.5 Write property tests for enclosure-aware `addBed`
    - Extend `src/operations.add.property.test.ts` and `src/operations.bedoverlap.property.test.ts`
    - **Property 16: A Bed placement respecting all rules always succeeds**
    - **Property 17: A Bed overlapping an Obstacle is always rejected**
    - **Property 18: A Bed partly covered by an Enclosure is always rejected**
    - **Validates: Requirements 4.1, 4.2, 4.3**

  - [x] 4.6 Write the operation-sequence invariant test
    - New `src/operations.invariant.property.test.ts` generating random sequences of `addBed`, `addStructure` and `removeItem`, checking after each successful step
    - **Property 22: No success path produces Partial_Cover or a dangling `enclosureId`**
    - **Validates: Requirements 5.4, 8.7**

  - [x] 4.7 Write property tests for structure removal and Obstacle addition
    - New `src/operations.remove.structure.property.test.ts`
    - **Property 23: Adding an Obstacle never changes any Bed's `enclosureId`**
    - **Property 24: Removing an Obstacle never changes any Bed**
    - **Property 25: Removing an Enclosure unsets `enclosureId` on exactly its Beds and changes nothing else**
    - **Validates: Requirements 5.7, 6.1, 6.2, 8.8**

  - [x] 4.8 Write property tests for rejection messages
    - Extend `src/operations.warning.property.test.ts`
    - **Property 26: Every placement rejection message is at most 200 characters**
    - **Property 27: Rejection messages always name the conflicting item, truncated to fit**
    - **Property 28: Partial_Cover messages always identify whether a Bed or an Enclosure is the rejected item**
    - **Validates: Requirements 7.1, 7.2, 7.3**

  - [x] 4.9 Write property test for stored height
    - New `src/operations.addStructure.height.property.test.ts`
    - **Property 31: Stored height is the explicit value, else the default for the type**
    - Include one unit example per type for the default table, and explicit heights 0 and 30
    - **Validates: Requirements 15.2, 15.3, 15.4, 15.8, 8.18, 8.21**

  - [x] 4.10 Write unit tests for the placement scenarios
    - Extend `src/operations.test.ts`
    - Cover: Enclosure over a Bed accepted with `enclosureId` set; Obstacle over a Bed rejected; Enclosure partly over a Bed rejected and Bed partly inside an Enclosure rejected; removing an Enclosure keeps Beds and clears `enclosureId`; edge-only touch accepted; Path inside an Enclosure accepted and `shed` inside rejected
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6_

- [x] 5. MCP tool wiring
  - [x] 5.1 Register `add_structure` and update tool descriptions in `src/server.ts`
    - Add the permissive Zod input shape (`design_id`, `name`, `type`, `polygon`, optional `height`) and register the tool through `guard` and `mutate`, with `notifyListChanged` only after a successful save
    - Build the description from `DEFAULT_HEIGHTS` and `ENCLOSURE_TYPES`, covering the polygon convention, the 0.1 m fence, enclosures covering beds, and shade-calculation use of height
    - Update the `add_bed` and `remove_item` descriptions
    - _Requirements: 2.1, 2.2, 2.3, 2.8, 2.9, 2.11, 3.12, 4.7, 4.8, 6.5, 6.6, 7.4, 15.5_

  - [x] 5.2 Write server-level tests and update affected existing tests
    - Extend `src/server.tools.test.ts`: `add_structure` is listed with its input fields and default-height description, and a rejected placement returns `isError: true`
    - **Property 14: Rejected placements never mutate stored state** (no `save`, no list-changed notification)
    - Update existing tests that assert the three-value `StructureType`, the old `add_bed` overlap message or the old `remove_item` not-found message (`src/server.list.test.ts`, `src/operations.test.ts`, `src/validator.test.ts`)
    - **Validates: Requirements 3.12, 7.4, 8.12, 8.13**

- [x] 6. Checkpoint - Server complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Backend
  - [x] 7.1 Add `add_structure` to the allowlist
    - In `backend/src/config.ts` set `DEFAULT_TOOL_ALLOWLIST` to `get_design`, `add_bed`, `add_structure`, `remove_item`
    - Leave `backend/src/agent/loop.ts` unchanged, since its `design_id` guard is name-agnostic
    - _Requirements: 9.1, 9.2, 9.3_

  - [x] 7.2 Add system prompt rules
    - In `backend/src/claude/systemPrompt.ts` append rules 8 to 13 after the existing seven, without changing them: house first, suggest `netted_enclosure` or `shade_house` for wildlife, explain glasshouse overheating, protected only with `enclosureId`, unprotected without it, and fully cover or avoid a Bed when placing an Enclosure
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6_

  - [x] 7.3 Add eval cases to `backend/evals.md`
    - Add a "Structure cases" section with a Setup note (the design holds a bed named "SW herb bed")
    - Add the "put a netted enclosure over the SW herb bed" case and the "put a shed on the SW herb bed" case with the expected results from the design
    - Add the `enclosureId` pass rule to the Pass rules
    - Leave the compass and safety cases unchanged
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_

  - [x] 7.4 Update the allowlist test
    - Extend `backend/test/config.allowlist.property.test.ts` so the default allowlist includes `add_structure`
    - _Requirements: 9.1, 9.4_

  - [x] 7.5 Write the design-id guard property test
    - Extend `backend/test/agentLoop.designIdGuard.property.test.ts` to include `add_structure`
    - **Property 29: The `designId` guard blocks `add_structure` calls for any other design**
    - Also assert an `add_structure` call with the right design id passes the allowlist
    - **Validates: Requirements 9.2, 9.4**

  - [x] 7.6 Write system prompt tests
    - New `backend/test/systemPrompt.structures.test.ts` asserting `buildSystemPrompt` contains each of the new instructions for criteria 10.1 to 10.5, and that the original seven rules are unchanged
    - _Requirements: 10.7_

- [x] 8. Checkpoint - Backend complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Web app
  - [x] 9.1 Update wire types and add the frontend height copy
    - In `frontend/src/api/types.ts` expand `StructureType` to the eleven values and add `height?: number` to `Structure`, keeping the header comment
    - Create `frontend/src/plan/structureHeight.ts` with the default table (keyed by `string`) and `resolveHeight`, with a header comment naming `src/structureHeight.ts`
    - _Requirements: 15.11, 14.7_

  - [x] 9.2 Create `frontend/src/plan/structureStyle.ts`
    - Pure, no React: `StructureStyleGroup`, `styleGroupFor(type)` returning `'unknown'` for unrecognised types, and `structureTooltip(s)` returning `<name> (<type>), height <Effective_Height> m`
    - _Requirements: 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.11, 15.9_

  - [x] 9.3 Add structure theme variables
    - In `frontend/src/styles/theme.css` add `--color-structure-*` for each type and fallback, `--color-enclosure-mesh`, `--color-enclosure-outline`, `--enclosure-opacity`, `--color-protected-marker` and `--color-protected-marker-outline`
    - _Requirements: 12.10_

  - [x] 9.4 Draw structures, markers and legend in `PlanView`
    - Edit `frontend/src/plan/PlanView.tsx` and `PlanView.css`
    - Draw order: lot, beds, paths and other obstacles, enclosures, protected markers, scale bar, compass
    - Wrap each structure in `<g data-testid="structure" data-style-group=...>` with a `<title>` tooltip from `structureTooltip`
    - Draw fences as strokes of at least 3 px (`FENCE_MIN_PX`)
    - Add the `enclosure-mesh` `<pattern>` and semi-transparent enclosure fill
    - Label non-fence structures at the bounding-box centre
    - Skip structures with fewer than 3 points and draw unknown types with the fallback style
    - Draw `<g data-testid="protected-marker">` with `<title>protected</title>` at the top-right of a Bed's bounding box, only when `bed.enclosureId` is set
    - Add the bottom-right Legend `<div>` listing only the styles present, plus "Protected" when any Bed has an `enclosureId`
    - Use only `var(--name)` in the CSS
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 12.11, 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 15.9, 15.10_

  - [x] 9.5 Write unit tests for the height copy
    - New `frontend/src/plan/structureHeight.test.ts` covering `resolveHeight` for all eleven types, an explicit height, and an unknown type
    - _Requirements: 14.7_

  - [x] 9.6 Write tests for `structureStyle`
    - New `frontend/src/plan/structureStyle.test.ts` asserting each of the eleven types maps to its group, including the three enclosure types to `enclosure`
    - New `frontend/src/plan/structureStyle.property.test.ts`
    - **Property 33: Tooltip text always shows the effective height**
    - **Validates: Requirements 15.9, 14.6, 14.7**

  - [x] 9.7 Write component tests for structures in `PlanView`
    - New `frontend/src/plan/PlanView.structures.test.tsx`, reusing the `makeDesign` helper and the `getBoundingClientRect` mock from `PlanView.test.tsx`
    - Cover: one `structure` element per Structure with a distinct style group per type group; marker present only when `enclosureId` is set; legend lists only present styles; enclosures after beds in document order; tooltip text for explicit height, default height and a fence
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.6_

  - [x] 9.8 Write the stylesheet colour test
    - New `frontend/src/plan/PlanView.css.test.ts` reading the stylesheet text and asserting every colour value is a `var(--name)` reference
    - _Requirements: 14.5_

- [x] 10. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties; unit tests cover specific examples and message wording
- Design Properties 1 to 33 each appear in exactly one property test sub-task
- The server and backend stages do not depend on the frontend stage, which needs only the final `Structure` wire shape

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "2.1", "3.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "3.2", "4.1"] },
    { "id": 4, "tasks": ["4.2"] },
    { "id": 5, "tasks": ["4.3"] },
    { "id": 6, "tasks": ["2.4", "4.4", "4.5", "4.6", "4.7", "4.8", "4.9", "4.10", "5.1"] },
    { "id": 7, "tasks": ["5.2"] },
    { "id": 8, "tasks": ["6"] },
    { "id": 9, "tasks": ["7.1", "7.2", "7.3"] },
    { "id": 10, "tasks": ["7.4", "7.5", "7.6"] },
    { "id": 11, "tasks": ["8"] },
    { "id": 12, "tasks": ["9.1", "9.3"] },
    { "id": 13, "tasks": ["9.2", "9.5"] },
    { "id": 14, "tasks": ["9.4", "9.6"] },
    { "id": 15, "tasks": ["9.7", "9.8"] },
    { "id": 16, "tasks": ["10"] }
  ]
}
```
