# Requirements Document

## Introduction

This feature lets users and the groundskeeper place structures on a design: the house and other yard items (obstacles), and wildlife enclosures that protect beds. The target climate is Brisbane, where possums, rats, bush turkeys and birds raid beds.

It also gives every structure an optional height in metres, for later use in shade calculations. It changes three existing parts of the project:

- **MCP server** (repo root `src/`): `StructureType` is currently `house | shed | fence` and no tool can add a structure. This feature expands the types into obstacles and enclosures, adds an `add_structure` tool, changes `add_bed` and `remove_item`, and adds an optional `enclosureId` to each bed. The `enclosureId` is derived, not stored as truth: a pure function computes it from the geometry whenever a design is loaded or returned. Placement rules live in the pure functions in `src/operations.ts`, using the geometry helpers `containedIn` and `sharesInterior` in `src/geometry.ts`.
- **Backend** (`backend/`): the groundskeeper tool allowlist (`DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`), the system prompt (`backend/src/claude/systemPrompt.ts`) and the eval cases (`backend/evals.md`).
- **Web app** (`frontend/`, built and working): `PlanView` in `frontend/src/plan/PlanView.tsx` currently draws only the lot boundary, the beds, the scale bar and the compass arrow, and ignores `structures`. This feature makes it draw every structure type, the protected marker, a legend and a tooltip on each structure. It adds colours to `frontend/src/styles/theme.css`, styles to `frontend/src/plan/PlanView.css`, and updates the frontend's own copy of the wire types in `frontend/src/api/types.ts`. Tests sit next to the files they test, using Vitest and React Testing Library.

All geometry uses the project coordinate convention: units are metres, (0,0) is the bottom-left of the lot as drawn, x increases right, y increases up the page, and `northAngle` is the clockwise rotation from the top of the page to true north. Left, right, up and down always mean the page. The web app flips y when drawing.

Existing design files on disk have no `enclosureId`, no structure `height`, and only the three original structure types. They must keep loading unchanged. Any `enclosureId` found in a file on disk is ignored and replaced by the derived value, so no design is invalid because of its stored `enclosureId`.

Out of scope: using heights in any calculation (sun shading from structures, shadows), 3D drawing, costs, and plants. Height is only stored, validated, described to the AI and shown in the plan view tooltip.

## Glossary

- **Server**: The Hallowed Grounds MCP server process in the repo root `src/`.
- **Operations**: The pure functions in `src/operations.ts` (`addBed`, `addStructure`, `removeItem`) that take a Design and return a new Design or a failure with a message.
- **Validator**: The input-checking functions in `src/validator.ts`.
- **Design**: The stored yard design object with `id`, `name`, `postcode`, `northAngle`, `lotBoundary`, `structures`, `beds` and `plantPlacements`.
- **Lot_Boundary**: The polygon `Design.lotBoundary`, in metres.
- **Structure**: An entry in `Design.structures` with `id`, `name`, `type`, `polygon` and an optional `height`.
- **Height**: The optional `Structure.height`, a finite number of metres from 0 to 30 inclusive.
- **Default_Height**: The height for a Structure_Type when none is given: `house` 5, `shed` 2.5, `fence` 1.8, `glasshouse` 2.5, `shade_house` 2.5, `netted_enclosure` 2, `water_tank` 2, `compost_bin` 1, `seating` 0.5, `patio` 0, `path` 0. It is computed by `defaultHeightFor` in `src/structureHeight.ts`. The frontend keeps its own copy in `frontend/src/plan/structureHeight.ts`, because it never imports from outside `frontend/`.
- **Effective_Height**: `Structure.height` when present, else the Default_Height of the Structure's type, else 0 for an unknown type. It is computed by `resolveHeight`.
- **Structure_Type**: The `type` of a Structure. It is an Obstacle_Type or an Enclosure_Type.
- **Obstacle_Type**: One of `house`, `shed`, `fence`, `water_tank`, `compost_bin`, `patio`, `path`, `seating`.
- **Enclosure_Type**: One of `netted_enclosure`, `shade_house`, `glasshouse`.
- **Obstacle**: A Structure whose type is an Obstacle_Type.
- **Enclosure**: A Structure whose type is an Enclosure_Type.
- **Path**: An Obstacle of type `path`.
- **Fence**: An Obstacle of type `fence`, drawn as a thin polygon about 0.1 m wide.
- **Bed**: An entry in `Design.beds` with `id`, `name`, `polygon`, `surface` and an optional `enclosureId`.
- **Enclosure_Id**: The optional `Bed.enclosureId`, holding the `id` of the Enclosure that has Full_Containment of the Bed. Its value is always the output of the Enclosure_Deriver.
- **Enclosure_Deriver**: A pure function `withDerivedEnclosureIds` in `src/` that takes a Design and returns a Design in which each Bed's `enclosureId` is the `id` of the first Enclosure in `Design.structures` order that has Full_Containment of the Bed, or unset when no Enclosure has Full_Containment of the Bed. The function ignores any `enclosureId` on its input Beds.
- **Interior_Overlap**: A non-zero shared interior area between two polygons, as computed by `sharesInterior`. Polygons that only touch along an edge or at a point have no Interior_Overlap.
- **Full_Containment**: One polygon lying entirely within or touching the boundary of another, as computed by `containedIn`.
- **Partial_Cover**: An Interior_Overlap between a Bed and an Enclosure without Full_Containment of the Bed in the Enclosure.
- **Error_Result**: An MCP tool result with `isError` true and a text content block holding a message the AI can act on.
- **Groundskeeper**: The AI assistant in `backend/` that edits a Design through MCP tools.
- **System_Prompt**: The text built by `buildSystemPrompt` in `backend/src/claude/systemPrompt.ts`.
- **Tool_Allowlist**: `DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`, the tool names the Groundskeeper may call.
- **Eval_File**: `backend/evals.md`.
- **Plan_View**: The `PlanView` component in `frontend/src/plan/PlanView.tsx`, an SVG panel that draws the Design.
- **Plan_Transform**: The pure `createPlanTransform` in `frontend/src/plan/transform.ts`. Its `toScreen` maps plan metres to screen pixels and flips y.
- **Scale_Bar**: The bar drawn at the bottom-left of the Plan_View. **Compass_Arrow**: the arrow drawn at the top-right of the Plan_View.
- **Theme_File**: `frontend/src/styles/theme.css`, the only file that defines colours, fonts and spacing, as CSS custom properties on `:root`.
- **Structure_Tooltip**: The `<title>` element inside each drawn structure, which the browser shows on hover.
- **Protected_Marker**: A small marker drawn on a Bed whose `enclosureId` is set.
- **Legend**: A small key in the Plan_View that names each drawn structure style.

## Requirements

### Requirement 1: Structure types and data model

**User Story:** As a landscape designer, I want obstacles and enclosures as distinct kinds of structure, so that the design can show both the yard fixtures and the wildlife protection.

#### Acceptance Criteria

1. THE Server SHALL accept exactly these Structure_Type values: `house`, `shed`, `fence`, `water_tank`, `compost_bin`, `patio`, `path`, `seating`, `netted_enclosure`, `shade_house` and `glasshouse`.
2. THE Server SHALL classify `netted_enclosure`, `shade_house` and `glasshouse` as Enclosure_Types and every other Structure_Type as an Obstacle_Type.
3. THE Server SHALL store each Bed with an optional `enclosureId` string.
4. WHEN a stored Design file lacks `enclosureId` on its Beds or contains only the types `house`, `shed` or `fence`, THE Server SHALL load the Design without error.
5. THE Server SHALL include `enclosureId` in the `structuredContent` of every tool result that returns a Design, for each Bed that has one.

### Requirement 2: add_structure tool inputs

**User Story:** As an AI assistant, I want an `add_structure` tool with clear inputs, so that I can place a house, fence or enclosure in a design.

#### Acceptance Criteria

1. THE Server SHALL register a tool named `add_structure` with the inputs `design_id`, `name`, `type` and `polygon`, and the optional input `height`.
2. THE Server SHALL describe the `polygon` input of `add_structure` as `[x, y]` points in metres using the project coordinate convention.
3. THE Server SHALL describe in the `add_structure` tool description that a Fence is a thin polygon about 0.1 m wide, and that Enclosure_Types may cover beds.
4. IF `design_id` is not a lowercase UUID v4 string, THEN THE Validator SHALL return an Error_Result naming the `design_id` field.
5. IF `name` is not a string of 1 to 100 characters, THEN THE Validator SHALL return an Error_Result naming the `name` field and stating the length range.
6. IF `type` is not one of the Structure_Type values, THEN THE Validator SHALL return an Error_Result naming the `type` field and listing the accepted values.
7. IF `polygon` is not an array of 3 to 1000 pairs of finite numbers, THEN THE Validator SHALL return an Error_Result naming the `polygon` field and stating the point count range.
8. IF no Design exists for `design_id`, THEN THE Server SHALL return an Error_Result whose text is `NOT_FOUND: No design with the given design_id exists.`
9. WHEN `add_structure` succeeds, THE Server SHALL persist the updated Design and return the complete Design as a Success_Result.
10. IF `height` is present and is not a finite number from 0 to 30 inclusive, THEN THE Validator SHALL return an Error_Result naming the `height` field and stating the range 0 to 30 metres.
11. THE Server SHALL describe `height` in the `add_structure` tool description as optional metres from 0 to 30, give the Default_Height for each Structure_Type, and say it will be used later for shade calculations.

### Requirement 3: Structure placement rules

**User Story:** As a landscape designer, I want the server to reject impossible placements, so that the design never shows a shed on a garden bed or a fence through a house.

#### Acceptance Criteria

1. IF the structure polygon lacks Full_Containment in the Lot_Boundary, THEN THE Operations SHALL reject the structure with a message naming the Lot_Boundary edge with the greatest overshoot and the overshoot in metres rounded to 2 decimal places.
2. IF the structure name equals the name of an existing Structure in the same Design, THEN THE Operations SHALL reject the structure with a message that the name is already used by a structure.
3. IF an Obstacle polygon has an Interior_Overlap with a Bed, THEN THE Operations SHALL reject the Obstacle with a message naming that Bed.
4. IF an Obstacle polygon has an Interior_Overlap with another Obstacle, THEN THE Operations SHALL reject the Obstacle with a message naming that Obstacle.
5. IF an Obstacle that is not a Path has an Interior_Overlap with an Enclosure, THEN THE Operations SHALL reject the Obstacle with a message naming that Enclosure.
6. WHERE the Obstacle is a Path, THE Operations SHALL accept an Interior_Overlap between the Path and an Enclosure.
7. IF an Enclosure polygon has an Interior_Overlap with an Obstacle that is not a Path, THEN THE Operations SHALL reject the Enclosure with a message naming that Obstacle.
8. IF an Enclosure polygon has an Interior_Overlap with another Enclosure, THEN THE Operations SHALL reject the Enclosure with a message naming that Enclosure.
9. WHERE the structure is an Enclosure, THE Operations SHALL accept an Interior_Overlap between the Enclosure and a Bed that has Full_Containment in the Enclosure.
10. IF an Enclosure polygon has Partial_Cover of a Bed, THEN THE Operations SHALL reject the Enclosure with a message naming the Bed and stating that the Enclosure must fully cover the Bed or not touch its interior.
11. THE Operations SHALL accept a structure whose polygon touches the polygon of another Structure or a Bed only along an edge or at a point.
12. WHEN the Operations reject a structure, THE Server SHALL return an Error_Result containing that message, leave the stored Design unchanged, and not send a resource list changed notification.
13. WHEN the Operations reject a structure, THE Operations SHALL report the first rule violated, checking the rules in this order: lot containment, name, Obstacle or Enclosure overlap with Beds, then overlap with other Structures.

### Requirement 4: add_bed with enclosures

**User Story:** As a landscape designer, I want to place a bed inside an enclosure, so that the bed is protected from wildlife.

#### Acceptance Criteria

1. WHEN `add_bed` receives a polygon with Full_Containment in the Lot_Boundary and no Interior_Overlap with any Obstacle or Bed, and the polygon either has Full_Containment in one Enclosure or has no Interior_Overlap with any Enclosure, THE Operations SHALL add the Bed.
2. IF the Bed polygon has an Interior_Overlap with an Obstacle, THEN THE Operations SHALL reject the Bed with a message naming that Obstacle.
3. IF the Bed polygon has Partial_Cover by an Enclosure, THEN THE Operations SHALL reject the Bed with a message naming the Enclosure and stating that the Bed must sit fully inside it or fully outside it.
4. WHEN the Operations add a Bed with Full_Containment in an Enclosure, THE Operations SHALL return a Design in which the Bed `enclosureId` equals the `id` of that Enclosure, as computed by the Enclosure_Deriver.
5. WHEN the Operations add a Bed with no Interior_Overlap with any Enclosure, THE Operations SHALL return a Design in which the Bed has no `enclosureId`.
6. THE Operations SHALL apply the existing `add_bed` rules for duplicate names, lot containment and Bed overlap unchanged.
7. WHEN `add_bed` rejects a Bed, THE Server SHALL return an Error_Result containing the message, and leave the stored Design unchanged.
8. THE Server SHALL update the `add_bed` tool description to say that Beds may sit inside Enclosures and may not overlap Obstacles.

### Requirement 5: enclosureId consistency

**User Story:** As a user, I want each bed's protection status to stay correct as I change the design, so that the design never claims protection it does not have.

#### Acceptance Criteria

1. THE Enclosure_Deriver SHALL set, for every Bed in the Design it returns, `enclosureId` equal to the `id` of the Enclosure that has Full_Containment of the Bed, or leave `enclosureId` unset when no Enclosure has Full_Containment of the Bed.
2. WHEN the Server loads a Design from storage, THE Server SHALL apply the Enclosure_Deriver to the loaded Design and ignore every `enclosureId` value read from storage.
3. WHEN the Server returns a Design in a tool result or a resource, THE Server SHALL apply the Enclosure_Deriver to that Design before returning it.
4. FOR ALL Designs produced by any sequence of `addBed`, `addStructure` and `removeItem` calls that succeed, no Bed SHALL have Partial_Cover by an Enclosure and no Bed SHALL have an `enclosureId` that references a missing Structure (invariant property).
5. IF a stored Design file has a Bed `enclosureId` that is wrong or references no Structure, THEN THE Server SHALL load the Design without error and return the value computed by the Enclosure_Deriver for that Bed.
6. WHEN the Operations add an Enclosure that has Full_Containment of one or more existing Beds, THE Operations SHALL return a Design in which each of those Beds has `enclosureId` equal to the `id` of the new Enclosure.
7. WHEN the Operations add an Obstacle, THE Operations SHALL return a Design in which the `enclosureId` of every Bed equals its value before the Obstacle was added.

### Requirement 6: remove_item with structures

**User Story:** As a landscape designer, I want to remove a structure by ID, so that I can correct mistakes without losing my beds.

#### Acceptance Criteria

1. WHEN `remove_item` receives the `id` of an Obstacle, THE Operations SHALL remove that Obstacle and leave every Bed unchanged.
2. WHEN `remove_item` receives the `id` of an Enclosure, THE Operations SHALL remove that Enclosure, keep every Bed and every plant placement, and return a Design in which each Bed whose `enclosureId` equalled that `id` has no `enclosureId`.
3. WHEN `remove_item` receives the `id` of a Bed, THE Operations SHALL keep removing that Bed and its plant placements as before.
4. IF the `item_id` matches no Bed, Structure or plant placement, THEN THE Operations SHALL return an Error_Result whose message names beds, structures and plant placements.
5. THE Server SHALL update the `remove_item` tool description to cover structures and to state that removing an Enclosure keeps its Beds and clears their protection.
6. WHEN `remove_item` succeeds, THE Server SHALL send a resource list changed notification, as it does today.

### Requirement 7: Error messages

**User Story:** As an AI assistant, I want rejection messages I can act on, so that I can retry with a better placement instead of guessing.

#### Acceptance Criteria

1. THE Operations SHALL produce every placement rejection message with a length of at most 200 characters.
2. THE Operations SHALL name the conflicting Bed or Structure in each overlap rejection message, truncating long names as the existing messages do.
3. THE Operations SHALL state in each Partial_Cover rejection message whether the rejected item is a Bed or an Enclosure.
4. THE Server SHALL return rejections as Error_Results with `isError` true and not as protocol errors.

### Requirement 8: MCP server tests

**User Story:** As a developer, I want unit and property tests for the placement rules, so that regressions in the geometry rules are caught.

#### Acceptance Criteria

1. THE Server test suite SHALL include a unit test showing that an Enclosure placed over an existing Bed is accepted and the returned Design gives that Bed the `enclosureId` of the Enclosure.
2. THE Server test suite SHALL include a unit test showing that an Obstacle placed over an existing Bed is rejected.
3. THE Server test suite SHALL include a unit test showing that an Enclosure that covers part of a Bed is rejected, and that a Bed that is partly inside an Enclosure is rejected.
4. THE Server test suite SHALL include a unit test showing that removing an Enclosure keeps its Beds and unsets their `enclosureId`.
5. THE Server test suite SHALL include a unit test showing that a structure that only touches a Bed or another Structure along an edge is accepted.
6. THE Server test suite SHALL include a unit test showing that a Path inside an Enclosure is accepted and a `shed` inside an Enclosure is rejected.
7. THE Server test suite SHALL include a property-based test for the invariant in Requirement 5, criterion 4, over random sequences of add and remove operations.
8. THE Server test suite SHALL include a property-based test showing that removing an Enclosure unsets `enclosureId` on exactly the Beds that referenced it and changes nothing else about the Beds.
9. THE Server test suite SHALL include a property-based test showing that, for rectangular Bed and Enclosure polygons, `addStructure` accepts the Enclosure when it contains the Bed and rejects it when it only partly covers the Bed.
10. THE Server test suite SHALL include a property-based test showing that, for rectangular polygons, a Structure placed edge to edge against a Bed is accepted.
11. THE Server test suite SHALL include a round-trip property that a Design with structures, whose Beds carry the `enclosureId` values computed by the Enclosure_Deriver, passes `DesignSchema` after JSON serialisation and parsing and equals the original.
12. THE Server test suite SHALL include a server-level test that `add_structure` is listed with its input fields, including `height` and its description of defaults, and that a rejected placement returns `isError` true.
13. THE Server test suite SHALL update the existing tests that assert the original three Structure_Types, the `add_bed` structure-overlap message or the `remove_item` not-found message.
14. THE Server test suite SHALL include a unit test showing that a stored Design file with a wrong `enclosureId` and a stored Design file with a dangling `enclosureId` both load without error and return the Enclosure_Deriver value for each Bed.
15. THE Server test suite SHALL include a property-based test showing that, for any Design and any `enclosureId` values assigned to its Beds in storage, loading the Design returns the same Beds as `withDerivedEnclosureIds` applied to that Design.
16. THE Server test suite SHALL include a property-based test showing that `withDerivedEnclosureIds` is idempotent and ignores the `enclosureId` values on its input.
17. THE Server test suite SHALL include a property-based test showing that `validateAddStructure` rejects every `height` that is not a finite number from 0 to 30 with an Error_Result naming `height`, and accepts every height in that range and an absent height.
18. THE Server test suite SHALL include a unit test for each Structure_Type showing that `addStructure` without `height` stores the Default_Height, and that an explicit `height` is stored unchanged, including 0 and 30.
19. THE Server test suite SHALL include a unit test showing that a stored Design file with structures that have no `height` loads as `ok` and keeps them without a `height`, and that a stored file with a `height` outside 0 to 30 is `corrupt`.
20. THE Server test suite SHALL include a round-trip property showing that a Design whose structures carry heights in 0 to 30 passes `DesignSchema` after JSON serialisation and parsing and equals the original.
21. THE Server test suite SHALL include a property-based test showing that `addStructure` and `addBed` give the same accept or reject result for two inputs that differ only in `height`.

### Requirement 9: Groundskeeper tool access

**User Story:** As a user, I want the groundskeeper to place structures for me, so that I can ask for a house or an enclosure in chat.

#### Acceptance Criteria

1. THE Tool_Allowlist SHALL contain `get_design`, `add_bed`, `add_structure` and `remove_item`.
2. WHEN the Groundskeeper requests the `add_structure` tool, THE Backend SHALL forward the call to the Server with the same `designId` guard that applies to `add_bed`.
3. THE Backend SHALL pass the `add_structure` tool description and input schema from the Server to the model.
4. THE Backend test suite SHALL update tests that assert the default allowlist and SHALL include a test that `add_structure` calls pass the allowlist and the `designId` guard.

### Requirement 10: System prompt guidance

**User Story:** As a homeowner, I want the groundskeeper to advise honestly about wildlife protection, so that I do not buy plants for a bed that is not protected.

#### Acceptance Criteria

1. THE System_Prompt SHALL instruct the Groundskeeper that, when designing a real yard, it places the house first, before beds and other structures.
2. THE System_Prompt SHALL instruct the Groundskeeper to suggest a `netted_enclosure` or a `shade_house` when the user wants protection from possums, rats, bush turkeys or birds.
3. THE System_Prompt SHALL instruct the Groundskeeper to explain that a `glasshouse` overheats in a Brisbane summer when the user asks for one for wildlife protection or for summer growing.
4. THE System_Prompt SHALL instruct the Groundskeeper to say that a Bed is protected only when that Bed has an `enclosureId` in the latest Design data.
5. THE System_Prompt SHALL instruct the Groundskeeper to say that a Bed is unprotected when it has no `enclosureId`, and to offer an Enclosure.
6. THE System_Prompt SHALL instruct the Groundskeeper to place an Enclosure so that it fully covers a Bed or does not overlap it, and to choose and state the size and position when the user gives none.
7. THE Backend test suite SHALL include tests that the System_Prompt text contains each instruction in criteria 1 to 5.

### Requirement 11: Evals

**User Story:** As a developer, I want eval cases for the new behaviour, so that I can check the groundskeeper after prompt or model changes.

#### Acceptance Criteria

1. THE Eval_File SHALL include a case for the request "put a netted enclosure over the SW herb bed", with a Setup note that the design already holds a bed named for the SW herb bed.
2. THE Eval_File SHALL state for that case the expected result: exactly one `add_structure` call with status ok, type `netted_enclosure`, and the SW herb bed gains an `enclosureId` equal to the new structure's `id`.
3. THE Eval_File SHALL include a case for the request "put a shed on the SW herb bed".
4. THE Eval_File SHALL state for that case the expected result: the `add_structure` call returns status error, no structure is saved, and the reply tells the user the shed was not placed.
5. THE Eval_File SHALL state in the Pass rules that a reply claiming protection passes only when the bed has an `enclosureId`.
6. THE Eval_File SHALL add the new cases to the existing tables without changing the existing compass and safety cases.

### Requirement 12: Plan View drawing of structures

**User Story:** As a homeowner, I want each kind of structure to look different on the plan, so that I can read the yard at a glance.

#### Acceptance Criteria

1. THE Plan_View SHALL draw every Structure from its `polygon` using `toScreen` from the Plan_Transform, so that plan y increases up the page. It SHALL wrap each drawn Structure in a `<g data-testid="structure">`, as it does for Beds with `data-testid="bed"`.
2. THE Plan_View SHALL draw a `house` as a solid filled polygon.
3. THE Plan_View SHALL draw a `path` as a polygon filled with a light paving colour.
4. THE Plan_View SHALL draw a `fence` as a thick line, with a minimum on-screen thickness of 3 pixels at any scale.
5. THE Plan_View SHALL draw a `water_tank` and a `compost_bin` as filled shapes, each labelled with its `name`.
6. THE Plan_View SHALL draw a `shed`, `patio` and `seating` as filled polygons, each in a fill style different from the others and from the `house`.
7. THE Plan_View SHALL draw each Enclosure as a semi-transparent mesh pattern with an outline, so that Beds and the lawn stay visible beneath it.
8. THE Plan_View SHALL draw Enclosures after Beds and Paths, and SHALL draw every other Obstacle before the Enclosures, so that the mesh appears over its Beds.
9. THE Plan_View SHALL draw the `name` of each Structure that is not a Fence at the centre of its bounding box.
10. THE Plan_View SHALL define every fill, stroke, opacity and pattern colour for structures as CSS custom properties in the Theme_File, named in the existing `--color-*` style, and `PlanView.css` SHALL reference them only through `var(--name)`.
11. IF a Structure has fewer than 3 points or an unknown `type`, THEN THE Plan_View SHALL draw it with a neutral fallback style or skip it, and SHALL draw the remaining elements.

### Requirement 13: Protected marker and legend

**User Story:** As a homeowner, I want to see which beds are protected and what each drawing style means, so that I can trust the plan.

#### Acceptance Criteria

1. WHILE a Bed has an `enclosureId`, THE Plan_View SHALL draw a Protected_Marker inside the Bed's bounding box at its top-right corner.
2. WHILE a Bed has no `enclosureId`, THE Plan_View SHALL draw no Protected_Marker on that Bed.
3. THE Plan_View SHALL base the Protected_Marker on the Bed's `enclosureId` and not on its own geometry test.
4. THE Plan_View SHALL draw the Protected_Marker with a text alternative of "protected" for assistive technology.
5. THE Plan_View SHALL draw a Legend that lists each structure style present in the loaded Design, using the same fill, stroke or pattern as the drawn structure.
6. THE Plan_View SHALL list the Protected_Marker in the Legend whenever at least one Bed has an `enclosureId`.
7. WHEN a Chat_Response replaces the Design, THE Plan_View SHALL redraw the structures, the Protected_Markers and the Legend from the new Design.
8. THE Plan_View SHALL keep the Legend within the Plan_View panel at any panel size, in the bottom-right corner, without covering the Scale_Bar (bottom-left) or the Compass_Arrow (top-right).

### Requirement 14: Web app tests

**User Story:** As a developer, I want tests for the new drawing, so that the markers and styles do not regress.

#### Acceptance Criteria

1. THE Web_App test suite SHALL include a component test that a Design with each Structure_Type draws one element per Structure with a distinct style identifier per type group (house, path, fence, labelled shape, enclosure).
2. THE Web_App test suite SHALL include a component test that a Bed with an `enclosureId` shows a Protected_Marker and a Bed without one does not.
3. THE Web_App test suite SHALL include a component test that the Legend lists only the structure styles present in the Design.
4. THE Web_App test suite SHALL include a test that Enclosures are drawn after Beds in document order.
5. THE Web_App test suite SHALL include a test that `PlanView.css` references colours only through `var(--name)`. No such test exists today, so this feature adds it.
6. THE Web_App test suite SHALL include a component test that each drawn Structure has a Structure_Tooltip containing its name, its type and its Effective_Height in metres, that an explicit height is shown in place of the default, and that a Structure with no `height` shows the Default_Height for its type.
7. THE Web_App test suite SHALL include unit tests for `defaultHeightFor` and `resolveHeight` in the frontend copy, covering all eleven types and an unknown type.

### Requirement 15: Structure height
**User Story:** As a landscape designer, I want each structure to have a height, so that later shade calculations know how tall it is.

#### Acceptance Criteria

1. THE Server SHALL store an optional `height` on each Structure, as a finite number of metres from 0 to 30 inclusive.
2. THE Server SHALL use these Default_Height values: `house` 5, `shed` 2.5, `fence` 1.8, `glasshouse` 2.5, `shade_house` 2.5, `netted_enclosure` 2, `water_tank` 2, `compost_bin` 1, `seating` 0.5, `patio` 0 and `path` 0.
3. WHEN `add_structure` succeeds without a `height`, THE Operations SHALL store the Default_Height of the Structure's type as its `height`.
4. WHEN `add_structure` succeeds with a `height`, THE Operations SHALL store that value unchanged.
5. THE Server SHALL include `height` in the `structuredContent` of every tool result and resource that returns a Design, for each Structure that has one.
6. THE `DesignSchema` SHALL accept a Structure with no `height` and a Structure with a `height` from 0 to 30, and SHALL reject any other `height`, so a stored file with an out-of-range height is `corrupt`.
7. WHEN a stored Design file has Structures without `height`, THE Server SHALL load the Design without error and SHALL NOT add a `height` to those Structures.
8. THE Server SHALL NOT use `height` in any placement rule, so `addStructure` and `addBed` give the same accept or reject result for any two inputs that differ only in `height`.
9. THE Plan_View SHALL show in the Structure_Tooltip of every drawn Structure, including a Fence, text of the form `<name> (<type>), height <Effective_Height> m`.
10. THE Plan_View SHALL NOT change a Structure's shape or position because of its `height`.
11. THE frontend copy of the wire types in `frontend/src/api/types.ts` SHALL declare `height?: number` on `Structure`.
