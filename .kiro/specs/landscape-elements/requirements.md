# Requirements Document

## Introduction

This feature gives the yard model the parts a landscape designer works with, so that a later "designer" spec can propose whole layouts (beds, lawn, structures, paths) by style. It adds parts, rules and drawing only. It does not design anything automatically.

It extends the model that `yard-structures-and-enclosures`, `plants-and-sun`, `plan-visuals` and `groundskeeper-behaviour` already built. New items extend the existing `add_structure`, `remove_item`, `check_design` and sun code instead of duplicating them. It touches three parts of the project:

- **MCP server** (repo root `src/`): new structure types, trees, areas, windows, bed edging, keep flags, louvre state, new `check_design` additions and new shade casters in the sun engine.
- **Backend** (`backend/`): REST routes, the tool allowlist (`DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`), the system prompt (`backend/src/claude/systemPrompt.ts`), `backend/evals.md` and the backend's own copy of the wire types (`backend/src/agent/types.ts`).
- **Web app** (`frontend/`): drawing of every new part in the plan view, a simple 3D fallback for the new parts, a louvre Open/Close control, the frontend's own copy of the wire types (`frontend/src/api/types.ts`) and a mirrored copy of the shade predicate (`frontend/src/plan/castsShade.ts`).

All geometry uses the project coordinate convention: metres, (0,0) at the bottom-left of the lot as drawn, x to the right, y up the page, and `northAngle` as the clockwise turn from the top of the page to true north. Left, right, up and down always mean the page. The web app flips y when drawing.

Compatibility: designs already saved on disk have none of the new fields and none of the new types. They must keep loading unchanged. Every new field is optional in storage. The `check_design` result gains new fields only. No existing field changes meaning, name or position.

Assumptions made where the brief was silent. Each is a decision for review:

- `add_structure` accepts the new structure types and the new optional inputs, so no second tool for structures exists.
- A new `set_keep` tool marks and unmarks the keep flag, because the brief names no other way to set it.
- `remove_item` refuses an item whose keep flag is set. A user clears the flag with `set_keep` first.
- A new louvred roof starts `open`.
- The only new REST route is `PUT /api/designs/:id/structures/:sid/louvres`. The other new tools are reached through the groundskeeper chat.
- A `pool_fence` polygon is the fenced area. Items fully inside it are allowed. Only a Bed or Structure that crosses the fence line is rejected, and the fence must fully contain the Pool it encloses.
- A `gazebo` has the same overlap exception as a `louvred_roof`: it may overlap a `patio`, `deck` or `path`, and every other overlap is rejected.
- `castsShade(structure)` stays true, exactly as today, for every existing non-enclosure type (`house`, `shed`, `fence`, `water_tank`, `compost_bin`, `patio`, `path`, `seating`) and false for enclosures. `patio` and `path` therefore keep appearing in `winterShadows` (an empty polygon at their default height 0, a real shadow if a height above 0 is set), and `seating` keeps its real polygon. Of the new types, `garage`, `gazebo` and a closed `louvred_roof` cast shade through the existing shadow code, and `pool`, `pool_fence`, `deck` and `lawn` cast no shade. The predicate is `castsShade(structure)`, which reads the Structure so that `louvreState` counts. It has one source in `src/types.ts` and one mirrored copy in the frontend with a parity test.
- A Tree shadow is only the Canopy disc raised to `Tree.height` and translated away from the sun by `height / tan(altitude)`, with no union with the trunk footprint or a sweep to the ground. A per-kind transmission constant (`palm` 0.5, `broadleaf` 0, `conifer` 0) sits beside the enclosure `TRANSMISSION` table in `src/sun/sunHours.ts`.
- New non-plant warnings go in a new `siteWarnings` array, and the existing `warnings` array is untouched, because its entries are tied to a plant placement.
- Area labels are drawn at the bottom-left inside corner, so that they do not collide with Structure labels at the top-left.

Out of scope: automatic layout design, style selection, a REST route to add structures, a per-item `structureAreas` list in `check_design`, full 3D modelling of the new parts (the 3D view only has to keep working, using the simple fallback in Requirement 19), costs, and any change to existing warning kinds.

## Glossary

- **Server**: The Hallowed Grounds MCP server process in the repo root `src/`.
- **Operations**: The pure functions in `src/operations.ts` that take a Design and return a new Design or a failure message.
- **Validator**: The input-checking functions in `src/validator.ts`.
- **Design_Schema**: `DesignSchema` in `src/schema.ts`, which checks stored designs.
- **Design**: The stored yard design object. It gains the optional arrays `trees`, `areas` and `windows`.
- **Lot_Boundary**: The polygon `Design.lotBoundary`, in metres.
- **Structure**: An entry in `Design.structures` with `id`, `name`, `type`, `polygon` and optional `height`. It gains the optional fields `material`, `gate`, `louvreState` and `keep`.
- **Structure_Type**: The `type` of a Structure. It keeps the eleven existing values and gains `pool`, `pool_fence`, `garage`, `deck`, `gazebo`, `louvred_roof` and `lawn`.
- **New_Type**: One of the seven Structure_Type values added by this feature.
- **Default_Height**: The height used when a Structure has none, from `defaultHeightFor` in `src/structureHeight.ts`. This feature adds `pool` 0, `pool_fence` 1.2, `garage` 3, `deck` 0.3, `gazebo` 2.7, `louvred_roof` 2.7 and `lawn` 0. The frontend keeps its own copy.
- **Effective_Height**: `Structure.height` when present, else the Default_Height, as computed by `resolveHeight`.
- **Interior_Overlap**, **Full_Containment**: As defined in `yard-structures-and-enclosures`, computed by `sharesInterior` and `containedIn` in `src/geometry.ts`.
- **Solid_Obstacle**: A Structure of an existing Obstacle_Type or a New_Type, other than `lawn` and `pool_fence`, that is not exempted by Requirement 2.
- **Pool**: A Structure of type `pool`.
- **Pool_Fence**: A Structure of type `pool_fence`. Its polygon is the fenced area. The fence line is the boundary of that polygon.
- **Fence_Crossing**: A Bed or Structure makes a Fence_Crossing with a Pool_Fence when its polygon interior lies both inside and outside the Pool_Fence polygon. An item fully inside, or fully outside, does not cross.
- **Roofed_Structure**: A Structure of type `gazebo` or `louvred_roof`.
- **Shade_Predicate**: The function `castsShade(structure)`. It takes a whole Structure, so that the `louvreState` of a Louvred_Roof is respected.
- **Tree_Transmission**: The per-kind constant `TREE_TRANSMISSION` in `src/sun/sunHours.ts`: `palm` 0.5, `broadleaf` 0, `conifer` 0. It is the fraction of light that passes through a Tree shadow.
- **Gate**: The optional `Structure.gate` of a Pool_Fence, a `[x, y]` point on the fence line.
- **Louvred_Roof**: A Structure of type `louvred_roof`.
- **Louvre_State**: The optional `Structure.louvreState` of a Louvred_Roof, either `open` or `closed`.
- **Lawn**: A Structure of type `lawn`. It is a ground surface, not a solid item.
- **Path_Material**: The optional `Structure.material` of a `path`, one of `pavers`, `gravel`, `stepping_stones` or `concrete`.
- **Bed**: An entry in `Design.beds`. It gains the optional field `edging` and `keep`.
- **Bed_Edging**: The optional `Bed.edging`, one of `none`, `steel`, `brick`, `timber` or `stone`. An absent value means `none`.
- **Tree**: An entry in `Design.trees` with `id`, `name`, `position` (a `[x, y]` point), `height` in metres, `spread` (canopy diameter) in metres, `kind`, `castsShade` and optional `keep`.
- **Tree_Kind**: One of `palm`, `broadleaf` or `conifer`.
- **Canopy**: The disc of diameter `Tree.spread` centred on `Tree.position`.
- **Keep_Flag**: The optional boolean `keep` on a plant placement, Tree, Structure or Bed. `true` means the item is existing and must not be removed.
- **Kept_Item**: Any item whose Keep_Flag is `true`.
- **Area**: An entry in `Design.areas` with `id`, `name` and a rectangle `{ x, y, width, depth }` in metres, where `(x, y)` is the corner with the smallest x and y.
- **Area_Name**: The name of an Area. One of `front_yard`, `backyard`, `side_north`, `side_south`, or a custom string of 1 to 50 characters.
- **Window**: An entry in `Design.windows` with `id`, `name`, `structureId` (a house), `position` (a `[x, y]` point on that house's wall) and `facing`.
- **Facing**: One of `north`, `north_east`, `east`, `south_east`, `south`, `south_west`, `west`, `north_west`, as a compass direction. The Server derives the page direction from `northAngle`.
- **Wall_Tolerance**: 0.05 m. A point lies on a wall when its distance to the polygon boundary is at most this value.
- **Check_Design**: The `check_design` tool and the pure `checkDesign` function in `src/checkDesign.ts`.
- **Plant_Height_Threshold**: 0.9 m. A plant placement counts for Climbable_Zone warnings only when the `matureHeight` of its catalogue plant is at least this value.
- **Site_Warning**: An entry in the new `siteWarnings` array of the Check_Design result, with `kind`, `message`, `itemId`, `itemType` and optional `effect`.
- **Climbable_Zone**: The band around a Pool_Fence line that reaches 0.9 m outside the line and 0.3 m inside it, measured from the fence line.
- **Area_Label_Corner**: The bottom-left inside corner of an Area rectangle as drawn on the page.
- **Winter_Sun_Hours**: The mean hours of direct sun on the 21 June analysis date, computed as `bedSunDetail` computes it for beds.
- **Sun_Engine**: The shadow and sun-hours code in `src/sun/`.
- **Shadow_Caster**: An entry from `shadowCastersFor` that produces a shadow.
- **Groundskeeper**: The AI assistant in `backend/` that edits a Design through MCP tools.
- **Tool_Allowlist**: `DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`.
- **System_Prompt**: The text built by `buildSystemPrompt` in `backend/src/claude/systemPrompt.ts`.
- **REST_API**: The Hono routes under `/api` in `backend/src/routes/`.
- **Plan_View**: The `PlanView` component in `frontend/src/plan/PlanView.tsx`.
- **Plan_Transform**: `createPlanTransform` in `frontend/src/plan/transform.ts`, whose `toScreen` flips y.
- **Plan_Controls**: The row of small pills at the top edge of the Plan_View.
- **Theme_File**: `frontend/src/styles/theme.css`, the only file that defines colours, fonts and spacing.
- **Enclosure**: A Structure of type `netted_enclosure`, `shade_house` or `glasshouse`.
- **Warning_Effect**: The visual effect of a plant warning, such as `wilt` or `ghost`.
- **Error_Result**: An MCP tool result with `isError` true and a message the AI can act on.

## Requirements

### Requirement 1: New structure types and heights

**User Story:** As a landscape designer, I want pools, fences, garages, decks, gazebos, louvred roofs and lawns as structure types, so that a layout can use the parts a real yard has.

#### Acceptance Criteria

1. THE Server SHALL accept exactly these Structure_Type values: `house`, `shed`, `fence`, `water_tank`, `compost_bin`, `patio`, `path`, `seating`, `netted_enclosure`, `shade_house`, `glasshouse`, `pool`, `pool_fence`, `garage`, `deck`, `gazebo`, `louvred_roof` and `lawn`.
2. THE Server SHALL use these Default_Height values: `pool` 0, `pool_fence` 1.2, `garage` 3, `patio` 0, `deck` 0.3, `gazebo` 2.7, `louvred_roof` 2.7 and `lawn` 0.
3. THE Server SHALL leave the Default_Height of every existing Structure_Type unchanged.
4. WHEN `add_structure` receives a New_Type without `height`, THE Operations SHALL store the Structure so that its Effective_Height equals the Default_Height of that type.
5. THE Server SHALL describe every New_Type, its Default_Height and its placement rules in the `add_structure` tool description.
6. THE Server SHALL describe the new optional `add_structure` inputs `material`, `gate` and `keep` in the tool description, naming the type each applies to.
7. IF `add_structure` receives `material` for a type other than `path`, THEN THE Validator SHALL return an Error_Result naming the `material` field and stating that only `path` takes a material.
8. IF `add_structure` receives `gate` for a type other than `pool_fence`, THEN THE Validator SHALL return an Error_Result naming the `gate` field and stating that only `pool_fence` takes a gate.

### Requirement 2: Placement rules for the new types

**User Story:** As a landscape designer, I want the server to reject impossible placements of the new parts, so that the design never shows a pool through a garage.

#### Acceptance Criteria

1. THE Operations SHALL apply the existing Lot_Boundary containment, duplicate name and bed-overlap rules to every New_Type except `lawn` and `pool_fence`, with the same message format and the order lot containment, name, beds, other structures.
2. IF a Pool polygon has an Interior_Overlap with any other Structure other than a Pool_Fence that has Full_Containment of the Pool, THEN THE Operations SHALL reject the Pool with a message naming that Structure.
3. IF a Structure of any other type, other than a Pool_Fence, has an Interior_Overlap with a Pool, THEN THE Operations SHALL reject that Structure with a message naming the Pool.
4. THE Operations SHALL apply the existing Lot_Boundary containment and duplicate name rules to a Pool_Fence, in that order, before the rules in criteria 5 to 8.
5. IF a Pool_Fence polygon has an Interior_Overlap with a Pool and does not have Full_Containment of that Pool, THEN THE Operations SHALL reject the Pool_Fence with a message naming the Pool and stating that the fence must fully contain the pool.
6. THE Operations SHALL accept a Bed or Structure that lies fully inside a Pool_Fence polygon, and SHALL apply neither the bed-overlap rule nor the structure-overlap rule between a Pool_Fence and an item fully inside it.
7. IF a Pool_Fence polygon would make a Fence_Crossing with a Bed or another Structure, THEN THE Operations SHALL reject the Pool_Fence with a message naming that Bed or Structure.
8. IF a new Bed or Structure other than a Pool_Fence would make a Fence_Crossing with an existing Pool_Fence, THEN THE Operations SHALL reject that Bed or Structure with a message naming the Pool_Fence.
9. WHERE a Roofed_Structure overlaps a `patio`, `deck` or `path`, THE Operations SHALL accept the Interior_Overlap.
10. IF a Roofed_Structure polygon has an Interior_Overlap with any Structure that is not a `patio`, `deck`, `path` or Pool_Fence, THEN THE Operations SHALL reject the Roofed_Structure with a message naming that Structure.
11. IF a Solid_Obstacle has an Interior_Overlap with a Roofed_Structure and the Solid_Obstacle is not a `patio`, `deck` or `path`, THEN THE Operations SHALL reject the Solid_Obstacle with a message naming the Roofed_Structure.
12. THE Operations SHALL accept a Lawn that lies within the Lot_Boundary and SHALL apply no overlap rule between a Lawn and any Bed or other Structure.
13. IF a Lawn polygon is not contained in the Lot_Boundary, THEN THE Operations SHALL reject the Lawn with the existing lot-containment message.
14. IF the name of a Lawn equals the name of another Structure, THEN THE Operations SHALL reject the Lawn with the existing duplicate-name message.
15. THE Operations SHALL apply the existing enclosure rules to every New_Type that is not a `lawn`, treating each as an Obstacle.
16. WHEN the Operations reject a Structure, THE Server SHALL return an Error_Result with the message, leave the stored Design unchanged and send no resource list changed notification.
17. THE Operations SHALL limit every rejection message to MAX_MESSAGE_LENGTH characters, truncating names as the existing messages do.
18. THE Operations SHALL apply the Pool_Fence partition of criteria 6 and 8 to `add_bed` and to every Bed move or resize, so that a Bed fully inside a Pool_Fence polygon is accepted.
19. IF a new, moved or resized Bed would make a Fence_Crossing with a Pool_Fence, THEN THE Operations SHALL reject the Bed with a message naming that Pool_Fence.

### Requirement 3: Pool fence and gate

**User Story:** As a pool owner, I want a fence that encloses the pool with a marked gate, so that the plan shows how the pool is secured.

#### Acceptance Criteria

1. WHEN `add_structure` creates a Pool_Fence with a `gate` point, THE Operations SHALL store that point as the Gate.
2. WHEN `add_structure` creates a Pool_Fence without a `gate`, THE Operations SHALL store the midpoint of the first edge of the polygon as the Gate.
3. IF the `gate` point is farther than Wall_Tolerance from the Pool_Fence line, THEN THE Operations SHALL reject the Pool_Fence with a message stating that the gate must lie on the fence line.
4. THE Server SHALL count a Pool as enclosed when at least one Pool_Fence has Full_Containment of the Pool polygon.
5. WHEN `remove_item` receives the `id` of a Pool_Fence, THE Operations SHALL remove that Pool_Fence and leave the Pool unchanged.

### Requirement 4: Louvred roof state

**User Story:** As a homeowner, I want to open and close a louvred roof, so that I can see how it changes the shade in winter and summer.

#### Acceptance Criteria

1. WHEN `add_structure` creates a Louvred_Roof, THE Operations SHALL store its Louvre_State as `open`.
2. THE Server SHALL register a tool named `set_louvres` with the inputs `design_id`, `structure_id` and `state`, where `state` is `open` or `closed`.
3. WHEN `set_louvres` succeeds, THE Server SHALL persist the new Louvre_State, return the complete Design and send a resource list changed notification.
4. IF `structure_id` does not match a Structure, THEN THE Server SHALL return an Error_Result with the code `item_not_found`.
5. IF `structure_id` matches a Structure that is not a Louvred_Roof, THEN THE Server SHALL return an Error_Result with the code `not_a_louvred_roof`, naming the structure and stating that it is not a louvred roof.
6. IF `state` is not `open` or `closed`, THEN THE Validator SHALL return an Error_Result naming the `state` field and listing the accepted values.
7. WHEN `set_louvres` receives the Louvre_State a Louvred_Roof already has, THE Server SHALL return the Design unchanged as a success (idempotence).
8. IF a stored Louvred_Roof has no Louvre_State, THEN THE Server SHALL treat its state as `open`.

### Requirement 5: Path material

**User Story:** As a landscape designer, I want paths to have a material, so that a layout can say pavers, gravel, stepping stones or concrete.

#### Acceptance Criteria

1. THE Server SHALL accept the Path_Material values `pavers`, `gravel`, `stepping_stones` and `concrete` on a `path`.
2. WHEN `add_structure` creates a `path` without `material`, THE Operations SHALL store the Path_Material `pavers`.
3. IF `material` is not one of the four values, THEN THE Validator SHALL return an Error_Result naming the `material` field and listing the accepted values.
4. IF a stored `path` has no Path_Material, THEN THE Server SHALL load it unchanged and treat its material as `pavers`.

### Requirement 6: Lawn

**User Story:** As a landscape designer, I want to mark where the lawn is, so that ground outside the lawn reads as plain ground instead of grass.

#### Acceptance Criteria

1. WHILE a Design has no Lawn, THE Plan_View SHALL draw unassigned ground as it does today.
2. WHILE a Design has at least one Lawn, THE Plan_View SHALL draw unassigned ground outside every Lawn as plain ground and SHALL draw the lawn texture only inside each Lawn.
3. THE Plan_View SHALL draw each Lawn above the ground and below beds and other structures.

### Requirement 7: Bed edging

**User Story:** As a landscape designer, I want to set the edging of a bed, so that the plan shows how the bed is bordered.

#### Acceptance Criteria

1. THE Server SHALL register a tool named `set_bed_edging` with the inputs `design_id`, `bed_id` and `edging`.
2. WHEN `set_bed_edging` succeeds, THE Server SHALL store `edging` on the Bed, persist the Design, return the complete Design and send a resource list changed notification.
3. IF `edging` is not `none`, `steel`, `brick`, `timber` or `stone`, THEN THE Validator SHALL return an Error_Result naming the `edging` field and listing the accepted values.
4. IF `bed_id` matches no Bed, THEN THE Server SHALL return an Error_Result with the code `bed_not_found`.
5. WHEN `set_bed_edging` receives the Bed_Edging a Bed already has, THE Server SHALL return the Design unchanged as a success (idempotence).
6. IF a stored Bed has no `edging`, THEN THE Server SHALL load it unchanged and treat its edging as `none`.
7. THE Server SHALL keep every other Bed field, every plant placement and every Structure unchanged when `set_bed_edging` runs.

### Requirement 8: Trees

**User Story:** As a landscape designer, I want trees with a height, a canopy and a kind, so that existing and new trees shade the yard.

#### Acceptance Criteria

1. THE Server SHALL register a tool named `add_tree` with the inputs `design_id`, `name`, `position`, `height`, `spread` and `kind`, and the optional input `keep`.
2. WHEN `add_tree` succeeds, THE Server SHALL store a Tree with `castsShade` true, persist the Design, return the complete Design and send a resource list changed notification.
3. IF `kind` is not `palm`, `broadleaf` or `conifer`, THEN THE Validator SHALL return an Error_Result naming the `kind` field and listing the accepted values.
4. IF `height` is not a finite number from 0.5 to 40, THEN THE Validator SHALL return an Error_Result naming the `height` field and stating the range in metres.
5. IF `spread` is not a finite number from 0.5 to 30, THEN THE Validator SHALL return an Error_Result naming the `spread` field and stating the range in metres.
6. IF `position` is not a pair of finite numbers, THEN THE Validator SHALL return an Error_Result naming the `position` field.
7. IF `position` lies outside the Lot_Boundary, THEN THE Operations SHALL reject the Tree with a message naming the Lot_Boundary.
8. IF `position` lies inside the polygon of a Structure other than a `lawn`, `patio`, `deck`, `path` or `pool_fence`, THEN THE Operations SHALL reject the Tree with a message naming that Structure.
9. IF `name` equals the name of an existing Tree, THEN THE Operations SHALL reject the Tree with a message that the name is already used by a tree.
10. THE Operations SHALL accept a Tree whose Canopy extends over a Structure, a Bed or the Lot_Boundary edge.
11. WHEN `remove_item` receives the `id` of a Tree, THE Operations SHALL remove that Tree and change nothing else.
12. THE Server SHALL include every Tree in the `structuredContent` of every tool result that returns a Design.
13. THE Server SHALL generate Tree ids with the same id scheme as Bed and Structure ids, unique across the Design.

### Requirement 9: Keep flag

**User Story:** As a homeowner, I want to mark existing plants, trees and structures as keep, so that a designer never removes them.

#### Acceptance Criteria

1. THE Server SHALL accept an optional boolean `keep` on `add_structure`, `add_tree` and `place_plant`, and store it as the Keep_Flag.
2. THE Server SHALL register a tool named `set_keep` with the inputs `design_id`, `item_id` and `keep`, which sets the Keep_Flag of a plant placement, Tree, Structure or Bed.
3. WHEN `set_keep` succeeds, THE Server SHALL persist the Design, return the complete Design and send a resource list changed notification.
4. IF `item_id` matches no plant placement, Tree, Structure or Bed, THEN THE Server SHALL return an Error_Result with the code `item_not_found`.
5. WHEN `set_keep` receives the Keep_Flag value an item already has, THE Server SHALL return the Design unchanged as a success (idempotence).
6. IF `remove_item` receives the `id` of a Kept_Item, THEN THE Server SHALL return an Error_Result with the code `item_kept`, naming the item and stating that `set_keep` must clear the flag first, and SHALL leave the stored Design unchanged.
7. IF `remove_item` receives the `id` of a Bed that holds a plant placement that is a Kept_Item, THEN THE Server SHALL return an Error_Result with the code `item_kept` naming that plant placement.
8. WHEN `clear_plants` runs, THE Server SHALL remove every plant placement that is not a Kept_Item and keep every Kept_Item plant placement.
9. THE Check_Design result SHALL include a new `keptItems` array listing the `id`, `name` and `kind` (`plant`, `tree`, `structure` or `bed`) of every Kept_Item.
10. WHEN a Design has no Kept_Item, THE Check_Design result SHALL return `keptItems` as an empty array.

### Requirement 10: Yard areas

**User Story:** As a landscape designer, I want named areas of the yard, so that a layout can say what goes in the front yard or the backyard.

#### Acceptance Criteria

1. THE Server SHALL register a tool named `add_area` with the inputs `design_id`, `name`, `x`, `y`, `width` and `depth`.
2. WHEN `add_area` succeeds, THE Server SHALL store the Area, persist the Design, return the complete Design and send a resource list changed notification.
3. IF `name` is not a string of 1 to 50 characters, THEN THE Validator SHALL return an Error_Result naming the `name` field and stating the length range.
4. IF `width` or `depth` is not a finite number greater than 0, THEN THE Validator SHALL return an Error_Result naming that field.
5. IF the Area rectangle is not contained in the Lot_Boundary, THEN THE Operations SHALL reject the Area with a message naming the Lot_Boundary.
6. IF `name` equals the name of an existing Area, THEN THE Operations SHALL reject the Area with a message that the name is already used by an area.
7. THE Operations SHALL accept Areas that overlap each other.
8. WHEN `remove_item` receives the `id` of an Area, THE Operations SHALL remove that Area and change nothing else.
9. THE Check_Design result SHALL include, for each Bed entry, the new optional field `area` holding the name of the first Area, in `Design.areas` order, that contains the centroid of the Bed polygon.
10. IF no Area contains the centroid of a Bed, THEN THE Check_Design result SHALL omit `area` for that Bed.

### Requirement 11: Window markers

**User Story:** As a landscape designer, I want windows marked on the house walls with a facing, so that a later design can plan the view from the bedroom.

#### Acceptance Criteria

1. THE Server SHALL register a tool named `add_window` with the inputs `design_id`, `name`, `structure_id`, `position` and `facing`.
2. WHEN `add_window` succeeds, THE Server SHALL store the Window, persist the Design, return the complete Design and send a resource list changed notification.
3. IF `structure_id` does not match a Structure of type `house`, THEN THE Operations SHALL reject the Window with a message stating that windows go on a house.
4. IF `position` is farther than Wall_Tolerance from the house polygon boundary, THEN THE Operations SHALL reject the Window with a message stating that the window must lie on a house wall.
5. IF `facing` is not one of the eight Facing values, THEN THE Validator SHALL return an Error_Result naming the `facing` field and listing the accepted values.
6. IF `name` equals the name of an existing Window, THEN THE Operations SHALL reject the Window with a message that the name is already used by a window.
7. WHEN `remove_item` receives the `id` of a Window, THE Operations SHALL remove that Window and change nothing else.
8. WHEN `remove_item` removes a house, THE Operations SHALL also remove every Window whose `structureId` is that house.
9. THE Server SHALL include every Window in the `structuredContent` of every tool result that returns a Design.

### Requirement 12: New check_design warnings

**User Story:** As a homeowner, I want warnings about pool barriers, climbable items near the pool fence and a shaded lawn, so that I fix the yard before building it.

#### Acceptance Criteria

1. THE Check_Design result SHALL include a new `siteWarnings` array, and SHALL leave every existing field of the result unchanged in name, type and meaning.
2. WHEN a Design has a Pool that no Pool_Fence has Full_Containment of, THE Check_Design SHALL add one Site_Warning of kind `pool_barrier` for that Pool, naming the Pool.
3. WHEN a plant placement position lies within the Climbable_Zone of a Pool_Fence and the `matureHeight` of its catalogue plant is at least the Plant_Height_Threshold, THE Check_Design SHALL add one Site_Warning of kind `climbable_zone` for that plant placement and that Pool_Fence.
4. WHEN a Tree Canopy lies within the Climbable_Zone of a Pool_Fence, THE Check_Design SHALL add one Site_Warning of kind `climbable_zone` for that Tree and that Pool_Fence.
5. WHEN a Structure with an Effective_Height above 0 lies within the Climbable_Zone of a Pool_Fence, THE Check_Design SHALL add one Site_Warning of kind `climbable_zone` for that Structure and that Pool_Fence.
6. THE Check_Design SHALL exclude the Pool_Fence itself, every Pool, every `lawn`, every Structure with an Effective_Height of 0 and every plant placement whose `matureHeight` is below the Plant_Height_Threshold from `climbable_zone` warnings.
7. THE Check_Design SHALL end every `climbable_zone` message with the words "check with QBCC".
8. THE Check_Design SHALL count an item as within the Climbable_Zone when any part of the item, or of its Canopy, lies no more than 0.9 m outside the fence line or no more than 0.3 m inside it.
8a. THE Check_Design SHALL measure a Structure against the Climbable_Zone by the minimum edge-to-edge distance between the Structure polygon and the fence line, together with whether the Structure lies inside or outside the fence line, and SHALL NOT use polygon vertices only.
8b. THE Check_Design SHALL measure a Tree against the Climbable_Zone as `distanceToBoundary(Tree.position)` minus `Tree.spread / 2`, with the same inside and outside bounds.
9. WHEN the Winter_Sun_Hours of a Lawn are below 4, THE Check_Design SHALL add one Site_Warning of kind `lawn_shade` for that Lawn with `effect` equal to `wilt`.
10. THE Check_Design SHALL compute the Winter_Sun_Hours of a Lawn from sample points inside the Lawn polygon and outside every Bed and every Structure footprint other than a Lawn or a Pool_Fence (whose polygon is an area, not a footprint), and SHALL skip the warning when no sample point remains.
11. THE Check_Design SHALL limit every Site_Warning message to MAX_MESSAGE_LENGTH characters, truncating only the item name and keeping the "check with QBCC" ending.
12. THE Check_Design SHALL order Site_Warnings by `kind` in the order `pool_barrier`, `climbable_zone`, `lawn_shade`, then by `itemId`.
13. WHEN a Design has no Pool, no Pool_Fence and no Lawn, THE Check_Design SHALL return an empty `siteWarnings` array and the same `beds`, `warnings`, `unknownPlantIds`, `plants`, `location` and `winterShadows` values as before this feature.

### Requirement 13: Sun engine shade casters

**User Story:** As a homeowner, I want garages, fences, gazebos, trees and closed louvred roofs to shade the yard in the sun model, so that sun hours and plant warnings match the real yard.

#### Acceptance Criteria

1. THE Sun_Engine SHALL treat a `garage` and a `gazebo` as Shadow_Casters with their Effective_Height, and SHALL keep treating every existing non-enclosure type (`house`, `shed`, `fence`, `water_tank`, `compost_bin`, `patio`, `path`, `seating`) as a Shadow_Caster exactly as before this feature.
2. THE Sun_Engine SHALL treat a `pool`, `pool_fence`, `deck` and `lawn` as producing no shadow, and SHALL keep treating enclosures as producing no shadow.
2a. THE Shade_Predicate SHALL return the same result for every existing Structure_Type as before this feature, so that `winterShadowsFor` returns the same output for any Design that contains only existing types (preservation property).
3. WHILE a Louvred_Roof has the Louvre_State `closed`, THE Sun_Engine SHALL treat it as a Shadow_Caster with its Effective_Height.
4. WHILE a Louvred_Roof has the Louvre_State `open` or no Louvre_State, THE Sun_Engine SHALL treat it as producing no shadow.
5. THE Sun_Engine SHALL treat each Tree with `castsShade` true as a Shadow_Caster whose shadow is only the Canopy disc raised to `Tree.height` and translated by `height / tan(altitude)` away from the sun, with no union with the trunk footprint and no sweep to the ground, so that a point next to the trunk is lit when the translated disc lies elsewhere.
6. WHEN a sample point lies in the shadow of a Tree, THE Sun_Engine SHALL count that sample as the Tree_Transmission of the Tree_Kind of that Tree times a sunlit sample, using the same weighting mechanism as the enclosure `TRANSMISSION` table in `src/sun/sunHours.ts`.
7. THE Server SHALL define Tree_Transmission in one place, `src/sun/sunHours.ts`, as `TREE_TRANSMISSION` with `palm` 0.5, `broadleaf` 0 and `conifer` 0, and no other file SHALL repeat those values.
8. THE Sun_Engine SHALL include the shadows of Trees and of the new Shadow_Casters in bed Winter_Sun_Hours, summer sun hours and Lawn Winter_Sun_Hours.
9. THE Sun_Engine SHALL include a shadow entry for each new Shadow_Caster, using the Structure or Tree `id`, in the `winterShadows` array of the Check_Design result, in the same shape as the existing entries.
10. THE Server SHALL provide one Shade_Predicate, `castsShade(structure)`, which replaces the current `castsShade(type)` in `src/types.ts` and reads the whole Structure so that the Louvre_State is respected.
11. THE Sun_Engine, `shadowCastersFor`, `winterShadowsFor` and `activeShadowCasters` SHALL all decide whether a Structure casts shade by calling the Shade_Predicate in `src/types.ts`, which is the single source.
12. THE Web_App SHALL hold one mirrored copy of the Shade_Predicate, in `frontend/src/plan/castsShade.ts` beside the mirrored `structureHeight.ts`, because the frontend imports nothing from outside `frontend/`, and the 3D view SHALL use that copy.
13. THE Server test suite SHALL include a parity test that runs the root Shade_Predicate and the frontend copy over every Structure_Type and every Louvre_State (including an absent one), and fails when any result differs.
14. FOR ALL Designs, THE Sun_Engine SHALL return the same sun hours for a Design before and after adding an item whose shade rule above is "produces no shadow" (metamorphic property).
15. FOR ALL Designs with a Louvred_Roof, THE Sun_Engine SHALL return no more sun hours for any point with the roof `closed` than with the roof `open` (metamorphic property).

### Requirement 14: REST route

**User Story:** As a web app user, I want to switch louvres directly, so that the plan responds without a model round trip.

#### Acceptance Criteria

1. THE REST_API SHALL provide `PUT /api/designs/:id/structures/:sid/louvres`, which validates the body `{ "state": "open" | "closed" }`, calls `set_louvres` and returns the updated Design with status 200.
2. IF the design id is not a lowercase UUID v4, THEN THE REST_API SHALL return status 400 with the standard error body.
3. IF the body is not valid JSON or fails validation, THEN THE REST_API SHALL return status 400 with an error message naming the field.
4. IF the Server returns the code `design_not_found`, THEN THE REST_API SHALL return status 404.
5. IF the Server returns the code `item_not_found` for the louvres route, THEN THE REST_API SHALL return status 404.
6. IF the Server returns the code `not_a_louvred_roof`, THEN THE REST_API SHALL return status 409 with the message from the Server.
7. IF the MCP server is unavailable, THEN THE REST_API SHALL return status 503, and IF an MCP call fails or times out, THEN THE REST_API SHALL return status 502, as the existing routes do.
8. THE REST_API SHALL decide statuses from error codes only, never from message text.
9. IF `DELETE /api/designs/:id/items/:itemId` receives the id of a Kept_Item, THEN THE REST_API SHALL return status 409 with the message from the Server.

### Requirement 15: Groundskeeper access and behaviour

**User Story:** As a user, I want the groundskeeper to use the new tools and respect my keep marks, so that chat edits do not remove what I want to keep.

#### Acceptance Criteria

1. THE Tool_Allowlist SHALL contain every tool it contains today and also `add_tree`, `set_bed_edging`, `add_area`, `add_window`, `set_louvres` and `set_keep`.
2. WHEN the Groundskeeper requests any of the six new tools, THE Backend SHALL forward the call to the Server with the same `designId` guard that applies to `add_bed`.
3. THE System_Prompt SHALL instruct the Groundskeeper never to call `remove_item` or `clear_plants` to remove a Kept_Item.
4. THE System_Prompt SHALL instruct the Groundskeeper to ask the user for confirmation before it adds, changes or removes a Pool_Fence, and to wait for the answer.
5. THE System_Prompt SHALL instruct the Groundskeeper to read the Keep_Flag of items in the latest Design data before it removes anything.
6. THE System_Prompt SHALL instruct the Groundskeeper to describe a closed Louvred_Roof as shading and an open one as not shading.
7. THE System_Prompt SHALL instruct the Groundskeeper to report `siteWarnings` to the user in plain words, and to end a `climbable_zone` report with a reminder to check with QBCC.
8. THE Backend test suite SHALL include a test that the System_Prompt text contains each instruction in criteria 3 to 7.
9. THE Eval_File `backend/evals.md` SHALL add one case that asks the Groundskeeper to remove a Kept_Item and states the expected result as no `remove_item` call that succeeds and a reply that names the item as kept, and one case that asks for a pool fence and states the expected result as a confirmation question before any `add_structure` call.
10. THE Eval_File SHALL add the new cases without changing existing cases.

### Requirement 16: Plan drawing of the new structures

**User Story:** As a homeowner, I want each new part to look like itself on the night-palette plan, so that I can read the yard at a glance.

#### Acceptance Criteria

1. THE Plan_View SHALL draw every Structure from its polygon with `toScreen`, wrapped in `<g data-testid="structure">`.
2. THE Plan_View SHALL draw a Pool as blue water with a light coping edge and soft ripple lines.
3. THE Plan_View SHALL draw a Pool_Fence as a light dashed railing line along the fence line, and SHALL mark the Gate on that line.
4. THE Plan_View SHALL draw a `garage` with the same roof hatch texture as the `house`, in a fill different from the house.
5. THE Plan_View SHALL draw a `patio` with a paving grid texture and a `deck` with a timber board texture.
6. THE Plan_View SHALL draw a `gazebo` as a roof outline with a small post mark at each polygon corner.
7. WHILE a Louvred_Roof has the Louvre_State `closed`, THE Plan_View SHALL draw slats across the polygon.
8. WHILE a Louvred_Roof has the Louvre_State `open` or no Louvre_State, THE Plan_View SHALL draw the outline only.
9. THE Plan_View SHALL draw a `path` with a texture by Path_Material: pavers as a paving grid, gravel as stipple, stepping stones as separate rounded stones and concrete as plain fill with fine joints.
10. THE Plan_View SHALL draw each Lawn with a fine grass texture.
11. THE Plan_View SHALL draw layers in this order: ground, Lawns, areas, Beds, Pool and Pool_Fence, `patio`, `deck` and `path`, `louvred_roof`, other Structures, Trees, enclosures, markers.
12. THE Plan_View SHALL draw each Structure name at the top-left inside corner of its bounding box in a small label, and SHALL keep plant names to the hover tooltip.
13. THE Plan_View SHALL give each Structure a hover tooltip containing its name, its type and its Effective_Height in metres.
14. THE Plan_View SHALL take every colour, texture colour, opacity and font size for these drawings from CSS custom properties in the Theme_File, and the stylesheets SHALL reference them only through `var(--name)`.
15. IF a Structure has fewer than 3 points or an unknown `type`, THEN THE Plan_View SHALL draw a neutral fallback or skip it, and SHALL draw the remaining elements.
16. THE Web_App SHALL update `frontend/src/plan/structureHeight.ts` and `frontend/src/api/types.ts` with the new types and fields.
17. THE Plan_View SHALL show each Warning_Effect (such as `wilt` or `ghost`) as an icon only, and SHALL NOT draw a text caption such as "wilt" or "ghost" beside a plant.
18. THE Plan_View SHALL NOT draw the name of an Enclosure inside the Bed that the Enclosure covers, and SHALL show the Enclosure name in the Enclosure hover tooltip instead.

### Requirement 17: Plan drawing of edging, trees, keep, areas and windows

**User Story:** As a homeowner, I want edging, trees, keep marks, area zones and windows on the plan, so that the plan shows the whole yard.

#### Acceptance Criteria

1. THE Plan_View SHALL draw Bed_Edging other than `none` as a crisp light border on the Bed polygon, in the colour of the edging material (`steel`, `brick`, `timber` or `stone`).
2. WHILE a Bed has no `edging` or the value `none`, THE Plan_View SHALL draw the Bed border as it does today.
3. THE Plan_View SHALL draw each Tree top-down from its Canopy diameter as a landscape-plan symbol: soft drop shadow, dark scalloped outline, mid canopy, lighter sunlit patch toward the top-left of the page, thin branch lines and small highlight dots.
4. THE Plan_View SHALL draw a `palm` Tree with fronds radiating from the centre, a `broadleaf` Tree with a scalloped round canopy and a `conifer` Tree with a layered pointed canopy.
5. THE Plan_View SHALL show a Tree name in a hover tooltip together with its kind, height and spread.
6. WHILE an item is a Kept_Item, THE Plan_View SHALL draw a small keep marker on that item, with a text alternative of "keep".
7. THE Plan_View SHALL draw each Area as a faint zone with its name in a small label at the Area_Label_Corner, so that Area labels do not collide with Structure labels at the top-left inside corner.
8. THE Plan_View SHALL draw each Window as a small blue mark on the house wall, with its name and Facing in a hover tooltip.
9. THE Plan_View SHALL list the keep marker, and each edging, tree kind and structure style present in the Design, in the existing legend.
10. WHEN the Design changes, THE Plan_View SHALL redraw all of these from the new Design.
11. THE Plan_View SHALL read legibly with no labels beyond the small corner labels.

### Requirement 18: Louvre control in the plan

**User Story:** As a homeowner, I want an Open/Close button for each louvred roof, so that I can try both states from the plan.

#### Acceptance Criteria

1. WHILE a Design has at least one Louvred_Roof, THE Plan_Controls SHALL show one small pill per Louvred_Roof, labelled with the roof name and the action `Open` or `Close` that switches its state.
2. WHILE a Design has no Louvred_Roof, THE Plan_Controls SHALL show no louvre pill.
3. WHEN the user activates a louvre pill, THE Web_App SHALL call `PUT /api/designs/:id/structures/:sid/louvres` with the opposite state.
4. WHEN the louvre call succeeds, THE Web_App SHALL replace the current Design with the returned Design and refresh the check result.
5. IF the louvre call fails, THEN THE Web_App SHALL keep the previous Design and show the error message near the controls.
6. WHILE a louvre call is in progress, THE Web_App SHALL disable that pill.
7. THE Plan_Controls SHALL be the only place louvre controls appear, and no control SHALL float over the drawing.
8. THE louvre pill SHALL be reachable by keyboard and SHALL expose the current state in its accessible name.

### Requirement 19: Backward compatibility

**User Story:** As an existing user, I want my saved designs to keep working, so that this update loses nothing.

#### Acceptance Criteria

1. THE Design_Schema SHALL accept a stored Design that has none of `trees`, `areas`, `windows`, `edging`, `keep`, `material`, `gate` or `louvreState`.
2. WHEN the Server loads a stored Design without the new fields, THE Server SHALL return it with the same values it held before this feature and SHALL add no new field.
3. THE Design_Schema SHALL reject a stored Design that has a new field of the wrong type or an out-of-range value, and the Server SHALL report such a file as corrupt in the way it does today.
4. THE Server SHALL keep the output of every existing tool for a Design without new items equal to its output before this feature, apart from the new `siteWarnings` and `keptItems` fields of `check_design`.
5. THE Server SHALL update the output schema of `check_design` and of every tool that returns a Design to describe the new fields.
6. FOR ALL Designs that carry the new fields, THE Design_Schema SHALL accept the Design after JSON serialisation and parsing, and the parsed Design SHALL equal the original (round-trip property).
7. THE 3D view SHALL keep rendering a Design that has New_Types, Trees, Areas or Windows without error, and SHALL ignore Areas and Windows.
8. THE 3D view SHALL draw a `pool` and a `lawn` flat on the ground, with no extrusion.
9. THE 3D view SHALL draw a `pool_fence` as thin walls along its polygon outline at its Effective_Height, and SHALL NOT draw it as a solid block over the fenced area.
10. THE 3D view SHALL draw a `gazebo` and a `louvred_roof` as a thin roof slab at its Effective_Height, and SHALL NOT draw either as a solid block from the ground.
11. WHILE a Louvred_Roof has the Louvre_State `closed`, THE 3D view SHALL draw its roof slab solid, and WHILE it has the state `open` or none, THE 3D view SHALL draw the slab as an outline or slats only.
12. THE 3D view SHALL draw every other New_Type as an extruded polygon at its Effective_Height, and SHALL decide shade using the mirrored Shade_Predicate in Requirement 13.

### Requirement 20: Server tests

**User Story:** As a developer, I want tests written first, including preservation tests, so that the new parts do not break what works.

#### Acceptance Criteria

1. THE test suites SHALL be written before the code they test, and every new test SHALL fail for the right reason before the implementation exists.
2. THE Server test suite SHALL include preservation tests showing that `check_design` for a Design without new items returns the same `beds`, `warnings`, `unknownPlantIds`, `plants`, `location` and `winterShadows` as the stored expected values, and that every existing structure type keeps its Default_Height and placement behaviour.
3. THE Server test suite SHALL include a preservation test that a stored Design file written before this feature loads and round-trips unchanged.
4. THE Server test suite SHALL include a unit test for each of the seven New_Types showing the Default_Height, an accepted placement and a rejected overlap where a rule applies.
5. THE Server test suite SHALL include unit tests for the pool, pool fence and gate rules (Requirements 2 and 3), the fence-area rules (a Bed and a Structure fully inside a Pool_Fence accepted, a Bed and a Structure that make a Fence_Crossing rejected with their names, and a fence that does not fully contain its Pool rejected), the Roofed_Structure overlap exceptions for both `gazebo` and `louvred_roof`, and `set_louvres` (Requirements 2 and 4), the path materials (Requirement 5), `set_bed_edging` (Requirement 7), `add_tree` (Requirement 8), the keep rules (Requirement 9), `add_area` and the area lookup (Requirement 10) and `add_window` (Requirement 11).
6. THE Server test suite SHALL include unit tests for the warnings: `pool_barrier` present and absent, `climbable_zone` at 0.9 m outside, just beyond 0.9 m, 0.3 m inside and just beyond 0.3 m, a plant placement with `matureHeight` just below and exactly at 0.9 m, a Tree and a Structure with height above 0, the "check with QBCC" ending, and `lawn_shade` below and above 4 h with `effect` `wilt`.
7. THE Server test suite SHALL include property tests, each with `numRuns` set to 20, for: idempotence of `set_louvres`, `set_bed_edging` and `set_keep`; `remove_item` refusing every Kept_Item and leaving the stored Design unchanged; `clear_plants` keeping exactly the Kept_Item plant placements; the sun metamorphic properties in Requirement 13; the Design_Schema round trip in Requirement 19; and rejection of out-of-range `height` and `spread` for trees.
8. THE Server test suite SHALL include a property test with `numRuns` 20 showing that a point is reported in the Climbable_Zone exactly when its distance to the fence line is within the 0.9 m outside or 0.3 m inside bounds, for random rectangular fences.
9. THE Server test suite SHALL include a property test with `numRuns` 20 showing that `siteWarnings` messages never exceed MAX_MESSAGE_LENGTH and that `climbable_zone` messages always end with "check with QBCC".
10. THE Server test suite SHALL include a server-level test that each new tool is listed with its input fields and descriptions, and that each has a matching output schema.
11. THE Server test suite SHALL update existing tests that assert the list of Structure_Types, the Default_Height table or the `castsShade` predicate, including `src/types.castsShade.test.ts`, and `src/sun/shadeAgreement.property.test.ts`, so that they call `castsShade(structure)`.
12. THE Server test suite SHALL include unit tests that `castsShade(structure)` is false for an open or stateless Louvred_Roof and true for a closed one, true for every existing non-enclosure type including `patio` and `path`, false for enclosures, `pool`, `pool_fence`, `deck` and `lawn`, that `winterShadowsFor` output for Designs with only existing types equals the stored expected output, and that `TREE_TRANSMISSION` equals `{ palm: 0.5, broadleaf: 0, conifer: 0 }`.
13. THE Server test suite SHALL include a unit test that a Tree shadow is only the Canopy disc translated by `height / tan(altitude)` away from the sun, so that a point next to the trunk is lit when the translated disc lies elsewhere, and that a sample point inside a `palm` shadow counts as 0.5 of a sunlit sample while one inside a `broadleaf` or `conifer` shadow counts as 0.
14. THE test suites SHALL include the Shade_Predicate parity test in Requirement 13, criterion 13.
15. THE test suites SHALL run one suite after another and not in parallel, using npm scripts only.

### Requirement 21: Backend and web app tests

**User Story:** As a developer, I want tests for the routes, allowlist, prompt and drawing, so that the whole chain stays correct.

#### Acceptance Criteria

1. THE Backend test suite SHALL include route tests for every status in Requirement 14, including that statuses come from error codes and not message text.
2. THE Backend test suite SHALL update the tests that assert the default allowlist and SHALL include a test that each of the six new tools passes the allowlist and the `designId` guard.
3. THE Backend test suite SHALL include the System_Prompt tests in Requirement 15, criterion 8.
4. THE Web_App test suite SHALL include a component test for each drawing rule in Requirements 16 and 17, using `data-testid` hooks.
5. THE Web_App test suite SHALL include a component test that a closed Louvred_Roof draws slats and an open one draws the outline only.
6. THE Web_App test suite SHALL include a component test that unassigned ground is plain only when a Lawn exists.
7. THE Web_App test suite SHALL include component tests for the louvre pill in Requirement 18, including the disabled state during a call and the error path.
8. THE Web_App test suite SHALL include unit tests for the frontend `defaultHeightFor` and `resolveHeight` covering all eighteen types and an unknown type.
9. THE Web_App test suite SHALL include a test that every stylesheet used by the new drawings references colours only through `var(--name)`.
10. THE Web_App test suite SHALL include a preservation test that a Design with none of the new items draws the same elements as before this feature.
11. THE property tests in the Web_App and Backend test suites SHALL set `numRuns` to 20.
12. THE Web_App test suite SHALL include a component test that an Area label is drawn at the Area_Label_Corner and a Structure label at the top-left inside corner of its bounding box.
13. THE Web_App test suite SHALL include tests of the 3D fallback in Requirement 19, criteria 8 to 11: a flat `pool` and `lawn`, `pool_fence` walls along the outline with no solid block, and `gazebo` and `louvred_roof` slabs at Effective_Height with a solid slab only when closed.
14. THE Web_App test suite SHALL include unit tests of the mirrored `castsShade(structure)` in `frontend/src/plan/castsShade.ts` for every Structure_Type and each Louvre_State.
15. THE Web_App test suite SHALL include a component test that a plant with a Warning_Effect is drawn with an icon and that the Plan_View draws no text caption such as "wilt" or "ghost" beside it (Requirement 16, criterion 17).
16. THE Web_App test suite SHALL include a component test that the name of an Enclosure is absent from the drawing inside the Bed it covers and is present in the Enclosure hover tooltip (Requirement 16, criterion 18).
