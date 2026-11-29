# Requirements Document

## Introduction

This feature turns the Plan_View into a haunted night garden. Every spooky effect on a plant or bed is the visible form of a real warning returned by `check_design`. The only decoration that is not tied to a warning is the dark night palette and a subtle fog behind the lot.

The feature also adds a Summer/Winter shadow toggle, a list of polish fixes found in browser testing, zoom and pan on the Plan_View, a refresh of the Warnings_Panel and shopping list after chat turns that change the design, and (as stretch) selecting and removing items and a "Clear plants" action.

Findings from reading the existing code (these shape the requirements below):

- `check_design` (`src/checkDesign.ts`) returns exactly six warning kinds: `scorch`, `sulk`, `crowding`, `pet_toxic`, `pet_unlisted`, `possum`. All the kinds the brief mentions exist. "Too much sun" is `scorch`, "too little sun" is `sulk`, and the possum warning is `possum`. No server warning needs to be invented.
- `crowding` has no effect in the brief. Decision: it keeps the ordinary "!" it shows today.
- The `possum` warning fires when a possum-favourite plant is in a bed with no enclosure. The server treats any enclosure type as protection (`netted_enclosure`, `shade_house`, `glasshouse`). Decision: this is correct, and the Legend says "enclosure".
- `check_design` returns bed sun hours only. It does not return shadow polygons. The shadow engine (`src/sun/shadow.ts`, `shadowPolygon`) is in the root `src/`, and the Backend can reach it only through MCP tools. Adding shadows therefore means adding a field to the `check_design` result and its output schema in the root `src/`, which the Backend route already forwards unchanged.
- The seasons in this product follow the southern hemisphere. `defaultAnalysisDates` returns 21 December (summer), 21 March, and 21 June (winter). "Winter solstice" in this spec means 21 June at the design's Location.
- The Backend is Hono. The existing `PUT /pets` pattern in `backend/src/routes/designs.ts` is the model for the new routes.
- The MCP server has `remove_item` (it removes a bed, a structure or a plant placement by id, and removing a bed also removes its placements). It has no tool that removes all placements at once. Decision: a new `clear_plants` MCP tool is added for the UI endpoint only.
- The chat route already returns `design` (a fresh `get_design`, or `null` if that lookup fails) after every chat turn. The user verified manually that the Warnings_Panel refreshes today after a chat removal, a pets toggle and a placement, because `useCheckResult` refetches on a new design object. That behaviour is kept and guarded by a regression test. Any remaining staleness cause is unconfirmed (see the section "Chat refresh root cause").
- `remove_item` (`src/operations.ts`) already returns a `RemoveItemFailure` with `kind: 'item_not_found'`. The MCP result does not yet surface that kind as a structured code, so the Backend would have to match message text. Decision: the MCP_Server surfaces the kind as a machine-readable code, and the Backend maps 404 from that code.

The work is larger than the 6 hour budget, so the spec has an explicit build order and a Core/Stretch split. See "Build Order and Scope".

## Glossary

- **Plan_View**: The SVG plan of the current design in `frontend/src/plan/PlanView.tsx`.
- **Warnings_Panel**: The panel that lists the warnings from the Check_Result (`frontend/src/plants/WarningsPanel.tsx`).
- **Shopping_List_Panel**: The panel that lists the plants to buy for the current design.
- **Legend**: The key under the Plan_View that explains swatches and effects.
- **Check_Result**: The JSON returned by `GET /api/designs/:id/check`, which is the output of `check_design`.
- **Warning**: One entry in `Check_Result.warnings`, with a `kind`, a `message`, a `placementId` and a `bedId`.
- **Warning_Kind**: One of `scorch`, `sulk`, `crowding`, `pet_toxic`, `pet_unlisted`, `possum`.
- **Effect**: The visual treatment of one Warning_Kind on the plant or bed it refers to. The Effect names are `skull`, `bang`, `wilt`, `ghost`, `eyes`.
- **Plant_Fill**: The single fill colour of a plant on the Plan_View. A plant has one Plant_Fill: brown (`wilt`), translucent white (`ghost`) or the normal fill.
- **warningToEffect**: The pure function `warningToEffect(kind) -> Effect` that maps a Warning_Kind to its Effect.
- **Theme_File**: `frontend/src/styles/theme.css`, the only place where colours, fonts and spacing are defined.
- **Fog_Layer**: The animated fog drawn behind the lot in the Plan_View.
- **Reduced_Motion_Setting**: The browser setting matched by the `prefers-reduced-motion: reduce` media query.
- **Season_Toggle**: The Summer/Winter control on the Plan_View.
- **Shadow_Layer**: The shadows of structures drawn on the Plan_View for Winter.
- **Winter_Shadows**: The shadow polygons of all non-enclosure structures at the highest-altitude sun sample of 21 June at the design's Location, returned in the Check_Result.
- **Label_Fitter**: The pure logic that decides whether a label is shown in full, shortened, or hidden for a given item size.
- **Viewport**: The current zoom factor and pan offset of the Plan_View.
- **Zoom_Maths**: The pure functions that compute a new Viewport from a zoom, pan or fit request.
- **Fit**: Setting the Viewport so that the lot boundary exactly fills the Plan_View with the existing margin.
- **Item**: A plant placement, a bed or a structure in a design.
- **Selection**: The one Item currently selected on the Plan_View.
- **Selection_Panel**: The small panel that shows the name and size of the Selection and its Remove button.
- **Backend**: The Hono server in `backend/`.
- **Frontend**: The React app in `frontend/`.
- **MCP_Server**: The MCP tool server in the root `src/`.
- **Groundskeeper**: The chat agent in the Backend, which may call only the MCP tools on its tool allowlist.
- **Tool_Allowlist**: The list of MCP tools the Groundskeeper may call.
- **clear_plants**: The new MCP tool that removes every plant placement from a design in one atomic save.
- **Request_Sequence**: A number that the Frontend increments each time it issues a request of a given kind (check fetch, design fetch, removal, clear, chat turn), and that it attaches to that request.
- **Design_Id_Guard**: The rule that the Frontend accepts a response only when the response's design id equals the current design id AND the response's Request_Sequence equals the latest Request_Sequence issued for that kind of request.
- **Chat_Panel**: The chat panel in `frontend/src/chat/ChatPanel.tsx`.
- **Tool_Step**: One `ToolCallRecord` (`name`, `status` of `ok` or `error`) that the Groundskeeper made during one chat turn.
- **Tool_Label**: The friendly text shown for a Tool_Step, produced by `toolLabel`.
- **toolLabel**: The pure function `toolLabel(name) -> string` in a plain `.ts` file in `frontend/src/chat/`.
- **Step_Summary**: The one line under an assistant reply that shows the number of Tool_Steps, for example "▸ 3 steps", and expands to the Tool_Step list.
- **Conversation_Counter**: The counter that increments on every conversation reset, defined in the structure rules. This spec does not use it to discard stale responses.

## Build Order and Scope

Build the requirements in this order. Requirement 24 applies to all of them.

**Core (build in this order):**

1. Requirements 4, 5, 6, 7 (warning effects, never colour-only, Legend).
2. Requirements 10, 11, 12, 13, 14, 28 (north label, label fitting, form reset, plain errors, one fetch per switch, chat tool steps).
3. Requirement 23 (refresh after chat changes), starting with the regression test of 23.9, which is written before `useCheckResult` is touched. Requirement 14.7 to 14.11 (the narrow double-fetch fix) follows it.
4. Requirements 1, 2, 3 (night palette, fog, reduced motion).
5. Requirements 8, 9 (winter shadow data and the Season_Toggle).
6. Requirements 15, 16, 17 (zoom and pan), without double-click zoom to a bed (that is Requirement 27).

**Stretch (build only after all Core is done, in this order):**

7. Requirements 18, 19, 20, 21, 22 (select, remove, clear plants, Backend endpoints, refresh after UI removals).
8. Requirement 27 (double-click zoom to a bed).
9. Requirement 25 (reveal animation for a new warning).
10. Requirement 26 (day and night toggle).

The requirement numbers are stable identifiers and do not follow the build order.

## Chat refresh root cause

The cause is UNCONFIRMED. The bug was not reproduced in a running app. The user told the design author to proceed with the design without a reproduction. What is recorded here comes from reading the code only. Nothing below is a confirmed cause.

- **Reproduction steps:** not available for a failure. The user verified manually that the normal path works today: after a chat removal, after a pets toggle and after a placement, the Warnings_Panel refreshes. The reported stale Warnings_Panel has not been reproduced.
- **Known working behaviour:** `useCheckResult` refetches the Check_Result when it receives a new design object. This is why the three manual cases above refresh. This behaviour MUST be kept. A regression test (Requirement 23.9) guards it.
- **Known defect (separate from staleness):** on a design switch or a new design, the same refetch rule combines with the conversation reset and sends two check requests for one switch (Requirement 14). The fix is narrow: skip a fetch only when the design id AND the design content are unchanged.
- **Root cause of the reported staleness:** unconfirmed. Since the normal path works, the remaining hypotheses are edge cases. They stay open and are marked as such:
  - **A (backend returns `design: null`), unconfirmed:** `backend/src/routes/chat.ts` calls `get_design` after the agent loop. If that call fails, the route logs it and returns `design: null`. `useChat` runs `onDesignUpdated` only when `response.design !== null`, so the design, and therefore the check, would not refresh. Requirement 23.4 covers this case.
  - **B (stale-response guard), unconfirmed:** `useChat` and `useCheckResult` discard responses through the Conversation_Counter guard (`isCurrentTag`), and `useCheckResult` also has a `seqRef`. A counter change while a check is in flight would drop a valid response. Requirement 23.6 replaces this guard with the Design_Id_Guard.
  - **C (cached check response), unconfirmed and unlikely:** `GET /check` uses `fetch` with no cache setting.
  - **D (no removal happened), unconfirmed:** the model may not have removed the item, or system prompt rule 3 may have made it ask for confirmation first, so nothing changed. Unit tests cannot settle this one.
- **Diagnostic test results (task 6.2, run with `npm test`; both files pass):**
  - **A: confirmed reachable, not confirmed as the cause.** `backend/test/chat.finalGetDesignFails.test.ts` shows that when the post-loop `get_design` returns an error result or throws after a successful `remove_item`, `POST /api/chat` returns 200 with the `ok` tool call and `design: null`. With `design: null`, `useChat` does not call `onDesignUpdated`, so the Warnings_Panel would stay stale. Requirement 23.4 covers this path. Whether it happened in the reported failure is unknown.
  - **B: confirmed reachable for one edge case, not confirmed as the cause.** `frontend/src/App.staleAfterChat.test.tsx` shows that a chat reply for design "a" that arrives after the user switched to "b" and back to "a" is discarded by the Conversation_Counter guard, together with its new design, so no refetch and no new warnings appear. A check response that resolves after a counter change is also discarded. This needs a switch while a request is in flight, so it does not explain a stale panel in the simple case. Requirement 23.6 (Design_Id_Guard) changes this behaviour.
  - **C: still open** (not tested, unlikely).
  - **D: still open.** Needs a live model and cannot be settled by unit tests.
- **Fix approach:** the regression test for the working path (Requirement 23.9) is written BEFORE any change to `useCheckResult`, and it MUST pass against the current code. The double-fetch fix is then made narrowly, and the same test MUST still pass afterwards. Tests for A and B are added as examples. Whatever they find is recorded here.

## Requirements

### Requirement 1: Night palette and heading font (Core, build step 4)

**User Story:** As a homeowner, I want the app to look like a night garden, so that the haunted theme is clear while the text stays readable.

#### Acceptance Criteria

1. THE Theme_File SHALL define every colour, font and spacing value used by the Frontend as a CSS variable on `:root`.
2. THE Frontend SHALL draw the application background, panels and Plan_View canvas with the night palette tokens from the Theme_File.
3. THE Frontend SHALL apply a gothic display font to headings only.
4. THE Frontend SHALL apply a readable sans-serif or serif body font to all text that is not a heading.
5. THE Frontend SHALL give body text and warning text a contrast ratio of at least 4.5:1 against their background.
6. THE Frontend SHALL reference colours in stylesheets and components only through `var(--name)`, apart from the 800 px media query breakpoint.
7. WHERE a web font is used, THE Frontend SHALL fall back to a generic font family when the web font does not load.

### Requirement 2: Fog behind the lot (Core, build step 4)

**User Story:** As a homeowner, I want a subtle fog behind the lot, so that the scene feels atmospheric.

#### Acceptance Criteria

1. THE Plan_View SHALL draw the Fog_Layer behind the lot, the beds, the structures, the plants, the labels and the warning marks.
2. THE Fog_Layer SHALL ignore pointer events.
3. THE Fog_Layer SHALL be hidden from assistive technology.
4. WHILE the Fog_Layer is animated, THE Fog_Layer SHALL keep the contrast ratio of every label and warning text at least 4.5:1.

### Requirement 3: Reduced motion (Core, build step 4)

**User Story:** As a user who is sensitive to motion, I want animation turned off when my browser asks for that, so that the app is comfortable to use without losing information.

#### Acceptance Criteria

1. WHILE the Reduced_Motion_Setting is on, THE Frontend SHALL play no CSS animation or transition that moves, fades or pulses an element.
2. WHILE the Reduced_Motion_Setting is on, THE Frontend SHALL show the same Effects, tooltips, labels and Legend entries as when the setting is off.
3. WHILE the Reduced_Motion_Setting is on, THE Fog_Layer SHALL be drawn as a static layer.
4. WHILE the Reduced_Motion_Setting is on, THE Plan_View SHALL apply zoom and pan changes immediately, with no animated transition.

### Requirement 4: Warning to effect mapping (Core, build step 1)

**User Story:** As a developer, I want one pure function that maps a warning kind to an effect, so that the mapping can be property-tested.

#### Acceptance Criteria

1. THE warningToEffect function SHALL be a pure function in a plain `.ts` file with no React import, placed in `frontend/src/plants/`, with a test file next to it.
2. THE warningToEffect function SHALL map `pet_toxic` to `skull`.
3. THE warningToEffect function SHALL map `pet_unlisted` to `bang`.
4. THE warningToEffect function SHALL map `scorch` to `wilt`.
5. THE warningToEffect function SHALL map `sulk` to `ghost`.
6. THE warningToEffect function SHALL map `possum` to `eyes`.
7. THE warningToEffect function SHALL map `crowding` to `bang`.
8. FOR ALL Warning_Kind values, THE warningToEffect function SHALL return exactly one Effect, and the same input SHALL always give the same output.
9. THE Frontend SHALL use only warningToEffect to choose the Effect for a Warning.
10. THE Frontend SHALL define the Warning_Kind list in `frontend/src/api/types.ts` only, and a test SHALL fail WHEN a Warning_Kind has no mapping.

### Requirement 5: Effects on plants (Core, build step 1)

**User Story:** As a homeowner, I want a doomed plant to look doomed on the plan, so that I see the problem before I buy it.

#### Acceptance Criteria

1. WHEN a placement has a Warning with Effect `skull`, THE Plan_View SHALL draw the existing skull mark on that placement.
2. WHEN a placement has a Warning with Effect `bang` and no Warning with Effect `skull`, THE Plan_View SHALL draw the existing "!" mark on that placement.
3. WHEN a placement has a `scorch` Warning, THE Plan_View SHALL draw that plant with a brown Plant_Fill and a wilted shape.
4. WHEN a placement has a `sulk` Warning and no `scorch` Warning, THE Plan_View SHALL draw that plant with a translucent white Plant_Fill.
5. WHEN a placement has a `possum` Warning, THE Plan_View SHALL draw glowing eyes beside that plant.
6. WHEN a placement has both a `scorch` Warning and a `sulk` Warning, THE Plan_View SHALL draw one Plant_Fill only, the brown `scorch` fill, and SHALL NOT draw the `sulk` fill.
7. WHEN a placement has Warnings of several kinds, THE Plan_View SHALL draw the eyes, and the skull or "!" mark, alongside the single Plant_Fill.
8. WHEN a placement has no Warning, THE Plan_View SHALL draw that plant with no Effect and the normal fill.
9. THE Plan_View SHALL draw an Effect only for a Warning present in the current Check_Result.
10. THE Plant_Fill choice SHALL be a pure function over the Warning_Kind list of a placement, in a plain `.ts` file with a test file next to it, and FOR ALL Warning_Kind lists the function SHALL return exactly one Plant_Fill with `scorch` taking priority over `sulk`.

### Requirement 6: Effects are never colour-only (Core, build step 1)

**User Story:** As a user who cannot rely on colour, I want every effect to also appear as text, so that I understand each warning.

#### Acceptance Criteria

1. WHEN a placement has one or more Warnings, THE Plan_View SHALL show a tooltip on that placement that contains the `message` of every Warning on the placement, including a Warning whose Effect is not drawn as the Plant_Fill.
2. WHEN a Warning has a `detail`, THE Plan_View SHALL include the `detail` in the tooltip.
3. THE Warnings_Panel SHALL show one row for every Warning in the Check_Result, with the `message` text.
4. THE Warnings_Panel SHALL show the Effect glyph or name for each row, so that the row and the plan Effect can be matched.
5. THE Plan_View SHALL draw each Effect with a shape or glyph that differs from every other Effect, so that no Effect depends on colour alone.
6. THE Plan_View SHALL expose an accessible text equivalent for each Effect on a placement.
7. THE Frontend SHALL show the Warning `message` text as the only explanation of the season or cause of a Warning, and SHALL NOT add a season field to the Check_Result.

### Requirement 7: Legend of effects and swatch fidelity (Core, build step 1)

**User Story:** As a homeowner, I want a legend that explains what I see, so that I can read the plan without guessing.

#### Acceptance Criteria

1. THE Legend SHALL list one entry for each Effect that appears on the current design, with a swatch that matches the Effect on the Plan_View and a short text explanation.
2. WHEN the current design has no Warning with a given Effect, THE Legend SHALL omit the entry for that Effect.
3. THE Legend swatch for each structure type SHALL use the same fill, stroke and pattern as that structure type on the Plan_View.
4. THE Legend swatch for the house SHALL match the house fill on the Plan_View, and SHALL NOT be white.
5. THE Legend swatch for a netted enclosure SHALL use the same mesh pattern as the netted enclosure on the Plan_View.
6. THE Legend swatch for the Protected marker SHALL match the Protected marker on the Plan_View.
7. THE Legend SHALL share its swatch styles with the Plan_View through the same CSS classes or tokens, so that a change in one changes the other.
8. THE Legend text for the `eyes` Effect and for the Protected marker SHALL use the word "enclosure", and SHALL NOT say "netted enclosure" only.

### Requirement 8: Winter shadow data (Core, build step 5)

**User Story:** As a homeowner, I want winter shadows computed by the existing sun engine, so that the plan shows correct shade without the browser doing sun maths.

#### Acceptance Criteria

1. THE MCP_Server SHALL include `winterShadows` in the `check_design` result, in addition to the existing fields.
2. THE `winterShadows` field SHALL hold, for each non-enclosure structure, the structure id and the shadow polygon from `shadowPolygon` for the sun sample with the highest sun altitude among the samples of 21 June at the design's Location.
3. THE `winterShadows` field SHALL use the page coordinate convention (metres, x right, y up).
4. WHEN the highest sun altitude of 21 June is at or below the horizon, or a structure has an effective height of 0, THE MCP_Server SHALL give an empty polygon list for that structure.
5. THE MCP_Server SHALL use the same structure heights and the same shadow function as the sun-hours calculation.
6. THE MCP_Server SHALL update the `check_design` output schema to include `winterShadows`.
7. THE `check_design` result SHALL keep every existing field with its existing shape, so that existing clients and existing tests keep working.
8. THE Backend `GET /api/designs/:id/check` route SHALL return `winterShadows` without changing the route code, other than any change that the output schema requires.
9. THE Frontend SHALL draw only the polygons it receives, and SHALL NOT compute sun positions or shadow polygons.
10. THE Frontend SHALL keep its own copy of the `winterShadows` type in `frontend/src/api/types.ts`, with a comment that names the source file.
11. IF a Check_Result has no `winterShadows` field, THEN THE Plan_View SHALL draw no Shadow_Layer and SHALL show a plain message that winter shadows are unavailable.
12. THE `winterShadows` field SHALL hold no polygon for a structure of type `netted_enclosure`, `shade_house` or `glasshouse`.

### Requirement 9: Summer and Winter toggle (Core, build step 5)

**User Story:** As a homeowner, I want to switch between Summer and Winter, so that I can see where structures shade the yard in winter.

#### Acceptance Criteria

1. THE Plan_View SHALL provide a Season_Toggle with the two options Summer and Winter.
2. THE Season_Toggle SHALL start on Summer.
3. WHILE the Season_Toggle is on Summer, THE Plan_View SHALL draw no Shadow_Layer.
4. WHILE the Season_Toggle is on Winter, THE Plan_View SHALL draw the Shadow_Layer from the Winter_Shadows.
5. THE Shadow_Layer SHALL be drawn above the lot and beds and below the labels, the Effects and the warning marks.
6. THE Shadow_Layer SHALL ignore pointer events.
7. WHILE the Season_Toggle is on Winter, THE Legend SHALL include an entry that explains the Shadow_Layer, with the text "21 June, around midday".
8. THE Season_Toggle SHALL be operable with the keyboard and SHALL expose its state to assistive technology.
9. THE season state and its change logic SHALL be a pure function with a test file next to it.
10. WHEN the current design changes to a different design, THE Plan_View SHALL reset the Season_Toggle to Summer.

### Requirement 10: Upright north label (Core, build step 2)

**User Story:** As a homeowner, I want the "N" on the north arrow to read as "N", so that I do not mistake it for a "Z".

#### Acceptance Criteria

1. THE Plan_View SHALL draw the north arrow rotated by `northAngle` degrees.
2. THE Plan_View SHALL draw the "N" label upright, with no net rotation, at every value of `northAngle`.
3. THE Plan_View SHALL place the "N" label beyond the arrow tip, in the direction of the arrow, at every value of `northAngle`.
4. THE north label position and rotation SHALL be computed by a pure function with a test file next to it.
5. FOR ALL `northAngle` values from 0 to 359, THE north label rotation SHALL be 0 degrees and its distance from the arrow centre SHALL be the same.

### Requirement 11: Label fitting (Core, build step 2)

**User Story:** As a homeowner, I want labels that do not pile up on small items, so that I can read the plan.

#### Acceptance Criteria

1. THE Label_Fitter SHALL be a pure function in a plain `.ts` file with a test file next to it.
2. WHEN a label fits inside its item at the current Viewport, THE Plan_View SHALL show the full label.
3. WHEN the full label does not fit but a shortened label fits, THE Plan_View SHALL show the shortened label.
4. WHEN no label fits, THE Plan_View SHALL hide the label.
5. WHEN a label is shortened or hidden, THE Plan_View SHALL show the full name in a tooltip on hover and in an accessible name.
6. WHEN two visible labels would overlap, THE Plan_View SHALL hide the label of the smaller item.
7. THE Label_Fitter SHALL give the same output for the same label, item size and Viewport.
8. FOR ALL item sizes and label lengths, THE Label_Fitter SHALL never return a shortened label longer than the full label.
9. WHEN the herb bed, its enclosure and the Protected marker are all drawn, THE Plan_View SHALL show no overlapping labels among them.

### Requirement 12: New-design form clears after creation (Core, build step 2)

**User Story:** As a homeowner, I want the new-design form to empty after I create a design, so that I do not see the old values.

#### Acceptance Criteria

1. WHEN a design is created successfully, THE new-design form SHALL reset every field to its initial value.
2. IF a design creation fails, THEN THE new-design form SHALL keep the values the user entered.
3. WHEN a design is created successfully, THE new-design form SHALL clear any validation or error message.

### Requirement 13: Plain not-found and error messages (Core, build step 2)

**User Story:** As a homeowner, I want error messages in plain words, so that I know what went wrong.

#### Acceptance Criteria

1. WHEN the Backend answers 404 for an unknown design, THE Frontend SHALL show a message that says the design could not be found, without raw ids, status codes or the words "404" or "not_found".
2. WHEN the Backend answers 404 for an unknown item, THE Frontend SHALL show a message that says the item could not be found, and that the plan may be out of date.
3. WHEN the Backend text repeats the information in a Frontend message, THE Frontend SHALL show the Frontend message only, and SHALL NOT join the two texts.
4. WHEN the Backend answers 400, 502 or 503, THE Frontend SHALL show a plain message that states what happened and what the user can do next.
5. THE error message mapping SHALL be a pure function with a test file next to it.

### Requirement 14: One fetch per design switch (Core, build step 2)

**User Story:** As a user, I want the check to run once when I switch designs, so that the app does not make extra requests.

#### Acceptance Criteria

1. WHEN the user switches to a different design, THE useCheckResult hook SHALL send exactly one `GET /api/designs/:id/check` request for that switch.
2. WHEN a new design is created, THE useCheckResult hook SHALL send exactly one check request for that design.
3. WHEN a design switch or a new design also resets the conversation, THE useCheckResult hook SHALL send no second check request for the same design in the same switch.
4. WHEN a check response arrives, THE useCheckResult hook SHALL apply the Design_Id_Guard and SHALL discard the response unless its design id equals the current design id and its Request_Sequence equals the latest Request_Sequence issued for check requests.
5. WHEN the Retry action is used, THE useCheckResult hook SHALL send one new request with a new Request_Sequence.
6. THE Design_Id_Guard comparison SHALL be a pure function with a test file next to it, and FOR ALL pairs of design ids and Request_Sequence values THE function SHALL accept a response only when both match.
7. THE useCheckResult hook SHALL keep its existing refetch when it receives a new design object whose design id or design content differs from the previous one.
8. THE useCheckResult hook SHALL skip a check request only WHEN both the design id and the design content equal those of the design for which the latest check request was issued.
9. THE design content comparison used by Requirement 14.8 SHALL be a pure function in a plain `.ts` file with a test file next to it, and FOR ALL pairs of designs THE function SHALL report "unchanged" only when the design ids are equal and the beds, structures, placements, pets, location and `northAngle` are equal.
10. THE fix for Requirement 14.1 to 14.3 SHALL change only the condition that decides whether to fetch, and SHALL leave the response handling of `useCheckResult` unchanged.
11. THE regression test of Requirement 23.9 SHALL be written and SHALL pass against the current code before `useCheckResult` is changed.

### Requirement 28: Chat tool steps (Core, build step 2)

**User Story:** As a homeowner, I want the chat to show what the Groundskeeper did in plain words and in one short line per reply, so that I can follow the work without reading technical tool names.

Findings from reading the code that shape this requirement:

- `ChatPanel.tsx` already has a `toolLabel` that covers only `list_designs`, `create_design`, `get_design`, `add_bed` and `remove_item`, and falls back to the raw tool name. It shows each step as "✓ Label (ok)" or "✗ Label (error)" in an always-open list named "Tool steps".
- The MCP_Server registers ten tools: `get_design`, `create_design`, `add_bed`, `set_pets`, `add_structure`, `remove_item`, `suggest_plants`, `place_plant`, `check_design`, `list_designs`. The Tool_Allowlist default (`backend/src/config.ts`) holds eight of them (all except `create_design` and `list_designs`), but `CLAUDE_TOOL_ALLOWLIST` can change it. The label list therefore covers all ten registered tools.
- `useChat` holds Tool_Steps as one value (`toolSteps`) for the latest reply only. `ChatPanel` shows them on the last assistant message, and `send` resets them to `null`. When the user sends a new message, the steps of every earlier reply are lost.
- Decision for design: the requirement is one Step_Summary per reply, so Tool_Steps must be kept with each assistant message. This is Frontend-only state. The Backend `ChatMessage` wire shape is not changed. The request still sends `{ role, content }` only, and the Frontend stores the steps of each reply beside its message in the conversation state, which the design phase shapes (for example a Frontend-side message type with an optional `toolCalls` list that is stripped before sending to `POST /api/chat`). The design must also keep the Conversation_Counter reset behaviour, so that a design switch clears all stored steps.

#### Acceptance Criteria

1. THE toolLabel function SHALL be a pure function in a plain `.ts` file with no React import and a test file next to it, and the Chat_Panel SHALL use it as the only source of Tool_Labels.
2. THE toolLabel function SHALL return a Tool_Label for each of the ten registered tools: `get_design` "Looked at the design", `create_design` "Created a design", `add_bed` "Added a bed", `set_pets` "Updated the pets", `add_structure` "Added a structure", `remove_item` "Removed an item", `suggest_plants` "Found plants", `place_plant` "Placed a plant", `check_design` "Checked the design", `list_designs` "Listed designs".
3. IF the name passed to toolLabel is not one of the ten registered tool names, THEN THE toolLabel function SHALL return the fixed fallback label "Used a tool".
4. FOR ALL strings, including the empty string and names such as `constructor` or `__proto__`, THE toolLabel function SHALL return a non-empty string and SHALL NOT throw.
5. FOR ALL strings, THE toolLabel function SHALL return the same output for the same input.
6. THE Chat_Panel SHALL show the mark "✓" for a Tool_Step with status `ok` and the mark "✗" for a Tool_Step with status `error`, and SHALL NOT show the text "(ok)" or "(error)".
7. THE Chat_Panel SHALL give each Tool_Step a visually-hidden text "succeeded" or "failed" that matches the status, and SHALL hide the "✓" and "✗" marks from assistive technology.
8. THE Chat_Panel SHALL give a failed Tool_Step a visible style that differs from a successful Tool_Step by more than colour, using the "✗" mark.
9. WHEN an assistant reply has one or more Tool_Steps, THE Chat_Panel SHALL show exactly one Step_Summary for that reply, placed under the reply text.
10. WHEN an assistant reply has zero Tool_Steps, THE Chat_Panel SHALL show no Step_Summary and no Tool_Step list for that reply.
11. WHEN an assistant reply has exactly 1 Tool_Step, THE Step_Summary SHALL read "1 step".
12. WHEN an assistant reply has 2 or more Tool_Steps, THE Step_Summary SHALL read "N steps", where N is the number of Tool_Steps.
13. THE step count text SHALL be produced by a pure function of the Tool_Step count, in a plain `.ts` file with a test file next to it.
14. THE Step_Summary SHALL be a `button` element that carries `aria-expanded`, set to `true` while the Tool_Step list is shown and `false` while it is hidden.
15. THE Step_Summary SHALL be operable with the Enter key and the Space key.
16. THE Step_Summary SHALL show "▸" while collapsed and "▾" while expanded, with the mark hidden from assistive technology.
17. WHEN an assistant reply is first shown, THE Chat_Panel SHALL show its Step_Summary collapsed and its Tool_Step list hidden.
18. WHEN the user activates a collapsed Step_Summary, THE Chat_Panel SHALL show the Tool_Step list for that reply only, with every Tool_Step in the order the Groundskeeper made it.
19. WHEN the user activates an expanded Step_Summary, THE Chat_Panel SHALL hide the Tool_Step list for that reply.
20. WHILE a Step_Summary is expanded, THE Chat_Panel SHALL show every Tool_Step with status `error`, as well as every Tool_Step with status `ok`.
21. THE expanded or collapsed state of one Step_Summary SHALL NOT change the state of any other Step_Summary.
22. WHILE the last Tool_Step of a reply has status `error`, THE Step_Summary of that reply SHALL use the warning colour token from the Theme_File, whether the Step_Summary is collapsed or expanded.
23. WHILE the last Tool_Step of a reply has status `ok`, THE Step_Summary of that reply SHALL use the normal text colour token, even if an earlier Tool_Step of that reply failed.
24. THE Chat_Panel SHALL set the Step_Summary colour only through a `var(--name)` token defined in the Theme_File, with the 4.5:1 contrast ratio of Requirement 1.5 against the chat background.
25. WHILE the last Tool_Step of a reply has status `error`, THE Step_Summary SHALL also include the visually-hidden text "last step failed", so that the state does not depend on colour.
26. THE Chat_Panel SHALL keep the Tool_Steps of each assistant reply attached to that reply, so that a new user message does not remove or change the Step_Summary of any earlier reply.
27. THE Frontend SHALL store the Tool_Steps of each reply in Frontend-only state beside the reply, and SHALL send only `role` and `content` for each message in `POST /api/chat`, so that the Backend wire shape and Backend code do not change.
28. WHEN the conversation resets (design switch or new design), THE Frontend SHALL discard the stored Tool_Steps of every reply.
29. WHEN a chat response is discarded as stale by the Conversation_Counter, THE Frontend SHALL store no Tool_Steps from that response.
30. WHERE the expand or collapse of the Tool_Step list uses an animation, THE Chat_Panel SHALL play no animation while the Reduced_Motion_Setting is on, and SHALL show the same content as when the setting is off.
31. THE Chat_Panel SHALL replace the existing tests that expect "(ok)" and "(error)" text and a single "Tool steps" list with tests for Requirement 28.

### Requirement 15: Zoom and pan on the Plan_View (Core, build step 6)

**User Story:** As a homeowner, I want to zoom and pan the plan, so that I can inspect small beds.

#### Acceptance Criteria

1. WHEN the user turns the mouse wheel or pinches on a trackpad over the Plan_View, THE Plan_View SHALL zoom around the pointer position.
2. WHEN the user drags on an empty part of the Plan_View, THE Plan_View SHALL pan by the drag distance.
3. THE Plan_View SHALL provide "+", "−" and "Fit" buttons.
4. WHEN the user presses "+", THE Plan_View SHALL zoom in by a fixed step around the centre of the Plan_View.
5. WHEN the user presses "−", THE Plan_View SHALL zoom out by a fixed step around the centre of the Plan_View.
6. WHEN the user presses "Fit", THE Plan_View SHALL set the Viewport so that the lot boundary fills the Plan_View, ignoring other drawn elements.
7. THE Plan_View SHALL limit the zoom factor to a minimum and a maximum value that are defined as named constants.
8. WHEN the current design changes, THE Plan_View SHALL apply Fit.
9. THE "+", "−" and "Fit" buttons SHALL be operable with the keyboard and SHALL have accessible names.

### Requirement 16: Pure zoom maths (Core, build step 6)

**User Story:** As a developer, I want the zoom maths in pure functions, so that they can be property-tested.

#### Acceptance Criteria

1. THE Zoom_Maths SHALL be pure functions in a plain `.ts` file with no React import and a test file next to it.
2. FOR ALL Viewports, pointer positions and zoom factors within the limits, zooming around a pointer position SHALL keep the plan point under the pointer at the same screen position.
3. FOR ALL Viewports, THE Zoom_Maths SHALL return a zoom factor between the minimum and maximum.
4. FOR ALL Viewports, zooming in by a factor and then zooming out by the same factor around the same point SHALL return the original Viewport, within floating point tolerance, when neither step is clamped.
5. FOR ALL lots with a non-empty boundary, THE Fit function SHALL return a Viewport in which every vertex of the lot boundary is inside the Plan_View.
6. THE Fit function SHALL be idempotent: applying Fit to the result of Fit SHALL return the same Viewport.
7. IF the lot boundary has zero width or zero height, THEN THE Fit function SHALL return the default Viewport.
8. THE existing `transform.ts` metres-to-screen conversion SHALL remain the single source for the base scale, with the Viewport applied on top.

### Requirement 17: Constant screen size under zoom (Core, build step 6)

**User Story:** As a homeowner, I want labels and icons to stay the same size when I zoom, so that I can still read them.

#### Acceptance Criteria

1. WHILE the Viewport zoom changes, THE Plan_View SHALL keep label font size, the skull mark, the "!" mark, the eyes, and stroke widths at the same size in screen pixels.
2. WHILE the Viewport zoom changes, THE Plan_View SHALL scale item geometry (lot, beds, structures, plants, shadows) with the zoom.
3. WHEN the Viewport changes, THE Plan_View SHALL update the scale bar so that its length in metres matches its length on screen.
4. THE scale bar length SHALL be chosen from round values (for example 1, 2, 5, 10, 20 m) and SHALL fit inside the Plan_View.
5. WHEN the Viewport changes, THE Plan_View SHALL re-run the Label_Fitter.
6. THE Plan_View SHALL keep the compass, the scale bar, the Legend, the Season_Toggle and the zoom buttons fixed on screen while the user pans and zooms.

### Requirement 23: Refresh after chat changes (Core, build step 3)

**User Story:** As a homeowner, I want the plan, warnings and shopping list to update after the chat changes my design, so that I do not have to refresh the page.

#### Acceptance Criteria

1. THE section "Chat refresh root cause" SHALL record that the refresh after a chat removal, a pets toggle and a placement works today, that the regression test of Requirement 23.9 guards it, and which hypotheses remain unconfirmed.
2. WHEN a chat turn finishes and at least one tool call with a design-changing tool (`create_design`, `add_bed`, `add_structure`, `place_plant`, `remove_item`, `set_pets`) has status `ok`, THE Frontend SHALL re-fetch the design and the Check_Result so that all panels show the new state.
3. WHEN a chat turn finishes and the chat response contains a design, THE Frontend SHALL replace the current design with it and SHALL fetch a new Check_Result once.
4. IF a chat turn finishes with a design-changing tool call that has status `ok` and the chat response has `design` equal to `null`, THEN THE Frontend SHALL fetch the design with `GET /api/designs/:id` and then fetch a new Check_Result.
5. WHEN a chat turn removes an item, THE Warnings_Panel and the Shopping_List_Panel SHALL show the change without a page refresh.
6. WHEN a chat response or a design fetch arrives, THE Frontend SHALL apply the Design_Id_Guard and SHALL discard the result unless its design id equals the current design id and its Request_Sequence equals the latest Request_Sequence issued for chat turns or design fetches respectively.
7. THE list of design-changing tools SHALL be a pure function over `ToolCallRecord[]` with a test file next to it.
8. IF the Check_Result fetch after a chat turn fails, THEN THE Warnings_Panel SHALL show a plain error with a Retry action, and SHALL NOT show the old warnings as if they were current.
9. THE Frontend test suite SHALL include a regression test, written before any change to `useCheckResult`, in which a chat reply carries a design that differs from the current design and a mocked check endpoint returns a matching new Check_Result, and the test SHALL assert that the Warnings_Panel shows the new warnings after the reply resolves.
10. THE same regression test SHALL cover a removal reply, a pets change and a placement, because the user verified these three paths work today.
11. THE fix for Requirement 14 SHALL NOT remove or weaken the refetch on a new design object that Requirement 14.7 keeps.

### Requirement 24: Scope, tests and constraints (applies to all)

**User Story:** As the project owner, I want this feature to stay inside its limits, so that nothing else breaks.

#### Acceptance Criteria

1. THE feature SHALL change only `frontend/`, apart from the `winterShadows` field, the `clear_plants` tool and the structured `item_not_found` code on the `remove_item` result in the MCP_Server (Requirements 8 and 21) and the two Backend endpoints (Requirement 21).
2. THE feature SHALL add no new runtime dependency without the user's approval, with a web font as the only exception.
3. THE existing test suites in the root, `backend/` and `frontend/` SHALL keep passing.
4. THE feature SHALL add tests for warningToEffect, the Plant_Fill choice, the Design_Id_Guard, the Label_Fitter, the north label, the Season_Toggle, the Zoom_Maths, the chat design-change detection, and, for the stretch requirements when built, the Selection logic and the new Backend endpoints.
5. THE pure logic added by this feature SHALL have property tests where a property exists (Requirements 4, 5, 10, 11, 14, 16, 23 and, when built, 18).
6. THE Frontend SHALL talk only to the Backend `/api` endpoints, using relative paths.
7. THE work SHALL run no command other than the npm test and build commands (`npm test`, `npm run build`, `npm run typecheck`), and SHALL fetch no website, without asking the user first.
8. THE new Frontend folders and files SHALL follow the existing layout: pure logic in plain `.ts` files, tests next to their files, one folder per concern.
9. THE Backend routes added by this feature SHALL be Hono routes that follow the pattern of the existing `PUT /pets` route.
10. THE property tests that build Designs or call the sun engine SHALL use 20 runs (`numRuns: 20`), because of Windows timeouts.
11. THE property tests of small pure functions that build no Design and call no sun engine SHALL use 100 runs.
12. THE tests of this feature SHALL be run with `npm test` in the package under test, and SHALL use single-run mode rather than watch mode.

## Stretch Requirements

These are built only when Requirements 1 to 17, 23 and 24 are done, in this order: Requirements 18 to 22, then 27, then 25, then 26.

### Requirement 18: Stretch, select an item

**User Story:** As a homeowner, I want to click an item on the plan to select it, so that I can see what it is and act on it.

#### Acceptance Criteria

1. WHEN the user clicks a plant placement, a bed or a structure on the Plan_View, THE Plan_View SHALL make that Item the Selection.
2. WHEN an Item is the Selection, THE Plan_View SHALL highlight that Item with an outline that does not rely on colour alone.
3. WHEN an Item is the Selection, THE Selection_Panel SHALL show the name of the Item and its size.
4. THE Selection_Panel SHALL show the size of a bed or a structure in the form "W × D m (area m²)", computed from the bounding box of the Item.
5. WHEN a bed or a structure is not a rectangle, THE Selection_Panel SHALL put the word "about" before the size.
6. THE Selection_Panel SHALL show the size of a plant as its spread in metres.
7. WHEN the user clicks an empty part of the Plan_View, THE Plan_View SHALL clear the Selection.
8. WHEN the user presses Escape, THE Plan_View SHALL clear the Selection.
9. WHEN several Items overlap at the click point, THE Plan_View SHALL select the topmost Item in this order: plant, bed, structure.
10. WHEN the current design changes, or the Selection no longer exists in the design, THE Plan_View SHALL clear the Selection.
11. THE Plan_View SHALL make every selectable Item reachable and selectable with the keyboard.
12. THE Selection logic (hit order and clearing rules) and the size text SHALL be pure functions with test files next to them.
13. WHILE the user drags to pan, THE Plan_View SHALL not change the Selection.

### Requirement 19: Stretch, remove the selected item

**User Story:** As a homeowner, I want to remove the selected item, so that I can fix my design without typing in chat.

#### Acceptance Criteria

1. WHEN an Item is the Selection, THE Selection_Panel SHALL show a "Remove" button.
2. WHEN the user presses "Remove" with a plant or a non-enclosure structure selected, THE Frontend SHALL send `DELETE /api/designs/:id/items/:itemId` for that Item.
3. WHEN the user presses the Delete key while an Item is the Selection and focus is not in a text field, THE Frontend SHALL do the same as pressing "Remove".
4. WHEN the user presses "Remove" or the Delete key with a bed selected, THE Frontend SHALL first show a confirm dialog that states the bed name and the number of plants in that bed that will also be removed.
5. WHEN the user presses "Remove" or the Delete key with an enclosure selected, THE Frontend SHALL first show a confirm dialog that states the enclosure name and the number of beds that lose protection.
6. WHEN the user confirms a dialog, THE Frontend SHALL send the delete request for the Item.
7. WHEN the user cancels a dialog, THE Frontend SHALL send no request and keep the Selection.
8. WHEN a bed has zero plants, THE confirm dialog SHALL state that no plants will be removed.
9. WHEN an enclosure protects zero beds, THE confirm dialog SHALL state that no beds lose protection.
10. THE Frontend SHALL count the plants in a bed from the placements in the current design whose `bedId` equals the bed id, and SHALL count the beds that lose protection from the beds in the current design that the enclosure protects.
11. WHILE a removal request is in flight, THE Selection_Panel SHALL disable the "Remove" button.
12. IF a removal request fails, THEN THE Frontend SHALL show a plain error message, keep the design as it was, and keep the Selection.
13. THE confirm dialog SHALL be keyboard-operable, SHALL move focus into the dialog when it opens, and SHALL return focus to the Selection_Panel when it closes.

### Requirement 20: Stretch, clear plants

**User Story:** As a homeowner, I want to clear every plant in one action, so that I can start planting again without removing my beds.

#### Acceptance Criteria

1. THE Frontend SHALL provide a "Clear plants" button.
2. WHILE the current design has no plant placements, THE "Clear plants" button SHALL be disabled.
3. WHEN the user presses "Clear plants", THE Frontend SHALL show a confirm dialog that states the number of plants that will be removed.
4. WHEN the user confirms the dialog, THE Frontend SHALL send `POST /api/designs/:id/clear-plants`.
5. WHEN the user cancels the dialog, THE Frontend SHALL send no request.
6. WHEN the clear request succeeds, THE design SHALL keep all of its beds and structures and have zero plant placements.
7. IF the clear request fails, THEN THE Frontend SHALL show a plain error message and keep the design as it was.
8. WHILE a clear request is in flight, THE Frontend SHALL disable the "Clear plants" button.

### Requirement 21: Stretch, Backend removal endpoints and clear_plants tool

**User Story:** As a developer, I want direct endpoints for removing an item and clearing plants, so that UI removals do not go through the chat model.

#### Acceptance Criteria

1. THE MCP_Server SHALL provide a `clear_plants` tool that removes every plant placement from a design in one atomic save and returns the updated Design.
2. WHEN `clear_plants` is called for a design that has no placements, THE MCP_Server SHALL return the unchanged Design.
3. THE Tool_Allowlist SHALL NOT include `clear_plants`, so that the Groundskeeper cannot call it.
4. WHEN `DELETE /api/designs/:id/items/:itemId` is called with a valid design id and a valid item id, THE Backend SHALL call the `remove_item` MCP tool directly with no model call, and SHALL return the updated Design with status 200.
5. IF the design id in `DELETE /api/designs/:id/items/:itemId` is malformed, THEN THE Backend SHALL return status 400 with a plain error body.
6. IF the item id in `DELETE /api/designs/:id/items/:itemId` is rejected by the existing `remove_item` id validator, THEN THE Backend SHALL return status 400 with a plain error body.
7. THE Backend SHALL validate the item id with the same validator that `remove_item` uses, and SHALL NOT define a second item id check.
8. IF the design does not exist, THEN THE Backend SHALL return status 404 with a message that says the design was not found.
9. IF the `remove_item` MCP result carries the error code `item_not_found`, THEN THE Backend SHALL return status 404 with a message that says the item was not found, which differs from the design message.
10. WHEN `POST /api/designs/:id/clear-plants` is called with a valid design id for an existing design, THE Backend SHALL call the `clear_plants` MCP tool directly with no model call, and SHALL return the updated Design with status 200.
11. WHEN `POST /api/designs/:id/clear-plants` is called for a design that has no placements, THE Backend SHALL return the unchanged Design with status 200.
12. IF the design id in `POST /api/designs/:id/clear-plants` is malformed, THEN THE Backend SHALL return status 400 with a plain error body.
13. IF the design in `POST /api/designs/:id/clear-plants` does not exist, THEN THE Backend SHALL return status 404 with a message that says the design was not found.
14. IF the MCP_Server is unavailable, THEN THE Backend SHALL return status 503 for both endpoints.
15. IF an MCP call fails or times out, THEN THE Backend SHALL return status 502 for both endpoints, using the same messages and the same 5 second timeout as the existing direct routes.
16. THE Backend SHALL return the same error body shape (`toErrorBody`) as the existing routes.
17. THE MCP_Server SHALL surface the existing `RemoveItemFailure` kind `item_not_found` as a structured, machine-readable `code` field with the value `item_not_found` in the `remove_item` error result, in addition to the existing message text.
18. THE Backend SHALL decide the item-not-found 404 only from the `code` field of the `remove_item` result, and SHALL NOT match message text.
19. THE `remove_item` error result for an unknown design SHALL carry a code that differs from `item_not_found`, so that the Backend distinguishes the two 404 cases by code.
20. THE MCP_Server SHALL keep the existing message text of the `remove_item` error result, so that the Groundskeeper and existing tests keep working.

### Requirement 22: Stretch, refresh after UI removals

**User Story:** As a homeowner, I want warnings and the shopping list to update when I remove something, so that they match the plan.

#### Acceptance Criteria

1. WHEN a removal or clear request succeeds, THE Frontend SHALL replace the current design with the Design returned by the Backend.
2. WHEN the current design is replaced after a removal or clear, THE Frontend SHALL fetch a new Check_Result once.
3. WHEN the new Check_Result arrives, THE Warnings_Panel, the Plan_View Effects and the Shopping_List_Panel SHALL show the updated content.
4. WHEN a removal or clear response arrives, THE Frontend SHALL apply the Design_Id_Guard and SHALL discard the response unless its design id equals the current design id and its Request_Sequence equals the latest Request_Sequence issued for removal and clear requests.
5. WHEN a removed Item was the Selection, THE Frontend SHALL clear the Selection.

### Requirement 27: Stretch, double-click zoom to a bed

**User Story:** As a homeowner, I want to double-click a bed to zoom to it, so that I can inspect it quickly.

#### Acceptance Criteria

1. WHEN the user double-clicks a bed, THE Plan_View SHALL set the Viewport to show that bed filling the Plan_View with a margin.
2. THE Plan_View SHALL keep the zoom factor within the minimum and maximum when zooming to a bed.
3. WHILE the Reduced_Motion_Setting is on, THE Plan_View SHALL apply the zoom to a bed immediately, with no animated transition.

### Requirement 25: Stretch, reveal animation for a new warning

**User Story:** As a homeowner, I want a short reveal when a new warning appears, so that I notice what changed.

#### Acceptance Criteria

1. WHEN a Warning appears in a Check_Result that was not in the previous Check_Result for the same design, THE Plan_View SHALL play a short reveal animation on the Effect of that Warning.
2. THE reveal animation SHALL last no longer than 1 second.
3. WHEN a Check_Result is loaded for a different design, THE Plan_View SHALL play no reveal animation.
4. WHILE the Reduced_Motion_Setting is on, THE Plan_View SHALL show the new Effect immediately with no animation.
5. THE detection of new Warnings SHALL be a pure function that compares two Warning lists by `placementId` and `kind`, with a test file next to it.

### Requirement 26: Stretch, day and night toggle

**User Story:** As a homeowner, I want to switch between a day and a night look, so that I can use the app in bright light.

#### Acceptance Criteria

1. THE Frontend SHALL provide a Day/Night toggle that starts on Night.
2. WHEN the user selects Day, THE Frontend SHALL switch to a day palette defined only as CSS variables in the Theme_File.
3. WHILE Day is selected, THE Frontend SHALL show the same Effects, tooltips and Legend entries as in Night, and SHALL keep a contrast ratio of at least 4.5:1 for text.
4. WHILE Day is selected, THE Fog_Layer SHALL stay subtle and behind all labels.
5. WHEN the page reloads, THE Frontend SHALL restore the last selected Day or Night value from browser storage.
6. WHERE the browser has no stored value, THE Frontend SHALL start on Night.

## Resolved Decisions

All earlier open questions are resolved. The only open item is the unconfirmed hypotheses in the section "Chat refresh root cause".

1. **Crowding effect:** `crowding` keeps the "!" (Requirement 4.7).
2. **Several warnings on one plant:** one Plant_Fill only, `scorch` over `sulk`. The tooltip and the Warnings_Panel list every Warning. Eyes and skull or "!" draw alongside the fill (Requirements 5.6, 5.7, 5.10, 6.1).
3. **Sulk meaning:** no season field and no server change. The Warning `message` is enough (Requirement 6.7).
4. **Possum and enclosure types:** the server is right, any enclosure keeps possums out. The Legend says "enclosure" (Requirement 7.8).
5. **"Midday":** the highest-altitude sample of 21 June. The Legend says "21 June, around midday" (Requirements 8.2, 9.7).
6. **Selection size:** "W × D m (area m²)" from the bounding box, with "about" for irregular shapes (Requirements 18.4, 18.5).
7. **clear_plants:** a new MCP tool with one atomic save, not on the Tool_Allowlist, used only by the UI endpoint (Requirements 21.1 to 21.3, 21.10).
8. **Priority and scope:** the Core order and the Stretch order are in "Build Order and Scope". Requirements 18 to 22 and the double-click zoom (now Requirement 27) are stretch.
9. **Chat refresh:** the refetch on a new design object works today and is kept. A regression test guards it, and the double fetch on a design switch is fixed narrowly (Requirements 14.7 to 14.11, 23.9 to 23.11). Remaining staleness hypotheses stay unconfirmed.
10. **Framework wording:** the Backend is Hono, and "Express" was a wording slip. The spec says Hono only (Requirement 24.9).
11. **Item id validation:** the existing `remove_item` validator is the single source of truth (Requirements 21.6, 21.7).
12. **Enclosure removal confirm:** it states how many beds lose protection (Requirements 19.5, 19.9, 19.10).
13. **Enclosure shadows:** enclosures cast no drawn shadow (Requirement 8.12).
14. **Stale responses:** the Frontend discards stale responses with the Design_Id_Guard (design id and per-request Request_Sequence), not the Conversation_Counter (Requirements 14.4, 22.4, 23.6).
