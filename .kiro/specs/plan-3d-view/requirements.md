# Requirements Document

## Introduction

This spec adds a view-only 3D version of the current design. The user switches to it from the 2D Plan_View. It shows the same yard, the same warnings and the real sun, and it never changes the design. The visual reference is `docs/hallowed-grounds-3d-sketch.html`, which loads Three.js r128 from a CDN. This spec uses the `three` npm package instead.

The core of the spec is a pure Scene_Builder, `buildScene(design, checkResult, season) -> SceneSpec`, that has no Three.js import and can be unit- and property-tested without WebGL. A thin Three_Layer renders the SceneSpec. All sizes and sun directions come from the server in extra, backward-compatible `check_design` fields, so the browser does no height, size or compass maths.

The 3D view draws the same elements as the 2D plan: beds, structures (including the landscape-elements types pool, pool fence, garage, deck, gazebo, louvred roof and lawn), bed edging, trees and palms, windows and plants. It uses the same palette, materials and plant forms as 2D, per the visual-style rule ("3D: same palette, materials and plant forms as 2D"). It offers two fixed camera presets: a Hero_View of the whole lot and a "From the bedroom" view from a window marker.

The time budget is about 5 hours. Items marked **(Stretch)** are outside that budget and are built only after every core requirement is done.

## Dependencies and Order

This spec depends on four earlier, committed specs.

- **plan-visuals** and **plan-visuals-polish**: the plant `form` field, `formFor`, the plant symbols, the textures and the Theme_File tokens that 3D reuses.
- **landscape-elements**: the structure types `pool`, `pool_fence`, `garage`, `deck`, `gazebo`, `louvred_roof` and `lawn`; the Structure fields `louvreState` (`open` or `closed`), `gate`, `material` and `keep`; the Bed field `edging` (`none`, `steel`, `brick`, `timber`, `stone`); the Design arrays `trees` (Tree with `kind` `palm`, `broadleaf` or `conifer`), `areas` and `windows` (Window with `structureId`, `position` and compass `facing`); the mirrored `castsShade(structure)` and `structureHeight.ts` in `frontend/src/plan/`; and the `siteWarnings` and `keptItems` fields of `check_design`.
- **designer**: adds no type, field or `check_design` field that 3D uses. It adds `Design.brief`, the Draft and Layout tools and the sun map, which 3D ignores. The designer fixture "My yard" (`src/fixtures/myYard.ts`) has a house, a garage, a new room with two windows, a pool with a fence and kept palms. The 3D view MUST render it without error.

Order:

1. Implementation tasks for this spec MUST NOT start until landscape-elements and designer have finished implementation and `npm test`, `npm run typecheck` and `npm run build` pass in the root, `backend/` and `frontend/`.
2. Writing this requirements document and the design document is not implementation.

## Glossary

- **Frontend**: The React app in `frontend/`.
- **MCP_Server**: The MCP tool server in the root `src/`.
- **Backend**: The Hono server in `backend/`. It forwards the `check_design` result unchanged.
- **Design**: The current design, with `lotBoundary`, `structures`, `beds`, `plantPlacements`, `northAngle`, `postcode`, `hasPets` and the optional arrays `trees`, `areas` and `windows`, in the wire shape of `frontend/src/api/types.ts`.
- **Tree**: An entry of `Design.trees` with `id`, `name`, `position` ([x, y] metres), `height` (metres), `spread` (canopy diameter in metres), `kind` (`palm`, `broadleaf` or `conifer`), `castsShade` (always true) and optional `keep`. A Tree is not a plant placement: it has no `plantId`, no `bedId` and no catalogue entry, so it has no Warning and no entry in `checkResult.plants`.
- **Window**: An entry of `Design.windows` with `id`, `name`, `structureId` (a house), `position` ([x, y] metres on the house wall) and `facing` (a compass `Facing`: `north`, `north_east`, `east`, `south_east`, `south`, `south_west`, `west` or `north_west`).
- **Plan_View**: The 2D SVG plan in `frontend/src/plan/PlanView.tsx`.
- **View_Toggle**: The 2D / 3D control on the Plan_View area that switches between the Plan_View and the Scene_View.
- **Scene_View**: The 3D view of the current Design, made of the Three_Layer and its controls.
- **Check_Result**: The JSON returned by `GET /api/designs/:id/check`, which is the output of `check_design`.
- **Warning**, **Warning_Kind**, **Effect**, **warningToEffect**, **Warnings_Panel**, **Theme_File**, **Reduced_Motion_Setting**: As defined in the haunted-ui spec. The Warning_Kinds are `scorch`, `sulk`, `crowding`, `pet_toxic`, `pet_unlisted`, `possum`. The Effects are `skull`, `bang`, `wilt`, `ghost`, `eyes`.
- **Season**: `summer` or `winter`. The dates come from `defaultAnalysisDates` (summer is its first date and winter its third), never hard-coded.
- **Landscape_Element**: One of the parts defined by landscape-elements: a Structure of type `pool`, `pool_fence`, `garage`, `deck`, `gazebo`, `louvred_roof` or `lawn`; the Bed field `edging`; a Tree; or a Window.
- **Louvre_State**: The optional `Structure.louvreState` of a `louvred_roof`, `open` or `closed`. An absent value means `open`.
- **Edging_Material**: The `Bed.edging` value `steel`, `brick`, `timber` or `stone`. The values `none` and absent mean no edging.
- **formFor**: The shared pure function `formFor(form, category)` in `frontend/src/plants/symbolFor.ts`. It returns the symbol form (`canopy`, `flowering`, `herb`, `strappy`, `groundcover` or `fern`) of a plant. The 3D view passes `checkResult.plants[plantId].form` and never uses a category.
- **castsShade**: The function `castsShade(structure)` in `src/types.ts`, mirrored in `frontend/src/plan/castsShade.ts`, which takes a whole Structure (`type` and `louvreState`). It returns false for `netted_enclosure`, `shade_house`, `glasshouse`, `pool`, `pool_fence`, `deck` and `lawn`. It returns true for a `louvred_roof` only when its Louvre_State is `closed`, and true for every other type, including `gazebo`, `garage`, `patio`, `path` and `seating`.
- **plantFillFor**: The function `plantFillFor` in `frontend/src/plants/plantFill.ts` that chooses a plant's single fill (`brown`, `ghost` or `normal`) from its Warning kinds.
- **Camera_Preset**: A fixed camera position and target, a pure function of the Design and Check_Result. The two presets are Hero_View and Bedroom_View.
- **Bedroom_View**: The "From the bedroom" Camera_Preset, placed at a Window_Marker and looking out along the window's Page_Angle from Window_Views.
- **Window_Marker**: An entry of `Design.windows`. The Design has no "bedroom" field, so the Frontend treats every Window as a possible viewpoint and names the preset "From the bedroom" in the user interface only.
- **Window_Views**: The new Check_Result field `windowViews`, a map from Window id to the Page_Angle in degrees of that window's `facing`, computed by the MCP_Server with `compassToPage`.
- **Eye_Height**: The fixed camera height of the Bedroom_View, 1.5 m above the ground, a constant of the camera preset code.
- **Theme_Toggle**: The existing Night/Day control `DayNightToggle` in `frontend/src/header/DayNightToggle.tsx`, shown in `Header.tsx`, with helpers in `frontend/src/header/dayNight.ts`. It sets `data-theme` to `day` or `night` on the document element.
- **Surface_Lifts**: The constant table of the Scene_Builder, defined in Requirement 6 criterion 21, with the fixed heights of the ground, lawn, pool water and flat patio and path surfaces.
- **Season_Toggle**: The existing Summer/Winter control of the Plan_View and its pure season reducer (`seasonReducer` in `frontend/src/plan/season.ts`). The reducer state lives inside `PlanView.tsx` today. This spec moves it above both views so that the Scene_View reads and sets the same state.
- **resolveHeight**: The function `resolveHeight(structure)` that returns a structure's stored `height`, else the default height of its type, else 0 for an unknown type. It exists as `src/structureHeight.ts` in the MCP_Server and as a hand-kept copy, `frontend/src/plan/structureHeight.ts`, in the Frontend. The default heights are house 5, shed 2.5, fence 1.8, glasshouse 2.5, shade_house 2.5, netted_enclosure 2, water_tank 2, compost_bin 1, seating 0.5, patio 0, path 0, pool 0, pool_fence 1.2, garage 3, deck 0.3, gazebo 2.7, louvred_roof 2.7 and lawn 0.
- **Resolved_Heights**: The new Check_Result field `structureHeights`, a map from structure id to the height in metres that the MCP_Server `resolveHeight` returns.
- **Plant_Dimensions**: The new Check_Result fields `matureSpread` and `matureHeight` (metres, from the plant catalogue) on each entry of the existing `plants` map. The entry already has `commonName`, `botanicalName`, `form` and a `category` that 3D does not use.
- **Scene_Sun**: The new Check_Result field `sceneSun`, which gives for each Season the sun's altitude in degrees and its Page_Angle at the sun sample with the highest altitude on that Season's date.
- **Page_Angle**: The direction towards the sun in page terms, in degrees clockwise from the top of the page, equal to the compass azimuth plus `northAngle`, normalised to [0, 360).
- **Scene_Builder**: The pure function `buildScene(design, checkResult, season) -> SceneSpec` in a plain `.ts` file with no React and no Three.js import.
- **SceneSpec**: The plain-object output of the Scene_Builder: a list of Scene_Objects, a sun description, a palette and fog settings.
- **Scene_Object**: One plain object in a SceneSpec, with an id, a kind (`ground`, `bed`, `structure`, `plant`, `tree`, `window`, `effect`), a shape (box, extrusion, cylinder, cone, sphere, disc, blades or fronds), a position, dimensions, a colour, an opacity, a wireframe flag, effect flags and the source item id.
- **Scene_Mapping**: The pure function that converts a plan point in metres (x right, y up the page) to a scene point, and its inverse.
- **Three_Layer**: The thin React and Three.js code that renders a SceneSpec. It contains no design logic.
- **Camera_Controls**: Orbit, zoom and pan with the mouse on the Scene_View.
- **Hero_View**: The Camera_Preset that frames the whole lot in a 16:9 frame, about 35 degrees above the ground, from the north side of the lot (the sunlit side), used for screenshots and the demo video.
- **North_Page_Angle**: The Design's `northAngle`. By the coordinate convention it is the page direction of true north, in degrees clockwise from the top of the page, so the Frontend needs no compass conversion to use it.
- **Scene_Summary**: The accessible text description of the Scene_View.
- **Item**: A bed, a structure, a plant placement, a Tree or a Window of the Design.

## Requirements

### Requirement 1: Toggle between 2D and 3D

**User Story:** As a homeowner, I want to switch the plan between 2D and 3D, so that I can see my yard from a viewpoint like standing in it.

#### Acceptance Criteria

1. THE Frontend SHALL provide a View_Toggle with the two options 2D and 3D on the plan area.
2. THE View_Toggle SHALL start on 2D.
3. THE View_Toggle SHALL be operable with the keyboard and SHALL expose its state to assistive technology.
4. WHILE the View_Toggle is on 2D, THE Frontend SHALL render the Plan_View and no Scene_View.
5. WHILE the View_Toggle is on 3D, THE Frontend SHALL render the Scene_View in place of the Plan_View.
6. WHEN the user switches between 2D and 3D, THE Frontend SHALL leave the Design, the Check_Result and the Season unchanged.
7. WHEN the current design changes to a different design, THE Frontend SHALL keep the View_Toggle on its current option.
8. THE Frontend SHALL keep the Warnings_Panel visible in both 2D and 3D.
9. THE View_Toggle SHALL be a small pill at the top edge of the plan area, with no control floating over the drawing.

### Requirement 2: Dependency and lazy loading

**User Story:** As a developer, I want Three.js loaded only when the user opens 3D, so that the 2D plan stays fast to load.

#### Acceptance Criteria

1. THE Frontend SHALL have `three` and `@types/three` present in `frontend/package.json`. Note: the user runs `npm install three @types/three` in `frontend/` manually before tasks start, so the tasks MUST NOT include an npm install step.
2. THE Frontend SHALL add no other new dependency for this feature without the user's approval.
3. THE Frontend SHALL load the Scene_View with a dynamic import, so that the production build puts Three.js in a separate chunk from the entry chunk.
4. WHILE the View_Toggle has never been set to 3D in the current session, THE Frontend SHALL not request the Three.js chunk.
5. WHILE the Scene_View chunk is loading, THE Frontend SHALL show a loading message in the plan area.
6. IF the Scene_View chunk fails to load, THEN THE Frontend SHALL show a plain error message with a retry control and keep the 2D option available.
7. IF the browser cannot create a WebGL context, THEN THE Frontend SHALL show a plain message that 3D is unavailable and keep the 2D option available.

### Requirement 3: Scene lifecycle

**User Story:** As a developer, I want the scene rebuilt when the data changes and cleaned up afterwards, so that the view stays correct and does not leak GPU memory.

#### Acceptance Criteria

1. WHEN the Design changes, THE Scene_View SHALL rebuild the scene from a new SceneSpec.
2. WHEN the Check_Result changes, THE Scene_View SHALL rebuild the scene from a new SceneSpec.
3. WHEN the Season changes, THE Scene_View SHALL rebuild the sun and shadow settings from a new SceneSpec.
4. WHEN the Scene_View rebuilds the scene, THE Three_Layer SHALL dispose every geometry, material and texture of the previous scene before the new scene is used.
5. WHEN the Scene_View unmounts, THE Three_Layer SHALL dispose every geometry, material and texture, dispose the renderer, remove its event listeners and cancel any animation frame it requested.
6. WHEN the Scene_View rebuilds the scene, THE Three_Layer SHALL keep the current camera position.
7. WHEN the Design id changes, THE Three_Layer SHALL move the camera to the Hero_View for the new lot.
8. THE Three_Layer SHALL render only from a SceneSpec and SHALL not read the Design or the Check_Result directly.

### Requirement 4: Scene_Mapping

**User Story:** As a developer, I want one pure function for the plan-to-scene coordinate mapping, so that the mapping is tested once and used everywhere.

#### Acceptance Criteria

1. THE Scene_Mapping SHALL be one pure function in a plain `.ts` file with no React and no Three.js import, with a test file next to it.
2. THE Scene_Mapping SHALL map a plan point (x, y) in metres, with x to the right of the page and y up the page, to scene x = x − centreX and scene z = −(y − centreY), where (centreX, centreY) is the centre of the bounding box of the lot boundary.
3. THE Scene_Mapping SHALL map a height in metres to scene y with no offset or scaling, so that the up direction of the scene is up from the ground.
4. THE Scene_Mapping SHALL provide an inverse function that maps a scene point back to the plan point.
5. FOR ALL plan points and all lot centres, applying the Scene_Mapping and then its inverse SHALL return the original plan point (round-trip property).
6. THE Scene_Builder SHALL use the Scene_Mapping for every position and SHALL not repeat the formula elsewhere.
7. THE Scene_Mapping SHALL keep the page meaning of left, right, up and down, so that a plan that has the house at the top of the page shows the house at the far side of the scene from the default camera.

### Requirement 5: Scene_Builder completeness and purity

**User Story:** As a developer, I want a pure scene builder with a one-to-one mapping from design items to scene objects, so that nothing in the design is missing from or duplicated in the 3D view.

#### Acceptance Criteria

1. THE Scene_Builder SHALL be a pure function in a plain `.ts` file with no React and no Three.js import, with a test file next to it.
2. THE Scene_Builder SHALL return plain objects only, with no functions, class instances or Three.js types.
3. FOR ALL Designs, THE Scene_Builder SHALL produce exactly one Scene_Object of kind `bed` for each bed of the Design.
4. FOR ALL Designs, THE Scene_Builder SHALL produce exactly one Scene_Object of kind `structure` for each structure of the Design, including each structure of the types `pool`, `pool_fence`, `garage`, `deck`, `gazebo`, `louvred_roof` and `lawn`.
5. FOR ALL Designs, THE Scene_Builder SHALL produce exactly one Scene_Object of kind `plant` for each plant placement of the Design.
5a. FOR ALL Designs, THE Scene_Builder SHALL produce exactly one Scene_Object of kind `tree` for each entry of `Design.trees`, and exactly one Scene_Object of kind `window` for each entry of `Design.windows`, treating an absent array as empty.
6. THE Scene_Builder SHALL give each Scene_Object of kind `bed`, `structure`, `plant`, `tree` or `window` the id of its source Item, and no two Scene_Objects SHALL share the same kind and source id.
7. FOR ALL Designs, THE Scene_Builder SHALL produce exactly one Scene_Object of kind `ground` for the lot.
8. THE Scene_Builder SHALL produce the same SceneSpec for the same Design, Check_Result and Season (determinism).
9. THE Scene_Builder SHALL leave its input Design and Check_Result unchanged.
10. WHEN the Design has no beds, no structures and no plant placements, THE Scene_Builder SHALL return a SceneSpec that has only the ground and the sun.
11. IF a plant placement refers to a plant id that has no entry in `checkResult.plants`, THEN THE Scene_Builder SHALL still produce one Scene_Object for that placement, using a neutral default size and the placement's own `spread`.
12. THE Scene_Builder SHALL take the height of each structure from `checkResult.structureHeights[structure.id]` when that entry exists.
12a. IF `checkResult.structureHeights` is absent or has no entry for a structure id, THEN THE Scene_Builder SHALL use `resolveHeight` from `frontend/src/plan/structureHeight.ts` for that structure, which returns the structure's own `height`, else the default height of its type, else 0 for an unknown type, and SHALL add no other fallback rule.
13. IF the Check_Result has no `sceneSun` field, THEN THE Scene_Builder SHALL return a SceneSpec with a fixed, shadowless ambient light and a flag that tells the Scene_View the sun is unavailable.
14. THE Scene_Builder SHALL describe a bed's edging as a border field of that bed's own Scene_Object, because `Bed.edging` is an attribute of the bed and not a separate item, so that a bed with edging is still exactly one Scene_Object.
15. THE Scene_Builder SHALL ignore `Design.areas`, because an Area is a plan zone and has no 3D form.

### Requirement 6: Lot, beds and structures

**User Story:** As a homeowner, I want the lot, beds and structures drawn at their real size, so that the 3D yard matches my plan.

#### Acceptance Criteria

1. THE Scene_Builder SHALL describe the ground as the lot boundary polygon, drawn as a flat surface at height 0, in the plain ground colour WHILE the Design has at least one structure of type `lawn`, and with the grass material, as the Plan_View draws unassigned ground, WHILE the Design has none.
2. THE Scene_Builder SHALL describe each bed as its polygon extruded to a low raised height of 0.2 metres.
3. THE Scene_Builder SHALL describe each structure as its polygon extruded to the height of that structure under Requirement 5 criteria 12 and 12a, except for the types that criteria 10 to 15 and 20 describe.
4. WHEN the structure type is `house`, THE Scene_Builder SHALL describe the structure as a solid, opaque block.
5. WHEN the structure type is `netted_enclosure`, THE Scene_Builder SHALL describe the structure as a mesh with the wireframe flag set.
6. WHEN the structure type is `glasshouse` or `shade_house`, THE Scene_Builder SHALL describe the structure as translucent, with an opacity above 0 and below 1.
7. WHEN the structure height is 0, THE Scene_Builder SHALL describe a `path` or `patio` as a flat surface at the patio/path lift of criterion 21, so that it is still visible and still one Scene_Object.
8. THE Scene_Builder SHALL use the same bed and structure colours as the Plan_View, taken from the Theme_File through a colour map passed to the Three_Layer, and SHALL not define a colour literal in the Scene_Builder.
9. WHEN a bed polygon has fewer than 3 points, THE Scene_Builder SHALL still produce one Scene_Object for that bed, with a zero-area footprint flag set.
10. WHEN the structure type is `pool`, THE Scene_Builder SHALL describe the structure as a flat water surface lifted to the pool water lift of criterion 21, translucent blue, with an opacity above 0 and below 1, with no extrusion, because its height is 0. The water sits just above the ground and is not recessed, because the flat ground polygon would hide recessed water.
11. WHEN the structure type is `pool_fence`, THE Scene_Builder SHALL describe the structure as a railing of thin walls along the polygon outline at the structure's height (1.2 m by default), with a gate at the structure's `gate` point, and SHALL give the fence no solid block over the fenced area.
12. WHEN the structure type is `garage`, THE Scene_Builder SHALL describe the structure as a solid, opaque block at the structure's height (3 m by default), in the garage colour of the Plan_View, which differs from the house colour.
13. WHEN the structure type is `deck`, THE Scene_Builder SHALL describe the structure as a raised platform at the structure's height (0.3 m by default), drawn with timber boards.
14. WHEN the structure type is `louvred_roof`, THE Scene_Builder SHALL describe the structure as a thin roof slab overhead at the structure's height (2.7 m by default), and SHALL NOT draw it as a solid block from the ground. WHILE its Louvre_State is `closed`, THE Scene_Builder SHALL describe the slab as solid slats. WHILE its Louvre_State is `open` or absent, THE Scene_Builder SHALL describe the slab as an outline only.
14a. WHEN the structure type is `gazebo`, THE Scene_Builder SHALL describe the structure as a thin roof slab at the structure's height (2.7 m by default) with a post at each polygon corner, and SHALL NOT draw it as a solid block from the ground.
15. WHEN the structure type is `lawn`, THE Scene_Builder SHALL describe the structure as a flat grass surface on the ground, with no extrusion above the ground, because its height is 0.
16. WHEN a bed has an Edging_Material, THE Scene_Builder SHALL describe the edging as a thin raised border around the bed polygon, in the colour of that material taken from the Theme_File tokens `--color-edging-steel`, `--color-edging-brick`, `--color-edging-timber` and `--color-edging-stone`, rising 0.05 m above the bed's raised surface, a constant of the Scene_Builder because neither the Check_Result nor the Design carries an edging height.
17. WHEN the Design has a Window, THE Scene_Builder SHALL describe the Window as one small panel on the wall of its house, at the Window's `position`, in the window colour of the Plan_View (`--color-window-mark`), facing out from the house, with the Window name and `facing` for the hover label.
17a. WHEN the house of a Window is missing from the Design, THE Scene_Builder SHALL still produce the Scene_Object for that Window at its `position` and SHALL flag it as unattached.
18. THE Scene_Builder SHALL take the height of every structure from the Check_Result or from the Frontend `resolveHeight` fallback of Requirement 5 criterion 12a, and SHALL NOT define a height per structure type of its own. The only heights the Scene_Builder defines itself are the bed height of criterion 2, the edging rise of criterion 16, the Surface_Lifts of criterion 21 and the Window panel size and sill of criterion 20.
19. THE Scene_Builder SHALL use the same material treatment per surface as the Plan_View: fine grass for `lawn`, mulch stipple for beds, a paving grid for `patio` and `path`, roof hatch for `house` and `garage`, blue water with a light coping edge for `pool`, and timber boards for `deck`.
20. THE Scene_Builder SHALL size each Window panel as 1.0 m wide and 1.2 m high with its centre 1.5 m above the ground, and SHALL lower the panel so that its top does not rise above the height of its house.
21. THE Scene_Builder SHALL define one constant table, the Surface_Lifts, with these fixed heights above the ground in metres, to avoid z-fighting: ground 0, lawn 0.01, pool water 0.015, and patio and path flat surfaces 0.02. THE Scene_Builder SHALL take the y position of the ground, every `lawn`, every `pool` water surface and every flat `patio` or `path` from this one table and SHALL define no other lift for these surfaces.
22. FOR ALL Designs, WHEN a SceneSpec contains a ground, a lawn, a pool and a flat patio or path, THE Scene_Builder SHALL place them in this order from bottom to top: ground y is less than lawn y, lawn y is less than pool water y, and pool water y is less than patio or path y (testable, for example, as a SceneSpec whose pool water y is greater than its lawn y, which is greater than its ground y).

### Requirement 7: Plants, trees and palms

**User Story:** As a homeowner, I want plants, trees and palms drawn with sizes that match the catalogue and my design, so that I can judge how crowded, how tall and how shady the planting will be.

#### Acceptance Criteria

1. THE Scene_Builder SHALL choose each plant's shape from `formFor(checkResult.plants[plantId].form, undefined)` and SHALL read no `category` field and add no second form field. The shapes are: `canopy` a rounded crown on a short trunk; `flowering` a rounded crown on a short trunk with small flower dots; `herb` a low mound; `strappy` a fan of upright blades; `groundcover` a flat disc; `fern` a set of arching fronds.
1a. IF a plant placement has no entry in `checkResult.plants` or the entry has no valid `form`, THEN THE Scene_Builder SHALL draw that plant with the shape `formFor` returns for no form, which is `canopy`.
2. THE Scene_Builder SHALL set the footprint diameter of each plant to the placement's `spread`, the same value the Plan_View draws, and SHALL NOT use `matureSpread` for the footprint.
3. THE Scene_Builder SHALL set the height of each plant to `matureHeight` from `checkResult.plants` for the plant id of the placement.
4. THE Scene_Builder SHALL place each plant on top of its bed's raised surface, so that the plant base is at the bed height.
5. THE Scene_Builder SHALL give each plant Scene_Object the plant's common name and botanical name from `checkResult.plants`.
6. THE Frontend SHALL show a plant at its mature size, and the Scene_View SHALL state in the Scene_Summary that plants are drawn at mature size.
7. THE Scene_Builder SHALL describe each Tree of `Design.trees` as one Scene_Object of kind `tree` at the Tree's `position`, with its base on the ground at height 0, a footprint diameter equal to `Tree.spread` and a total height equal to `Tree.height`.
8. WHEN the Tree `kind` is `palm`, THE Scene_Builder SHALL describe the Tree as a slender trunk topped by a crown of radiating fronds. WHEN the `kind` is `broadleaf`, THE Scene_Builder SHALL describe the Tree as a rounded crown on a trunk. WHEN the `kind` is `conifer`, THE Scene_Builder SHALL describe the Tree as a layered pointed cone.
9. THE Scene_Builder SHALL take Tree colours from the Theme_File tokens `--color-tree-canopy`, `--color-tree-sunlit`, `--color-tree-outline` and `--color-tree-branches`, the same tokens the Plan_View uses.
10. THE Scene_Builder SHALL give each Tree Scene_Object the Tree's `name`, `kind`, `height` and `spread` for the hover label and give it no Warning and no Effect.
11. WHILE a Tree, a plant placement, a Structure or a Bed has `keep` set to true, THE Scene_Builder SHALL carry that flag on its Scene_Object so that the hover label and the Scene_Summary can say "keep", and the Scene_View SHALL show no keep marker in the drawing beyond that label.

### Requirement 8: Haunted effects

**User Story:** As a homeowner, I want doomed plants to look doomed in 3D just as in 2D, so that I see the problem before I buy.

#### Acceptance Criteria

1. THE Scene_Builder SHALL choose the Effect of each Warning using only `warningToEffect`, and SHALL not repeat the mapping.
1a. THE Scene_Builder SHALL choose the single fill of each plant (`brown`, `ghost` or `normal`) using only `plantFillFor` over that placement's Warning kinds, and SHALL not repeat the priority rule.
2. WHEN a plant placement has a Warning of kind `pet_toxic`, THE Scene_Builder SHALL attach a `skull` effect flag to that plant's Scene_Object and add a skull Scene_Object above the plant.
3. WHEN `plantFillFor` returns `brown` for a plant placement, THE Scene_Builder SHALL set the plant's colour to the brown wilt colour and mark the plant as drooping.
4. WHEN `plantFillFor` returns `ghost` for a plant placement, THE Scene_Builder SHALL set the plant's opacity above 0 and below 1 and mark the plant as a ghost.
5. WHEN a plant placement has a Warning of kind `possum`, THE Scene_Builder SHALL attach an `eyes` effect flag and add a pair of glowing-eyes Scene_Objects at the plant.
6. WHEN a plant placement has a Warning of kind `pet_unlisted` or `crowding`, THE Scene_Builder SHALL attach a `bang` effect flag and add an "!" Scene_Object above the plant.
7. WHEN a plant placement has both a `scorch` and a `sulk` Warning, THE Scene_Builder SHALL apply the brown wilt fill only, because `plantFillFor` returns `brown`.
8. THE Scene_Builder SHALL attach each effect Scene_Object to its source placement id, and the one-to-one count of Requirement 5 SHALL apply to Scene_Objects of kind `plant` only.
9. FOR ALL Designs and Check_Results, the set of Effects on each plant in the SceneSpec SHALL equal the set of `warningToEffect(kind)` of that placement's Warnings.
10. WHEN a Warning has a `placementId` that matches no plant placement of the Design, THE Scene_Builder SHALL ignore that Warning in the scene and keep the Warning in the Scene_Summary.
11. WHILE the Reduced_Motion_Setting is on, THE Three_Layer SHALL show every Effect as a static object.

### Requirement 9: Night and Day palette and fog

**User Story:** As a homeowner, I want the 3D view to look like the rest of the haunted app, so that the app feels like one place.

#### Acceptance Criteria

1. THE Three_Layer SHALL take the scene background, ground, fog and effect colours from the Theme_File CSS variables and SHALL define no colour literal in Frontend code outside the Theme_File.
2. THE Three_Layer SHALL add scene fog whose colour is the fog colour of the Theme_File.
3. THE Scene_Builder SHALL describe the fog distances as a function of the lot size, so that the whole lot stays visible from the Hero_View.
4. THE Scene_View SHALL keep the contrast ratio of its text overlays (the hover label and the controls) at least 4.5:1, in both Night and Day.
5. THE Scene_View SHALL follow the Theme_Toggle and SHALL add no new Day/Night control.
6. WHILE the Theme_Toggle is on Night, THE Three_Layer SHALL use the night palette and the night fog of the Theme_File.
7. WHILE the Theme_Toggle is on Day, THE Three_Layer SHALL use day colours taken from the Theme_File day tokens and a lighter fog than Night.
8. THE Three_Layer SHALL show every haunted Effect of Requirement 8 in both Night and Day.
9. WHEN the Theme_Toggle changes, THE Three_Layer SHALL re-apply the colours and fog from the Theme_File without changing the Design, the Check_Result, the Season or the camera position.
10. THE Three_Layer SHALL read the current mode from the `data-theme` attribute that `applyTheme` sets on the document element, because the mode state lives inside the Theme_Toggle component and is not shared.

### Requirement 10: Server data for heights, sizes and sun

**User Story:** As a developer, I want heights, plant sizes and the sun direction to come from the server, so that the 3D view cannot disagree with the sun-hours calculation or the catalogue.

#### Acceptance Criteria

1. THE MCP_Server SHALL include `structureHeights` in the `check_design` result, as a map from the id of every structure of the Design to the value returned by `resolveHeight` for that structure.
2. THE MCP_Server SHALL include `matureSpread` and `matureHeight`, in metres from the plant catalogue, on each entry of the `plants` map of the `check_design` result.
3. THE MCP_Server SHALL include `sceneSun` in the `check_design` result, with one entry for `summer` and one for `winter` at the Design's location, using the first and third dates of `defaultAnalysisDates` (21 December and 21 June), the same dates `checkDesign` uses, and SHALL not hard-code the dates.
4. THE MCP_Server SHALL compute each `sceneSun` entry from the sun sample with the highest altitude on that date, the same sample rule that `winterShadows` uses.
5. THE MCP_Server SHALL give each `sceneSun` entry an `altitudeDeg`, a `pageAngleDeg` equal to the compass azimuth of that sample plus the Design's `northAngle`, normalised to [0, 360), and a `sunUp` flag that is true when `altitudeDeg` is above 0.
6. THE MCP_Server SHALL use the existing `compassToPage` function for the Page_Angle and SHALL add no second compass conversion.
7. THE MCP_Server SHALL keep every existing field and shape of the `check_design` result unchanged, including `beds`, `warnings`, `unknownPlantIds`, `plants` (with its `commonName`, `botanicalName`, `category` and `form`), `location`, `winterShadows`, `siteWarnings` and `keptItems`.
8. THE MCP_Server SHALL update the `check_design` output schema to include the new fields, with the new fields allowed to be absent so that older results still validate.
9. FOR ALL Designs, THE `structureHeights` map SHALL have exactly one entry for each structure of the Design, and each value SHALL equal `resolveHeight` of that structure.
10. FOR ALL Designs, the heights in `structureHeights` SHALL equal the effective heights used by the sun-hours calculation and by `winterShadows`.
11. WHEN the highest altitude on the date is at or below the horizon, THE MCP_Server SHALL set `sunUp` to false and still give the `altitudeDeg` and `pageAngleDeg` of that sample.
12. THE Frontend SHALL add the new optional fields to its own copy of the wire types in `frontend/src/api/types.ts`, with a comment naming the source file.
13. THE Backend SHALL pass the new fields through unchanged and SHALL need no code change for them.
14. THE Frontend SHALL do no compass-to-page conversion, and SHALL call `resolveHeight` only for the fallback of Requirement 5 criterion 12a.
15. THE MCP_Server SHALL include `windowViews` in the `check_design` result, as a map from the id of every Window of the Design to the Page_Angle of that window's `facing`, computed with the existing `compassToPage` from the compass bearing of the `facing` (north 0, north_east 45, east 90, south_east 135, south 180, south_west 225, west 270, north_west 315) and the Design's `northAngle`, in degrees in [0, 360).
16. WHEN a Design has no Window, THE MCP_Server SHALL return `windowViews` as an empty map.
17. FOR ALL Designs, THE `windowViews` map SHALL have exactly one entry for each Window of the Design.

### Requirement 11: Sun and shadows

**User Story:** As a homeowner, I want the 3D shadows to come from the real sun at my address, so that I can see which beds are shaded.

#### Acceptance Criteria

1. THE Scene_Builder SHALL describe a directional light whose direction is derived from the `altitudeDeg` and `pageAngleDeg` of the `sceneSun` entry for the current Season, using the Scene_Mapping for the horizontal direction.
2. THE Scene_Builder SHALL place the light on the side of the scene given by the Page_Angle, so that a Page_Angle of 0 puts the sun at the top of the page and a Page_Angle of 90 puts it at the right of the page.
3. THE Three_Layer SHALL enable shadow casting for the directional light, for each Scene_Object of kind `structure` whose source structure has `castsShade(structure)` true, for each Scene_Object of kind `tree` and for each plant, and shadow receiving for the ground, each bed and each flat surface.
3a. THE Scene_Builder SHALL carry a cast-shadow flag on each Scene_Object of kind `structure`, set from the Frontend `castsShade(structure)` in `frontend/src/plan/castsShade.ts`, and SHALL not repeat the shade rule. The flag is false for `netted_enclosure`, `shade_house`, `glasshouse`, `pool`, `pool_fence`, `deck` and `lawn`, and true for every other type except a `louvred_roof`.
3b. WHILE a `louvred_roof` has the Louvre_State `closed`, THE Scene_Builder SHALL set its cast-shadow flag to true, and WHILE its Louvre_State is `open` or absent, THE Scene_Builder SHALL set the flag to false.
3c. THE Scene_Builder SHALL take the direction of every shadow from the `sceneSun` entry of the Check_Result and SHALL do no sun-position or shadow-length maths in the browser.
3d. THE Scene_Builder SHALL give each Tree a cast-shadow flag of true, as `Tree.castsShade` is always true, and SHALL not model the light that a `palm` lets through, because that transmission belongs to the server's sun-hours calculation.
4. WHILE the `sunUp` flag of the current Season's entry is false, THE Scene_Builder SHALL describe a dim night light with no shadow-casting directional light.
5. THE Scene_Builder SHALL size the shadow camera from the lot's bounding box, so that no part of the lot lies outside the shadow volume.
6. WHEN the `sceneSun` field is missing, THE Scene_View SHALL show a plain "sun unavailable" message in the Scene_Summary and still render the scene.
7. FOR ALL Designs and Seasons, the horizontal direction of the sun in the SceneSpec SHALL, after the inverse Scene_Mapping, point at the Page_Angle given by the server (within 0.001 degrees).

### Requirement 12: Season control

**User Story:** As a homeowner, I want a Summer and Winter control in 3D that matches the 2D one, so that I can compare the seasons in either view.

#### Acceptance Criteria

1. THE Scene_View SHALL show a Summer/Winter control that reads and sets the same Season state as the Plan_View's Season_Toggle.
2. WHEN the user changes the Season in the Scene_View, THE Plan_View's Season_Toggle SHALL show the same Season when the user returns to 2D.
3. WHEN the user changes the Season in the Plan_View, THE Scene_View SHALL show the same Season when the user switches to 3D.
4. THE Season control in the Scene_View SHALL start on Summer and reset to Summer on a design change, as the Season_Toggle does.
5. THE Season control SHALL be operable with the keyboard and SHALL expose its state to assistive technology.
6. WHEN the Season changes, THE Scene_View SHALL keep the camera position.
7. THE Frontend SHALL hold the Season state in `App.tsx` or another component above both the Plan_View and the Scene_View, using the existing `seasonReducer`, so that switching between 2D and 3D does not reset it.

### Requirement 13: Camera, interaction and hover

**User Story:** As a homeowner, I want to look around the yard in 3D and read what each object is, so that I can inspect every plant.

#### Acceptance Criteria

1. THE Scene_View SHALL provide Camera_Controls: orbit with the left mouse button, zoom with the wheel, and pan with the right mouse button.
2. THE Camera_Controls SHALL limit the polar angle so that the camera stays above the ground, and SHALL limit the zoom distance to a minimum and a maximum derived from the lot size.
3. THE Scene_View SHALL provide a "Reset view" native button that returns the camera to the default view for the lot, which is a camera at the bottom edge of the page looking up the page, about 35 degrees above the ground, framing the whole lot, so that left and right on screen match left and right on the plan (Requirement 4 criterion 7).
4. THE Scene_View SHALL provide a "Hero view" native button that moves the camera to the Hero_View, a pure function of the lot's bounding box and the North_Page_Angle.
5. THE Hero_View SHALL place the camera on the north side of the lot, on the line from the lot centre in the page direction given by the North_Page_Angle, about 35 degrees above the ground, looking at the lot centre, at a distance that fits the whole lot boundary inside a 16:9 frame, and SHALL use `Design.northAngle` directly, with no compass-bearing conversion in the browser.
5a. THE Hero_View SHALL be identical for the same lot, so that two screenshots of the same Design match.
5b. WHEN the `northAngle` is 0, THE Hero_View SHALL put the camera at the top of the page looking down the page.
5c. THE Scene_View SHALL provide a "From the bedroom" native button that moves the camera to the Bedroom_View.
5d. THE Bedroom_View SHALL place the camera at the Window_Marker's `position` mapped with the Scene_Mapping, moved 0.3 m outward along the horizontal direction of that Window's `windowViews` Page_Angle so that the camera is not inside the wall, at the Eye_Height of 1.5 m, and SHALL look level, along the horizontal direction of the Page_Angle that `checkResult.windowViews` gives for that Window id, so that the view points out of the wall the window is on.
5e. WHEN the Design has more than one Window, THE Scene_View SHALL show a native select listing each Window by name in `Design.windows` order, SHALL preselect the first, and SHALL use the selected Window for the Bedroom_View.
5f. IF the Design has no Window, THEN THE Scene_View SHALL disable the "From the bedroom" button and show the text reason "Add a window to the house to use this view."
5g. IF `checkResult.windowViews` has no entry for a Window, THEN THE Scene_View SHALL disable the "From the bedroom" button for that Window and show the text reason "This window has no view direction yet."
5h. THE Scene_View SHALL show the Reset view, Hero view and From the bedroom buttons, the Window select and the Season control as small pills in one row at the top edge of the Scene_View, with no control floating over the drawing.
5i. THE Hero_View and the Bedroom_View SHALL be pure functions in a plain `.ts` file in `frontend/src/scene/`, with a test file next to it.
6. WHEN the pointer is over a Scene_Object of kind `bed`, `structure`, `plant`, `tree` or `window`, THE Scene_View SHALL show a text label with the object's name, and for a structure also its type and height, for a tree also its kind, height and spread, for a window also its `facing`, and the word "keep" for any item with `keep` set to true.
7. WHEN the pointer is over a plant, THE Scene_View SHALL list in the label every Warning of that placement with its message, and the `detail` text of a `pet_unlisted` Warning.
8. WHEN the pointer leaves all Scene_Objects, THE Scene_View SHALL hide the label.
9. THE Scene_View SHALL never add, move, resize or remove an Item, and SHALL not call any endpoint other than the existing read endpoints.
10. THE Scene_View and the Three_Layer SHALL have no write path to the Design, so that no pointer or keyboard event in 3D changes the Design.
11. THE Reset view, Hero view and From the bedroom buttons and the Window select SHALL have accessible names.
12. WHILE the Reduced_Motion_Setting is on, THE Scene_View SHALL apply every camera change, including each Camera_Preset, immediately, with no animated transition, no camera damping and no auto-rotation.
13. THE Scene_View SHALL not auto-rotate the camera, whatever the Reduced_Motion_Setting.

### Requirement 14: Accessibility and no 3D-only information

**User Story:** As a user of assistive technology, I want the 3D view to have a text equivalent, so that I get the same information without seeing the canvas.

#### Acceptance Criteria

1. THE Scene_View SHALL give the canvas an accessible name and a role, and SHALL link the canvas to the Scene_Summary.
2. THE Scene_Summary SHALL state the Design name, the Season, the number of beds, structures, plants, trees (including palms) and windows, and the number of Warnings.
3. THE Scene_Summary SHALL list each Warning's message, so that the information carried by Effects is available as text.
3a. THE Scene_Summary SHALL list each Tree by name and kind, each Window by name and `facing`, and each louvred roof by name and Louvre_State.
3b. THE Scene_Summary SHALL name each item that has `keep` set to true.
4. THE Scene_Summary SHALL be a pure function of the SceneSpec or of the Design and Check_Result, in a plain `.ts` file, with a test file next to it.
5. THE Frontend SHALL keep the Warnings_Panel visible and unchanged while the View_Toggle is on 3D.
6. THE Scene_View SHALL carry no information that the Warnings_Panel, the Scene_Summary and the 2D Plan_View do not also carry in text or in 2D.
7. THE Scene_View SHALL make the View_Toggle, the Season control, "Reset view", "Hero view", "From the bedroom" and the Window select reachable by keyboard, with a visible focus indicator.
8. IF the Scene_View cannot render, THEN THE Scene_Summary SHALL remain visible.

### Requirement 15: Scope and constraints

**User Story:** As the project owner, I want this feature kept inside its budget and boundaries, so that it ships safely.

#### Acceptance Criteria

1. THE Frontend SHALL contain all code for this feature except the extra `check_design` fields of Requirement 10, which are in the MCP_Server.
2. THE Frontend SHALL put the 3D code in its own concern folder, `frontend/src/scene/`, with pure logic (Scene_Mapping, Scene_Builder, Scene_Summary, camera presets) in plain `.ts` files separate from React components, and tests next to the files they test.
3. THE Frontend SHALL talk only to the existing backend `/api` endpoints, with relative paths.
4. THE Frontend SHALL keep all colours, fonts and spacing in the Theme_File and use `var(--name)` elsewhere.
5. THE feature SHALL keep every existing test passing.
6. THE property tests that build Designs or call the sun engine SHALL use `numRuns: 20`.
7. THE feature SHALL be verified with the project's test, typecheck and build commands only, and the implementer SHALL ask the user before fetching any website.
8. THE feature SHALL use the `three` npm package and SHALL not load Three.js from a CDN.
9. THE Frontend SHALL use `docs/hallowed-grounds-3d-sketch.html` as a visual reference only and SHALL not import code from it.

### Requirement 16: Floating bed labels (Stretch)

**User Story:** As a homeowner, I want bed names floating over the beds in 3D, so that I can find each bed without hovering.

#### Acceptance Criteria

1. WHERE floating labels are built, THE Scene_View SHALL show each bed's name above the bed as text that faces the camera.
2. WHERE floating labels are built, THE Scene_View SHALL reuse the Label_Fitter rule of haunted-ui to hide a label that does not fit.
3. WHERE floating labels are built, THE Scene_View SHALL keep the label contrast ratio at least 4.5:1.

### Requirement 17: Moon-glow pulse on warnings (Stretch)

**User Story:** As a homeowner, I want warnings in 3D to glow softly, so that my eye goes to the doomed plants.

#### Acceptance Criteria

1. WHERE the moon-glow pulse is built, WHILE the Reduced_Motion_Setting is off, THE Three_Layer SHALL pulse the glow of each plant that has a Warning at a rate below 3 cycles per second.
2. WHERE the moon-glow pulse is built, WHILE the Reduced_Motion_Setting is on, THE Three_Layer SHALL show the glow at a fixed intensity.
3. WHERE the moon-glow pulse is built, THE Three_Layer SHALL stop requesting animation frames for the pulse when the Scene_View unmounts.
