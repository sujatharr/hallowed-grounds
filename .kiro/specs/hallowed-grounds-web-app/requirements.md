# Requirements Document

## Introduction

The Hallowed Grounds web app is a React + Vite + TypeScript single-page app in a new `frontend/` folder with its own `package.json`. It lets a user pick or create a yard design, see the design as a to-scale plan, and talk to the groundskeeper (an AI assistant) that edits the design through the existing backend. The app talks only to the backend `/api` endpoints: `GET /api/designs`, `POST /api/designs`, `GET /api/designs/:id` and `POST /api/chat`. In development, Vite proxies `/api` to `http://localhost:3000`. The layout is a header, a plan view on the left (about 60% of the width) and the chat panel on the right.

The plan view follows the coordinate convention in `.kiro/steering/structure.md`: units are metres, plan (0,0) is the bottom-left of the lot, x increases to the right, y increases up the page, and `northAngle` is the clockwise rotation from the top of the page to true north. The screen y axis points down, so the plan view flips y when drawing.

Styling is plain and clean. All colours, fonts and spacing are CSS variables in one theme file, so a later spec can add a haunted night theme and a Daylight toggle.

Out of scope: the haunted theme and Daylight toggle, plants, sun analysis, photo upload, cost estimates, deployment, and authentication.

## Glossary

- **Web_App**: The React + Vite + TypeScript single-page app in `frontend/`.
- **Backend**: The existing HTTP server in `backend/` that exposes the `/api` endpoints.
- **Design**: A JSON object returned by the Backend with fields `id`, `name`, `postcode`, `northAngle`, `lotBoundary`, `structures`, `beds` and `plantPlacements`.
- **Design_Summary**: An entry returned by `GET /api/designs`, holding the `id`, `name` and `postcode` of a saved Design.
- **Bed**: An entry in `Design.beds` with `id`, `name`, `polygon` (a list of `[x, y]` points in metres) and `surface` (`mulch` or `gravel`).
- **Surface_Type**: The `surface` value of a Bed. Areas of the lot without a Bed are lawn.
- **Plan_Coordinates**: Metres, with (0,0) at the bottom-left of the lot as drawn, x increasing right and y increasing up.
- **Screen_Coordinates**: SVG pixel coordinates, with y increasing downward.
- **Plan_Transform**: The pure function that converts Plan_Coordinates to Screen_Coordinates for a given lot bounding box, panel size and margin.
- **Plan_View**: The SVG panel on the left that draws the Design.
- **Scale_Bar**: A line in the Plan_View labelled in metres that shows the drawing scale.
- **Compass_Arrow**: An arrow in the Plan_View, rotated by `northAngle`, that points to true north.
- **Header**: The top bar containing the Design_Selector and the New_Design_Form.
- **Design_Selector**: The dropdown in the Header that lists Design_Summary entries.
- **New_Design_Form**: The form in the Header with name, postcode, lot width, lot depth and north angle inputs.
- **Chat_Panel**: The right-hand panel with the message list and the input box.
- **Conversation**: The ordered list of user and assistant messages held in browser state for the current Design.
- **Chat_Response**: The JSON body of a successful `POST /api/chat`: `reply` (string), `toolCalls` (list of `{ name, arguments, status }` where `status` is `ok` or `error`) and `design` (a Design or `null`).
- **Conversation_Counter**: A whole number held in browser state that starts at 0 and increases by one each time the Conversation is reset. Each chat request carries the value it was sent under as its tag.
- **Tool_Call_Step**: One entry of `toolCalls` shown as a line with its name and an ok or error marker.
- **Api_Client**: The Web_App module that calls the Backend and converts failures into typed errors.
- **Api_Error**: A typed error carrying the HTTP status (or a network-failure marker) and the `error` message from the Backend body when present.
- **Theme_File**: The single CSS file that defines all colours, fonts and spacing as CSS custom properties.

## Requirements

### Requirement 1: Project setup and API access

**User Story:** As a developer, I want a self-contained frontend project that talks only to the Backend `/api`, so that I can run and build it independently.

#### Acceptance Criteria

1. THE Web_App SHALL live in the `frontend/` folder with its own `package.json`, using React, Vite and TypeScript.
2. THE `frontend/package.json` SHALL define the scripts `dev`, `build`, `test` and `typecheck`.
3. WHILE the Vite development server runs, THE Web_App SHALL proxy requests whose path starts with `/api` to `http://localhost:3000`.
4. THE Api_Client SHALL send every network request to a path starting with `/api` on the same origin as the Web_App.
5. WHEN `npm run build` completes, THE Web_App SHALL write the production files to `frontend/dist`.
6. THE Web_App SHALL use major version 19 of React, with versions of the other dependencies chosen to support React 19.
7. IF a required dependency cannot support React 19, THEN THE Web_App SHALL use React 18 and the design document SHALL record the dependency and the reason.
8. THE Web_App SHALL define its own copy of the Design, Design_Summary and `ToolCallRecord` (the type of each `toolCalls` entry in a Chat_Response) types in `frontend/src/api/types.ts`, with a comment naming the Backend source files the types mirror: `src/types.ts` and `backend/src/agent/types.ts`.
9. THE Web_App SHALL import source files only from within the `frontend/` folder and from installed npm packages.

### Requirement 2: Page layout

**User Story:** As a user, I want the plan and the chat side by side under a header, so that I can see the design while I talk to the groundskeeper.

#### Acceptance Criteria

1. THE Web_App SHALL render the Header across the top, the Plan_View on the left and the Chat_Panel on the right.
2. WHILE the viewport width is 800 px or wider, THE Web_App SHALL give the Plan_View about 60% of the width below the Header and the Chat_Panel the remaining width.
3. WHILE no Design is loaded, THE Plan_View SHALL display a message asking the user to choose or create a design.
4. WHILE the viewport width is below 800 px, THE Web_App SHALL stack the Plan_View above the Chat_Panel, each at full width.

### Requirement 3: Choosing and loading a design

**User Story:** As a homeowner, I want to pick a saved design from a dropdown, so that I can continue working on it.

#### Acceptance Criteria

1. WHEN the Web_App starts, THE Api_Client SHALL request `GET /api/designs` and THE Design_Selector SHALL list each returned Design_Summary by name.
2. WHEN the user chooses a Design_Summary in the Design_Selector, THE Api_Client SHALL request `GET /api/designs/:id` with the chosen id and THE Plan_View SHALL draw the returned Design.
3. WHILE a design list or design request is pending, THE Header SHALL show a loading indicator.
4. IF `GET /api/designs` returns an empty list, THEN THE Design_Selector SHALL show a "No designs yet" placeholder.
5. IF `GET /api/designs/:id` fails, THEN THE Web_App SHALL show the readable error message for the failure (Requirement 10) in the Header and keep the previously loaded Design on screen.

### Requirement 4: Creating a design

**User Story:** As a homeowner, I want to enter my lot's details in a form, so that I can start a new design.

#### Acceptance Criteria

1. THE New_Design_Form SHALL provide inputs for name, postcode, lot width in metres, lot depth in metres and north angle in degrees.
2. WHEN the user submits the New_Design_Form with valid values, THE Api_Client SHALL send `POST /api/designs` with the JSON body `{ name, postcode, lotWidth, lotDepth, northAngle }`, where `postcode` is a string and the other numeric fields are numbers.
3. WHEN `POST /api/designs` returns status 201, THE Web_App SHALL load the returned Design, draw it in the Plan_View, add it to the Design_Selector, select it, and start a new Conversation.
4. IF the name is blank, THEN THE New_Design_Form SHALL show a message naming the name field and SHALL NOT send a request.
5. IF the postcode is not exactly 4 digits, THEN THE New_Design_Form SHALL show a message naming the postcode field and SHALL NOT send a request.
6. IF the lot width or lot depth is not a finite number greater than 0, THEN THE New_Design_Form SHALL show a message naming that field and SHALL NOT send a request.
7. IF the north angle is not a finite number from 0 to 359, THEN THE New_Design_Form SHALL show a message naming the north angle field and SHALL NOT send a request.
8. WHILE a `POST /api/designs` request is pending, THE New_Design_Form SHALL disable its submit button.
9. IF `POST /api/designs` fails, THEN THE New_Design_Form SHALL show the readable error message for the failure (Requirement 10) and keep the entered values.

### Requirement 5: Plan-to-screen conversion

**User Story:** As a developer, I want the coordinate conversion in one pure tested function, so that the plan is drawn correctly and the y flip cannot regress.

#### Acceptance Criteria

1. THE Plan_Transform SHALL accept the lot bounding box in metres, the panel width and height in pixels, and the margin in pixels, and SHALL return a scale in pixels per metre and a function from Plan_Coordinates to Screen_Coordinates.
2. THE Plan_Transform SHALL use one scale for both axes, equal to the largest scale at which the whole lot bounding box fits inside the panel minus the margin on every side.
3. THE Plan_Transform SHALL centre the lot bounding box within the panel.
4. THE Plan_Transform SHALL map the plan point at the bottom-left of the lot bounding box to the screen point at the bottom-left of the fitted lot rectangle, so that plan (0,0) appears at the bottom-left of a lot whose boundary starts at (0,0).
5. THE Plan_Transform SHALL map a larger plan y to a smaller screen y, so that plan y increases up the page.
6. THE Plan_Transform SHALL map a larger plan x to a larger screen x.
7. FOR ALL plan points inside the lot bounding box, THE Plan_Transform SHALL produce Screen_Coordinates inside the panel with at least the margin to each panel edge.
8. FOR ALL valid plan points, converting to Screen_Coordinates and then back with the inverse function SHALL return the original plan point within 1e-9 metres (round-trip property).
9. IF the lot bounding box width or height is not a finite number greater than 0, or the panel minus the margin has no positive width or height, THEN THE Plan_Transform SHALL return an error result instead of coordinates.

### Requirement 6: Drawing the plan

**User Story:** As a homeowner, I want to see my lot and beds drawn to scale, so that I can judge the layout at a glance.

#### Acceptance Criteria

1. WHEN a Design is loaded, THE Plan_View SHALL draw the `lotBoundary` as a closed outline in an SVG element fitted to the panel with a margin, using the Plan_Transform.
2. THE Plan_View SHALL draw each Bed as a filled polygon from its `polygon` points, filled with the colour assigned to its Surface_Type by a CSS variable in the Theme_File.
3. THE Plan_View SHALL fill the lot area not covered by a Bed with the lawn colour defined by a CSS variable in the Theme_File.
4. THE Plan_View SHALL draw each Bed's `name` as text at the centre of the Bed's bounding box.
5. THE Plan_View SHALL draw the Scale_Bar with a length chosen from 1, 2, 5, 10, 20 and 50 metres as the largest option that fits within a quarter of the panel width, labelled with its length in metres.
6. THE Plan_View SHALL draw the Compass_Arrow rotated clockwise by the Design's `northAngle` degrees from pointing at the top of the page, labelled "N" at the arrow head.
7. WHEN the panel is resized, THE Plan_View SHALL redraw the plan fitted to the new size.
8. IF a Bed polygon has fewer than 3 points, THEN THE Plan_View SHALL skip that Bed and draw the remaining elements.

### Requirement 7: Chat conversation state

**User Story:** As a user, I want the full conversation kept while I work, so that the groundskeeper remembers what we said.

#### Acceptance Criteria

1. WHEN the user submits a non-blank message, THE Chat_Panel SHALL append it to the Conversation as a message with role `user`, clear the input box, and send `POST /api/chat` with `{ designId, messages }`, where `messages` is the whole Conversation as a list of `{ role, content }` objects.
2. WHEN a Chat_Response is received, THE Chat_Panel SHALL append `reply` to the Conversation as a message with role `assistant`.
3. THE Chat_Panel SHALL keep the Conversation in browser state only, and SHALL NOT store it in `localStorage`, `sessionStorage` or a cookie.
4. WHEN the user switches to a different Design or creates a new Design, THE Chat_Panel SHALL clear the Conversation, the displayed tool steps and any displayed error.
5. IF the user submits a blank or whitespace-only message, THEN THE Chat_Panel SHALL NOT send a request and SHALL NOT change the Conversation.
6. WHILE a chat request is pending, THE Chat_Panel SHALL ignore further submissions.
7. IF no Design is loaded, THEN THE Chat_Panel SHALL disable the input box and the send button.
8. IF a chat request fails, THEN THE Chat_Panel SHALL keep the user's message in the Conversation, SHALL NOT append an assistant message, and SHALL show the readable error message for the failure (Requirement 10).
9. WHEN the Chat_Panel sends a chat request, THE Chat_Panel SHALL tag the request with the current Conversation_Counter value.
10. WHEN the Conversation is reset by switching to a different Design, by choosing the same Design again from the Design_Selector after switching away, or by creating a new Design, THE Chat_Panel SHALL increase the Conversation_Counter by one.
11. IF a chat response arrives with a tag that does not equal the current Conversation_Counter, THEN THE Chat_Panel SHALL discard the response, append no message, show no Tool_Call_Step, show no error, and cause no Plan_View redraw, including when the loaded Design has the same `id` as the Design the request was sent for.

### Requirement 8: Showing replies and tool steps

**User Story:** As a user, I want to see what the groundskeeper did, so that I can trust the changes it made.

#### Acceptance Criteria

1. THE Chat_Panel SHALL show the Conversation as a list in order, with user and assistant messages visually distinct.
2. WHEN a Chat_Response contains tool calls, THE Chat_Panel SHALL show them under the assistant reply as a list of Tool_Call_Steps, in the order received.
3. THE Chat_Panel SHALL show each Tool_Call_Step as a short readable label for its tool name with an ok marker when `status` is `ok` and an error marker when `status` is `error`.
4. WHEN a Chat_Response contains no tool calls, THE Chat_Panel SHALL show no Tool_Call_Step list for that reply.
5. WHEN a new message is added to the Conversation, THE Chat_Panel SHALL scroll the message list to show the newest message.

### Requirement 9: Redrawing from chat responses

**User Story:** As a user, I want the plan to update when the groundskeeper changes my design, so that I see its edits immediately.

#### Acceptance Criteria

1. WHEN a Chat_Response has a `design` that is not `null`, THE Plan_View SHALL redraw from that Design.
2. IF a Chat_Response has `design` equal to `null`, THEN THE Plan_View SHALL keep drawing the current Design.
3. WHEN a Chat_Response `design` replaces the current Design, THE Web_App SHALL keep the Design_Selector selection unchanged.

### Requirement 10: Pending and error states

**User Story:** As a user, I want clear feedback while waiting and when something fails, so that I know what to do next.

#### Acceptance Criteria

1. WHILE a chat request is pending, THE Chat_Panel SHALL show a "thinking" indicator below the last message and disable the send button.
2. WHEN a chat request finishes, THE Chat_Panel SHALL remove the "thinking" indicator.
3. IF the Backend responds with status 400, THEN THE Web_App SHALL show a message that the request was not accepted, including the `error` text from the response body.
4. IF the Backend responds with status 404, THEN THE Web_App SHALL show a message that the design was not found, including the `error` text from the response body.
5. IF the Backend responds with status 502, THEN THE Web_App SHALL show a message that the groundskeeper or the design service failed and the user can try again.
6. IF the Backend responds with status 503, THEN THE Web_App SHALL show a message that the design service is unavailable and the user can try again later.
7. IF the Backend responds with any other non-2xx status, THEN THE Web_App SHALL show a message containing that status code.
8. IF the network request fails or the response body is not valid JSON on a 2xx status, THEN THE Web_App SHALL show a message that the Backend could not be reached or returned an unreadable reply.
9. THE Api_Client SHALL convert every failure into an Api_Error and SHALL NOT throw a non-Api_Error value to callers.
10. IF the response body of a non-2xx status has no readable `error` string, THEN THE Api_Client SHALL produce the Api_Error with the default message for that status.

### Requirement 11: Theme variables

**User Story:** As a developer, I want every colour, font and spacing value in one theme file, so that a later spec can add a haunted theme and a Daylight toggle.

#### Acceptance Criteria

1. THE Web_App SHALL define all colours, font families, font sizes and spacing values as CSS custom properties in the Theme_File.
2. THE Web_App SHALL reference those values in other stylesheets and components only through `var(--name)` expressions, with one exception: the 800 px width in the media query of Requirement 2 is the only literal permitted outside the Theme_File, because a media query cannot use `var()`.
3. THE Web_App SHALL define Surface_Type fill colours, the lot outline colour, the lawn colour, and the Scale_Bar and Compass_Arrow colours as CSS custom properties in the Theme_File.
4. THE Theme_File SHALL define the custom properties on the `:root` selector.

### Requirement 12: Tests

**User Story:** As a developer, I want automated tests for the core logic, so that coordinate and chat bugs are caught early.

#### Acceptance Criteria

1. THE Web_App SHALL use Vitest and React Testing Library for its tests, run once with `npm test`.
2. THE Web_App SHALL include unit tests for the Plan_Transform covering: plan (0,0) maps to the bottom-left of the fitted lot, larger y maps to smaller screen y, the lot fits inside the panel with the margin, and the error result for invalid sizes.
3. THE Web_App SHALL include a property-based test for the Plan_Transform round-trip in Requirement 5, criterion 8.
4. THE Web_App SHALL include tests for the chat state logic covering: appending user and assistant messages, sending the whole Conversation with the `designId`, clearing on design switch, ignoring blank input, ignoring submissions while pending, keeping the user message after a failure, and discarding a stale response.
5. THE Web_App SHALL include tests for the Api_Client error handling covering the statuses 400, 404, 502, 503, another non-2xx status, a network failure, and an unreadable body, with a mocked `fetch`.
6. THE Web_App SHALL include a component test showing that a Chat_Response with a Design redraws the Plan_View and that tool steps render with ok and error markers.
7. THE Web_App SHALL include a test that the New_Design_Form blocks invalid values listed in Requirement 4, criteria 4 to 7, without sending a request.
8. THE Web_App SHALL include a test of the Compass_Arrow rotation showing that `northAngle` 0 points to the top of the page, 90 points to the right of the page, and 180 points down the page.
9. THE Web_App SHALL include tests showing that pressing Enter in the chat input sends the message, that each input listed in Requirement 13, criterion 2 has a visible label or accessible name, and that the Plan_View SVG has an accessible name including the Design's name when a Design is loaded and a default accessible name when none is loaded.
10. THE Web_App SHALL include a chat state test in which the user switches away from a Design and back to the same Design while a chat request is pending, and the response to the old request is discarded: no message is appended, no Tool_Call_Step is shown, no error is shown and the Plan_View is not redrawn.

### Requirement 13: Accessibility and keyboard

**User Story:** As a keyboard or screen-reader user, I want labelled inputs, Enter-to-send and a named plan, so that I can use the app without a mouse or sight of the drawing.

#### Acceptance Criteria

1. WHEN the user presses Enter in the chat input, THE Chat_Panel SHALL treat the key press as a send-button submission, so that a blank or whitespace-only message is ignored (Requirement 7, criterion 5) and the submission is ignored while a chat request is pending (Requirement 7, criterion 6).
2. THE Web_App SHALL give each of the New_Design_Form fields, the Design_Selector and the chat input a visible label or an accessible name.
3. THE Plan_View SHALL expose its SVG element with `role="img"` and an `aria-label` or `title` that includes the loaded Design's `name`.
4. WHILE no Design is loaded, THE Plan_View SHALL expose its SVG element with `role="img"` and an accessible name stating that no design is loaded.
