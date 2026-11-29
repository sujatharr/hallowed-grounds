# Implementation Plan: enclosure-transmission

## Overview

Implementation language is TypeScript (the design uses TypeScript throughout). Work proceeds in three stages: the shared shade predicate and its agreement tests, the open-sky fields in the check result (server side), then the frontend formatter and panel.

Rules for every task:
- Edit files with the built-in file tools only. Do not edit files through PowerShell.
- Use the terminal only for `npm test`, `npm run build` and `npm run typecheck` (run `npm test` with `--run` style single execution, not watch mode), plus read-only git commands.
- The frontend never imports from outside `frontend/`. Wire types live in `frontend/src/api/types.ts` with a comment naming the source files.
- Pure logic goes in plain `.ts` files with tests next to them.
- Colours are `var(--name)` only, with tokens in `frontend/src/styles/theme.css`.
- Property tests use fast-check, at least 100 iterations, with a `// Feature: enclosure-transmission, Property N: ...` comment.
- Do not edit existing tests to make them pass. Existing sun-hours numbers and winterShadows output must stay exactly the same.

## Tasks

- [x] 1. Add the shared shade predicate
  - [x] 1.1 Add `castsShade(type)` to `src/types.ts` next to `isEnclosureType`
    - Return `!isEnclosureType(t)`. Add a doc comment saying enclosures only filter light (see `TRANSMISSION`) and that the 3D view must use this predicate.
    - _Requirements: 1.1_

  - [x]* 1.2 Write unit test for `castsShade`
    - In `src/types.castsShade.test.ts`: true for every type in `OBSTACLE_TYPES`, false for every type in `ENCLOSURE_TYPES`.
    - _Requirements: 1.1_

- [x] 2. Use the predicate in both sun code paths
  - [x] 2.1 Update `src/sun/sunHours.ts` to use `castsShade` and expose the casters
    - Add optional `id?: string` to `ShadowCaster`.
    - Add exported `shadowCastersFor(design)`: one caster per structure, with `id`, `polygon`, `effectiveHeight: resolveHeight(s)` and `isEnclosure: !castsShade(s.type)`.
    - Add exported `activeShadowCasters(casters)` returning the casters with `isEnclosure` false, and use it in `shadowsPerSample` in place of the inline skip.
    - Make `bedSunHours` build its casters with `shadowCastersFor(design)`. Keep the summation and numbers unchanged.
    - _Requirements: 1.2, 1.4, 2.3_

  - [x] 2.2 Update `src/sun/winterShadows.ts` to filter with `castsShade`
    - Replace the `isEnclosureType` filter and remove the unused import. Output must be unchanged.
    - _Requirements: 1.3, 2.4_

  - [x]* 2.3 Write property test for shadow agreement
    - In `src/sun/shadeAgreement.property.test.ts`.
    - **Property 1: Winter shadows and sun-hours casters agree**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**

  - [x]* 2.4 Write property test for transmission-only effect
    - In `src/sun/enclosureTransmission.property.test.ts`. Build designs by hand (see the design's test notes). Enclosure height at least 2 m.
    - **Property 2: An enclosure changes hours only by its transmission**
    - **Validates: Requirements 2.1, 2.2**

- [x] 3. Checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run typecheck` at the repo root. Ensure all tests pass, ask the user if questions arise.

- [x] 4. Add open-sky fields to the check result
  - [x] 4.1 Add `bedSunDetail` to `src/sun/sunHours.ts`
    - Export `bedSunDetail(bedPolygon, enclosureId, design, date)` returning `{ hours, openSkyHours }`. `hours` is accumulated exactly as `bedSunHours` does today. `openSkyHours` accumulates the same lit-sample counts with transmission 1. Return zeros when there are no sample points.
    - Make `bedSunHours` return `bedSunDetail(...).hours`.
    - _Requirements: 3.4, 2.3_

  - [x] 4.2 Add the optional fields to `BedCheck` and fill them in `src/checkDesign.ts`
    - Add `openSkySummerHours?`, `openSkyWinterHours?`, `enclosureType?: EnclosureType`, `transmission?: number`.
    - Use `bedSunDetail` for both dates. When `bed.enclosureId` resolves to an enclosure structure in the design, set all four fields from the enclosure's type and `TRANSMISSION`. Otherwise set none.
    - Leave warnings and `winterShadows` logic unchanged.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.6_

  - [x] 4.3 Update `BedCheckSchema` in `src/outputSchemas.ts`
    - Add the four optional fields (`z.number().optional()`, `EnclosureTypeSchema.optional()` imported from `./schema.js`, `z.number().min(0).max(1).optional()`). The `exact<>` guards must still compile, so run `npm run typecheck`.
    - _Requirements: 3.7_

  - [x]* 4.4 Write property tests for the check result fields
    - In `src/checkDesign.enclosure.property.test.ts`, using the hand-built design generator with `enclosureId` set, unset or dangling.
    - **Property 3: Open-sky fields appear only for enclosed beds**
    - **Property 4: Reported hours equal open-sky hours times transmission**
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 2.3**

  - [x]* 4.5 Write unit test for the output schema
    - Accept an enclosed bed and an open bed. Reject `transmission` 1.5 and an unknown `enclosureType`.
    - _Requirements: 3.7_

- [x] 5. Backend passthrough
  - [x]* 5.1 Write example test for the pass-through
    - In `backend/test/designs.check.enclosure.test.ts`, following `designs.check.route.test.ts`: a mocked `check_design` payload with the four fields comes back from `/api/designs/:id/check` unchanged, and a payload without them also comes back unchanged. No backend code change is expected.
    - _Requirements: 4.1, 4.2_

- [x] 6. Frontend formatter and Beds list
  - [x] 6.1 Update `frontend/src/api/types.ts`
    - Add `EnclosureType` and the four optional fields on `BedCheck`. Extend the header comment line for `src/checkDesign.ts` to mention the open-sky fields.
    - _Requirements: 3.8_

  - [x] 6.2 Create `frontend/src/plants/bedSunText.ts`
    - Export `enclosureWord(type)` (netting / shade cloth / glass) and `bedSunText(bed)`. Return the plain `Summer X h, Winter Y h` text unless all four fields are present and valid (finite hours, finite `transmission` in [0, 1], known `enclosureType`). Percentage is `Math.round(transmission * 100)`. No React import, no transmission table.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.7, 5.8_

  - [x]* 6.3 Write tests for the formatter
    - In `frontend/src/plants/bedSunText.test.ts`: the word map, the user's example (14.0 / 12.6 / 7.3 / 6.5, 90%, netting), and the two properties.
    - **Property 5: The shown percentage is the rounded transmission**
    - **Property 6: Missing or invalid fields fall back to plain text**
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.7**

  - [x] 6.4 Use the formatter in `frontend/src/plants/WarningsPanel.tsx`
    - Replace the inline summer/winter template in the bed row with `{bedSunText(bed)}`. Add no colours or classes. Beds without the fields render exactly as before.
    - _Requirements: 5.5, 5.6, 5.9_

  - [x]* 6.5 Write render tests for the Beds list
    - In `frontend/src/plants/WarningsPanel.test.tsx` (add cases, keep existing ones): an enclosed bed shows the open-sky text with reason and percentage, an open bed shows the plain text, and an enclosed bed with the fields missing shows the plain text.
    - _Requirements: 5.5, 5.6, 6.4_

- [x] 7. Final checkpoint - Ensure all tests pass
  - Run `npm run build` at the repo root so `dist` is current, then `npm test` and `npm run typecheck` at the root, in `backend/` and in `frontend/` (and `npm run build` in `frontend/`). Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP, but they carry the tests that guard this feature.
- Out of scope: changing transmission values, the 3D view itself, and the panel-controls follow-up.
- Each property test implements exactly one design property.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "2.2"] },
    { "id": 2, "tasks": ["2.3", "2.4"] },
    { "id": 3, "tasks": ["3"] },
    { "id": 4, "tasks": ["4.1"] },
    { "id": 5, "tasks": ["4.2", "6.1"] },
    { "id": 6, "tasks": ["4.3", "4.4", "5.1", "6.2"] },
    { "id": 7, "tasks": ["4.5", "6.3", "6.4"] },
    { "id": 8, "tasks": ["6.5"] },
    { "id": 9, "tasks": ["7"] }
  ]
}
```
