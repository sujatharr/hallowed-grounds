# Requirements Document

## Introduction

This spec makes the 2D Plan_View look like a landscape architect's plan: top-down plant symbols with leafy canopies, surface textures for lawn, beds, paving and roofs, and plant labels that appear only on hover or keyboard focus. The haunted night palette and every existing warning effect (wilt, ghost, skull, eyes, "!") stay. The spec also adds a "Tidy bed" action that lays the plants of one bed out in neat rows, tallest plants on the south side.

The spec also merges the panel controls that change the plan view and its surrounding layout: a collapsible chat panel, rulers and a 1 m grid on the Plan_View, and collapsible Warnings and Shopping list panels that reopen on their own when new content needs attention.

The visual logic is pure and testable without a browser. `symbolFor(category, spread, seed)` returns SVG path data. `arrangeBed(design, bedId, heights)` returns new plant positions. The compass-to-page conversion for "south" happens only in the MCP_Server, using the existing `compassToPage` in `src/sun/pageDirection.ts`. The Frontend does no compass maths.

Assumptions made in this document (reviewable):

- The plant catalogue has no "tree" category. Its categories are `herb`, `vegetable`, `fruit`, `flowering`, `native`, `shrub`, `groundcover` and `shade`. Requirement 1 maps these to the five symbol styles in the request, and treats `shrub`, `fruit` and `native` as the tree/shrub style.
- The Frontend needs each plant's category, which the Check_Result does not carry today. Requirement 4 adds it as one backward-compatible field.
- Gravel beds keep their present look. Only mulch beds get the mulch stipple texture, because the request names mulch only.
- Only the Warnings_Panel reopens by itself. A collapsed Warnings_Panel reopens when the new Check_Result holds a Warning that was not in the previous Check_Result for the same design. The test for "new" is the haunted-ui function `newWarnings(previous, next)` in `frontend/src/plants/newWarnings.ts`. It takes two Warning lists, `previous: readonly {placementId, kind}[]` and `next: readonly T[]` (T has `placementId` and `kind`), and returns the entries of `next` whose (`placementId`, `kind`) pair is not in `previous`, one per distinct pair. Identity is the pair, so a change in count, order or message text does not count as new. The Warnings_Panel does not reopen for the first Check_Result after a design switch or a new design. The count-based rule and the `shouldReopen` function of the earlier draft are removed. The Warnings_Panel calls `newWarnings` directly, with no wrapper.
- The Shopping_Panel and the Chat_Panel never reopen by themselves. The Shopping_Panel header shows the shopping list count only.
- Panel open or closed state (Chat_Panel, Warnings_Panel, Shopping_Panel) is remembered between page sessions in `localStorage` under one namespaced key. Every read and write is wrapped in try/catch. IF `localStorage` is unavailable, throws, or holds invalid data, THEN all three panels default to open. This replaces the earlier assumption that panel state is not stored. The persistence logic is a pure function that takes the storage as an argument, so tests can inject a fake.
- Collapsing the Chat_Panel gives the Plan_View the Chat_Panel's column. The Chat_Panel becomes a slim bar at the edge with an expand button. The Plan_View therefore widens, and does not only fill space inside the same column.
- Rulers and the grid are drawn inside the Plan_View SVG from the same plan transform as the lot, so they follow the metres coordinate convention (origin at the bottom-left of the lot, y up, y flipped only when drawing). The grid is on by default and the user can turn it off.
- The existing layout rules from the panel-layout-overlap spec (no overlap between regions, and the 800 px stacking breakpoint) stay in force. This document supersedes the earlier statement that the `App.layout.test.tsx`, `App.layout.css.test.ts` and `App.layout.theme.css.test.ts` tests pass unchanged: they are extended to cover the collapsed Chat_Panel state, and their expanded-state assertions stay unchanged. Collapsing a Warnings_Panel or Shopping_Panel changes only the size of its own region.
- Existing tests that assert the old behaviour (plant labels always visible, `arrange_bed` absent from the allowlist, the tool list and the prompt rule list) contradict this spec and are updated. All other existing tests pass unchanged.

## Glossary

- **Frontend**: The React app in `frontend/`.
- **Backend**: The Hono server in `backend/`.
- **MCP_Server**: The MCP tool server in the root `src/`.
- **Groundskeeper**: The AI assistant run by the Backend, which can call only the tools in the Tool_Allowlist.
- **Tool_Allowlist**: `DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`.
- **System_Prompt**: The Groundskeeper prompt built by `buildSystemPrompt` in `backend/src/claude/systemPrompt.ts`.
- **Plan_View**: The 2D SVG plan in `frontend/src/plan/PlanView.tsx`.
- **Design**, **Bed**, **Structure**, **PlantPlacement**: As defined in `src/types.ts`. A PlantPlacement has an `id`, a `plantId`, a `bedId`, a `position` and a `spread`.
- **Check_Result**: The JSON returned by `GET /api/designs/:id/check`, the output of `check_design`.
- **Warning**, **Effect**, **warningToEffect**, **EFFECT_GLYPH**, **EFFECT_NAME**, **Theme_File**, **Reduced_Motion_Setting**: As defined in the haunted-ui spec. The Effects are `skull`, `bang`, `wilt`, `ghost` and `eyes`.
- **Category**: A plant category from `src/plants/types.ts`.
- **Symbol_Style**: One of `canopy`, `flowering_canopy`, `leaf_cluster`, `stipple_patch` or `fronds`.
- **symbolFor**: The pure function `symbolFor(category, spread, seed) -> PlantSymbol` in a plain `.ts` file in `frontend/src/plants/`, with no React.
- **PlantSymbol**: The object returned by `symbolFor`. It holds SVG path data strings in a local frame in metres whose origin is the plant centre: `body`, `centre` (the darker core, empty when the style has none) and `detail` (flower dots, fronds, leaf veins or stipple dots, empty when the style has none).
- **Seed**: A string, the PlantPlacement `id`, from which `symbolFor` derives all variation.
- **Plant_Symbol**: The rendered form of a PlantSymbol on the Plan_View, including its drop shadow.
- **Texture**: An SVG `<pattern>` fill defined inside the Plan_View SVG and coloured only by Theme_File variables.
- **Texture_Surface**: One of `lawn`, `bed`, `paving` or `roof`.
- **Hover_Card**: The card that shows a plant's details on hover or keyboard focus.
- **Highlight**: The visible emphasis on a plant while its Hover_Card is shown.
- **arrangeBed**: The pure function in a plain `.ts` file in `src/` that computes tidy positions for the plants of one Bed.
- **South_Vector**: The unit vector, in page coordinates (x right, y up), that points to the south side of the page. The MCP_Server derives it from `compassToPage(180, northAngle)`.
- **Southness**: For a point, its dot product with the South_Vector. A larger value is further south.
- **Row**: A set of plants whose centres have the same Southness after arrangement.
- **arrange_bed**: The MCP tool `arrange_bed(design_id, bed_id)`.
- **Tidy_Button**: The "Tidy bed" button in the Selection_Panel.
- **Selection_Panel**: `frontend/src/plan/SelectionPanel.tsx`.
- **Chat_Panel**: The chat panel in `frontend/src/chat/ChatPanel.tsx`, shown in the `aside` of the app layout.
- **Warnings_Panel**: `frontend/src/plants/WarningsPanel.tsx`.
- **Shopping_Panel**: `frontend/src/plants/ShoppingListPanel.tsx`.
- **Collapsible_Panel**: The Chat_Panel, the Warnings_Panel or the Shopping_Panel. Each has a header with a toggle button, a body that is hidden while the panel is collapsed, and an open state.
- **Panel_Toggle**: The button in a Collapsible_Panel header that collapses or expands the panel.
- **Item_Count**: The number of Warnings in the Check_Result for the Warnings_Panel, and the number of entries in the shopping list for the Shopping_Panel. It is shown in the panel header.
- **newWarnings**: The existing pure function `newWarnings<T extends {placementId, kind}>(previous: readonly {placementId, kind}[], next: readonly T[]): T[]` in `frontend/src/plants/newWarnings.ts`. It returns the entries of `next` whose (`placementId`, `kind`) pair is not in `previous`, one per distinct pair, in `next` order.
- **Collapsed_Bar**: The slim bar that the Chat_Panel becomes while collapsed. It sits at the edge of the layout, holds the Panel_Toggle (the expand button), and takes far less width than the open Chat_Panel.
- **Chat_Column**: The layout column of the `aside` region that holds the Chat_Panel.
- **Panel_Storage_Key**: The single namespaced `localStorage` key, `hallowed-grounds:panel-state`, that holds the open state of the three Collapsible_Panels as JSON `{ "chat": boolean, "warnings": boolean, "shopping": boolean }`.
- **panelStorage**: The pure, injectable functions `loadPanelState(storage)` and `savePanelState(storage, state)` in a plain `.ts` file in `frontend/src/plants/`, with no React. `storage` is an object with `getItem` and `setItem`, so tests pass a fake.
- **Ruler**: A strip along the top edge and the left edge of the Plan_View that shows metre tick marks and labels.
- **Grid**: The set of lines drawn at every whole metre across the lot on the Plan_View.
- **Grid_Toggle**: The control that shows or hides the Grid.
- **rulerTicks**: The pure function `rulerTicks(extentMetres, scale, minSpacingPx) -> Tick[]` in a plain `.ts` file in `frontend/src/plan/`, with no React. A Tick has a value in metres, a position in screen pixels along the ruler axis, and a `major` flag.

## Requirements

### Requirement 1: Plant symbol generator

**User Story:** As a homeowner, I want each plant drawn as the kind of plant it is, so that the plan reads like a real landscape drawing.

#### Acceptance Criteria

1. THE symbolFor function SHALL map each Category to a Symbol_Style as follows: `shrub`, `fruit` and `native` to `canopy`; `flowering` to `flowering_canopy`; `herb` and `vegetable` to `leaf_cluster`; `groundcover` to `stipple_patch`; `shade` to `fronds`.
2. IF the category passed to symbolFor is not a known Category, THEN THE symbolFor function SHALL return the `canopy` Symbol_Style.
3. WHEN the Symbol_Style is `canopy` or `flowering_canopy`, THE symbolFor function SHALL return a `body` path that is a scalloped outline of at least 6 lobes, and a non-empty `centre` path.
4. WHEN the Symbol_Style is `flowering_canopy`, THE symbolFor function SHALL return a `detail` path containing at least 3 flower dots.
5. WHEN the Symbol_Style is `leaf_cluster`, THE symbolFor function SHALL return a `body` path made of at least 3 separate leaf shapes.
6. WHEN the Symbol_Style is `stipple_patch`, THE symbolFor function SHALL return a `body` path for an irregular patch outline and a `detail` path of at least 8 stipple dots.
7. WHEN the Symbol_Style is `fronds`, THE symbolFor function SHALL return a `body` path made of at least 5 fronds radiating from the origin.
8. THE symbolFor function SHALL return only finite numbers in every path, and every point of every path SHALL lie within a distance of `spread / 2` from the origin.
9. IF the spread passed to symbolFor is not a finite number greater than 0, THEN THE symbolFor function SHALL return a PlantSymbol with empty `body`, `centre` and `detail` paths.
10. THE symbolFor function SHALL be pure: for the same arguments, THE symbolFor function SHALL return an equal PlantSymbol.
11. THE symbolFor function SHALL have no dependency on React, the DOM or the Theme_File.

### Requirement 2: Deterministic variation

**User Story:** As a homeowner, I want a row of the same plant to look natural rather than stamped, so that the plan feels hand-drawn.

#### Acceptance Criteria

1. THE symbolFor function SHALL derive its variation of lobe count, lobe radii, rotation, leaf angles, frond lengths and dot positions only from the Seed.
2. WHEN symbolFor is called twice with the same Category, spread and Seed, THE symbolFor function SHALL return equal PlantSymbols.
3. WHEN symbolFor is called for the same Category and spread with 20 different Seeds, THE symbolFor function SHALL return at least 2 distinct PlantSymbols.
4. THE Plan_View SHALL pass the PlantPlacement `id` as the Seed, so that a plant keeps the same symbol across renders, zoom levels and reloads.
5. THE Plan_View SHALL keep the same symbol for a PlantPlacement when the PlantPlacement `position` changes.

### Requirement 3: Plant symbols on the plan

**User Story:** As a homeowner, I want plants drawn as symbols sized by their spread, so that I can judge the real footprint of each plant.

#### Acceptance Criteria

1. THE Plan_View SHALL draw each PlantPlacement as a Plant_Symbol centred on `toScreen(position)`, in place of the plain circle.
2. THE Plan_View SHALL scale each Plant_Symbol so that its diameter equals the PlantPlacement `spread` multiplied by the current plan scale.
3. THE Plan_View SHALL draw a soft drop shadow beneath each Plant_Symbol of style `canopy` or `flowering_canopy`.
4. THE Plan_View SHALL select the Symbol_Style from the plant's Category in the Check_Result, and SHALL use the `canopy` Symbol_Style WHILE the Check_Result has no Category for that plant.
5. WHILE the Plant_Symbol fill is `brown`, THE Plan_View SHALL draw the symbol with the existing wilt appearance.
6. WHILE the Plant_Symbol fill is `ghost`, THE Plan_View SHALL draw the symbol with the existing ghost translucency.
7. THE Plan_View SHALL draw the skull, eyes and "!" marks, their side glyphs, the warning count text and the reveal animation as it does today, on top of the Plant_Symbol, for the same warnings.
8. THE Plan_View SHALL keep the hit-test, the selection outline, the `data-testid="plant"` group, the `data-fill` attribute and the `data-warning-count` attribute for each plant unchanged.
9. THE Plan_View SHALL keep the plan scale independent of the Plant_Symbols, so that adding or moving plants does not change the plan transform.

### Requirement 4: Plant category in the Check_Result

**User Story:** As a developer, I want the Frontend to receive each plant's category, so that the symbol style needs no catalogue in the browser.

#### Acceptance Criteria

1. THE MCP_Server SHALL add a `category` field, a Category, to each entry of the `plants` map in the `check_design` output.
2. THE MCP_Server SHALL update the `check_design` output schema so that `category` is present and valid.
3. THE Backend SHALL forward the `category` field unchanged.
4. THE Frontend SHALL add `category` to its own copy of the Check_Result type in `frontend/src/api/types.ts` as an optional field, so that an older Backend response is still valid.
5. THE MCP_Server SHALL leave every existing `check_design` field unchanged.

### Requirement 5: Textures

**User Story:** As a homeowner, I want lawn, beds, paving and roofs to have recognisable textures, so that the plan is easy to read at a glance.

#### Acceptance Criteria

1. THE Plan_View SHALL define one Texture for each Texture_Surface as an SVG `<pattern>` in its `<defs>`: a fine grass texture for `lawn`, a mulch stipple texture for `bed`, a paving texture for `paving` and a roof hatch texture for `roof`.
2. THE Plan_View SHALL fill the lot polygon with the `lawn` Texture over its lawn colour.
3. THE Plan_View SHALL fill each Bed whose surface is `mulch` with the `bed` Texture over its mulch colour.
4. THE Plan_View SHALL keep each Bed whose surface is `gravel` with its present fill.
5. THE Plan_View SHALL fill each Structure of type `patio` or `path` with the `paving` Texture, and each Structure of type `house` with the `roof` Texture.
6. THE Plan_View SHALL keep the fill of every other Structure type unchanged, including the enclosure mesh.
7. THE Plan_View SHALL colour every Texture only with `var(--name)` references to the Theme_File, so that no colour literal appears in a component or stylesheet other than the Theme_File.
8. THE Plan_View SHALL define each Texture in screen pixels, so that the pattern cell size stays constant at every zoom level.
9. THE Plan_View SHALL use pattern ids that are unique within the Plan_View SVG.
10. THE Plan_View SHALL show the same Texture in the legend swatch of a Structure type as on the plan, for `house`, `patio` and `path`.
11. THE Plan_View SHALL keep bed polygons, structure polygons, selection outlines and the winter shadow layer visible above the Textures.

### Requirement 6: Plant labels on hover or focus

**User Story:** As a homeowner, I want a clean plan with plant labels only when I ask for them, so that the drawing stays readable.

#### Acceptance Criteria

1. THE Plan_View SHALL draw no plant label text by default.
2. THE Plan_View SHALL keep the bed labels and the structure labels, with their present fitting and overlap rules.
3. THE Plan_View SHALL leave plant labels out of the label fitting, so that a hidden plant label cannot hide a bed or structure label.
4. WHEN the pointer enters a plant, THE Plan_View SHALL apply the Highlight to the plant and show its Hover_Card.
5. WHEN a plant receives keyboard focus, THE Plan_View SHALL apply the Highlight to the plant and show its Hover_Card.
6. WHEN the pointer leaves the plant, THE Plan_View SHALL remove the Highlight and hide the Hover_Card, unless the plant still has keyboard focus.
7. WHEN a plant loses keyboard focus, THE Plan_View SHALL remove the Highlight and hide the Hover_Card, unless the pointer is still over the plant.
8. WHEN the user presses Escape while a Hover_Card is shown and no item is selected, THE Plan_View SHALL hide the Hover_Card.
9. THE Hover_Card SHALL show the common name, the botanical name and the spread in metres of the plant.
10. THE Hover_Card SHALL list each Warning of the plant with the EFFECT_GLYPH and EFFECT_NAME of its `warningToEffect` Effect, and the Warning message.
11. WHILE a plant has no Warning, THE Hover_Card SHALL show no warning list.
12. WHILE the Check_Result has no entry for the plant, THE Hover_Card SHALL show the `plantId` in place of the names.
13. THE Plan_View SHALL show at most one Hover_Card at a time.
14. THE Plan_View SHALL place the Hover_Card so that it lies fully inside the plan panel.
15. WHILE the user is panning or pinch-zooming, THE Plan_View SHALL hide the Hover_Card.
16. THE Plan_View SHALL link each plant to its Hover_Card with `aria-describedby` WHILE the Hover_Card is shown, and SHALL keep the plant's accessible name.
17. WHILE the Reduced_Motion_Setting is on, THE Plan_View SHALL show and hide the Hover_Card and the Highlight without a transition.

### Requirement 7: Tidy layout function

**User Story:** As a homeowner, I want a bed's plants laid out in tidy rows, so that the planting looks designed rather than scattered.

#### Acceptance Criteria

1. THE arrangeBed function SHALL take the Design, a bed id and a map from plant id to mature height in metres, and SHALL return either new positions for the plants of that Bed or a no-fit result.
2. THE arrangeBed function SHALL change only the `position` of each PlantPlacement of the Bed, and SHALL keep each `id`, `plantId`, `bedId` and `spread`.
3. THE arrangeBed function SHALL leave every PlantPlacement of other Beds unchanged.
4. THE arrangeBed function SHALL lay the plants out in Rows that are perpendicular to the South_Vector, spaced along the South_Vector.
5. THE arrangeBed function SHALL space neighbouring plants within a Row, and neighbouring Rows, by at least the sum of the two plants' radii, so that no two plant circles overlap.
6. THE arrangeBed function SHALL place every plant circle (centre `position`, diameter `spread`) fully inside the Bed polygon.
7. THE arrangeBed function SHALL order the plants by mature height, taller plants having greater Southness, so that for any two plants where the first has a greater Southness than the second, the mature height of the first is greater than or equal to the mature height of the second.
8. WHEN two plants have the same mature height, THE arrangeBed function SHALL order them by `plantId` first and by PlantPlacement `id` second, so that plants of the same kind sit together in a Row and the result is deterministic.
9. IF a plant id has no entry in the heights map, THEN THE arrangeBed function SHALL treat the plant's mature height as 0.
10. THE arrangeBed function SHALL round every position to the nearest millimetre, and SHALL guarantee criteria 5 and 6 for the rounded positions.
11. WHEN the Bed has no PlantPlacement, THE arrangeBed function SHALL return the Design unchanged.
12. FOR ALL Designs, applying arrangeBed to its own successful result SHALL produce the same positions (idempotence).
13. THE arrangeBed function SHALL be pure and SHALL have no dependency on the file system, the clock or random numbers.

### Requirement 8: Tidy layout when plants do not fit

**User Story:** As a homeowner, I want to be told when a bed is too small to tidy, so that nothing is moved into a bad place.

#### Acceptance Criteria

1. IF the arrangeBed function cannot place every plant of the Bed under Requirement 7 criteria 5 and 6, THEN THE arrangeBed function SHALL return a no-fit result and no positions.
2. WHEN arrangeBed returns a no-fit result, THE MCP_Server SHALL change no PlantPlacement and SHALL not save the Design.
3. WHEN arrangeBed returns a no-fit result, THE MCP_Server SHALL return an error result with the machine-readable code `does_not_fit` and a message that names the Bed and says that the plants do not fit in rows.
4. THE arrangeBed function SHALL treat a Bed polygon with fewer than 3 points or zero area as a no-fit result.

### Requirement 9: The arrange_bed MCP tool

**User Story:** As a homeowner, I want to ask the Groundskeeper to tidy a bed, so that I can do it by chat.

#### Acceptance Criteria

1. THE MCP_Server SHALL register a tool named `arrange_bed` with inputs `design_id` and `bed_id`, and the same permissive input style, output schema and error style as the existing tools.
2. WHEN `arrange_bed` is called with a valid design id and a bed id of the Design, THE MCP_Server SHALL load the Design under the per-design lock, build the heights map from the plant catalogue, derive the South_Vector from the Design's `northAngle` with `compassToPage`, call arrangeBed, save the Design and return the complete updated Design.
3. THE MCP_Server SHALL be the only place that converts the compass direction south into a page direction for the arrangement.
4. IF the design does not exist, THEN THE MCP_Server SHALL return an error result with the code `design_not_found`.
5. IF the `bed_id` does not name a Bed of the Design, THEN THE MCP_Server SHALL return an error result that says no bed with this id exists and lists the bed ids, and SHALL not save the Design.
6. IF `design_id` or `bed_id` is missing or not a string, THEN THE MCP_Server SHALL return an error result that names the field.
7. WHEN `arrange_bed` saves a Design, THE MCP_Server SHALL notify that the resource list changed, as the other mutating tools do.
8. THE `arrange_bed` description SHALL state that the page, not the compass, is the frame for left, right, up and down, that tallest plants go on the south side, and that nothing changes when the plants do not fit.
9. THE MCP_Server SHALL leave the existing tools and their schemas unchanged.

### Requirement 10: Groundskeeper access

**User Story:** As a homeowner, I want the Groundskeeper to know how to tidy a bed, so that "tidy my herb bed" works in chat.

#### Acceptance Criteria

1. THE Backend SHALL include `arrange_bed` in the Tool_Allowlist.
2. THE System_Prompt SHALL contain one new numbered rule that tells the Groundskeeper to call `arrange_bed` when the user asks to tidy, straighten or arrange the plants of a Bed.
3. THE new rule SHALL tell the Groundskeeper to say, WHEN `arrange_bed` returns `does_not_fit`, that the plants did not fit and that nothing changed.
4. THE new rule SHALL tell the Groundskeeper to report success only WHEN the `arrange_bed` result reports success.
5. THE new rule SHALL tell the Groundskeeper to call `check_design` after a successful `arrange_bed` and to report any change in Warnings.
6. THE Backend SHALL expose `POST /api/designs/:id/beds/:bedId/arrange`, which calls `arrange_bed` directly without the model and returns the updated Design with status 200.
7. IF the design id is not a valid design id, THEN THE Backend SHALL respond with status 400, and IF the bed id is blank, THEN THE Backend SHALL respond with status 400.
8. IF the MCP_Server returns `design_not_found`, THEN THE Backend SHALL respond with status 404.
9. IF the MCP_Server returns an error saying the bed does not exist, THEN THE Backend SHALL respond with status 404.
10. IF the MCP_Server returns `does_not_fit`, THEN THE Backend SHALL respond with status 409 and an error body that carries the message.
11. IF the MCP_Server is unavailable, THEN THE Backend SHALL respond with status 503, as the other direct routes do.
12. THE Backend SHALL decide each status from the error code and not from message text, as the existing routes do.

### Requirement 11: Tidy bed button

**User Story:** As a homeowner, I want a "Tidy bed" button when I select a bed, so that I can tidy it without typing.

#### Acceptance Criteria

1. WHILE a Bed is selected, THE Selection_Panel SHALL show the Tidy_Button with the label "Tidy bed".
2. WHILE a plant or a Structure is selected, THE Selection_Panel SHALL show no Tidy_Button.
3. WHILE the selected Bed has no plants, THE Tidy_Button SHALL be disabled.
4. WHILE an edit request is in flight, THE Tidy_Button SHALL be disabled.
5. WHEN the user activates the Tidy_Button, THE Frontend SHALL send the arrange request for the selected Bed to the Backend route in Requirement 10 criterion 6, with no compass or ordering data in the request.
6. WHEN the arrange request succeeds, THE Frontend SHALL replace the current Design with the returned Design, keep the Bed selected, and refresh the Check_Result.
7. IF the arrange request fails with `does_not_fit`, THEN THE Frontend SHALL leave the Design unchanged and show the message "The plants in <bed name> do not fit in rows. Nothing was moved." in the same alert region as other edit errors.
8. IF the arrange request fails for another reason, THEN THE Frontend SHALL leave the Design unchanged and show a plain error message in the same alert region.
9. THE Tidy_Button SHALL be operable with the keyboard and SHALL have a visible focus indicator.
10. THE Frontend SHALL do no compass, Southness or height maths for the arrangement.
11. WHEN the user switches design, THE Frontend SHALL discard any in-flight arrange response for the previous design, as it does for other edits.

### Requirement 12: Theme, motion, dependencies and tests

**User Story:** As a developer, I want these changes to follow the project's conventions, so that the code stays consistent and the existing behaviour stays safe.

#### Acceptance Criteria

1. THE Frontend SHALL define every new colour, shadow, font and spacing value in `frontend/src/styles/theme.css` as a CSS variable and SHALL use it elsewhere only through `var(--name)`.
2. THE Frontend SHALL keep the haunted night palette: the new tokens SHALL be dark, muted tones that match the existing tokens.
3. THE Frontend SHALL add no new animation or transition except those that Requirement 6 and Requirement 13 describe, and SHALL show them only WHILE the Reduced_Motion_Setting is off.
4. THE Frontend, Backend and MCP_Server SHALL add no new dependency.
5. THE Frontend SHALL put pure logic in plain `.ts` files with no React, with tests next to each file, in `frontend/src/plants/` for `symbolFor`.
6. THE project SHALL include property tests for symbolFor with at least 20 runs each, covering: determinism, finite numbers, all points within `spread / 2` of the origin, and distinct output across seeds.
7. THE project SHALL include property tests for arrangeBed with `numRuns` set to 20, covering: every plant circle inside the Bed polygon, no two plant circles overlapping, mature heights non-increasing from south to north for any `northAngle`, other Beds unchanged, idempotence, and that plants with the same mature height and the same `plantId` are adjacent within a Row.
8. THE project SHALL include a test that a Design whose plants do not fit is left unchanged by `arrange_bed` and returns `does_not_fit`.
9. THE project SHALL include tests that the Plan_View shows no plant label by default, shows the Hover_Card on hover and on focus with the fields of Requirement 6, and keeps every existing Effect on a plant that has Warnings.
10. THE project SHALL include a test that the Tool_Allowlist contains `arrange_bed` and that the System_Prompt contains the new rule.
11. WHEN `npm test` and `npm run typecheck` run in the root, `backend/` and `frontend/`, THE project SHALL pass every test, including the tests named in the Introduction as updated or extended.
12. THE project SHALL include property tests with `numRuns` set to 20 for rulerTicks (the rules in Requirement 15), for the Warnings_Panel reopen rule (the rules in Requirement 14 criteria 4 to 7, covering that the same Warnings in a different order, or with a different count but no new (`placementId`, `kind`) pair, do not reopen the panel, and that a new pair does), and for loadPanelState and savePanelState (the rules in Requirement 17).
13. THE project SHALL include tests that each Collapsible_Panel collapses and expands, that the Warnings_Panel reopens only for a new (`placementId`, `kind`) pair, and that the Shopping_Panel and the Chat_Panel never reopen by themselves.
14. THE Frontend SHALL make no request for the panel controls, so that the frontend talks only to the Backend `/api` endpoints with relative paths.
15. THE project SHALL include an example test in which a Design with `northAngle` 90 and plants of different mature heights in one Bed is passed to `arrange_bed`, and in the saved Design the tallest plant has the smallest x of all plants in that Bed, because south is the left side of the page.
16. THE project SHALL extend `App.layout.test.tsx`, `App.layout.css.test.ts` and `App.layout.theme.css.test.ts` to cover both the expanded and the collapsed state of the Chat_Panel, and SHALL keep every existing expanded-state assertion unchanged.

### Requirement 13: Collapsible chat panel

**User Story:** As a homeowner, I want to collapse the chat panel, so that the plan gets more room when I am not chatting.

#### Acceptance Criteria

1. THE Chat_Panel SHALL show a Panel_Toggle in its header.
2. WHEN the user activates the Panel_Toggle of an open Chat_Panel, THE Frontend SHALL collapse the Chat_Panel to the Collapsed_Bar and hide its body.
3. WHEN the user activates the Panel_Toggle of a collapsed Chat_Panel, THE Frontend SHALL expand the Chat_Panel and show its body.
4. WHILE the Chat_Panel is collapsed, THE Frontend SHALL give the Plan_View the Chat_Column, so that the Plan_View is wider than while the Chat_Panel is open, and the Chat_Panel SHALL be shown as a Collapsed_Bar at the edge of the layout.
5. WHILE the Chat_Panel is collapsed, THE Chat_Panel SHALL keep its conversation, its draft text and any in-flight chat request, so that expanding the panel shows the same state.
6. WHEN a design switch or a new design resets the conversation, THE Frontend SHALL leave the open or collapsed state of the Chat_Panel unchanged.
7. THE Panel_Toggle SHALL be a `button` with an accessible name, with `aria-expanded` set to the open state and `aria-controls` that names the panel body, and SHALL be operable with the keyboard with a visible focus indicator.
8. WHILE the Chat_Panel is collapsed, THE Frontend SHALL remove the hidden body from the tab order.
9. WHEN the page loads, THE Chat_Panel SHALL take its open state from the stored panel state of Requirement 17, and SHALL start open WHILE no valid stored state exists.
10. WHILE the Reduced_Motion_Setting is off, THE Frontend SHALL animate the collapse and expand for at most 200 ms, and WHILE the Reduced_Motion_Setting is on, THE Frontend SHALL collapse and expand without a transition.

### Requirement 14: Collapsible Warnings and Shopping list panels

**User Story:** As a homeowner, I want to collapse the Warnings and Shopping list panels, and have the Warnings panel reopen when a new warning appears, so that I can keep the screen tidy without missing a new warning.

#### Acceptance Criteria

1. THE Warnings_Panel and THE Shopping_Panel SHALL each show a Panel_Toggle in the panel header, with the behaviour of Requirement 13 criteria 2, 3, 7, 8 and 10.
2. THE Warnings_Panel and THE Shopping_Panel SHALL each show the Item_Count in the header, so that the count stays visible WHILE the panel is collapsed.
3. WHEN the page loads, THE Warnings_Panel and THE Shopping_Panel SHALL take their open state from the stored panel state of Requirement 17, and SHALL start open WHILE no valid stored state exists.
4. WHEN a new Check_Result for the same design arrives, and `newWarnings` called with the previous Check_Result warnings and the new Check_Result warnings returns at least one entry, THE Frontend SHALL expand a collapsed Warnings_Panel.
5. WHEN a new Check_Result for the same design arrives, and `newWarnings` returns no entry, THE Frontend SHALL leave the open or collapsed state of the Warnings_Panel unchanged, including WHEN the number of Warnings rises through repeated (`placementId`, `kind`) pairs only, WHEN the Warnings change order, and WHEN the number of Warnings falls.
6. WHEN the user switches design or creates a design, THE Frontend SHALL treat the next Check_Result as a first load, SHALL not reopen the Warnings_Panel for it, and SHALL leave the open or collapsed state of all panels unchanged.
7. THE Frontend SHALL decide whether a Warning is new only by calling `newWarnings`, comparing by `placementId` and `kind`, and SHALL not compare Warning counts, messages or array positions. The Frontend SHALL add no `shouldReopen` function.
8. THE Shopping_Panel SHALL not reopen by itself WHEN its Item_Count changes.
9. WHILE the Check_Result is loading or has failed, THE Frontend SHALL leave the open or collapsed state of all panels unchanged.
10. WHEN the Warnings_Panel reopens by itself, THE Frontend SHALL announce the change in a polite live region with a message that names the Warnings_Panel and the new Item_Count.
11. WHEN the Warnings_Panel reopens by itself, THE Frontend SHALL leave keyboard focus where it was.
12. WHILE a Collapsible_Panel other than the Chat_Panel is collapsed, THE Frontend SHALL give the Plan_View the freed space and SHALL keep the other panels' sizes within the existing layout rules.
### Requirement 15: Rulers and a 1 m grid on the plan

**User Story:** As a homeowner, I want rulers and a metre grid on the plan, so that I can read real distances off the drawing.

#### Acceptance Criteria

1. THE Plan_View SHALL draw a Ruler along the top edge and a Ruler along the left edge of the plan area.
2. THE Plan_View SHALL place each Ruler tick from the plan transform, so that the left Ruler shows 0 m at the bottom edge of the lot and increases upward, and the top Ruler shows 0 m at the left edge of the lot and increases to the right.
3. THE rulerTicks function SHALL return one Tick for each whole metre from 0 up to the extent of the lot, and SHALL set `major` to true for every 5th metre.
4. IF the distance between two neighbouring ticks is less than `minSpacingPx`, THEN THE rulerTicks function SHALL return only the ticks at a larger whole-metre step (2, 5, 10, 20, 50 or 100 m, the smallest that meets `minSpacingPx`), so that the Ruler labels do not overlap.
5. THE rulerTicks function SHALL return ticks in increasing order of value, with finite positions, and SHALL return no ticks WHEN the extent is not a finite number greater than 0 or the scale is not a finite number greater than 0.
6. THE rulerTicks function SHALL be pure and SHALL have no dependency on React or the DOM.
7. THE Plan_View SHALL label each major Tick in metres with the unit "m".
8. WHILE the whole-metre Grid lines are at least 8 screen pixels apart, THE Plan_View SHALL draw the Grid as lines at every whole metre inside the lot.
9. IF the Grid lines would be less than 8 screen pixels apart, THEN THE Plan_View SHALL draw the Grid at the larger step that rulerTicks returns, so that the Grid stays readable.
10. THE Plan_View SHALL draw the Grid above the lawn Texture and the Bed and Structure fills and below the plants, the selection outlines, the warning glyphs and the Hover_Card, and SHALL draw the bed labels, Structure labels and Ruler labels above the Grid, so that the Grid hides none of them.
11. THE Plan_View SHALL draw Grid lines and Ruler marks in a thin line with Theme_File colours only, and with `pointer-events` off for the Grid, so that the Grid takes no clicks, hover or focus from plants, beds and structures.
12. THE Plan_View SHALL draw the Rulers outside the lot polygon and inside the Plan_View SVG, and SHALL keep the plan scale and the plan transform independent of the Rulers, so that the pan and zoom behaviour does not change.
13. WHEN the user pans or zooms the Plan_View, THE Plan_View SHALL redraw the Ruler and the Grid from the new transform, so that the ticks stay on the same lot positions.
14. THE Plan_View SHALL define the Grid and Ruler stroke widths in screen pixels, so that line thickness stays constant at every zoom level.
15. THE Plan_View SHALL show a Grid_Toggle with an accessible name, with `aria-pressed` set to the Grid state, operable with the keyboard with a visible focus indicator, and SHALL draw the Grid on by default.
16. WHEN the user turns the Grid off, THE Plan_View SHALL hide the Grid and keep the Rulers.
17. THE Plan_View SHALL keep the Ruler and the Grid out of the label fitting, the hit-test and the Hover_Card placement, so that Requirement 6 criterion 3 and criterion 14 still hold.
18. THE Plan_View SHALL mark the Ruler and the Grid as decorative with `aria-hidden`, so that assistive technology does not read them.
19. WHILE the winter shadow layer is shown, THE Plan_View SHALL keep the Ruler and the Grid visible.

### Requirement 16: Panel controls keep the layout and theme rules

**User Story:** As a developer, I want the panel controls to follow the existing layout and theme rules, so that the earlier layout fixes do not regress.

#### Acceptance Criteria

1. THE Frontend SHALL define every new colour, font and spacing value for the Panel_Toggle, the Rulers and the Grid in `frontend/src/styles/theme.css`, and SHALL use it elsewhere only through `var(--name)`, with the 800 px breakpoint as the only exception.
2. THE Frontend SHALL keep the existing layout regions (header, aside, plan, plants) and the rules in `App.css` that prevent overlap, and SHALL pass the existing `App.layout.css.test.ts`, `App.layout.theme.css.test.ts` and `App.layout.test.tsx` expanded-state assertions without change, with the tests extended for the collapsed Chat_Panel as Requirement 12 criterion 16 states.
3. WHILE the viewport is 800 px wide or narrower, THE Frontend SHALL stack the panels as the existing layout does, in both the expanded and the collapsed state of the Chat_Panel, and SHALL keep each Panel_Toggle reachable.
4. WHEN a Collapsible_Panel is collapsed or expanded, THE Frontend SHALL leave every other panel, the Collapsed_Bar and the Plan_View free of overlap with it, as the panel-layout-overlap spec requires.
5. THE Frontend SHALL keep the panel open and collapsed state in one pure reducer in a plain `.ts` file with no React, with tests next to it, and SHALL persist it as Requirement 17 states.
6. THE Frontend SHALL add no new dependency for the panel controls, the Rulers or the Grid.

### Requirement 17: Remember panel state

**User Story:** As a homeowner, I want the panels to stay open or collapsed the way I left them, so that I do not have to rearrange the screen on every visit.

#### Acceptance Criteria

1. WHEN the open state of the Chat_Panel, the Warnings_Panel or the Shopping_Panel changes, THE Frontend SHALL write the open state of all three panels to `localStorage` under the Panel_Storage_Key as one JSON object.
2. WHEN the page loads, THE Frontend SHALL read the Panel_Storage_Key and SHALL set each panel to its stored open state.
3. THE Frontend SHALL wrap every `localStorage` read and write in try/catch.
4. IF `localStorage` is unavailable or a read throws, THEN THE loadPanelState function SHALL return all three panels open.
5. IF the stored value is not valid JSON, is not an object, or has a missing or non-boolean `chat`, `warnings` or `shopping` field, THEN THE loadPanelState function SHALL return all three panels open.
6. IF a write throws, THEN THE savePanelState function SHALL return without an error, and THE Frontend SHALL keep working with the in-memory state.
7. FOR ALL valid panel states, THE loadPanelState function applied to the output of savePanelState on the same storage SHALL return an equal panel state (round-trip property).
8. THE loadPanelState and savePanelState functions SHALL take the storage object as an argument, SHALL have no dependency on React, the DOM or the global `window`, and SHALL use no key other than the Panel_Storage_Key.
9. WHEN the user switches design or creates a design, THE Frontend SHALL leave the stored panel state unchanged.
10. THE project SHALL include tests with a fake storage for a missing key, invalid JSON, a non-object value, a wrong field type, a throwing `getItem` and a throwing `setItem`, and a round-trip property test with `numRuns` set to 20.
