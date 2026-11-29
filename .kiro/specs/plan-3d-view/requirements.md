# Requirements Document

## Introduction

This spec adds a view-only 3D version of the current design. The user switches to it from the 2D Plan_View. It shows the same yard, the same warnings and the real sun, and it never changes the design. The visual reference is `docs/hallowed-grounds-3d-sketch.html`, which loads Three.js r128 from a CDN. This spec uses the `three` npm package instead.

The core of the spec is a pure Scene_Builder, `buildScene(design, checkResult, season) -> SceneSpec`, that has no Three.js import and can be unit- and property-tested without WebGL. A thin Three_Layer renders the SceneSpec. All sizes and sun directions come from the server in extra, backward-compatible `check_design` fields, so the browser does no height, size or compass maths.

The 3D view draws the same elements as the 2D plan, including the landscape elements (pool, pool fence, garage, deck, louvred roof, lawn areas, bed edging and windows), with the same palette, materials and plant forms as 2D, per the visual-style rule ("3D: same palette, materials and plant forms as 2D"). It offers two fixed camera presets: a Hero_View of the whole lot and a "From the bedroom" view from the window marker.

The time budget is about 5 hours. Items marked **(Stretch)** are outside that budget and are built only after every core requirement is done.

## Dependencies and Order

This spec depends on three earlier specs: plan-visuals, plan-visuals-polish and landscape-elements. landscape-elements defines the new element types, their fields and their server-side heights. Its requirements.md was still being written when this document was updated, so every landscape-elements name below (`pool`, `pool_fence`, `garage`, `deck`, `louvred_roof`, `lawn`, `bed_edging`, `window`, and their fields such as the louvre open or closed state and the window direction) is **to be confirmed against landscape-elements**.

1. The design document for this spec MUST NOT be written until the landscape-elements requirements are approved, so that the design uses its exact type names.
2. Implementation tasks for this spec MUST NOT start until landscape-elements has finished implementation and `npm test`, `npm run typecheck` and `npm run build` pass in the root, `backend/` and `frontend/`.
Writing this requirements document is not implementation.

## Glossary

- **Frontend**: The React app in `frontend/`.
- **MCP_Server**: The MCP tool server in the root `src/`.
- **Backend**: The Hono server in `backend/`. It forwards the `check_design` result unchanged.
- **Design**: The current design, with `lotBoundary`, `structures`, `beds`, `plantPlacements`, `northAngle`, `postcode` and `hasPets`, in the wire shape the Frontend already uses.
- **Plan_View**: The 2D SVG plan in `frontend/src/plan/PlanView.tsx`.
- **View_Toggle**: The 2D / 3D control on the Plan_View area that switches between the Plan_View and the Scene_View.
- **Scene_View**: The 3D view of the current Design, made of the Three_Layer and its controls.
- **Check_Result**: The JSON returned by `GET /api/designs/:id/check`, which is the output of `check_design`.
- **Warning**, **Warning_Kind**, **Effect**, **warningToEffect**, **Warnings_Panel**, **Theme_File**, **Reduced_Motion_Setting**: As defined in the haunted-ui spec. The Warning_Kinds are `scorch`, `sulk`, `crowding`, `pet_toxic`, `pet_unlisted`, `possum`. The Effects are `skull`, `bang`, `wilt`, `ghost`, `eyes`.
- **Season**: `summer` or `winter`. The dates come from `defaultAnalysisDates` (summer is its first date and winter its third), never hard-coded.
- **Landscape_Element**: A structure or bed attribute defined by landscape-elements: `pool`, `pool_fence`, `garage`, `deck`, `louvred_roof`, `lawn`, `bed_edging` and `window` (names to be confirmed against landscape-elements).
- **formFor**: The shared pure function `formFor` in `frontend/src/plants/symbolFor.ts` that the Plan_View uses to choose a plant's symbol form (`canopy`, `flowering`, `herb`, `strappy`, `groundcover`, `fern`) from the catalogue's `form` field.
- **castsShade**: The function `castsShade(type)` in `src/types.ts`, which is true when a structure type casts a shadow and false for every enclosure type.
- **plantFillFor**: The function `plantFillFor` in `frontend/src/plants/plantFill.ts` that chooses a plant's single fill from its Warning kinds.
- **Camera_Preset**: A fixed camera position and target, a pure function of the Design and Check_Result. The two presets are Hero_View and Bedroom_View.
- **Bedroom_View**: The "From the bedroom" Camera_Preset, placed at the window marker and looking out along the window's direction.
- **Window_Marker**: The window Landscape_Element that the Bedroom_View uses.
- **Season_Toggle**: The existing Summer/Winter control of the Plan_View and its pure season state. The Scene_View reads and sets the same state.
- **resolveHeight**: The MCP_Server function in `src/structureHeight.ts` that returns a structure's stored height, else the default for its type, else 0.
- **Resolved_Heights**: The new Check_Result field `structureHeights`, a map from structure id to the height in metres that `resolveHeight` returns.
- **Plant_Dimensions**: The new Check_Result fields `matureSpread` and `matureHeight` (metres, from the plant catalogue) on each entry of the existing `plants` map.
- **Scene_Sun**: The new Check_Result field `sceneSun`, which gives for each Season the sun's altitude in degrees and its Page_Angle at the sun sample with the highest altitude on that Season's date.
- **Page_Angle**: The direction towards the sun in page terms, in degrees clockwise from the top of the page, equal to the compass azimuth plus `northAngle`, normalised to [0, 360).
- **Scene_Builder**: The pure function `buildScene(design, checkResult, season) -> SceneSpec` in a plain `.ts` file with no React and no Three.js import.
- **SceneSpec**: The plain-object output of the Scene_Builder: a list of Scene_Objects, a sun description, a palette and fog settings.
- **Scene_Object**: One plain object in a SceneSpec, with an id, a kind (`ground`, `bed`, `structure`, `plant`, `effect`), a shape (box, extrusion, cylinder, cone, sphere, disc, blades or fronds), a position, dimensions, a colour, an opacity, a wireframe flag, effect flags and the source item id.
- **Scene_Mapping**: The pure function that converts a plan point in metres (x right, y up the page) to a scene point, and its inverse.
- **Three_Layer**: The thin React and Three.js code that renders a SceneSpec. It contains no design logic.
- **Camera_Controls**: Orbit, zoom and pan with the mouse on the Scene_View.
- **Hero_View**: The Camera_Preset that frames the whole lot in a 16:9 frame, about 35 degrees above the ground, from the sunlit side of the lot, used for screenshots and the demo video.
- **Sunlit_Page_Side**: The side of the page that faces true north. The server or the existing pure helper `compassToPage` supplies it from `northAngle`. The Frontend never converts a compass bearing.
- **Scene_Summary**: The accessible text description of the Scene_View.
- **Item**: A bed, a structure or a plant placement of the Design.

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

1. THE Frontend SHALL add `three` and its TypeScript types as dependencies in `frontend/package.json`.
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
4. FOR ALL Designs, THE Scene_Builder SHALL produce exactly one Scene_Object of kind `structure` for each structure of the Design, including each structure of the types `pool`, `pool_fence`, `garage`, `deck`, `louvred_roof`, `lawn` and `window` (names to be confirmed against landscape-elements).
5. FOR ALL Designs, THE Scene_Builder SHALL produce exactly one Scene_Object of kind `plant` for each plant placement of the Design.
6. THE Scene_Builder SHALL give each Scene_Object of kind `bed`, `structure` or `plant` the id of its source Item, and no two Scene_Objects SHALL share the same kind and source id.
7. FOR ALL Designs, THE Scene_Builder SHALL produce exactly one Scene_Object of kind `ground` for the lot.
8. THE Scene_Builder SHALL produce the same SceneSpec for the same Design, Check_Result and Season (determinism).
9. THE Scene_Builder SHALL leave its input Design and Check_Result unchanged.
10. WHEN the Design has no beds, no structures and no plant placements, THE Scene_Builder SHALL return a SceneSpec that has only the ground and the sun.
11. IF a plant placement refers to a plant id that has no entry in `checkResult.plants`, THEN THE Scene_Builder SHALL still produce one Scene_Object for that placement, using a neutral default size and the placement's own `spread`.
12. IF a structure id has no entry in `checkResult.structureHeights`, THEN THE Scene_Builder SHALL use a height of 0 for that structure and SHALL not compute a height from the structure type.
13. IF the Check_Result has no `sceneSun` field, THEN THE Scene_Builder SHALL return a SceneSpec with a fixed, shadowless ambient light and a flag that tells the Scene_View the sun is unavailable.
14. THE Scene_Builder SHALL describe a bed's edging as a border field of that bed's own Scene_Object, so that a bed with edging is still exactly one Scene_Object (to be confirmed against landscape-elements, which decides whether edging is a bed attribute or a separate item; if it is a separate item, the one-object-per-item rule of criteria 3 to 6 applies to it).

### Requirement 6: Lot, beds and structures

**User Story:** As a homeowner, I want the lot, beds and structures drawn at their real size, so that the 3D yard matches my plan.

#### Acceptance Criteria

1. THE Scene_Builder SHALL describe the ground as the lot boundary polygon, drawn as a flat surface at height 0, in plain ground colour whenever the Design has at least one `lawn` area.
2. THE Scene_Builder SHALL describe each bed as its polygon extruded to a low raised height of 0.2 metres.
3. THE Scene_Builder SHALL describe each structure as its polygon extruded to the height in `checkResult.structureHeights` for that structure id.
4. WHEN the structure type is `house`, THE Scene_Builder SHALL describe the structure as a solid, opaque block.
5. WHEN the structure type is `netted_enclosure`, THE Scene_Builder SHALL describe the structure as a mesh with the wireframe flag set.
6. WHEN the structure type is `glasshouse` or `shade_house`, THE Scene_Builder SHALL describe the structure as translucent, with an opacity above 0 and below 1.
7. WHEN the structure height is 0, THE Scene_Builder SHALL describe the structure as a flat surface of 0.02 metres, so that a `path` or `patio` is still visible and still one Scene_Object.
8. THE Scene_Builder SHALL use the same bed and structure colours as the Plan_View, taken from the Theme_File through a colour map passed to the Three_Layer, and SHALL not define a colour literal in the Scene_Builder.
9. WHEN a bed polygon has fewer than 3 points, THE Scene_Builder SHALL still produce one Scene_Object for that bed, with a zero-area footprint flag set.
10. WHEN the structure type is `pool`, THE Scene_Builder SHALL describe the structure as a water surface slightly recessed below ground level, translucent blue, with an opacity above 0 and below 1.
11. WHEN the structure type is `pool_fence`, THE Scene_Builder SHALL describe the structure as a railing with the height from `checkResult.structureHeights` (1.2 m), with a gate at the gate position given by the structure, and SHALL give the fence no solid wall.
12. WHEN the structure type is `garage`, THE Scene_Builder SHALL describe the structure as a solid, opaque block in the garage's own colour.
13. WHEN the structure type is `deck`, THE Scene_Builder SHALL describe the structure as a raised timber platform of the height from `checkResult.structureHeights` (0.3 m), drawn with timber boards.
14. WHEN the structure type is `louvred_roof`, THE Scene_Builder SHALL describe the structure as slats overhead at the height from `checkResult.structureHeights` (2.7 m), drawn as closed slats while its state is closed and as an outline only while its state is open.
15. WHEN a `lawn` area exists, THE Scene_Builder SHALL describe each lawn area as a grass surface on the ground.
16. WHEN a bed has edging, THE Scene_Builder SHALL describe the edging as a thin raised border around the bed, in the colour of the edging's material and with its raised height from `checkResult.structureHeights` or the bed's own server field.
17. WHEN a `window` exists, THE Scene_Builder SHALL describe the window as a small panel on the house wall, in the window colour of the Plan_View, with the window's name for the hover label.
18. THE Scene_Builder SHALL take every height of a new element type from the Check_Result and SHALL not compute or default a height in the browser.
19. THE Scene_Builder SHALL use the same material treatment per surface as the Plan_View (grass for lawn, mulch for beds, paving for paving and patio, roof for house and garage, blue water with a light coping edge, timber boards for deck).

### Requirement 7: Plants

**User Story:** As a homeowner, I want plants drawn with sizes that match the plant catalogue, so that I can judge how crowded and how tall the planting will be.

#### Acceptance Criteria

1. THE Scene_Builder SHALL describe each plant as a simple shape (a cone or a sphere on a short trunk) at the placement's position.
2. THE Scene_Builder SHALL set the footprint diameter of each plant to the placement's `spread`, the same value the Plan_View draws.
3. THE Scene_Builder SHALL set the height of each plant to `matureHeight` from `checkResult.plants` for the plant id of the placement.
4. THE Scene_Builder SHALL place each plant on top of its bed's raised surface, so that the plant base is at the bed height.
5. THE Scene_Builder SHALL give each plant Scene_Object the plant's common name and botanical name from `checkResult.plants`.
6. THE Frontend SHALL show a plant at its mature size, and the Scene_View SHALL state in the Scene_Summary that plants are drawn at mature size.

### Requirement 8: Haunted effects

**User Story:** As a homeowner, I want doomed plants to look doomed in 3D just as in 2D, so that I see the problem before I buy.

#### Acceptance Criteria

1. THE Scene_Builder SHALL choose the Effect of each Warning using only `warningToEffect`, and SHALL not repeat the mapping.
2. WHEN a plant placement has a Warning of kind `pet_toxic`, THE Scene_Builder SHALL attach a `skull` effect flag to that plant's Scene_Object and add a skull Scene_Object above the plant.
3. WHEN a plant placement has a Warning of kind `scorch`, THE Scene_Builder SHALL set the plant's colour to the brown wilt colour and mark the plant as drooping.
4. WHEN a plant placement has a Warning of kind `sulk`, THE Scene_Builder SHALL set the plant's opacity above 0 and below 1 and mark the plant as a ghost.
5. WHEN a plant placement has a Warning of kind `possum`, THE Scene_Builder SHALL attach an `eyes` effect flag and add a pair of glowing-eyes Scene_Objects at the plant.
6. WHEN a plant placement has a Warning of kind `pet_unlisted` or `crowding`, THE Scene_Builder SHALL attach a `bang` effect flag and add an "!" Scene_Object above the plant.
7. WHEN a plant placement has both a `scorch` and a `sulk` Warning, THE Scene_Builder SHALL apply the brown wilt fill only, as the Plant_Fill rule of haunted-ui does.
8. THE Scene_Builder SHALL attach each effect Scene_Object to its source placement id, and the one-to-one count of Requirement 5 SHALL apply to Scene_Objects of kind `plant` only.
9. FOR ALL Designs and Check_Results, the set of Effects on each plant in the SceneSpec SHALL equal the set of `warningToEffect(kind)` of that placement's Warnings.
10. WHEN a Warning has a `placementId` that matches no plant placement of the Design, THE Scene_Builder SHALL ignore that Warning in the scene and keep the Warning in the Scene_Summary.
11. WHILE the Reduced_Motion_Setting is on, THE Three_Layer SHALL show every Effect as a static object.

### Requirement 9: Night palette and fog

**User Story:** As a homeowner, I want the 3D view to look like the rest of the haunted app, so that the app feels like one place.

#### Acceptance Criteria

1. THE Three_Layer SHALL take the scene background, ground, fog and effect colours from the Theme_File CSS variables and SHALL define no colour literal in Frontend code outside the Theme_File.
2. THE Three_Layer SHALL add scene fog whose colour is the fog colour of the Theme_File.
3. THE Scene_Builder SHALL describe the fog distances as a function of the lot size, so that the whole lot stays visible from the Hero_View.
4. THE Scene_View SHALL keep the contrast ratio of its text overlays (the hover label and the controls) at least 4.5:1.

### Requirement 10: Server data for heights, sizes and sun

**User Story:** As a developer, I want heights, plant sizes and the sun direction to come from the server, so that the 3D view cannot disagree with the sun-hours calculation or the catalogue.

#### Acceptance Criteria

1. THE MCP_Server SHALL include `structureHeights` in the `check_design` result, as a map from the id of every structure of the Design to the value returned by `resolveHeight` for that structure.
2. THE MCP_Server SHALL include `matureSpread` and `matureHeight`, in metres from the plant catalogue, on each entry of the `plants` map of the `check_design` result.
3. THE MCP_Server SHALL include `sceneSun` in the `check_design` result, with one entry for `summer` (21 December) and one for `winter` (21 June) at the Design's location.
4. THE MCP_Server SHALL compute each `sceneSun` entry from the sun sample with the highest altitude on that date, the same sample rule that `winterShadows` uses.
5. THE MCP_Server SHALL give each `sceneSun` entry an `altitudeDeg`, a `pageAngleDeg` equal to the compass azimuth of that sample plus the Design's `northAngle`, normalised to [0, 360), and a `sunUp` flag that is true when `altitudeDeg` is above 0.
6. THE MCP_Server SHALL use the existing `compassToPage` function for the Page_Angle and SHALL add no second compass conversion.
7. THE MCP_Server SHALL keep every existing field and shape of the `check_design` result unchanged, including `beds`, `warnings`, `unknownPlantIds`, `plants`, `location` and `winterShadows`.
8. THE MCP_Server SHALL update the `check_design` output schema to include the new fields, with the new fields allowed to be absent so that older results still validate.
9. FOR ALL Designs, THE `structureHeights` map SHALL have exactly one entry for each structure of the Design, and each value SHALL equal `resolveHeight` of that structure.
10. FOR ALL Designs, the heights in `structureHeights` SHALL equal the effective heights used by the sun-hours calculation and by `winterShadows`.
11. WHEN the highest altitude on the date is at or below the horizon, THE MCP_Server SHALL set `sunUp` to false and still give the `altitudeDeg` and `pageAngleDeg` of that sample.
12. THE Frontend SHALL add the new optional fields to its own copy of the wire types in `frontend/src/api/types.ts`, with a comment naming the source file.
13. THE Backend SHALL pass the new fields through unchanged and SHALL need no code change for them.
14. THE Frontend SHALL do no compass-to-page conversion and no `resolveHeight` calculation.

### Requirement 11: Sun and shadows

**User Story:** As a homeowner, I want the 3D shadows to come from the real sun at my address, so that I can see which beds are shaded.

#### Acceptance Criteria

1. THE Scene_Builder SHALL describe a directional light whose direction is derived from the `altitudeDeg` and `pageAngleDeg` of the `sceneSun` entry for the current Season, using the Scene_Mapping for the horizontal direction.
2. THE Scene_Builder SHALL place the light on the side of the scene given by the Page_Angle, so that a Page_Angle of 0 puts the sun at the top of the page and a Page_Angle of 90 puts it at the right of the page.
3. THE Three_Layer SHALL enable shadow casting for the directional light, for each structure and for each plant, and shadow receiving for the ground and for each bed.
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

### Requirement 13: Camera, interaction and hover

**User Story:** As a homeowner, I want to look around the yard in 3D and read what each object is, so that I can inspect every plant.

#### Acceptance Criteria

1. THE Scene_View SHALL provide Camera_Controls: orbit with the left mouse button, zoom with the wheel, and pan with the right mouse button.
2. THE Camera_Controls SHALL limit the polar angle so that the camera stays above the ground, and SHALL limit the zoom distance to a minimum and a maximum derived from the lot size.
3. THE Scene_View SHALL provide a "Reset view" native button that returns the camera to the default view for the lot.
4. THE Scene_View SHALL provide a "Hero view" native button that moves the camera to a fixed preset, defined as a pure function of the lot's bounding box.
5. THE Hero_View SHALL be identical for the same lot, so that two screenshots of the same Design match.
6. WHEN the pointer is over a Scene_Object of kind `bed`, `structure` or `plant`, THE Scene_View SHALL show a text label with the object's name.
7. WHEN the pointer is over a plant, THE Scene_View SHALL list in the label every Warning of that placement with its message, and the `detail` text of a `pet_unlisted` Warning.
8. WHEN the pointer leaves all Scene_Objects, THE Scene_View SHALL hide the label.
9. THE Scene_View SHALL never add, move, resize or remove an Item, and SHALL not call any endpoint other than the existing read endpoints.
10. THE Scene_View and the Three_Layer SHALL have no write path to the Design, so that no pointer or keyboard event in 3D changes the Design.
11. THE Reset view and Hero view buttons SHALL have accessible names.
12. WHILE the Reduced_Motion_Setting is on, THE Scene_View SHALL apply every camera change immediately, with no animated transition, no camera damping and no auto-rotation.
13. THE Scene_View SHALL not auto-rotate the camera, whatever the Reduced_Motion_Setting.

### Requirement 14: Accessibility and no 3D-only information

**User Story:** As a user of assistive technology, I want the 3D view to have a text equivalent, so that I get the same information without seeing the canvas.

#### Acceptance Criteria

1. THE Scene_View SHALL give the canvas an accessible name and a role, and SHALL link the canvas to the Scene_Summary.
2. THE Scene_Summary SHALL state the Design name, the Season, the number of beds, structures and plants, and the number of Warnings.
3. THE Scene_Summary SHALL list each Warning's message, so that the information carried by Effects is available as text.
4. THE Scene_Summary SHALL be a pure function of the SceneSpec or of the Design and Check_Result, in a plain `.ts` file, with a test file next to it.
5. THE Frontend SHALL keep the Warnings_Panel visible and unchanged while the View_Toggle is on 3D.
6. THE Scene_View SHALL carry no information that the Warnings_Panel, the Scene_Summary and the 2D Plan_View do not also carry in text or in 2D.
7. THE Scene_View SHALL make the View_Toggle, the Season control, "Reset view" and "Hero view" reachable by keyboard, with a visible focus indicator.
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

### Requirement 18: Day and night lighting switch (Stretch)

**User Story:** As a homeowner, I want to switch between day and night lighting, so that I can see the yard in both.

#### Acceptance Criteria

1. WHERE the lighting switch is built, THE Scene_View SHALL provide a Day / Night control that is operable with the keyboard and exposes its state to assistive technology.
2. WHERE the lighting switch is built, WHILE the control is on Night, THE Scene_Builder SHALL use the night palette of Requirement 9.
3. WHERE the lighting switch is built, WHILE the control is on Day, THE Scene_Builder SHALL use a day palette taken from Theme_File variables and SHALL keep every warning Effect visible.
4. WHERE the lighting switch is built, THE Scene_View SHALL start on Night.

## Open Points

- **Plant size source.** The brief says plants are sized by mature spread and height. Requirement 7 uses the placement's stored `spread` for the footprint, because that is what the Plan_View draws, and `matureHeight` for the height. `matureSpread` is added to the Check_Result and shown in the label, so the design step can switch the footprint to `matureSpread` if the user prefers. Confirm which is wanted.
- **Season dates.** Summer is 21 December and Winter is 21 June, as in the existing `defaultAnalysisDates` and `winterShadows`. This assumes the existing southern-hemisphere analysis dates; the design step MUST read them from `defaultAnalysisDates` rather than hard-code them.
