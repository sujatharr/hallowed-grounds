# Requirements Document

## Introduction

Enclosures (`netted_enclosure`, `shade_house`, `glasshouse`) reduce a bed's sun hours by light transmission, not by casting shade. This is intended behaviour. For example, a 2 m netted enclosure over a bed took summer sun from 14.0 h to 12.6 h and winter sun from 7.3 h to 6.5 h, a factor of 0.9 in both seasons.

Two gaps remain:

1. The rule "enclosures cast no shadow" is implemented twice: once in `src/sun/sunHours.ts` (the `isEnclosure` flag on shadow casters, skipped in `shadowsPerSample`) and once in `src/sun/winterShadows.ts` (a filter on `isEnclosureType`). Nothing guarantees the two stay in agreement, and a planned 3D view needs the same rule.
2. The Beds list in the Warnings panel shows only the reduced hours. A user who sees "Summer 12.6 h" cannot tell that the number includes a transmission factor.

This feature adds a single shared shade predicate with tests that pin the sun-hours and winter-shadow code paths together, and adds open-sky hours and enclosure transmission to the `check_design` bed result so the Beds list can explain the number.

Out of scope: changing transmission values, building the 3D view, and the separate panel-controls follow-up.

## Glossary

- **Enclosure**: A structure whose type is one of `netted_enclosure`, `shade_house` or `glasshouse`.
- **Obstacle**: A structure that is not an Enclosure.
- **Shade_Predicate**: The single function `castsShade(type)` in `src/types.ts` that returns true when a structure of that type casts a shadow, and false for every Enclosure type.
- **Sun_Hours_Calculator**: The code in `src/sun/sunHours.ts` that computes a bed's mean sun hours (`bedSunHours`) and builds its shadow casters.
- **Winter_Shadow_Calculator**: The function `winterShadowsFor` in `src/sun/winterShadows.ts`.
- **Shadow_Caster**: A structure that the Sun_Hours_Calculator treats as casting a shadow when it computes lit samples.
- **Transmission**: The fraction (0 to 1) of open-sky light that passes through an Enclosure, held in `TRANSMISSION` in `src/sun/sunHours.ts`: `shade_house` 0.5, `netted_enclosure` 0.9, `glasshouse` 1.0.
- **Open_Sky_Hours**: A bed's mean sun hours for a date, computed by the same calculation as the reported hours with Transmission fixed at 1.
- **Enclosed_Bed**: A bed whose `enclosureId` is set and refers to an Enclosure in the same design.
- **Check_Tool**: The `check_design` MCP tool in `src/server.ts`, which returns a Check_Result built by `checkDesign` in `src/checkDesign.ts`.
- **Bed_Check**: One entry of `CheckResult.beds`.
- **Check_Schema**: The zod output schema in `src/outputSchemas.ts`, guarded by the compile-time `exact<>` checks.
- **Backend**: The HTTP server in `backend/`, which returns the Check_Tool payload through `handleCheckDesign`.
- **Frontend_Types**: The frontend's own copy of the wire types in `frontend/src/api/types.ts`.
- **Beds_List**: The "Beds" section of the Warnings panel in `frontend/src/plants/WarningsPanel.tsx`.
- **Sun_Text_Formatter**: The pure function in `frontend/src/plants/bedSunText.ts` that builds the text shown for a bed's summer and winter hours.
- **Open_Sky_Fields**: The four optional Bed_Check fields `openSkySummerHours`, `openSkyWinterHours`, `enclosureType` and `transmission`.

## Requirements

### Requirement 1: One shared rule for which structures cast shade

**User Story:** As a developer, I want a single predicate that says which structures cast shade, so that sun hours, winter shadows and the future 3D view cannot disagree.

#### Acceptance Criteria

1. THE Shade_Predicate SHALL return false for every Enclosure type and true for every Obstacle type.
2. THE Sun_Hours_Calculator SHALL decide which structures are Shadow_Casters by calling the Shade_Predicate.
3. THE Winter_Shadow_Calculator SHALL decide which structures receive a winter shadow entry by calling the Shade_Predicate.
4. THE Sun_Hours_Calculator SHALL expose a function that returns the structure ids it treats as Shadow_Casters for a design.
5. FOR ALL designs, the ids returned by the Winter_Shadow_Calculator SHALL equal the ids that the Sun_Hours_Calculator treats as Shadow_Casters, in the same order as `design.structures`.
6. FOR ALL designs, every Enclosure in the design SHALL be absent from the winter shadow entries and absent from the Shadow_Casters.

### Requirement 2: Enclosures affect hours only through Transmission

**User Story:** As a yard designer, I want an enclosure to change a bed's sun hours only by its light transmission, so that the numbers match how netting, shade cloth and glass behave.

#### Acceptance Criteria

1. WHEN an Enclosure is added to a design and a bed does not share interior area with the Enclosure, THE Sun_Hours_Calculator SHALL return the same summer and winter hours for that bed as before the Enclosure was added.
2. WHEN an Enclosure is added to a design and the Enclosure fully contains a bed, THE Sun_Hours_Calculator SHALL return hours for that bed equal to the bed's hours without the Enclosure multiplied by the Enclosure's Transmission, to within 1e-9 h.
3. THE Sun_Hours_Calculator SHALL keep the numbers it returns for every existing design unchanged by this feature.
4. THE Winter_Shadow_Calculator SHALL keep the entries it returns for every existing design unchanged by this feature.

### Requirement 3: Open-sky hours and transmission in the bed check result

**User Story:** As a frontend developer, I want the check result to carry open-sky hours and transmission for enclosed beds, so that the Beds list can explain the reduced number without hard-coding any values.

#### Acceptance Criteria

1. WHEN a bed is an Enclosed_Bed, THE Check_Tool SHALL include `openSkySummerHours`, `openSkyWinterHours`, `enclosureType` and `transmission` in that bed's Bed_Check.
2. WHEN a bed is not an Enclosed_Bed, THE Check_Tool SHALL omit all four Open_Sky_Fields from that bed's Bed_Check.
3. THE Check_Tool SHALL set `transmission` to the `TRANSMISSION` value for the assigned Enclosure's type, which lies between 0 and 1 inclusive.
4. THE Check_Tool SHALL compute `openSkySummerHours` and `openSkyWinterHours` with the same calculation as `summerHours` and `winterHours` and with Transmission fixed at 1.
5. FOR ALL Enclosed_Beds, `summerHours` SHALL equal `openSkySummerHours` multiplied by `transmission`, and `winterHours` SHALL equal `openSkyWinterHours` multiplied by `transmission`, each to within 1e-9 h.
6. THE Check_Tool SHALL keep `summerHours`, `winterHours`, `enclosureId`, warnings and winter shadows identical to their values before this feature.
7. THE Check_Schema SHALL declare the Open_Sky_Fields as optional, and the `exact<>` drift guard for `CheckResult` SHALL compile.
8. THE Frontend_Types SHALL declare the Open_Sky_Fields as optional on `BedCheck`, and the comment at the top of `frontend/src/api/types.ts` SHALL name `src/checkDesign.ts` as the source.

### Requirement 4: Backend passes the new fields through

**User Story:** As a frontend developer, I want the backend to return the new fields unchanged, so that the browser receives what the check tool computed.

#### Acceptance Criteria

1. WHEN the Check_Tool payload contains Open_Sky_Fields, THE Backend SHALL return them in the `/api/designs/:id/check` response body with the values unchanged.
2. WHEN the Check_Tool payload contains no Open_Sky_Fields, THE Backend SHALL return the payload unchanged.

### Requirement 5: Explain the hours in the Beds list

**User Story:** As a homeowner, I want to see why a bed inside an enclosure has fewer sun hours, so that I understand the number and trust it.

#### Acceptance Criteria

1. WHEN a Bed_Check contains all four Open_Sky_Fields with valid values, THE Sun_Text_Formatter SHALL produce text in the form "Summer 12.6 h (14.0 h open sky; netting lets through 90%), Winter 6.5 h (7.3 h open sky; netting lets through 90%)", with each hours value shown to one decimal place.
2. THE Sun_Text_Formatter SHALL map `netted_enclosure` to the word "netting", `shade_house` to "shade cloth" and `glasshouse` to "glass".
3. THE Sun_Text_Formatter SHALL show the percentage as `Math.round(transmission * 100)` followed by "%", using the `transmission` value from the Bed_Check.
4. IF any Open_Sky_Field is missing, or `transmission` is not a finite number between 0 and 1, or `enclosureType` is not one of the three Enclosure types, THEN THE Sun_Text_Formatter SHALL produce the plain text "Summer X h, Winter Y h" with one decimal place for each value.
5. WHEN a Bed_Check has no Open_Sky_Fields, THE Beds_List SHALL render that bed's hours text exactly as before this feature.
6. WHEN a Bed_Check contains valid Open_Sky_Fields, THE Beds_List SHALL render the Sun_Text_Formatter output for that bed.
7. THE frontend SHALL define transmission percentages only from the server's `transmission` value and SHALL NOT hold a transmission table of its own.
8. THE Sun_Text_Formatter SHALL be a plain `.ts` file with no React import.
9. THE Beds_List and any new styles SHALL reference colours only through `var(--name)` tokens defined in `frontend/src/styles/theme.css`.

### Requirement 6: Test coverage and no regressions

**User Story:** As a maintainer, I want the new rules covered by tests and the existing suites unchanged, so that later changes such as the 3D view cannot break them silently.

#### Acceptance Criteria

1. THE root test suite SHALL include a fast-check property test for each of Properties 1 to 4 in the design document, each running at least 100 iterations and each tagged with a `// Feature: enclosure-transmission, Property N: ...` comment.
2. THE frontend test suite SHALL include a fast-check property test for each of Properties 5 and 6 in the design document, each running at least 100 iterations and each tagged in the same format.
3. THE backend test suite SHALL include an example test for the pass-through in Requirement 4.
4. THE frontend test suite SHALL include a WarningsPanel render test for an enclosed bed, an open bed and an enclosed bed from an older backend without the new fields.
5. WHEN the final checkpoint runs, THE root, backend and frontend test suites SHALL pass with no existing test edited to make it pass, and `npm run typecheck` and `npm run build` SHALL succeed in each package that defines them.
