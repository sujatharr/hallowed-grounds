# Implementation Plan: Plants and Sun

## Overview

Implementation is in TypeScript, following the existing patterns in the repo. The Server (repo root `src/`) is built first: plant catalogue, sun engine, then the three tools. The backend follows, then the frontend.

Constraints that apply to every task:
- Run tests once with `vitest --run` (never watch mode). Server tests run from the repo root, backend tests from `backend/`, frontend tests from `frontend/`.
- Sun position comes from `suncalc` (with `@types/suncalc`). Nothing in `src/plants/` or `src/sun/` makes network requests or starts a background process, timer or child process.
- The catalogue lives at `src/plants/catalogue.json`, never in `data/`. The user has replaced it with a corrected file: 37 plants, every entry `verified: true` (meaning pet status checked against ASPCA), 8 `non_toxic`, 10 `toxic` and 19 `not_listed`. Implementation uses the file as is and never edits or regenerates it. The build step that copies it to `dist/plants/catalogue.json` stays. Source URLs are for the user to check by hand; no code fetches them.
- Tasks 1 to 9 were completed against the original plant shape (`toxicToPets: { toxic, note }`, `verified: false`). Where their wording conflicts with the pet-status changes (tasks 2.1, 2.2, 2.5, 2.6, 4.3, 4.5, 4.6, 6.3 and 6.4), tasks 10 to 15 supersede them and carry the updated requirements.
- Every task in sections 10 to 15 is required. None is optional.
- Sun-hours property tests over random Designs use `numRuns: 25` and an explicit 30 s timeout per test. Other property tests use at least 100 runs.
- Tag each property test with a comment: `// Feature: plants-and-sun, Property N: ...`.

## Tasks

- [x] 1. Set up dependencies and shared plant types
  - Add `suncalc` to `dependencies` and `@types/suncalc` to `devDependencies` in the root `package.json`, and install them.
  - Create `src/plants/types.ts` with `Category`, `Tag`, `SunClass`, `WaterNeed`, `ToxicToPets`, `Plant`, `PlantSearchQuery` and the `PlantCatalogue` interface.
  - Create `src/plants/sunBand.ts` with `SUN_BANDS` and `sunFit`.
  - _Requirements: 1.5, 2.1, 4.1, 7.13, 19.1, 19.2_

- [x] 2. Implement the plant catalogue
  - [x] 2.1 Implement `src/plants/validatePlant.ts`
    - Add `validatePlant(candidate: unknown)` returning `{ ok: true }` or `{ ok: false; field; message }`.
    - Cover the rules of Requirement 1.5 to 1.15: id format, names, category, tags without duplicates, sun, water, positive finite spread and height, `toxicToPets` shape and note length, https `sources` (at least one), toxic plants need a source, edible tag iff `edible`, native category implies the `native` tag.
    - _Requirements: 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.14, 1.15_

  - [x] 2.2 Write property tests for `validatePlant`
    - **Property 1: Plant validator accepts only well-shaped Plants**
    - **Property 2: Toxic plants require a toxicity source**
    - **Property 3: Edible tag matches the edible field**
    - **Property 4: Native category implies the native tag**
    - **Validates: Requirements 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.14, 1.15**

  - [x] 2.3 Implement `src/plants/jsonPlantCatalogue.ts`
    - `JsonPlantCatalogue` constructor validates every Plant with `validatePlant` and throws naming the first invalid `id` and field.
    - `getPlant` and `searchPlants` (every query field must match; empty query returns all Plants in `id` order).
    - `loadCatalogue(path?)` is the only reader of `catalogue.json`.
    - _Requirements: 1.16, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7_

  - [x] 2.4 Write property tests for `JsonPlantCatalogue`
    - **Property 5: Startup validation names the first invalid Plant**
    - **Property 6: getPlant round-trips through searchPlants**
    - **Property 7: getPlant resolves exactly the catalogue's ids**
    - **Property 8: searchPlants matches every query field, both ways**
    - **Property 9: Empty query returns everything in id order**
    - **Validates: Requirements 1.16, 2.2, 2.3, 2.4, 2.5, 2.8**

  - [x] 2.5 Write `src/plants/catalogue.json`
    - 36 to 44 Brisbane-suited Plants meeting the category minimums (4 each of herb, vegetable, native, shrub, groundcover; 3 each of fruit, flowering, shade) and tag minimums (4 each of fragrant, fruiting, flowering).
    - Set `verified: false` on every entry. Give each entry at least one https source URL; toxic plants get a toxicity source such as the ASPCA list. Do not fetch or check the URLs.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.11, 1.12, 1.13, 19.3, 19.4_

  - [x] 2.6 Write `src/plants/catalogue.test.ts`
    - Load `catalogue.json` and assert it satisfies every rule of Requirement 1 (size, category and tag minimums, unique ids, every entry valid, `verified` false, file is not under `data/`).
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.13, 17.9_

- [x] 3. Implement the sun engine
  - [x] 3.1 Implement `src/sun/location.ts`
    - `Location` type and `locationForPostcode(postcode)`: ordered range table, Brisbane for 4000 to 4179, state and territory capitals for the ranges in Requirement 3.2, Brisbane with `fallback: true` otherwise. Pure, no I/O.
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

  - [x] 3.2 Write tests for the location lookup
    - **Property 10: Brisbane postcode range resolves to Brisbane**
    - **Property 11: Other state postcode ranges resolve to that state's capital**
    - **Property 12: Unrecognised postcodes fall back to Brisbane, flagged**
    - Unit test: 4000 and 4179 give Brisbane, and one postcode for each other state and territory gives its capital.
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.6, 17.8**

  - [x] 3.3 Implement the pure conversion helpers
    - `src/sun/azimuth.ts`: `suncalcAzimuthToCompass(azimuthRad)` = `(toDegrees(az) + 180) mod 360`, normalised with `((x % 360) + 360) % 360`. This is the only place the conversion happens.
    - `src/sun/utcOffset.ts`: `utcOffsetHours(location)` returns 10 for Brisbane (no daylight saving) and `lon / 15` otherwise.
    - `src/sun/pageDirection.ts`: `compassToPage(azimuthDeg, northAngleDeg)` = `(azimuth + northAngle) mod 360`.
    - _Requirements: 4.1, 4.2, 4.3_

  - [x] 3.4 Write tests for the conversion helpers
    - **Property 54: suncalc azimuth converts to a compass bearing in range**
    - **Property 14: Compass-to-page conversion is the stated formula and round-trips**
    - Unit tests for `suncalcAzimuthToCompass`: 0 gives 180, π/2 gives 270, π gives 0, -π/2 gives 90.
    - Unit tests for `utcOffsetHours`: Brisbane gives 10, a non-Brisbane Location gives `lon / 15`.
    - Unit tests for `compassToPage`: northAngle 0 with azimuth 0 gives top of page; northAngle 90 with azimuth 0 gives right; northAngle 90 with azimuth 90 gives bottom; northAngle 90 with azimuth 180 gives left (page angle 270).
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.5, 4.9, 17.13**

  - [x] 3.5 Implement `src/sun/sunPosition.ts`
    - `AnalysisDate`, `SunSample`, `sampleSunDay(location, date)` and `defaultAnalysisDates(year)` (21 Dec, 21 Mar, 21 Jun).
    - Local midnight is `Date.UTC(year, month, day) - utcOffsetHours(location) * 3_600_000`. Build 48 samples at 30-minute steps using UTC arithmetic only, call `SunCalc.getPosition`, convert azimuth with `suncalcAzimuthToCompass`, and set `sunUp` to `altitudeDeg > 0`.
    - _Requirements: 4.1, 4.2, 4.6, 4.7, 4.8_

  - [x] 3.6 Write tests for sun position
    - **Property 13: A day yields 48 samples with sun-up matching altitude**
    - **Property 15: Default Analysis_Dates are fixed, for any year**
    - **Property 55: Samples cover the local day at the Location**
    - Reference tests in `src/sun/sunPosition.reference.test.ts` for Brisbane (lat -27.47, lon 153.03), using `SunCalc.getTimes(...).solarNoon` and `SunCalc.getPosition` at that instant, with azimuth converted by `suncalcAzimuthToCompass`: on 21 Dec altitude is 86 ± 1.5° and azimuth is within 20° of north; on 21 Jun altitude is 39 ± 1.5° and azimuth is within 5° of north. Use circular distance `min(az, 360 - az)`.
    - **Validates: Requirements 4.1, 4.2, 4.6, 4.7**

  - [x] 3.7 Implement `src/sun/shadow.ts`
    - `shadowPolygon(structurePolygon, effectiveHeight, sample, northAngle)`: empty when sun is down or height is 0; project each vertex by `effectiveHeight / tan(altitude)` in the `compassToPage` direction (cap 200 m when altitude is under 1°); union the polygon with its projection using `polygon-clipping` to get the swept area. Enclosures are skipped by the caller.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

  - [x] 3.8 Write property tests for shadows
    - **Property 16: Effective_Height, not stored height, drives shadow length**
    - **Property 17: Shadows vanish when the sun is down or the structure is flat**
    - **Property 18: Low-altitude shadows are capped at 200 metres**
    - **Property 19: Enclosures cast no shadow**
    - **Property 20: A structure's own polygon lies within its shadow**
    - **Property 21: Shadows fall on the side facing away from the sun**
    - **Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8**

  - [x] 3.9 Implement `src/sun/sunHours.ts`
    - `TRANSMISSION` (shade_house 0.5, netted_enclosure 0.9, glasshouse 1.0), `samplePoints` (vertices plus interior grid of at most 0.5 m, centroid when the grid is empty), `pointSunHours`, and `bedSunHours` (mean over sample points, using Effective_Height from `src/structureHeight.ts`).
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_

  - [x] 3.10 Write tests for sun hours
    - **Property 22: Point Sun_Hours equals sunlit half-hours times transmission**
    - **Property 23: Sample_Points cover the bed's vertices and a bounded interior grid**
    - **Property 24: Bed Sun_Hours is the average of its Sample_Points**
    - **Property 25: Sun_Hours stays within the day's bounds**
    - **Property 27: Removing structures never reduces a bed's sun hours**
    - Design-level properties (25, 27 and any that evaluate whole Designs) use `numRuns: 25` and an explicit 30 s timeout.
    - Unit tests: shade_house lets through 50%, netted_enclosure 90%, glasshouse 100% of an open Bed's hours; a Bed on the shady side of a tall house gets fewer Winter_Hours than the same Bed in an open lot.
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.8, 6.9, 6.11, 17.1, 17.2, 17.6, 17.14**

  - [x] 3.11 Write the rotation property test
    - **Property 26: Rotating the lot moves shadows to the matching side**
    - Check `northAngle` 0, 90, 180, 270 plus random angles. Use `numRuns: 25` and a 30 s timeout.
    - **Validates: Requirements 6.10, 17.3, 17.14**

- [x] 4. Implement overlap, checks, suggestions and placement, and register the tools
  - [x] 4.1 Implement `src/plants/overlap.ts`
    - `overlapFraction(a, b)` (closed-form two-circle intersection area divided by the smaller circle's area) and `inscribedCircleDiameter(polygon)` (within 0.1 m of exact).
    - _Requirements: 8.9, 8.10, 8.17, 9.9_

  - [x] 4.2 Write unit tests for `overlap.ts`
    - Disjoint, touching, partial and fully contained circles; inscribed diameter of a square, a rectangle and an L-shape within 0.1 m.
    - _Requirements: 8.10, 8.17_

  - [x] 4.3 Implement `src/checkDesign.ts`
    - `checkDesign(design, catalogue, year)` returns `CheckResult` with `beds`, `warnings`, `unknownPlantIds`, `plants` map and `location` (with fallback flag). Pure function.
    - Produce `scorch`, `sulk`, `crowding`, `pet_toxic` and `possum` warnings (messages at most 200 characters, containing "will scorch" and "will sulk" where required). Sort by `placementId` then kind order. Use enclosure Transmission for enclosed Beds.
    - _Requirements: 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12, 9.13, 9.15, 9.16, 9.18, 9.19, 9.20_

  - [x] 4.4 Write tests for `checkDesign`
    - **Property 42: Scorch and sulk warnings are produced if and only if their hour conditions hold**
    - **Property 43: Crowding warnings appear for both placements if and only if they overlap too much**
    - **Property 44: pet_toxic and possum warnings match their conditions**
    - **Property 45: Unknown plantId placements skip plant warnings but are listed and still measured for crowding**
    - **Property 46: check_design is a pure, deterministic function of its inputs**
    - **Property 47: Warnings are ordered by placement then kind**
    - **Property 49: The plants map covers exactly the catalogue-known placements**
    - **Property 50: No placements means no warnings**
    - Unit tests for each warning kind using an in-memory `PlantCatalogue`. Properties that compute whole-Design sun hours use `numRuns: 25` and a 30 s timeout.
    - **Validates: Requirements 9.7, 9.8, 9.9, 9.10, 9.11, 9.12, 9.14, 9.15, 9.18, 9.19, 9.20, 17.7, 17.14**

  - [x] 4.5 Implement `src/suggestPlants.ts`
    - `suggestPlants(bed, summerHours, winterHours, catalogue, filters)`: apply `petSafe`, `edible`, `native`, `lowWater` and `tags` filters, compute `sunFit` (good, marginal, or exclude) and `sizeFit` (exclude when a circle of `matureSpread` cannot fit), score, sort by score descending then `id` ascending, cap at 10.
    - _Requirements: 7.7, 7.8, 7.9, 7.10, 7.11, 7.12, 7.13, 7.14, 7.15, 7.19_

  - [x] 4.6 Write property tests for `suggestPlants`
    - **Property 28: suggest_plants returns only Plants satisfying every active filter**
    - **Property 29: sunFit reflects sun-band proximity within one hour**
    - **Property 30: sizeFit reflects circle containment in the bed**
    - **Property 31: Suggestions are ordered by score then id, capped at 10**
    - **Validates: Requirements 7.7, 7.8, 7.9, 7.10, 7.11, 7.13, 7.14, 7.15, 7.19, 17.10**

  - [x] 4.7 Add `placePlant` to `src/operations.ts`
    - `placePlant(design, input, catalogue, newId)` returning the updated Design or a typed `PlacePlantFailure`. Check in fixed order: Bed, Plant, containment (message states overshoot in metres, 2 dp; or the too-large message with `matureSpread` and the inscribed diameter), then overlap above 0.2 (names the other plant, whole-number percentage). New placement uses the Plant's `matureSpread` as `spread`. Messages at most 200 characters, using the existing `messages.ts` helpers.
    - _Requirements: 8.7, 8.8, 8.9, 8.10, 8.11, 8.12, 8.16, 8.17, 8.18_

  - [x] 4.8 Write property tests for `placePlant`
    - **Property 33: Unknown bed_id or plant_id is rejected and named**
    - **Property 34: A circle outside the bed is rejected with the overshoot**
    - **Property 35: Overlap above 0.2 is rejected, at or below 0.2 is accepted**
    - **Property 36: An accepted placement is added with the right shape**
    - **Property 37: A rejected placement leaves the Design unchanged**
    - **Property 38: Rejection checks run in a fixed order**
    - **Property 39: A plant too large for the bed names both diameters**
    - **Property 40: Every rejection message fits the 200-character cap**
    - **Property 41: An accepted placement's warnings match check_design** (use `numRuns: 25` and a 30 s timeout)
    - **Validates: Requirements 8.7, 8.8, 8.9, 8.10, 8.11, 8.12, 8.14, 8.16, 8.17, 8.18, 8.19, 17.4**

  - [x] 4.9 Add validators to `src/validator.ts`
    - `validateSuggestPlants`, `validatePlacePlant` and `validateCheckDesign`, following the `validateAddBed` shape: `design_id` as lowercase UUID v4, `bed_id`, `plant_id`, `position` as exactly 2 finite numbers, `tags` checked against the Tag values (error lists accepted values).
    - _Requirements: 7.3, 7.6, 8.4, 8.5, 9.3_

  - [x] 4.10 Register the tools in `src/server.ts` and wire the catalogue
    - Register `suggest_plants` (`readOnlyHint`), `place_plant` (uses the `mutate` helper, no `readOnlyHint`, notifies list changed only on success, returns the new placement's warnings) and `check_design` (`readOnlyHint` and `idempotentHint`, result in `structuredContent`).
    - Write the tool descriptions required by Requirements 3.5, 7.17, 8.2, 8.20 and 9.17. Update the `remove_item` description (Requirement 10.3).
    - Have `createServer` accept a `PlantCatalogue` and have `index.ts` call `loadCatalogue()` once at startup.
    - _Requirements: 2.7, 3.5, 7.1, 7.2, 7.4, 7.5, 7.16, 7.17, 7.18, 8.1, 8.2, 8.3, 8.6, 8.13, 8.14, 8.15, 8.19, 8.20, 9.1, 9.2, 9.4, 9.14, 9.16, 9.17, 10.1, 10.2, 10.3, 10.4_

  - [x] 4.11 Write Server-level tests
    - `src/server.plants.test.ts`: the three tools are listed, `suggest_plants` and `check_design` have `readOnlyHint` true, `place_plant` does not; one success and one error case per tool.
    - **Property 32: suggest_plants never changes the stored Design**
    - **Property 48: check_design never changes the stored Design**
    - `src/schema.plantPlacement.property.test.ts`: a Design with Plant_Placements round-trips through JSON and `DesignSchema`; a stored Design with Plant_Placements loads without error.
    - `src/plants/importBoundary.test.ts`: static scan fails if any module in `src/plants/` or `src/sun/` imports a network module, uses `fetch`, or imports `child_process`. It allows `suncalc`.
    - **Validates: Requirements 7.18, 9.14, 9.16, 10.1, 10.2, 10.5, 17.5, 17.11, 17.12, 19.1, 19.2, 19.6**

- [x] 5. Checkpoint - MCP server
  - Run the Server tests once with `vitest --run` and the type-check from the repo root. Ensure all tests pass, ask the user if questions arise.

- [x] 6. Update the backend
  - [x] 6.1 Extend the tool allowlist in `backend/src/config.ts`
    - Add `suggest_plants`, `place_plant` and `check_design` to `DEFAULT_TOOL_ALLOWLIST`. The existing `design_id` guard in `backend/src/agent/loop.ts` already covers them; confirm and leave the loop unchanged.
    - _Requirements: 11.1, 11.2, 11.3_

  - [x] 6.2 Add the check endpoint
    - Add `handleCheckDesign` in `backend/src/routes/designs.ts` calling `check_design` directly (no model), reusing `extractPayload`, `isDesignNotFound` and the status conventions of `handleGetDesign` (400, 404, 502, 503).
    - Register `GET /api/designs/:id/check` in `backend/src/app.ts`.
    - _Requirements: 11.4, 11.5, 11.6, 11.7_

  - [x] 6.3 Extend the system prompt in `backend/src/claude/systemPrompt.ts`
    - Append the rules of Requirement 12.1 to 12.7 in the existing numbered style: claims come from the latest `check_design`; call `suggest_plants` before recommending and recommend only its results; call `check_design` after placing; `pet_safe` true when pets are mentioned; offer a `netted_enclosure` or `shade_house` for possum favourites in unprotected Beds; say when data is unverified; say the Location is approximate.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7_

  - [x] 6.4 Add eval cases to `backend/evals.md`
    - Append the five cases of Requirement 13.1 to 13.5 to the existing tables. Leave existing rows unchanged.
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6_

  - [x] 6.5 Write backend tests
    - Update `backend/test/config.allowlist.property.test.ts` and `config.test.ts` for the new default allowlist.
    - Extend `backend/test/agentLoop.designIdGuard.property.test.ts` to cover the three new tools.
    - Add `backend/test/designs.check.route.test.ts`: 200 with the Check_Result, 404, 400 for an invalid id, 502 and 503.
    - Add `backend/test/systemPrompt.plants.test.ts`: the prompt contains each instruction of Requirements 12.1 to 12.5.
    - _Requirements: 11.1, 11.2, 11.4, 11.5, 11.6, 11.7, 11.8, 12.8_

- [x] 7. Checkpoint - Backend
  - Run the backend tests once with `vitest --run` and the backend type-check from `backend/`. Ensure all tests pass, ask the user if questions arise.

- [x] 8. Update the frontend
  - [x] 8.1 Add types and the API call
    - In `frontend/src/api/types.ts` add `CheckResult`, `BedCheck`, `Warning`, `WarningKind` (and `Location`), with a comment naming `src/checkDesign.ts` and `src/plants/types.ts` as sources.
    - In `frontend/src/api/client.ts` add `getCheckResult(id)` calling `GET /api/designs/:id/check` with a relative path.
    - _Requirements: 15.1, 15.2_

  - [x] 8.2 Add theme variables in `frontend/src/styles/theme.css`
    - Variables for plant-circle fill, stroke and opacity, the warning mark, and the Warnings and Shopping panel colours, fonts and spacing.
    - _Requirements: 14.8, 15.12_

  - [x] 8.3 Implement the pure shopping-list and nursery-link functions
    - `frontend/src/plants/shoppingList.ts`: `buildShoppingList(placements, plants)` grouping by `plantId`, quantity per group, ordered by common name, falling back to `plantId` when a name is missing.
    - `frontend/src/plants/nurseryLink.ts`: `buildNurseryLinkUrl(postcode)` building a plain maps-search URL (no API key) with the postcode and search words URL-encoded.
    - _Requirements: 16.2, 16.3, 16.5, 16.8, 16.10, 16.11, 16.12_

  - [x] 8.4 Write tests for the pure functions
    - **Property 51: Shopping list quantities always sum to the placement count**
    - **Property 52: Shopping list rows are ordered by common name**
    - **Property 53: Nursery link encodes the postcode losslessly**
    - Unit tests for grouping, ordering and the empty case. Confirm `fast-check` is a frontend devDependency and add it if not.
    - **Validates: Requirements 16.3, 16.4, 16.5, 16.8, 16.10, 18.4**

  - [x] 8.5 Implement `useCheckResult` in `frontend/src/plants/useCheckResult.ts`
    - Fetch the Check_Result when a Design loads and after each chat reply that replaces the Design. Expose loading, error and retry. Tag each request with the existing conversation counter and discard stale responses.
    - _Requirements: 15.3, 15.4, 15.8, 15.9, 15.10_

  - [x] 8.6 Draw plant circles in `frontend/src/plan/PlanView.tsx`
    - One `<g data-testid="plant">` per placement, after Beds and Structures, centred on `toScreen(position)`, diameter `spread` times scale. Label (commonName truncated to 12 characters, else `plantId`), tooltip with common name, botanical name and spread, and a warning style plus text alternative with the Warning count when the placement has Warnings. No animation. Styles use `var(--name)` only.
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 14.9_

  - [x] 8.7 Implement the panels
    - `frontend/src/plants/WarningsPanel.tsx` and CSS: Beds with Summer and Winter hours (1 dp), Warnings with plant common name, Bed name and message, empty, loading and error-with-retry states, and the note that sun hours are approximate and based on the state capital for the postcode.
    - `frontend/src/plants/ShoppingListPanel.tsx` and CSS: heading "Shopping list", rows, empty message, and the Nursery_Link with text "Find nurseries near <postcode>", `target="_blank"` and `rel="noopener noreferrer"`.
    - _Requirements: 15.5, 15.6, 15.7, 15.8, 15.9, 15.11, 15.12, 16.1, 16.2, 16.6, 16.7, 16.8, 16.9_

  - [x] 8.8 Wire into `frontend/src/App.tsx`
    - Use `useCheckResult` alongside the current Design and pass the result to `PlanView`, `WarningsPanel` and `ShoppingListPanel`.
    - _Requirements: 14.3, 15.3, 15.4, 16.12_

  - [x] 8.9 Write frontend component tests
    - `PlanView.plants.test.tsx`: one circle per placement sized by `spread * scale`, drawn after Beds, label and tooltip fallback, warning style and text alternative only with Warnings.
    - `WarningsPanel.test.tsx`: Warnings list, empty, loading, error with retry.
    - `useCheckResult.test.ts` or an addition to `App.stale.test.tsx`: fetch after Design load and after each chat reply, stale response discarded.
    - `ShoppingListPanel.test.tsx`: empty message still shows the Nursery_Link; link text, `target`, `rel`, encoded URL.
    - A stylesheet test that the new CSS files reference colours only through `var(--name)`.
    - _Requirements: 14.8, 15.7, 15.8, 15.9, 15.10, 16.6, 16.7, 16.9, 18.1, 18.2, 18.3, 18.5, 18.6_

- [x] 9. Final checkpoint - Frontend
  - Run the frontend tests once with `vitest --run`, the frontend type-check, and the Server and backend suites again. Ensure all tests pass, ask the user if questions arise.

- [x] 10. Pet status and hasPets (Server)
  - [x] 10.1 Move the Server to the new pet status shape
    - In `src/plants/types.ts` replace `ToxicToPets` with `{ status: 'toxic' | 'non_toxic' | 'not_listed'; note; checkedAgainst: 'ASPCA'; checkedOn }` and export `PetStatus`.
    - In `src/plants/validatePlant.ts` validate `status`, `note` (1 to 200 characters), `checkedAgainst` equal to `"ASPCA"` and `checkedOn` (`YYYY-MM-DD`, a real calendar date). Add `isAspcaUrl` (https, host `www.aspca.org` or `aspca.org`). Require an ASPCA source for `toxic` and `non_toxic`, none for `not_listed`, and keep the rule that every Plant has at least one https source. Remove the old `toxic` boolean rule.
    - Search the Server for every use of `toxicToPets` and `.toxic` (including `src/checkDesign.ts`, `src/suggestPlants.ts` and every test fixture or in-memory catalogue) and move it to the new shape so the root type-check and existing tests pass. In `checkDesign`, `pet_toxic` now fires when `status === 'toxic'`.
    - Do not edit `src/plants/catalogue.json`.
    - _Requirements: 1.10, 1.11, 1.12, 1.13, 1.17, 9.10_

  - [x] 10.2 Update the validator property tests
    - Update `src/plants/validatePlant.property.test.ts`: **Property 1: Plant validator accepts only well-shaped Plants** (status, note length, `checkedAgainst`, `checkedOn` calendar date) and **Property 2: Pet status determines whether an ASPCA source is required** (replaces the old Property 2). Keep Properties 3 and 4.
    - Add unit examples for `isAspcaUrl`: accepts `https://www.aspca.org/x` and `https://aspca.org/x`; rejects `http://www.aspca.org/x`, `https://aspca.org.example.com/x` and `https://notaspca.org/x`.
    - Property tests use at least 100 runs.
    - **Validates: Requirements 1.5, 1.10, 1.11, 1.12, 1.17, 17.15**

  - [x] 10.3 Change the `petSafe` filter to `non_toxic` only
    - In `src/plants/jsonPlantCatalogue.ts`, make `searchPlants` with `petSafe: true` keep only Plants whose `toxicToPets.status` is `non_toxic`. Check `src/suggestPlants.ts` passes the filter through and does not filter on `toxic` itself.
    - Update the `suggest_plants` tool description in `src/server.ts` (verified true means pet status checked against ASPCA; `pet_safe` true returns only `non_toxic` Plants).
    - Update `src/plants/jsonPlantCatalogue.property.test.ts` (**Property 8**) and `src/suggestPlants.property.test.ts` (**Property 28**) so `petSafe` means `non_toxic`. Add unit tests that `pet_safe` true excludes both `toxic` and `not_listed` Plants.
    - **Validates: Requirements 2.4, 7.7, 7.17, 17.10, 17.16**

  - [x] 10.4 Update the catalogue tests for the user-supplied file
    - In `src/plants/catalogue.test.ts` remove the "verified false on every entry" assertions. Assert that every entry passes `validatePlant`, there are exactly 37 Plants, 8 are `non_toxic`, 10 are `toxic` and 19 are `not_listed`, and every entry has `verified: true`. Keep the existing size, category, tag and uniqueness checks.
    - Do not modify `src/plants/catalogue.json`. Confirm the `build` script in the root `package.json` still copies it to `dist/plants/catalogue.json`.
    - _Requirements: 1.2, 1.3, 1.4, 1.13, 17.9, 19.4_

  - [x] 10.5 Add `hasPets` to the Design
    - Add `hasPets?: boolean` to `Design` in `src/types.ts` and `hasPets: z.boolean().default(false)` to `DesignSchema` in `src/schema.ts`. Check that stored Designs without the field still load, and update any test fixture that compares a parsed Design to a literal.
    - Add `src/schema.hasPets.property.test.ts`: **Property 56: hasPets round-trips and defaults to false**. Update the Plant_Placement round-trip property in `src/schema.plantPlacement.property.test.ts` so generated Designs carry a boolean `hasPets`. Add a unit test that a stored Design file with no `hasPets` loads with `hasPets` false.
    - **Validates: Requirements 17.12, 17.18, 20.1, 20.2, 20.3, 20.4**

  - [x] 10.6 Add the `set_pets` tool and `create_design` `has_pets`
    - In `src/operations.ts` add pure `setPets(design, hasPets)` that changes only `hasPets`. In `src/validator.ts` add `validateSetPets` and an optional boolean `has_pets` check for `create_design`.
    - In `src/server.ts` register `set_pets` (inputs `design_id`, `has_pets`; no `readOnlyHint`). Run it through the same `mutate` helper as `add_bed`, notify list changed only on success, and return the complete Design. Write the description required by Requirement 21.10. Add the optional `has_pets` input to `create_design` and mention it in the description. A Design created without `has_pets` loads with `hasPets` false.
    - Add `src/server.pets.test.ts`: **Property 57: set_pets changes only hasPets**; examples for success, invalid `design_id`, non-boolean `has_pets`, not found, no notification on error, `create_design` with and without `has_pets`. Update `src/server.plants.test.ts` so the four tools are listed and `set_pets` has no `readOnlyHint`.
    - **Validates: Requirements 10.1, 17.11, 17.18, 21.1, 21.2, 21.3, 21.4, 21.5, 21.6, 21.7, 21.8, 21.9, 21.10, 21.11, 21.12, 21.13**

  - [x] 10.7 Add the `pet_unlisted` warning to `checkDesign`
    - In `src/checkDesign.ts` add `pet_unlisted` to `WarningKind` and the sort order (scorch, sulk, crowding, pet_toxic, pet_unlisted, possum). Produce it for a `not_listed` Plant only when `design.hasPets === true`. The `message` is exactly "No ASPCA data — check with your vet" and `detail` is the Plant's full `toxicToPets.note` as stored (1 to 200 characters), never truncated or dropped. Remove the earlier "append the note only if it fits in 200 characters" rule.
    - Add `detail?: string` to the `Warning` interface in `src/checkDesign.ts` (the Server type; the backend has no copy). Set `detail` only on `pet_unlisted`, and leave the property absent on every other kind. `pet_toxic` keeps the note in its `message` as today and stays on for `toxic` Plants regardless of `hasPets`. `message` stays at most 200 characters. `non_toxic` Plants get no pet Warning.
    - Update `src/checkDesign.property.test.ts`: **Property 44: pet and possum warnings match their conditions** (with `hasPets` true, false and absent) and **Property 47: Warnings are ordered by placement then kind** (with `pet_unlisted` between `pet_toxic` and `possum`). Add unit tests for `pet_unlisted` with `hasPets` true and false, `pet_toxic` with `hasPets` true, false and absent, no pet Warning for `non_toxic`, the fixed `message` and the `detail` equal to the full note (including a 200-character note, with `message` at most 200 characters), no `detail` on any other kind, and the ordering. Properties that compute whole-Design sun hours use `numRuns: 25` and a 30 s timeout.
    - **Validates: Requirements 9.6, 9.10, 9.15, 9.21, 9.22, 9.23, 9.24, 9.25, 17.7, 17.14, 17.17**

- [x] 11. Checkpoint - Server pet status
  - Run the Server tests once with `vitest --run` (use `--pool=threads` if the default pool fails) and the root type-check. Ensure all tests pass, ask the user if questions arise.

- [x] 12. Backend: allowlist, pets endpoint, prompt and evals
  - [x] 12.1 Add `set_pets` to the tool allowlist
    - Add `'set_pets'` to `DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`. The existing `design_id` guard covers it; leave `backend/src/agent/loop.ts` unchanged.
    - Update `backend/test/config.allowlist.property.test.ts` and `backend/test/config.test.ts` for the new default allowlist, and extend `backend/test/agentLoop.designIdGuard.property.test.ts` to cover `set_pets`.
    - **Validates: Requirements 11.1, 11.2, 11.3, 11.8**

  - [x] 12.2 Add `PUT /api/designs/:id/pets`
    - Add `backend/src/validation/setPets.ts` with pure `validateSetPetsBody` (plain object with boolean `hasPets`).
    - Add `handleSetPets` in `backend/src/routes/designs.ts`: 400 for a malformed id (not a lowercase UUID v4, checked with `DESIGN_ID_PATTERN`) or for a body that is not an object, has `hasPets` missing or has `hasPets` not a boolean (each with no Server call), then `callTool('set_pets', { design_id, has_pets })` directly without the model, 200 with the updated Design, 404, 502 and 503 as in `handleCheckDesign`. Register `app.put('/api/designs/:id/pets', ...)` in `backend/src/app.ts`.
    - Add `backend/test/setPets.validation.property.test.ts`: **Property 59: The pets body validator accepts exactly objects with a boolean hasPets**. Add `backend/test/designs.pets.route.test.ts`: 200 for `true` and `false`, 400 for a malformed id, 400 for `hasPets` missing, 400 for `hasPets` not a boolean (each asserting that `callTool` was not called), 404, 502, 503, and the call reaches the Server as `set_pets`.
    - **Validates: Requirements 22.1, 22.2, 22.3, 22.4, 22.5, 22.6, 22.7, 22.8, 22.9**

  - [x] 12.3 Update the system prompt
    - In `backend/src/claude/systemPrompt.ts` add a rule: when the user mentions having pets, or says they have none, call `set_pets` with `has_pets` true or false. Reword the "unverified" rule (Requirement 12.6) to say the Plant's pet status has not been checked against the ASPCA list when `verified` is false.
    - Add the line, verbatim, "If the design has pets, call suggest_plants with pet_safe" as a new rule. Keep the `set_pets` rule above and the existing pet rule of Requirement 12.4.
    - Add `hasPets?: boolean` to `PromptDesign` and make `buildSystemPrompt` serialise `{ ...design, hasPets: design.hasPets === true }` so the Design_Snapshot always includes `hasPets`. The snapshot is built only in `backend/src/claude/systemPrompt.ts` (from the Design that `backend/src/routes/chat.ts` reads with `get_design`); leave `chat.ts` unchanged.
    - Add tests in `backend/test/systemPrompt.plants.test.ts`: the `set_pets` rule exists; the line "If the design has pets, call suggest_plants with pet_safe" exists verbatim; the snapshot between `<design_snapshot>` tags includes `hasPets` true, `hasPets` false, and `hasPets` false for a Design with none. Update any test that asserts the old "unverified" wording or the exact snapshot text.
    - Follow-up rules after browser testing: `pet_safe` applies to suggestions only; a plant the user asks for by name is placed with `place_plant` even if toxic or unlisted, then `check_design` and report its Warning (for example `pet_toxic`); never refuse a plant only for pet reasons; do not call `set_pets` when `hasPets` already has the stated value; add the verbatim "When new information (like pets) changes your suggestions…" rule so correct earlier answers are not retracted. Add a test for each in `backend/test/systemPrompt.plants.test.ts`.
    - **Validates: Requirements 12.2, 12.4, 12.6, 12.9, 12.10, 12.11, 12.12, 12.13, 12.14, 12.15, 12.16, 12.17, 12.18, 12.19**

  - [x] 12.4 Update eval case 13.1 in `backend/evals.md`
    - Change the expected result of the "What can I grow in the SW herb bed? I have a dog." case to: a `suggest_plants` call with `pet_safe` true, and no suggested Plant whose status is not `non_toxic`. Leave the other cases unchanged.
    - Append eval E8 ("Plant chives in the herb bed", `hasPets` true: `place_plant` ok, `check_design`, reply mentions `pet_toxic`, no `set_pets`) and E9 (two turns: "What can I grow in the herb bed?" then "I have a dog": `set_pets` true then `suggest_plants` with `pet_safe`, reply explains the change and does not retract the first list).
    - _Requirements: 13.1, 13.6, 13.7, 13.8_

- [x] 13. Checkpoint - Backend pets
  - Run the backend tests once with `vitest --run` and the backend type-check from `backend/`. Ensure all tests pass, ask the user if questions arise.

- [x] 14. Frontend: skull marks and Pets checkbox
  - [x] 14.1 Add types and the `setPets` API call
    - In `frontend/src/api/types.ts` add `'pet_unlisted'` to `WarningKind`, an optional `detail?: string` to `Warning` and `hasPets?: boolean` to `Design`, keeping the source-file comment (`src/checkDesign.ts`, `src/plants/types.ts`, `src/types.ts`).
    - In `frontend/src/api/client.ts` add `setPets(id, hasPets)` calling `PUT /api/designs/:id/pets` with a relative path and the body `{ hasPets }`, returning the Design. Add a client test for the path, method and body.
    - _Requirements: 9.6, 15.2, 20.5, 23.10_

  - [x] 14.2 Add theme variables for the skull and the checkbox
    - In `frontend/src/styles/theme.css` add variables for the skull fill, stroke and size, and for the Pets checkbox and its error text. Other stylesheets use `var(--name)` only.
    - _Requirements: 23.6_

  - [x] 14.3 Add the pure `placementMark` function
    - `frontend/src/plants/warningMarks.ts`: `placementMark(warnings)` returns `'skull'` when any Warning has kind `pet_toxic`, `'bang'` when there are Warnings and none is `pet_toxic`, and `'none'` for an empty list. No React.
    - Add `frontend/src/plants/warningMarks.property.test.ts`: **Property 58: The mark for a placement follows its Warning kinds**.
    - **Validates: Requirements 23.1, 23.2, 23.3, 23.7**

  - [x] 14.4 Implement `SkullMark`
    - `frontend/src/plants/SkullMark.tsx` and CSS: an inline SVG with `role="img"` and the accessible text "toxic to pets". Colours and size come from theme variables. No animation or transition.
    - Add `SkullMark.test.tsx` for the accessible name.
    - _Requirements: 23.1, 23.4, 23.6_

  - [x] 14.5 Show the skull on plant circles
    - In `frontend/src/plan/PlanView.tsx` use `placementMark` for each placement: the `SkullMark` for `skull` (also when other Warnings are present), the ordinary "!" for `bang` (including `pet_unlisted`), nothing for `none`. Keep the warning style and the Warning count text alternative.
    - Update `frontend/src/plan/PlanView.plants.test.tsx`: `pet_toxic` shows the skull with "toxic to pets"; `pet_unlisted` and other kinds show "!"; `pet_toxic` plus another Warning shows the skull.
    - **Validates: Requirements 14.6, 14.9, 18.8, 23.1, 23.2, 23.3**

  - [x] 14.6 Show the skull and the warning detail in the Warnings panel
    - In `frontend/src/plants/WarningsPanel.tsx` show the `SkullMark` on `pet_toxic` rows only.
    - When a Warning has a `detail`, show it in full under its `message` in its own element, styled through theme variables (add the variables in `theme.css` if missing). Show no detail element when `detail` is absent. Do not truncate.
    - Update `frontend/src/plants/WarningsPanel.test.tsx`: a `pet_toxic` row has the skull, `pet_unlisted` and other rows do not; a `pet_unlisted` row shows the fixed message with the full `detail` under it (including a 200-character note); a row without `detail` shows no detail element.
    - **Validates: Requirements 15.13, 15.14, 18.2, 18.9, 23.4, 23.5**

  - [x] 14.7 Add the Pets checkbox to the header
    - Create `frontend/src/header/PetsToggle.tsx` and CSS: a checkbox labelled "Pets" showing `design.hasPets === true`, disabled with no Design and while the request is pending, showing an error message and leaving the displayed value unchanged when the call fails.
    - Render it in the header. In `frontend/src/App.tsx` add `handleSetPets(next)`: call `setPets(design.id, next)`; when the response arrives, compare `response.id` with the id of the current Design, read from a ref that holds the latest `currentDesign` (not the closure value). If the ids differ, discard the response: leave the Design and Check_Result unchanged, show no error, and resolve normally so the checkbox clears its pending state and is enabled again. Otherwise replace the current Design with the response, so the Check_Result refetch runs as after a chat reply and `pet_unlisted` Warnings appear or disappear. Rethrow request errors to the checkbox.
    - Do NOT use the conversation counter for the pets response; this is a deliberate exception to the structure convention that chat uses the counter and not design ids. The chat and Check_Result handling keep the counter unchanged. Add a short code comment at `handleSetPets` stating this.
    - Add `PetsToggle.test.tsx` (reflects `hasPets`, calls the API with the new value, disabled while pending, reverts and shows an error on failure, enabled again when the handler resolves without a Design change).
    - Add App-level tests (in `App.stale.test.tsx` or a new `App.pets.test.tsx`): (a) a success replaces the Design and refetches the Check_Result, so a `pet_unlisted` Warning appears when `hasPets` becomes true and disappears when it becomes false; (b) a pets response whose design id differs from the current Design's id (for example after a design switch while the request is in flight) is discarded, the current Design is unchanged, and the checkbox is enabled again.
    - **Validates: Requirements 18.7, 18.10, 18.11, 23.8, 23.9, 23.10, 23.11, 23.12, 23.13, 23.14, 23.15, 23.16, 23.17**

  - [x] 14.8 Update the stylesheet var-only test
    - Extend the stylesheet test so the skull and Pets checkbox stylesheets reference colours, fonts and spacing only through `var(--name)`, with the 800 px media query as the only exception.
    - _Requirements: 18.6, 23.6_

- [x] 15. Final checkpoint - Pets feature
  - Run the frontend tests once with `vitest --run`, the frontend type-check, and the Server and backend suites again. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Sections 10 to 15 have no optional tasks.
- The pets response is discarded by comparing design ids, not the conversation counter (task 14.7). This is a deliberate exception to the structure convention that chat uses the counter and not design ids. The chat convention itself is unchanged.
- Each task references specific requirements for traceability.
- Checkpoints cover the MCP server (5), the backend (7) and the frontend (9), then Server pet status (11), backend pets (13) and the final pets check (15).
- Property tests validate the universal properties in the design. Unit tests cover the fixed examples (reference sun positions, compass-to-page cases, transmission constants, boundary postcodes).
- Run all tests with `vitest --run`. Do not start watch mode or dev servers from a task.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "3.3", "4.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.2", "3.4", "3.5", "4.2", "4.5"] },
    { "id": 3, "tasks": ["2.4", "2.5", "3.6", "3.7", "4.6"] },
    { "id": 4, "tasks": ["2.6", "3.8", "3.9"] },
    { "id": 5, "tasks": ["3.10", "3.11", "4.3", "4.7", "4.9"] },
    { "id": 6, "tasks": ["4.4", "4.8", "4.10"] },
    { "id": 7, "tasks": ["4.11"] },
    { "id": 8, "tasks": ["5"] },
    { "id": 9, "tasks": ["6.1", "6.2", "6.3", "6.4"] },
    { "id": 10, "tasks": ["6.5"] },
    { "id": 11, "tasks": ["7"] },
    { "id": 12, "tasks": ["8.1", "8.2", "8.3"] },
    { "id": 13, "tasks": ["8.4", "8.5", "8.6", "8.7"] },
    { "id": 14, "tasks": ["8.8"] },
    { "id": 15, "tasks": ["8.9"] },
    { "id": 16, "tasks": ["9"] },
    { "id": 17, "tasks": ["10.1"] },
    { "id": 18, "tasks": ["10.2", "10.3", "10.4", "10.5"] },
    { "id": 19, "tasks": ["10.6", "10.7"] },
    { "id": 20, "tasks": ["11"] },
    { "id": 21, "tasks": ["12.1", "12.2", "12.3", "12.4"] },
    { "id": 22, "tasks": ["13"] },
    { "id": 23, "tasks": ["14.1", "14.2", "14.3"] },
    { "id": 24, "tasks": ["14.4", "14.7"] },
    { "id": 25, "tasks": ["14.5", "14.6"] },
    { "id": 26, "tasks": ["14.8"] },
    { "id": 27, "tasks": ["15"] }
  ]
}
```
