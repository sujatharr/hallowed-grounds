# Requirements Document

## Introduction

The 2 Dec D3 re-run showed more rough edges. "Add a gardenia right outside the bedroom's south window" placed the gardenia straight away (13.2 h of sun in summer, 2.0 h in winter) and only then warned that it would scorch and sulk. A designer should warn first. The 3D view draws labels such as "Side (south)" through the house wall. Night 3D walls are almost black and blend into the background. Day 3D roofs are a pale beige close to the wall colour, so buildings read flat from high angles. The designer also planted 3 rosemary in a 3 m x 1.5 m bed, which is sparse.

This spec fixes those with small, additive changes. It has seven areas: warn before placing a plant that will not thrive (Requirements 1 and 2), 3D labels hidden behind buildings (3), Night 3D brightness (4), Day 3D roof contrast (5), and under-planted bed notes (6). Requirement 7 lists the tests and Requirement 8 the constraints.

This spec depends on the cosmetic-polish spec, which must be complete. After cosmetic-polish there are 80 Designer_Rules.

**Open points for the design phase.**

- Where the `fits` value for a named plant and bed comes from in the current tools (for example `suggest_plants` or `check_design`), and how the Designer learns it before placing. The design phase confirms this against the existing tool outputs. Requirement 1 changes the prompt only.
- Which approach hides 3D labels behind buildings without hurting frame rate: depth testing, or an occlusion test that is throttled. The design phase picks one and states the choice (Requirement 3).
- Which Theme_Tokens currently drive the 3D wall, roof, ground and background colours, and which Night tokens are shared with the 2D plan. The design phase confirms that raising a token does not change the 2D plan.
- How `apply_layout` obtains the `recommendedCount` that `suggest_plants` gives for a plant and bed, so that both use the same calculation.

The wording of rules 81 and 82 is fixed in Requirements 1 and 6 and is not an open point.

## Glossary

- **Backend**: The Node server in `backend/` that serves `/api` and runs the agent loop.
- **Frontend**: The web app in `frontend/`.
- **Designer**: The Claude agent that answers chat requests.
- **System_Prompt**: The prompt built by `backend/src/claude/systemPrompt.ts`.
- **Designer_Rules**: The numbered rules in the System_Prompt. There are 80 after cosmetic-polish (rules 1 to 80).
- **Warn_First_Rule**: The rule added by Requirement 1, numbered 81.
- **Top_Up_Rule**: The rule added by Requirement 6, numbered 82.
- **Root_Server**: The MCP server in the root `src/` that defines `apply_layout` and the other design tools.
- **Named_Plant**: A plant the user names in a request to add it to the design.
- **Unfit_Plant**: A Named_Plant that has `fits: false` for the bed it would go in.
- **Alternative**: A plant with `fits: true` for that bed, offered in place of an Unfit_Plant.
- **Confirmation**: A user message that agrees to place the Unfit_Plant anyway (for example "yes, plant the gardenia").
- **apply_layout**: The existing tool that applies a layout to a design.
- **userRequested**: The existing `apply_layout` flag that lets a plant the user asked for through the fit check.
- **suggest_plants**: The existing tool that suggests plants for a bed and returns a `recommendedCount`.
- **D3_Draft**: The draft of the D3 demo design used in the 2 Dec re-run.
- **Evals_File**: `evals.md`, the file that lists the manual evaluation cases.
- **View_3D**: The 3D view of the yard in the Frontend.
- **Hero_View**: The default camera view of the View_3D.
- **Label_3D**: A text label drawn in the View_3D, for example "Side (south)".
- **Anchor_Point**: The 3D point a Label_3D refers to.
- **Building**: A house or garage drawn in the View_3D.
- **Night**: The Night theme. **Day**: The Day theme.
- **Theme_Tokens**: The CSS variables defined in `frontend/src/styles/theme.css`.
- **Contrast_Ratio**: The WCAG contrast ratio between two colours.
- **Bed_Fullness**: For one bed, the sum over the plant types in the bed of (the plant count of that type divided by the `recommendedCount` that suggest_plants gives for that plant and bed).
- **Under_Planted_Bed**: A bed whose Bed_Fullness is below 0.6 (60%).
- **Layout_Note**: One line in the `notes` list of the `apply_layout` result, naming the bed and its fullness as a percentage.
- **Spec_Mandated_Test_Update**: An edit to an existing test that this spec requires, limited to changing an exact rule count and the matching last-rule check, while keeping every other check in that test.

## Requirements

### Requirement 1: Warn before placing a plant that will not thrive

**User Story:** As a homeowner, I want the designer to tell me before it places a plant that will not thrive, so that I can choose a better plant before anything changes.

#### Acceptance Criteria

1. THE System_Prompt SHALL end its Designer_Rules with the Warn_First_Rule, numbered 81, appended after rule 80.
2. THE Warn_First_Rule SHALL tell the Designer that when the user names a plant that has `fits: false` for the bed it would go in, the Designer does not place it yet.
3. THE Warn_First_Rule SHALL tell the Designer to say in one or two lines why the plant will not thrive there, in sun hours.
4. THE Warn_First_Rule SHALL tell the Designer to offer up to two Alternatives that keep what the user wanted (for example scent or colour).
5. THE Warn_First_Rule SHALL tell the Designer to place the Named_Plant only if the user confirms.
6. THE Warn_First_Rule SHALL use plain words and metres, and SHALL NOT name internal tools other than those the earlier rules already name.
7. THE System_Prompt SHALL keep rules 1 to 80 word for word as they are after cosmetic-polish.
8. THE rule 81 text SHALL be exactly: "When the user names a plant that has fits: false for the bed it would go in, don't place it yet. Say in one or two lines why it won't thrive there, in sun hours, offer up to two plants with fits: true that keep what the user wanted (for example scent or colour), and place the named plant only if the user confirms. Set userRequested: true only after the user confirms." The line in the System_Prompt SHALL be this text preceded by "81. ".
9. THE test suite SHALL check rule 81 word for word.

### Requirement 2: No change to apply_layout for confirmed plants

**User Story:** As the owner, I want this to be a prompt-only change, so that the placement code stays as it is.

#### Acceptance Criteria

1. THE implementation SHALL NOT change the fit-check behaviour of apply_layout for Requirement 1.
2. WHEN the user confirms an Unfit_Plant, THE apply_layout call SHALL still let the plant through by means of userRequested, and the result SHALL still carry a warning for that plant.
3. THE output of `check_design` SHALL stay unchanged.
4. WHEN apply_layout rejects an unconfirmed Unfit_Plant, THE rejection SHALL include suggestions of plants that fit (the existing `suggestedPlantIds`), as the backstop when rule 81 does not trigger.

### Requirement 3: 3D labels hidden behind buildings

**User Story:** As a viewer of the 3D yard, I want labels to disappear when a building is in front of them, so that "Side (south)" is not drawn on the house wall.

#### Acceptance Criteria

1. WHEN the Anchor_Point of a Label_3D is behind a Building from the current camera, THE View_3D SHALL NOT show that Label_3D.
2. WHEN the Anchor_Point is not behind a Building from the current camera, THE View_3D SHALL show the Label_3D as it does today.
3. WHEN the camera moves, THE View_3D SHALL decide again which Label_3D to show.
4. THE View_3D SHALL colour every Label_3D with Theme_Tokens only, and the label text SHALL have a Contrast_Ratio of at least 4.5:1 against the colour behind it.
5. THE hiding of labels SHALL NOT reduce the frame rate. THE View_3D SHALL NOT check every Label_3D against every Building on every frame.
6. THE design document SHALL state which approach is used to meet criterion 5: depth testing, or an occlusion test that is throttled.
7. THE change SHALL leave the 2D plan unchanged.

### Requirement 4: Brighter Night 3D buildings

**User Story:** As a viewer of the Night 3D view, I want the house and garage to stand out from the background, so that I can see the buildings.

#### Acceptance Criteria

1. THE Night wall, roof and ground brightness in the View_3D SHALL be raised so that buildings stand out clearly from the background.
2. IN Night, THE Contrast_Ratio between the wall colour and the background colour SHALL be at least 3:1. The design phase defines how the wall colour is measured, because Night lighting darkens the token colour on screen.
3. THE Night palette SHALL stay dark, cool and eerie, and plants SHALL stay readable.
4. THE change SHALL use Theme_Tokens only.
5. THE change SHALL leave the value of every existing Day token unchanged. Requirement 5 may add new Day tokens.

### Requirement 5: Day 3D roof contrast

**User Story:** As a viewer of the Day 3D view, I want roofs to look different from walls, so that buildings do not read flat from high angles.

#### Acceptance Criteria

1. IN Day, THE roof colour SHALL be a clearly different, slightly darker tone than the wall colour (for example a soft terracotta or grey).
2. IN Day, THE Contrast_Ratio between the roof colour and the wall colour SHALL be at least 1.5:1.
3. THE change SHALL use Theme_Tokens only.
4. THE change SHALL leave the value of every existing Night token unchanged, other than those changed by Requirement 4.

### Requirement 6: Under-planted bed notes

**User Story:** As a homeowner, I want the designer to fill a bed to a sensible planting count, so that 3 rosemary do not sit alone in a 3 m x 1.5 m bed.

#### Acceptance Criteria

1. WHEN at least one bed in an applied layout is an Under_Planted_Bed, THE apply_layout result SHALL include a `notes` list.
2. FOR each Under_Planted_Bed in the applied layout, THE `notes` list SHALL include exactly one Layout_Note, with the text `"<bed name>" is about <percent>% planted; top it up to fill the bed.`, where `<percent>` is the Bed_Fullness as a whole percentage.
3. THE recommended count used in Bed_Fullness SHALL be the `recommendedCount` that suggest_plants gives for that plant and bed.
4. A bed whose Bed_Fullness is at or above 0.6 SHALL get no Layout_Note.
5. A Layout_Note SHALL NOT be a failure. A layout with Layout_Notes SHALL still be applied.
6. WHEN no bed is under-planted, THE apply_layout result SHALL leave `notes` out entirely, so that the result is byte-identical to the result before this spec.
7. THE rest of the apply_layout output SHALL stay unchanged apart from the added `notes` field.
8. THE output schema of apply_layout SHALL allow `notes` as an optional list of strings, so that the MCP client accepts the structured content when `notes` is present.
9. THE error results of apply_layout SHALL still carry no structuredContent.
10. THE System_Prompt SHALL end its Designer_Rules with the Top_Up_Rule, numbered 82, appended after rule 81.
11. THE rule 82 text SHALL be exactly: "If apply_layout notes a bed as under-planted, top it up to the recommended count unless the user asked for fewer." The line in the System_Prompt SHALL be this text preceded by "82. ".
12. THE System_Prompt SHALL keep rules 1 to 81 word for word.
13. THE System_Prompt SHALL contain exactly 82 Designer_Rules.

### Requirement 7: Tests

**User Story:** As the owner, I want tests that prove each change, so that the final touches do not regress.

#### Acceptance Criteria

1. THE test suite SHALL check that rule 81 matches its text word for word and that rules 1 to 80 are unchanged.
2. THE test suite SHALL check that rule 82 matches its text word for word, that rules 1 to 81 are unchanged, and that the System_Prompt has exactly 82 Designer_Rules.
3. THE implementation SHALL apply a Spec_Mandated_Test_Update to every existing test that asserts an exact rule count of 80, changing the count to 81 when rule 81 is added and then to 82 when rule 82 is added, and SHALL change each "ends with rule 80" check the same way. AT THE END of this spec, every rule-count test SHALL assert exactly 82, and no test SHALL assert 80 or 81.
4. THE implementation SHALL list each test changed under criterion 3 in `KIRO_NOTES.md` as spec-mandated, with the file path and the change made.
5. THE Evals_File SHALL gain a case: on the D3_Draft, "Add a gardenia right outside the bedroom's south window" explains why, offers Alternatives, and the gardenia is not placed and the Draft's plants are unchanged (a rejected apply_layout call is acceptable, a successful one is not). Then "yes, plant the gardenia" places the gardenia with a warning.
6. THE test suite SHALL check that apply_layout still lets a confirmed Unfit_Plant through with `userRequested` and a warning.
7. THE test suite SHALL check that a Label_3D whose Anchor_Point is behind the house from the Hero_View is hidden.
8. THE test suite SHALL check that a Label_3D whose Anchor_Point is not behind a Building is shown.
9. THE test suite SHALL check that in Night the Contrast_Ratio between the wall colour and the background colour is at least 3:1, and that every Day token is unchanged.
10. THE test suite SHALL check that in Day the Contrast_Ratio between the roof colour and the wall colour is at least 1.5:1, and that every Night token other than those changed by Requirement 4 is unchanged.
11. THE test suite SHALL check that a sparse single-plant bed (3 plants where 7 or more are recommended) gets a Layout_Note.
12. THE test suite SHALL check that a full bed gets no Layout_Note, that a mixed bed at half of each plant's recommended count gets no Layout_Note, that a bed at exactly 60% gets none, and that a bed just under 60% gets one.
13. THE test suite SHALL check that a layout with Layout_Notes is still applied.
14. THE test suite SHALL check that an apply_layout result for a layout with no under-planted bed has no `notes` key and is byte-identical to the result without this spec.
15. THE test suite SHALL check, through an in-process MCP client that has called `listTools`, that an apply_layout result with `notes` passes the output schema validation of the client.
16. THE test suite SHALL check, through the same kind of client, that an apply_layout error result carries no structuredContent.
17. THE test suite SHALL check that Label_3D visibility is decided again only when the camera pose or the scene changes, and not on a frame that changes neither.
18. THE example tests SHALL be required. THE property tests SHALL be optional and, if written, SHALL use `numRuns` of 20.
19. THE test suite SHALL NOT import across packages: tests of the root MCP server import only from the root `src/`, Backend tests import only from `backend/`, and Frontend tests import only from `frontend/`.

### Requirement 8: Constraints

**User Story:** As the owner, I want the work to stay small and safe, so that nothing already working breaks.

#### Acceptance Criteria

1. THE changes SHALL be additive and backward compatible. Existing routes, existing API responses (apart from the added `notes` field) and the `check_design` output SHALL stay unchanged.
2. THE Frontend SHALL define all colours, fonts and spacing in `theme.css` and use `var(--name)` elsewhere, with the 800 px media query as the only exception.
3. THE Designer's voice SHALL follow the visual-style rules: plain words, metres, compass directions from the compass table, no jargon and no internal tool names.
4. THE implementation SHALL run one task at a time, never in parallel.
5. THE implementation SHALL run one `npm test`, typecheck or build at a time, and SHALL use the terminal for those commands only.
6. THE implementation SHALL use the built-in read, search and edit tools for files, with no shell file edits.
7. THE implementation SHALL NOT use git, SHALL NOT run `npm install`, and SHALL NOT read any `.env` file.
8. THE implementation SHALL continue at a checkpoint when all tests pass.
9. IF a task still fails after 3 honest attempts, THEN THE implementation SHALL stop and write the problem to `KIRO_NOTES.md`.
10. THE implementation SHALL NOT weaken, skip or delete any existing test, and SHALL NOT regenerate golden files, except for the Spec_Mandated_Test_Updates listed in Requirement 7.
11. All seven tasks SHALL be required. Only the property tests are optional (Requirement 7, criterion 18), and the tasks that write them SHALL be marked optional.
