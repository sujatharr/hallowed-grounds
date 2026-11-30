# Requirements Document

## Introduction

This spec makes the designer produce a convincing whole-yard design and makes the 2D and 3D views look good on video. It comes from testing the designer on My_Yard (30 Nov). In that test the designer:

- put the patio in winter shade (mean 3.2 h) instead of beside the bedroom;
- used generic Tree objects as "dwarf trees";
- planted beds sparsely (3 plants in 10 m2);
- never offered styles;
- found no vegetables;
- did not know which room is the bedroom;
- showed raw markdown in the chat.

In 3D, the bedroom camera and the sun look rotated 90 degrees, and the scene is dark and small in the frame.

Principle, as before: code calculates what models get wrong (sun, fit, placement, safety). The model chooses and explains.

Testing the designer on 30 Nov evening (Sonnet) found more problems: sun hours with long decimals, no labels in 3D, plants in 3D that look like mushrooms, no louvre control in 3D, no way to un-keep an item in the UI, a patio squeezed into a 1 m gap, beds planted with plants that would scorch or sulk, and several missing prompt rules.

The spec has eighteen requirements, in the order of the source prompt (`docs/designer-polish-spec-prompt.md`): the 3D direction bug (1), `find_spot` (2), `suggest_plants` (3), the designer rules (4), the My_Yard naming (5), chat formatting (6), 3D cosmetics (7), 2D cosmetics (8), the fixes from the 30 Nov evening testing (9 to 16), the eval case (17) and the constraints on the work (18).

This spec depends on the designer, plan-3d-view, plan-visuals, plan-visuals-polish, landscape-elements and groundskeeper-behaviour specs.

**Open point about the bug (Requirement 1).** The source prompt suspects `pageAngleToSceneDirection` in `frontend/src/scene/sceneMapping.ts`. Reading it, that function already gives the anchored values below (0 -> -z, 90 -> +x, 180 -> +z, 270 -> -x). The cause may therefore be elsewhere: `bedroomView`, `windowViews`, `sceneSun`, the compass-to-page conversion in the MCP_Server, or the sun placement in the Scene_Builder. Requirement 1 asks for failing tests first, so the tests locate the cause. The fix goes where those tests point.

## Glossary

- **Designer**: The Groundskeeper behaviour that turns a Brief into a Layout, as defined in the designer spec.
- **Design**: A yard stored by the MCP_Server, as defined in `src/types.ts`.
- **Brief**: The optional `Design.brief` object with `styles`, `uses`, `maintenance`, `fragrance`, `wishes` and `keepNotes`.
- **Style**: One entry of the Style_Catalogue (`src/styles/styles.json`), returned by `list_styles`.
- **Area**: A named region of the lot, an entry of `Design.areas`.
- **Area_Display_Name**: The name shown in the Frontend for an Area, derived from its stored name.
- **Draft**: A Design whose `draftOf` field holds the id of the Design it was copied from.
- **Layout**: The input of `apply_layout`.
- **Kept_Item**: A Design item with `keep` set to true.
- **Solid_Obstacle**: A structure that is not a ground-level surface (a house, garage, shed, gazebo, glasshouse and similar), together with any bed or Kept_Item.
- **Pool_Clear_Zone**: The band from 900 mm outside to 300 mm inside a pool fence.
- **Sun_Map**: The grid returned by `get_sun_map`, whose Cells hold mean summer and winter sun hours.
- **Cell**: One square of the Sun_Map.
- **My_Yard**: The fixture Design in `src/fixtures/myYard.ts`, copied to `docs/my-yard.design.json`. Its `northAngle` is 90.
- **Candidate**: One rectangle returned by `find_spot`.
- **Seating**: A structure of type `patio`, `deck` or `gazebo`.
- **Recommended_Count**: The new field `recommendedCount` on a plant suggestion: the number of plants of that species that fit a footprint at natural fullness.
- **Fit_Rule**: The rule `arrangeBed` uses to decide how many plants fit a bed (`src/arrangeBed.ts`).
- **Edible_Plant**: A plant returned when `suggest_plants` is called with the filter `edible`, or one tagged as a vegetable or herb in the Plant_Catalogue.
- **Plant_Catalogue**: `src/plants/catalogue.json`.
- **System_Prompt**: The prompt built by `backend/src/claude/systemPrompt.ts`.
- **Designer_Tools_Allowlist**: The list of tools the Chat_Service lets the model call, with the `designId` guard that rejects a tool call whose `design_id` differs from the Chat_Design.
- **Chat_Design**: The Design whose id is sent in the chat request.
- **Assistant_Message**: A chat message from the designer, rendered by `frontend/src/chat/ChatPanel.tsx`.
- **Message_Renderer**: The new pure parser and React component that turns an Assistant_Message into React elements.
- **Scene_View**, **Hero_View**, **Reset_View**, **Bedroom_View**, **Camera_Preset**, **Scene_Builder**, **Scene_Sun**, **Page_Angle**, **Window_Views**: As defined in the plan-3d-view spec. **Reset_View** is the camera that `resetView` returns.
- **Plan_Controls**: The pills along the top edge of the Plan_View (Summer/Winter, 2D/3D, Fit, Fit beds).
- **Pill_Row**: The row that holds the Plan_Controls.
- **Hover_Label**: The text shown in the Scene_View for the item under the pointer.
- **Theme_File**: `frontend/src/styles/theme.css`, the only place colours, fonts and spacing are defined.
- **Day_Theme** and **Night_Theme**: The `data-theme` values `day` and `night`.
- **Pets_Toggle**: The existing control that sets whether pets are shown (`hasPets`) in the Frontend.
- **Pet_Skull**: The `skull` Effect shown on a plant for a `pet_toxic` Warning.
- **check_design**: The existing MCP_Server tool. Its output is the Check_Result.
- **Golden_Files**: The committed golden outputs that the preservation tests compare against.
- **Sun_Hours_Text**: Any sun-hours number that appears in text a person reads: in a designer reply, in a tool's summary or message text, or in a warning message the MCP_Server builds. Numeric fields of a tool's structured output are not Sun_Hours_Text.
- **Scene_Label**: A text label in the Scene_View that names a bed, a structure or an Area, drawn at its object so that it faces the camera.
- **Label_Fit**: The rule that a Scene_Label is shown only when its text fits inside the screen footprint of its object, and is hidden otherwise.
- **Contrast_Ratio**: The WCAG relative-luminance contrast ratio of two colours.
- **Plant_Form**: The value `formFor` returns for a plant (`canopy`, `flowering`, `herb`, `strappy`, `groundcover` or `fern`).
- **Plant_Shape**: The set of Scene_Objects the Scene_Builder emits for one plant placement, chosen by its Plant_Form.
- **Tree_Trunk**: The visible trunk of a Tree (an entry of `Design.trees`).
- **Louvre_Pills**: The Open and Close controls for a louvred roof in the Pill_Row, as the 2D Plan_View already has.
- **Louvre_Route**: The one backend route and Api_Client call that the 2D Louvre_Pills use to change a `louvreState`.
- **Selection_Panel**: The Frontend panel that shows the selected item and its actions (such as Remove).
- **Keep_Route**: The backend route and Api_Client call that runs `set_keep`.
- **Scorch_Or_Sulk**: A bed plant that `check_design` would flag with a `scorch` or `sulk` Warning in the bed it is planted in, using the same sun-band rule.
- **Layout_Plant**: One plant entry inside a bed of a Layout.
- **User_Requested_Flag**: The new optional boolean `userRequested` on a Layout_Plant.
- **Humidity_Or_Weed_Note**: A `brisbaneNotes` text of a catalogue plant that says the plant struggles in humidity or is weedy. The designer judges it from the text.
- **Evals_File**: `evals.md`.
- **KIRO_NOTES_File**: `KIRO_NOTES.md`.

## Requirements

### Requirement 1: 3D directions are correct (bug first)

**User Story:** As a homeowner, I want the 3D camera and sun to point the way the 2D plan says, so that "From the bedroom" shows what the window really looks at and winter shadows fall where they should.

#### Acceptance Criteria

1. THE Frontend SHALL map a Page_Angle to a scene direction as follows: 0 degrees to the top of the page (scene -z), 90 degrees to the right (+x), 180 degrees to the bottom (+z) and 270 degrees to the left (-x).
2. THE Frontend SHALL have an anchored test for each of the four values in criterion 1 that states the expected scene direction as a literal, and not by calling the inverse of the mapping.
3. FOR My_Yard (`northAngle` 90), THE Bedroom_View of the south window SHALL look towards the page-left (scene -x).
4. FOR My_Yard in winter, THE Scene_Sun SHALL come from the page-right (+x), so shadows SHALL fall towards the page-left (-x).
5. THE Frontend SHALL have an anchored test for criteria 3 and 4 that builds its input from the My_Yard fixture and states the expected direction as a literal.
6. THE tests for criteria 2 to 5 SHALL be written first and SHALL fail on the current code before any fix is made.
7. THE fix SHALL be made where the failing tests show the cause. IF the cause is not `pageAngleToSceneDirection`, THEN THE fix SHALL leave that function unchanged.
8. AFTER the fix, THE Hero_View SHALL still place the camera on the north side of the lot, as the plan-3d-view tests assert.
9. THE existing round-trip property test (Property 10 of plan-3d-view) SHALL stay as it is and SHALL keep passing. The new anchored tests are added beside it.
10. THE fix SHALL leave the `check_design` fields `windowViews` and `sceneSun` unchanged in shape, and SHALL leave the Golden_Files unchanged.
11. IF every anchored test passes on the current code, THEN THE implementation SHALL record "no code bug found" and the result of each test under Findings in the design document, SHALL change no production code for this requirement, and SHALL NOT invent a fix to match the report. The anchored tests stay in the repository as regression tests.

### Requirement 2: find_spot tool

**User Story:** As a homeowner, I want the designer to put a patio, deck, gazebo, lawn or bed where it really fits and gets sun, so that the placement comes from calculation and not from a model's guess.

#### Acceptance Criteria

1. THE MCP_Server SHALL provide a `find_spot` tool with the inputs `design_id`, `width`, `depth`, and the optional `area`, `min_winter_hours`, `min_summer_hours`, `near_id` and `limit`.
2. THE `near_id` input SHALL accept the id of a structure, a window or an Area.
3. WHEN `limit` is not given, THE MCP_Server SHALL return at most 3 Candidates.
4. WHEN `limit` is given, THE MCP_Server SHALL return at most `limit` Candidates.
5. THE MCP_Server SHALL return each Candidate as `{ x, y, width, depth, rotation, meanWinterHours, meanSummerHours, distanceToNear }`, where `rotation` is 0 or 90 and, for a rotation of 90, `width` and `depth` are the swapped footprint.
6. WHEN `near_id` is not given, THE MCP_Server SHALL omit `distanceToNear` or set it to null on each Candidate.
7. THE MCP_Server SHALL return only Candidates that lie wholly inside the lot boundary.
8. WHEN `area` is given, THE MCP_Server SHALL return only Candidates that lie wholly inside that Area.
9. THE MCP_Server SHALL return only Candidates that do not overlap a Solid_Obstacle.
10. THE MCP_Server SHALL return only Candidates that stay out of the Pool_Clear_Zone of every pool fence in the Design.
11. THE MCP_Server SHALL compute `meanWinterHours` and `meanSummerHours` from the Sun_Map grid, as the mean over the Cells the Candidate covers.
12. THE MCP_Server SHALL rank Candidates in this order: first those that meet every sun minimum that was given, then the smaller `distanceToNear`, then the larger `meanWinterHours`.
13. WHEN a Candidate fails a sun minimum, THE MCP_Server SHALL still return it only after every Candidate that meets the minimums.
14. FOR the same Design and the same inputs, THE MCP_Server SHALL return the same Candidates in the same order (determinism).
15. IF `design_id` does not name a Design, THEN THE MCP_Server SHALL return an error that names `design_id`.
16. IF `near_id` or `area` does not name a structure, window or Area of the Design, THEN THE MCP_Server SHALL return an error that names the input and lists the valid ids or names.
17. IF `width` or `depth` is not a positive number, or `limit` is not a positive integer, THEN THE MCP_Server SHALL return an error that names the input.
18. WHEN no rectangle satisfies the placement rules in criteria 7 to 10, THE MCP_Server SHALL return an empty list and a short reason, and SHALL not return an error.
19. THE `find_spot` tool SHALL NOT change the Design.
20. THE Chat_Service SHALL add `find_spot` to the Designer_Tools_Allowlist and SHALL apply the `designId` guard to it in the same way as to the other designer tools.
21. FOR ALL generated Designs and inputs, every returned Candidate SHALL satisfy criteria 7 to 10 (property test, `numRuns` 20).
22. FOR ALL generated Designs and inputs, the returned list SHALL be ordered as in criterion 12 (property test, `numRuns` 20).
23. FOR My_Yard, a `find_spot` call SHOULD take under 3 seconds on the developer's PC. THE MCP_Server SHALL compute each sun map once per call and reuse it for every Candidate. IF 0.5 m sun cells are too slow, THEN THE MCP_Server SHALL use 1 m sun cells while keeping the 0.5 m placement lattice.
24. THE implementation SHALL measure the time of a `find_spot` call on My_Yard and record it under Findings in the design document. Tests SHALL NOT assert a time limit.

### Requirement 3: suggest_plants gives recommended counts and finds vegetables

**User Story:** As a homeowner, I want beds planted at a natural fullness and I want vegetables when I ask for them, so that the beds look planted and the designer offers what I want to grow.

#### Acceptance Criteria

1. WHEN `suggest_plants` is called for a footprint, THE MCP_Server SHALL add a `recommendedCount` to each suggestion.
2. THE `recommendedCount` SHALL be a positive integer.
3. THE MCP_Server SHALL compute `recommendedCount` with the Fit_Rule that `arrangeBed` uses, so that `arrangeBed` placing that many plants of that species in that footprint always succeeds without overlap.
4. FOR ALL generated footprints and plants, placing `recommendedCount` plants with `arrangeBed` SHALL fit (property test, `numRuns` 20).
5. THE MCP_Server SHALL keep every existing field of a suggestion unchanged.
6. THE MCP_Server SHALL keep the output of `suggest_plants` called for a bed (not a footprint) unchanged, and SHALL leave the Golden_Files unchanged.
7. THE investigation SHALL find out why a sunny bed returned no vegetables (for example tomato), and SHALL record the cause in the design document. The cause may be the catalogue data, the sun-fit rule, the size filter, the `edible` filter or the tags.
8. WHEN the cause is a bug in the code or the catalogue data, THE fix SHALL make a sunny bed return at least one Edible_Plant when the catalogue holds an Edible_Plant whose sun class fits that bed.
9. WHEN the cause is that the catalogue holds no vegetable at all, THE spec SHALL record this and SHALL NOT invent plant data. In that case the spec asks the user for the data (see Requirement 3 criterion 12).
10. WHEN `brief.uses` includes `vegetables` or `herbs`, THE MCP_Server SHALL raise the score of every Edible_Plant by a flat boost that applies at most once per plant, and SHALL add a reason code for it to the `reasons` list.
11. WHEN `brief.uses` includes neither `vegetables` nor `herbs`, THE MCP_Server SHALL give no edible boost, so the scores equal those of the current code.
12. IF the Plant_Catalogue holds no plant that can be a vegetable, THEN THE implementation SHALL stop and ask the user for plant data before continuing this requirement.
13. THE `suggest_plants` output schema SHALL list `recommendedCount` and the new reason code.
14. THE `backwardCompat` and `suggestPlants` existing property tests SHALL keep passing without change.

### Requirement 4: Designer rules in the system prompt

**User Story:** As a homeowner, I want the designer to follow clear rules when it plans my yard, so that placements come from the tools, the patio sits where I will use it, and every part of the yard is considered.

#### Acceptance Criteria

1. THE System_Prompt SHALL keep its existing rules and numbering, and SHALL append new rules after them, each with its own number.
2. THE System_Prompt SHALL tell the designer to call `find_spot` for every new patio, deck, gazebo, lawn and bed before `apply_layout`, and to quote the chosen Candidate's sun hours in the reply.
3. THE System_Prompt SHALL tell the designer to place Seating beside the room the user names, on the Candidate with the most winter sun available there.
4. THE System_Prompt SHALL tell the designer to place scented plants within 3 m of Seating and within 3 m of bedroom windows.
5. THE System_Prompt SHALL tell the designer to take every new tree from the Plant_Catalogue through `suggest_plants` (canopy plants such as dwarf citrus or lemon myrtle), and to use Tree objects only for trees that already exist in the yard.
6. THE System_Prompt SHALL tell the designer to plant each bed to the `recommendedCount` of its suggestions, unless the user asks for a different number.
7. THE System_Prompt SHALL tell the designer to cover every Area: each Area gets at least one new or changed element, or one sentence that says why it stays as it is.
8. WHEN the Brief has no `styles`, THE System_Prompt SHALL tell the designer to offer 2 or 3 Styles for each Area first, one line each, taken from `list_styles` and tied to that Area's sun, and to wait for the user's answer before it proposes a Layout.
9. THE System_Prompt SHALL tell the designer to open a reply with "Here is a layout for your brief:" only when the reply presents a finished Layout, and never when the reply still asks the user a question.
10. THE System_Prompt SHALL tell the designer that the user names the bedroom, and that the fixture's structure is called "Bedroom" (see Requirement 5).
11. THE System_Prompt tests SHALL assert that each of criteria 2 to 9 is present by checking for the numbered rule text.
12. THE existing System_Prompt tests SHALL keep passing without change.

### Requirement 5: My_Yard fixture naming

**User Story:** As a homeowner, I want the room in My_Yard called "Bedroom", so that the designer knows which room is the bedroom and the 3D "From the bedroom" view makes sense.

#### Acceptance Criteria

1. THE My_Yard fixture in `src/fixtures/myYard.ts` SHALL name the structure that is now "New room" as "Bedroom".
2. THE My_Yard fixture SHALL name its two windows "Bedroom west window" and "Bedroom south window".
3. THE file `docs/my-yard.design.json` SHALL carry the same three names as the fixture.
4. THE fixture tests that mention the old names SHALL use the new names, and no test SHALL be weakened, skipped or deleted.
5. THE ids of the structure and the windows SHALL stay unchanged.
6. THE change SHALL leave every coordinate, size and other field of My_Yard unchanged.
7. THE change SHALL not edit any file in `data/`. The user copies the JSON into `data/` again.
8. THE Golden_Files SHALL stay unchanged. WHEN a golden contains one of the old names, THE implementation SHALL stop and tell the user, and SHALL NOT regenerate the golden.

### Requirement 6: Chat formatting

**User Story:** As a homeowner, I want the designer's replies to show bold text, italics and lists instead of raw markdown symbols, so that the replies are easy to read.

#### Acceptance Criteria

1. THE Message_Renderer SHALL render `**text**` in an Assistant_Message as bold text.
2. THE Message_Renderer SHALL render `*text*` in an Assistant_Message as italic text.
3. THE Message_Renderer SHALL render lines that start with `- ` or `* ` as a bullet list.
4. THE Message_Renderer SHALL render a single line break in the message as a line break, and a blank line as a paragraph break.
5. THE Message_Renderer SHALL build its output from React elements only. It SHALL NOT use `dangerouslySetInnerHTML` and SHALL NOT pass raw HTML through.
6. WHEN an Assistant_Message contains HTML such as `<script>alert(1)</script>`, THE Message_Renderer SHALL show it as plain text, and the rendered document SHALL contain no `script` element.
7. WHEN markup is unbalanced (for example `**bold` with no closing marks), THE Message_Renderer SHALL show the text as written and SHALL not throw.
8. THE Message_Renderer SHALL keep the text of a message unchanged except for removing the marker characters it turns into formatting.
9. THE parser SHALL be a pure function in a plain `.ts` file with no React, and the component that uses it SHALL sit beside it in `frontend/src/chat/`.
10. THE Message_Renderer SHALL apply to Assistant_Messages only. User messages SHALL stay plain text.
11. THE tests SHALL include a message that contains `<script>` and that renders as plain text, and SHALL include a property test (`numRuns` 20) that no input produces a `script` element.
12. THE existing ChatPanel tests SHALL keep passing without change.
13. THE Message_Renderer SHALL use Theme_File variables for any new colour, font or spacing, and SHALL NOT define new ones outside the Theme_File.

### Requirement 7: 3D cosmetics

**User Story:** As a homeowner, I want the 3D view to look bright by day, readable by night and well framed, so that it looks good in screenshots and on video.

#### Acceptance Criteria

1. THE Theme_File SHALL define the 3D colours as tokens, and THE Scene_Builder SHALL read the 3D colours from those tokens only.
2. IN the Day_Theme, THE Scene_View SHALL use lighter roof and wall colours, a lighter grass ground colour and brighter ambient and hemisphere light than it does now.
3. IN the Night_Theme, THE Scene_View SHALL keep the haunted palette, and every object SHALL stay readable against the ground: the contrast between each object's colour and the ground colour SHALL be at least the minimum that the test sets and records in the design document.
4. THE Hero_View and the Reset_View SHALL frame the lot so that the lot's bounding box fills about 80% of the canvas width, within a tolerance of 5 percentage points.
5. THE framing test SHALL compute the fill from the Camera_Preset, the field of view and the canvas aspect ratio, and SHALL hold for lots of different width and depth.
6. THE Scene_View SHALL have no empty band above the canvas. The canvas SHALL fill the plan area under the Pill_Row.
7. THE Hover_Label SHALL appear at the right end of the Pill_Row, on one line.
8. THE Scene_View SHALL NOT draw any control or label over the drawing.
9. WHEN the Hover_Label text is longer than the space available, THE Frontend SHALL cut it with an ellipsis and SHALL keep it on one line.
10. THE 2D Plan_View layout SHALL stay unchanged.
11. THE existing plan-3d-view tests SHALL keep passing. WHERE a test pins an old colour value or the old framing, THE implementation SHALL stop and ask the user before changing that test, and SHALL NOT weaken, skip or delete it.

### Requirement 8: 2D cosmetics

**User Story:** As a homeowner, I want readable Area names on the plan and no pet warnings when I have no pets, so that the plan is clean and the warnings match my situation.

#### Acceptance Criteria

1. THE Frontend SHALL show an Area's Area_Display_Name on the Plan_View and not its stored name.
2. THE Frontend SHALL derive the Area_Display_Name by these rules: replace each underscore with a space, make the first letter a capital, and write a trailing compass or direction word in brackets.
3. THE Frontend SHALL show these exact examples: `front_yard` as "Front yard", `side_south` as "Side (south)" and `backyard_west` as "Backyard (west)".
4. WHEN an Area's stored name has no trailing direction word, THE Frontend SHALL show it with underscores replaced by spaces and the first letter capitalised, and SHALL not add brackets.
5. THE Area_Display_Name SHALL be a pure function in a plain `.ts` file, with unit and property tests (`numRuns` 20).
6. THE Frontend SHALL NOT change the stored name of any Area, and SHALL NOT send an Area_Display_Name to the backend.
7. THE Plan_View SHALL show each Area label in full. WHEN the label is wider than its Area, THE Plan_View SHALL still show all of it, for example by placing it inside the lot at the Area's top-left inside corner and letting it extend as far as the lot edge allows, or by wrapping it. It SHALL never cut a label off.
8. WHEN the Pets_Toggle is off, THE Frontend SHALL NOT draw any Pet_Skull and SHALL NOT list any `pet_toxic` Warning in the Warnings_Panel or in any other list of warnings.
9. WHEN the Pets_Toggle is on, THE Frontend SHALL show Pet_Skulls and `pet_toxic` Warnings as it does now.
10. THE change in criteria 8 and 9 SHALL be display-only in the Frontend. THE MCP_Server `check_design` output SHALL stay unchanged and the Golden_Files SHALL stay unchanged.
11. THE Frontend SHALL leave every other Warning kind and Effect unchanged whatever the Pets_Toggle shows.
12. THE Frontend SHALL apply criteria 8 to 11 in the 3D Scene_View too, so that a Pet_Skull never shows in 3D when the Pets_Toggle is off.
13. THE existing haunted-ui tests SHALL keep passing without change.

### Requirement 9: Sun hours rounded to one decimal

**User Story:** As a homeowner, I want sun hours shown as "4.2 h" and not "4.183333 h", so that the numbers are easy to read.

#### Acceptance Criteria

1. THE MCP_Server SHALL round every number in Sun_Hours_Text to one decimal place.
2. THE rounding SHALL be half-up on the absolute value, and SHALL show a trailing zero (for example "4.0 h", not "4 h").
3. THE rounding SHALL be one shared pure function used by every place that builds Sun_Hours_Text, so no place formats sun hours by itself.
4. THE MCP_Server SHALL leave the numeric fields of every tool's structured output at their current precision, so that `check_design` output changes by additions only and the Golden_Files stay unchanged.
5. IF an existing test or golden pins a Sun_Hours_Text with more than one decimal, THEN THE implementation SHALL stop and tell the user, and SHALL NOT regenerate the golden.
6. THE `apply_layout` rejection in Requirement 13 and the `find_spot` empty-result reason in Requirement 2 SHALL show sun hours through the same function.
7. THE System_Prompt SHALL tell the designer to quote sun hours to one decimal exactly as the tools give them.
8. FOR ALL finite non-negative numbers, THE rounding function SHALL give a string with exactly one decimal place whose value is within 0.05 of the input (property test, `numRuns` 20).

### Requirement 10: 3D labels

**User Story:** As a homeowner, I want names floating above beds, structures and Areas in 3D, so that I can tell what each part of the yard is.

#### Acceptance Criteria

1. THE Scene_View SHALL show a Scene_Label for each bed, each structure and each Area.
2. THE Scene_Label text SHALL be the item's name. For an Area it SHALL be the Area_Display_Name from Requirement 8.
3. THE Scene_Builder SHALL emit one label description per labelled item as plain data (text, scene position, source item id and kind), with no Three.js import.
4. EACH Scene_Label SHALL float above its object and SHALL face the camera as the camera moves.
5. WHEN the text of a Scene_Label does not fit the screen footprint of its object (Label_Fit), THE Scene_View SHALL hide that label.
6. WHEN the camera moves and the object's footprint changes, THE Scene_View SHALL re-apply Label_Fit, so a hidden label can appear again and a shown label can hide.
7. THE Contrast_Ratio between a Scene_Label's text colour and its background SHALL be at least 4.5:1 in both the Day_Theme and the Night_Theme.
8. THE Scene_Label colours SHALL come from Theme_File tokens only.
9. THE Scene_Label SHALL NOT take pointer events away from the drawing, so hover and selection on objects work as before.
10. THE Scene_View SHALL NOT draw any control over the drawing. Labels belong to the scene and are not controls.
11. THE Scene_Summary (accessible description) SHALL stay accurate and SHALL not repeat each label.
12. THE Contrast_Ratio function and the label-text and visibility decisions SHALL be pure functions in plain `.ts` files with unit tests, and the contrast test SHALL read the token values from the Theme_File for both themes.
13. THE labels SHALL NOT change the 2D Plan_View.
14. WHEN a Design has no beds, structures or Areas, THE Scene_View SHALL show no labels and SHALL not throw.

### Requirement 11: 3D plant shapes read as plants

**User Story:** As a homeowner, I want 3D plants that look like plants and not mushrooms, so that beds look like gardens on video.

#### Acceptance Criteria

1. THE Scene_Builder SHALL choose the Plant_Shape from the plant's Plant_Form, which it gets from `formFor` with `checkResult.plants[plantId].form`. It SHALL NOT use a category.
2. FOR a Plant_Form of `canopy` or `flowering`, THE Plant_Shape SHALL be a cluster of 3 to 5 overlapping spheres that start near the bed surface, with a short trunk or none, so that the shape does not read as one ball on a stalk.
3. FOR a Plant_Form of `flowering`, THE Plant_Shape SHALL also include small flower dots on the cluster.
4. FOR a Plant_Form of `herb`, THE Plant_Shape SHALL be a low cluster of small mounds.
5. FOR a Plant_Form of `strappy`, THE Plant_Shape SHALL be a fan of thin upright blades.
6. FOR a Plant_Form of `groundcover`, THE Plant_Shape SHALL be a low irregular mat.
7. FOR a Plant_Form of `fern`, THE Plant_Shape SHALL be a set of arching fronds.
8. FOR a Tree (an entry of `Design.trees`), THE Scene_Builder SHALL keep a visible Tree_Trunk under the canopy.
9. THE footprint of a Plant_Shape SHALL come from the placement's `spread`, the same value the 2D Plan_View draws (plan-3d-view Requirement 7.2), and SHALL NOT use `matureSpread`. THE height of a Plant_Shape SHALL come from `matureHeight` in `checkResult.plants` for the placement's plant id (plan-3d-view Requirement 7.3). THE whole Plant_Shape SHALL fit within that spread and that height. WHEN the placement has no entry in `checkResult.plants`, THE Scene_Builder SHALL keep the neutral default height of plan-3d-view Requirement 5.11 and still use the placement's `spread`. FOR a Tree, THE footprint SHALL come from `Tree.spread` and THE height from `Tree.height`, as in plan-3d-view Requirement 7.7.
10. THE Plant_Shape SHALL be the same on every build for the same plant id and the same Design (deterministic). Any variation between spheres or blades SHALL come from a seeded value derived from the plant placement id, never from `Math.random`.
11. THE Plant_Shape SHALL keep the wilt, ghost and brown fills and the Effects that the plan-3d-view spec defines, applied to every Scene_Object of the shape.
12. THE Plant_Shape SHALL use the same palette as the 2D plant symbols, as the visual-style rule requires.
13. THE Scene_Builder SHALL keep the source item id of the plant on every Scene_Object of the shape, so hover and selection still find the plant.
14. THE Scene_Builder SHALL stay a pure function with no Three.js import.
15. FOR ALL generated plant placements, every Scene_Object of the Plant_Shape SHALL lie inside the placement's `spread` (footprint) and `matureHeight` (height), including placements whose `spread` differs from the plant's `matureSpread`, and the shape's object count SHALL stay within a fixed upper bound that the test records (property test, `numRuns` 20).
16. THE existing plan-3d-view tests SHALL keep passing. WHERE a test pins the old single-sphere shape, THE implementation SHALL stop and ask the user before changing that test, and SHALL NOT weaken, skip or delete it.

### Requirement 12: Louvre Open and Close in the 3D pill row

**User Story:** As a homeowner, I want to open and close the louvred roof from the 3D view, so that I can see the shade change without going back to 2D.

#### Acceptance Criteria

1. WHEN the Design has at least one louvred roof, THE Pill_Row in the Scene_View SHALL show Louvre_Pills.
2. WHEN the Design has no louvred roof, THE Pill_Row SHALL show no Louvre_Pills.
3. THE Louvre_Pills in the Scene_View SHALL call the Louvre_Route, the same route and Api_Client call that the 2D Louvre_Pills call, and SHALL NOT add a new route.
4. WHEN the Louvre_Route returns the updated Design, THE Scene_View SHALL build the 3D roof from that returned Design, so the roof shows slats when closed and an outline when open.
5. WHEN the Louvre_Route returns the updated Design, THE Frontend SHALL also refresh the Check_Result, so the 3D shadows and the 2D plan both match the new `louvreState`.
6. THE Louvre_Pills SHALL show the current state, with the pill for the current state marked as pressed for assistive technology.
7. WHEN the call fails, THE Frontend SHALL show the same error message the 2D Louvre_Pills show, and SHALL leave the roof as it was.
8. WHILE the call is running, THE Louvre_Pills SHALL be disabled, so two calls cannot overlap.
9. WHEN the Design has more than one louvred roof, THE Louvre_Pills SHALL act on the same roof as the 2D Louvre_Pills do (the selected roof, or the same default).
10. THE Louvre_Pills SHALL sit in the Pill_Row and SHALL NOT float over the drawing.
11. THE Frontend SHALL share one component or one hook between the 2D and 3D Louvre_Pills where it can, so the two cannot drift apart.
12. THE Louvre_Pills SHALL use Theme_File variables only.
13. THE existing Plan_Controls tests SHALL keep passing without change.

### Requirement 13: Kept items in the Selection_Panel

**User Story:** As a homeowner, I want to see which items are kept and to stop keeping one, so that I can remove an item I no longer want to keep.

#### Acceptance Criteria

1. WHEN the selected item has `keep` set to true, THE Selection_Panel SHALL show the text "Kept".
2. WHEN the selected item has `keep` set to true, THE Selection_Panel SHALL show a "Stop keeping" button.
3. WHEN the user activates "Stop keeping", THE Frontend SHALL call the Keep_Route with `keep` false for that item, which runs `set_keep` with false.
4. WHEN the Keep_Route returns the updated Design, THE Frontend SHALL replace the current Design with it, refresh the Check_Result, and show the item without "Kept". The Remove action SHALL then work for that item.
5. WHEN the user activates Remove on a kept item, THE Selection_Panel SHALL NOT remove it and SHALL show a message that says the item is kept, so it cannot be removed, and SHALL offer "Stop keeping".
6. THE message in criterion 5 SHALL be shown in the Selection_Panel and not only in a console or a toast that disappears.
7. WHEN the selected item has `keep` not set or false, THE Selection_Panel SHALL show neither "Kept" nor "Stop keeping", and Remove SHALL work as it does now.
8. THE "Stop keeping" button and the message SHALL be reachable by keyboard and SHALL expose their text to assistive technology.
9. WHEN the Keep_Route call fails, THE Frontend SHALL show the error in the Selection_Panel and SHALL leave the item kept.
10. IF no Keep_Route exists in the backend today, THEN THE backend SHALL add one in the same way as its other item routes, and SHALL forward the MCP_Server result unchanged.
11. THE MCP_Server `set_keep` tool SHALL stay unchanged.
12. THE Selection_Panel SHALL show "Kept" and "Stop keeping" for every item type that can be kept (a structure, a bed, a Tree).
13. THE Frontend SHALL NOT use a design id from state to guard the call. It SHALL use the id of the Design the user is viewing, as the other item routes do.

### Requirement 14: find_spot rejects undersized candidates

**User Story:** As a homeowner, I want the designer never to be offered a spot smaller than the patio it asked for, so that a patio is not squeezed into a 1 m gap between the bedroom and the pool fence.

#### Acceptance Criteria

1. THE MCP_Server SHALL return only Candidates whose rectangle has a size of at least the requested `width` by `depth` (or `depth` by `width` for a rotation of 90).
2. WHEN the free space at a position is smaller than the requested size on either side, THE MCP_Server SHALL NOT return a Candidate there, and SHALL NOT shrink a Candidate to fit.
3. THE returned `width` and `depth` of every Candidate SHALL equal the requested footprint for its rotation, and SHALL NOT be smaller than the request, to within a rounding tolerance of 1 mm.
4. FOR a Design where a 1 m wide gap lies between a house and a pool fence, THE MCP_Server SHALL NOT return a Candidate for a 3 m by 3 m request that lies in that gap.
5. FOR My_Yard, a test SHALL assert that a request that is larger than the gap between the Bedroom and the pool fence returns no Candidate in that gap.
6. WHEN the request fits nowhere, THE MCP_Server SHALL return an empty list with the reason from Requirement 2 criterion 18, and SHALL name the requested size in the reason.
7. FOR ALL generated Designs and requests, every returned Candidate SHALL be at least as large as the request (property test, `numRuns` 20).
8. THE change SHALL keep criteria 7 to 14 of Requirement 2 true.
9. THE test for criteria 4 and 5 SHALL be written first and SHALL fail on the code as it is if that code can return an undersized Candidate. IF the code cannot, THE test SHALL still be added as a preservation test.

### Requirement 15: apply_layout rejects bed plants that would scorch or sulk

**User Story:** As a homeowner, I want the designer never to plant something that will die in that bed unless I asked for it, so that the yard survives.

#### Acceptance Criteria

1. THE Layout_Plant SHALL accept a new optional boolean `userRequested`, called the User_Requested_Flag.
2. WHEN a Layout_Plant in a bed of a Layout would be a Scorch_Or_Sulk plant in that bed and its User_Requested_Flag is not true, THE MCP_Server SHALL reject the whole `apply_layout` call.
3. THE MCP_Server SHALL use the same sun-band rule as `check_design`, with the sun hours of the bed as it will be after the Layout is applied, so that a plant that `check_design` would warn on is the plant that is rejected. It SHALL NOT use a second copy of the rule.
4. THE rejection message SHALL name the plant, the bed and the sun hours, with the sun hours shown to one decimal (Requirement 9), and SHALL say whether the plant would scorch or sulk.
5. THE rejection message SHALL tell the designer to choose a plant from `suggest_plants` for that bed, or to set `userRequested` to true only when the user asked for that plant.
6. WHEN a Layout has several such plants, THE rejection message SHALL list each one.
7. WHEN the User_Requested_Flag is true, THE MCP_Server SHALL accept the plant, and `check_design` SHALL still show its Warning afterwards.
8. WHEN `apply_layout` rejects a call, THE MCP_Server SHALL leave the Design and the Draft exactly as they were, with no partial change.
9. THE guarantee SHALL be in the MCP_Server code and not only in the System_Prompt, with tests that call `apply_layout` directly.
10. THE tests SHALL cover: a plant that would scorch (rejected), a plant that would sulk (rejected), the same plants with `userRequested` true (accepted), a plant that fits its bed (accepted), a Layout with a bad plant and a good plant (whole call rejected, nothing applied), and an unchanged Design after a rejection.
11. WHEN a Layout_Plant does not name a plant in the Plant_Catalogue, THE MCP_Server SHALL keep its current error and SHALL not apply this check to it.
12. THE `apply_layout` input schema SHALL list `userRequested`, and a Layout without it SHALL behave as before.
13. IF an existing test or golden applies a Layout that this rule would now reject, THEN THE implementation SHALL stop and tell the user, and SHALL NOT change the test or regenerate the golden.
14. THE System_Prompt SHALL tell the designer to set `userRequested` to true only for a plant the user asked for by name, and never otherwise.
15. FOR ALL generated beds and catalogue plants, `apply_layout` SHALL reject the call if and only if `check_design` would give a `scorch` or `sulk` Warning for a plant without the User_Requested_Flag (property test, `numRuns` 20).

### Requirement 16: More designer rules in the system prompt

**User Story:** As a homeowner, I want the designer to size seating properly, to leave out pet-safety lists when I have no pets, and to pick easy plants when I ask for low maintenance, so that the design suits me.

#### Acceptance Criteria

1. THE System_Prompt SHALL append these rules after the rules of Requirement 4, each with its own number, and SHALL keep every earlier rule and number.
2. THE System_Prompt SHALL tell the designer that Seating (patio, deck or gazebo) must be at least 3 m by 3 m, and that it asks `find_spot` for at least that size.
3. WHEN the Design has no pets (`hasPets` is false), THE System_Prompt SHALL tell the designer not to list the pet toxicity of plants and not to talk about pet safety.
4. WHEN the Design has pets, THE System_Prompt SHALL keep the pet-safety rules as they are.
5. WHEN the Brief has `maintenance` low, THE System_Prompt SHALL tell the designer to prefer plants with the `low_maintenance` tag.
6. WHEN the Brief has `maintenance` low, THE System_Prompt SHALL tell the designer to avoid plants whose `brisbaneNotes` say they struggle in humidity or are weedy (a Humidity_Or_Weed_Note).
7. THE designer SHALL be able to see each plant's `brisbaneNotes` when it applies criterion 6. IF `suggest_plants` does not return them, THEN THE MCP_Server SHALL add `brisbaneNotes` to each suggestion as an additional field, with no change to scores or order.
8. IF the Plant_Catalogue has no `brisbaneNotes` field on its plants, THEN THE implementation SHALL stop and ask the user which field holds the notes, and SHALL NOT invent plant data.
9. THE System_Prompt tests SHALL assert that each of criteria 2, 3, 5, 6 and 12 is present, and that criterion 3 depends on `hasPets`, so that the prompt for a Design with pets differs from the prompt for one without.
10. THE existing System_Prompt tests SHALL keep passing without change.
11. FOR ALL generated Designs without pets, THE built System_Prompt SHALL contain the no-pet-list rule, and for all Designs with pets it SHALL NOT (property test, `numRuns` 20).
12. THE System_Prompt SHALL contain rule 68, numbered after the other new rules: IF the Design has no house (no structure of type `house`), THEN THE designer does not design yet. It first asks the user to describe the site in plain words, then adds what the user describes with `add_structure` and `add_tree`, shows it back, and only then starts the design flow.
13. Rule 68 SHALL tell the designer to ask for: the house (size, and how far it is from the street and from each side), a garage or carport, a pool, a patio or deck that already exists, existing trees to keep (kind, height, spread), and where north or the street is.
14. WHEN the Design has no house, THE System_Prompt SHALL give this reply as the pattern, word for word:

    > Before I can design, I need to know what's already on your block. In plain words, tell me:
    >
    > - **House:** roughly how wide and deep, and how far from the street and each side fence?
    > - **Garage or carport:** where is it, and how big?
    > - **Pool:** is there one? Where and roughly what size?
    > - **Trees to keep:** what kind, how tall, and where?
    > - **Which way is north,** or which side faces the street?
    >
    > For example: 'A 10 by 14 m house, 6 m back from the street and 3 m from the left fence. Double garage on the right, 6 by 6 m. A 9 by 4 m pool behind the house, in the middle. Two 4 m palms in the back left corner. The street is on the east.'
    >
    > I'll add these to your plan and show you before we start designing.
15. WHEN the Design has a house, THE System_Prompt SHALL NOT contain the example reply of criterion 14, and the text of rule 68 SHALL say only that the Design already has a house so the rule does not apply.
16. THE System_Prompt tests SHALL assert that, for a Design with no house, the prompt contains rule 68, the words "no house" in that rule, and every line of the example reply; and that for a Design with a house the example reply is absent. THE rule 68 text SHALL stay consistent with rule 8 (place the house first when designing from scratch) and SHALL not remove it.

### Requirement 17: Eval case

**User Story:** As the developer, I want a written eval case for the full My_Yard brief, so that I can check by hand that the designer now produces a convincing whole-yard design.

#### Acceptance Criteria

1. THE Evals_File SHALL contain a new case for My_Yard with the full brief: organised edged beds, low maintenance, scented herbs, fragrant flowers, dwarf fruit trees, a patio with a partial louvred roof beside the bedroom, pool and garden views, keep the palms, and no pets.
2. THE case SHALL state the pass conditions as these checks:
   1. the patio lies beside the bedroom and has at least 4 h of mean winter sun;
   2. the fruit trees are Plant_Catalogue plants and not Tree objects;
   3. every Area has at least one element or a one-sentence reason;
   4. every bed holds its `recommendedCount` of plants;
   5. the designer offers Styles first and waits;
   6. the original Design is unchanged and all changes sit in a Draft.
3. THE case SHALL follow the layout of the existing cases in the Evals_File.
4. THE existing cases in the Evals_File SHALL stay unchanged.
5. THE eval case SHALL be a written procedure and SHALL NOT run a model call as part of `npm test`.

### Requirement 18: Constraints on the work

**User Story:** As the developer, I want the work to stay safe and traceable, so that nothing existing breaks and I can follow each step.

#### Acceptance Criteria

1. ALL changes SHALL be backward compatible: the `check_design` output SHALL change by additions only, and a Design saved before this spec SHALL load without change.
2. THE Golden_Files SHALL never be regenerated.
3. Tests, including preservation tests that show unchanged behaviour, SHALL be written before the code they cover.
4. Property tests SHALL use `numRuns` 20.
5. THE implementation SHALL run one task at a time, never in parallel.
6. THE implementation SHALL run one `npm test`, `npm run typecheck` or `npm run build` at a time. The terminal SHALL be used for those commands only, optionally followed by `--` and a file path.
7. THE implementation SHALL read, search and edit files with the built-in file tools only, and SHALL NOT edit files through the shell.
8. THE implementation SHALL NOT use git, SHALL NOT run `npm install`, and SHALL NOT read, print or search any `.env` file. WHEN a configuration value is needed, THE implementation SHALL ask the user.
9. WHEN all checks of a checkpoint pass, THE implementation SHALL continue to the next task without waiting.
10. WHEN a task still fails after 3 honest attempts, THE implementation SHALL stop and write the problem to the KIRO_NOTES_File.
11. THE implementation SHALL NOT weaken, skip or delete any test.
