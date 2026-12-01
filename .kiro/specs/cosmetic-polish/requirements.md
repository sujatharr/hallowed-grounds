# Requirements Document

## Introduction

The 1 Dec D3 run on "My yard" showed small rough edges that hurt a video or a judge's first read: replies full of x/y coordinates, the same warning repeated in every reply, "no site warnings" when only plant warnings remain, long finished-layout replies, truncated labels such as "Patio fr…", the access-code message repeated in chat, and no sign that designs and drafts are saved.

This spec fixes those with small, additive changes. It has four areas: Designer replies (Requirement 1), 2D labels on small items (2), chat access-code message (3) and save status and draft names (4). Requirement 5 lists the tests and Requirement 6 the constraints.

This spec depends on the designer, designer-polish, designer-efficiency, designer-fit, demo-protection and plan-visuals specs.

**Open points for the design phase.**

- How the Outside_Label approach of Requirement 2 is placed and tested. The requirements fix the Outside_Label as the one approach, with the Hover_Name as fallback only when no overlap-free spot exists. The design phase confirms the placement against `frontend/src/plan/labelFitter.ts`.
- Which chat responses count as a Design_Change for Requirement 4. The design phase confirms how the Frontend learns that a chat changed or created a design.
- The existing frontend has no call that reads `DEMO_SEED` or `DEMO_DRAFT_MAX_AGE_HOURS`. The backend holds both in `protectionConfig` (`backend/src/protection/config.ts`). Requirement 4 therefore adds `GET /api/demo-info`. The design phase confirms that no open GET route already exposes the values.
- The existing `get_demo_info` is an MCP tool that the Backend calls at startup. It stays off the model allowlist.

## Glossary

- **Backend**: The Node server in `backend/` that serves `/api` and runs the agent loop.
- **Frontend**: The web app in `frontend/`.
- **Designer**: The Claude agent that answers chat requests.
- **System_Prompt**: The prompt built by `backend/src/claude/systemPrompt.ts`.
- **Designer_Rules**: The numbered rules in the System_Prompt. There are 76 today (rules 1 to 76).
- **New_Rules**: The four rules added by Requirement 1, numbered 77 to 80.
- **Plan_View**: The 2D SVG plan drawn by `frontend/src/plan/PlanView.tsx`.
- **Item_Label**: The name text drawn for a bed or structure in the Plan_View.
- **Outside_Label**: An Item_Label drawn just outside its shape, with an optional leader line.
- **Hover_Name**: The full item name shown on hover. It is the fallback only when no overlap-free position exists for an Outside_Label.
- **Design_Change**: A request that changed or created a design: an edit request to `/api/designs`, or a chat request whose reply changed or created a design.
- **Conversation_Reset**: The existing reset of the chat on a design switch or a new design.
- **Spec_Mandated_Test_Update**: An edit to an existing test that this spec requires, limited to changing an exact rule count to 80 and the matching last-rule check, while keeping every other check in that test.
- **Leader_Line**: A thin line joining an Outside_Label to its shape.
- **Access_Code_Message**: The chat message "Enter the access code to chat or edit" (`unauthorized` in `frontend/src/api/errors.ts`).
- **Chat_Panel**: The chat component in `frontend/src/chat/`.
- **Save_Status**: The small text next to the Design dropdown that shows "Saving…" or "Saved".
- **Design_Dropdown**: The design selector in `frontend/src/header/`.
- **Draft_Label**: The text the Design_Dropdown shows for a design, built by `frontend/src/header/draftLabel.ts`.
- **Demo_Info_Route**: The new route `GET /api/demo-info`.
- **Draft_Notice**: The text "Drafts are kept for N hours".
- **Theme_Tokens**: The CSS variables defined in `frontend/src/styles/theme.css`.
- **Spy**: A test double that counts calls to a function.

## Requirements

### Requirement 1: Designer replies

**User Story:** As a homeowner watching the designer work, I want short replies that name places in plain words and do not repeat themselves, so that the chat reads cleanly.

#### Acceptance Criteria

1. THE System_Prompt SHALL end its Designer_Rules with four New_Rules, numbered 77, 78, 79 and 80, appended after rule 76 in the order of criteria 2 to 5.
2. THE rule 77 SHALL tell the Designer to describe places by name and landmark (for example "beside the bedroom", "along the north fence", "front corner by the garage") and to give x and y coordinates only when the user asks for them.
3. THE rule 78 SHALL tell the Designer to mention a warning that has not changed since its last reply only once, and to mention it again only when the warning changes or the user asks.
4. THE rule 79 SHALL tell the Designer to say "no new problems" rather than "no site warnings" when only plant warnings remain.
5. THE rule 80 SHALL tell the Designer to keep a finished-layout reply short, with one line per area or element and then one question.
6. THE New_Rules SHALL use plain words, metres and compass directions from the compass table, and SHALL NOT name internal tools other than those the earlier rules already name.
7. THE System_Prompt SHALL keep rules 1 to 76 word for word as they are today, including the `petsRule` text numbered 67.
8. THE System_Prompt SHALL contain exactly 80 Designer_Rules.
9. THE output of `check_design` SHALL stay unchanged.

### Requirement 2: Labels on small items

**User Story:** As a viewer of the 2D plan, I want a small bed or structure to show its full name or none at all, so that no label reads "Patio fr…".

#### Acceptance Criteria

1. WHEN an Item_Label does not fit inside the shape of its bed or structure, THE Plan_View SHALL NOT draw the Item_Label with an ellipsis ("…") or any other cut-off.
2. WHEN an Item_Label does not fit inside its shape, THE Plan_View SHALL draw the full name as an Outside_Label placed just outside the shape, with a Leader_Line when the label does not touch the shape.
3. THE Plan_View SHALL use the Outside_Label approach for every bed and structure whose Item_Label does not fit inside its shape.
4. WHEN an Outside_Label is drawn, THE Plan_View SHALL place it so that it overlaps no other Item_Label and no other Outside_Label.
5. IF no overlap-free position exists for an Outside_Label, THEN THE Plan_View SHALL hide that Outside_Label and keep the full name available as the Hover_Name.
6. WHEN a bed or structure is hovered, THE Plan_View SHALL show its full name.
7. THE Plan_View SHALL colour every Outside_Label and Leader_Line with Theme_Tokens only, and the label text SHALL have a contrast ratio of at least 4.5:1 against the colour behind it.
8. THE Plan_View SHALL draw an Item_Label that fits inside its shape at the top-left inside corner, as it does today.
9. THE Plan_View SHALL draw a name that contains markup, such as `<script>`, as plain text.
10. THE stored names of beds and structures SHALL stay unchanged.
11. THE Plan_View SHALL keep plant names visible only on hover.

### Requirement 3: One access-code message in chat

**User Story:** As a visitor without the access code, I want to see the access-code message once, so that the chat does not fill with the same line.

#### Acceptance Criteria

1. WHEN a chat attempt is blocked for a missing or wrong access code, THE Chat_Panel SHALL show the Access_Code_Message.
2. WHEN a second or later chat attempt is blocked while the Access_Code_Message is already in the chat, THE Chat_Panel SHALL keep exactly one Access_Code_Message.
3. WHEN the user saves an access code, THE Chat_Panel SHALL remove the Access_Code_Message from the chat.
4. WHEN a Conversation_Reset occurs, THE Chat_Panel SHALL follow the existing conversation reset rules and SHALL show no Access_Code_Message until a new chat attempt is blocked.
5. WHEN a chat attempt is blocked after a Conversation_Reset, THE Chat_Panel SHALL show exactly one Access_Code_Message.
6. THE Chat_Panel SHALL keep every other error message as it is today, one per failed attempt.
7. THE Chat_Panel SHALL keep the user's messages and the Designer's replies in the chat when it removes the Access_Code_Message.

### Requirement 4: Visible saving and draft names

**User Story:** As a homeowner, I want to see that my design is saved, so that I trust my changes are kept.

#### Acceptance Criteria

1. THE Frontend SHALL show the Save_Status next to the Design_Dropdown.
2. WHILE a request that can change a design is running (a chat request or an edit request to `/api/designs`), THE Save_Status SHALL read "Saving…".
3. WHEN a request finishes successfully and was a Design_Change, THE Save_Status SHALL read "Saved".
4. IF a request fails, THEN THE Save_Status SHALL NOT read "Saved" for that request.
5. WHEN a chat request finishes successfully and changed no design, THE Save_Status SHALL return to the text it showed before that request started.
6. WHEN a design is first loaded and no change has been made, THE Save_Status SHALL show no text.
7. THE Save_Status SHALL use text and Theme_Tokens only, with no icon or animation.
8. THE Save_Status SHALL be announced with `role="status"`.
9. WHEN the Backend runs with `DEMO_SEED` equal to `true`, THE Frontend SHALL show the Draft_Notice "Drafts are kept for N hours", where N is `DEMO_DRAFT_MAX_AGE_HOURS`.
10. WHEN the Backend runs without `DEMO_SEED` equal to `true`, THE Frontend SHALL NOT show the Draft_Notice.
11. IF the Frontend cannot read the demo values, THEN THE Frontend SHALL NOT show the Draft_Notice and SHALL keep working.
12. THE Backend SHALL provide the Demo_Info_Route as `GET /api/demo-info`, unless the design phase finds an existing open GET route that returns both values.
13. THE Demo_Info_Route SHALL return JSON of the form `{ demoSeed: boolean, draftMaxAgeHours: number }` with exactly those two fields.
14. THE Demo_Info_Route SHALL NOT return the access code, the API key or any other configuration value.
15. THE Demo_Info_Route SHALL accept GET only. A POST, PUT or DELETE to it SHALL receive the same response as any other unknown `/api` method.
16. THE Demo_Info_Route SHALL be readable without the access code, and THE Backend SHALL keep the existing access guard, rate guard and seeded-design guard unchanged for every other route.
17. THE Backend SHALL read the values for the Demo_Info_Route from `protectionConfig`, so that they match the values passed to the MCP_Server.
18. THE `get_demo_info` MCP tool SHALL stay off the Tool_Allowlist, and THE Demo_Info_Route SHALL NOT call the model.
19. WHEN a design name already contains the word "draft" (any letter case), THE Design_Dropdown SHALL show that name without adding "(draft of …)".
20. WHEN a draft's name does not contain the word "draft", THE Design_Dropdown SHALL show the name followed by "(draft of <original name>)" as it does today.
21. THE Draft_Label SHALL return the plain name for a design that is not a draft, or whose original is missing, as it does today.
22. THE Frontend SHALL keep its own copy of the wire type for the Demo_Info_Route in `frontend/src/api/types.ts`, with a comment naming the source file, and SHALL NOT import from outside `frontend/`.

### Requirement 5: Tests

**User Story:** As the owner, I want tests that prove each change, so that the polish does not regress.

#### Acceptance Criteria

1. THE test suite SHALL check that the System_Prompt contains the four New_Rules as rules 77 to 80, in order, and that rules 1 to 76 are unchanged from their text before this spec.
2. THE test suite SHALL check that the System_Prompt has exactly 80 Designer_Rules.
3. THE implementation SHALL apply a Spec_Mandated_Test_Update to every existing test that asserts an exact rule count of 76, changing the count to 80. These tests are `backend/test/systemPrompt.designerFit.exploration.test.ts`, `backend/test/systemPrompt.efficiency.test.ts` and `backend/test/systemPrompt.designerPolish.test.ts`, plus any other test the design phase finds with an exact rule-count check.
4. THE updated `backend/test/systemPrompt.designerFit.exploration.test.ts` SHALL keep its checks that rule 75 and rule 76 match their text word for word and that rules 1 to 74 are unchanged.
5. WHEN a test asserts that the prompt ends with rule 76, THE implementation SHALL change that check to rule 80 as part of its Spec_Mandated_Test_Update.
6. THE implementation SHALL list each test changed under criterion 3 in `KIRO_NOTES.md` as spec-mandated, with the file path and the change made.
7. THE test suite SHALL check that a bed too small for its name never renders an Item_Label that contains "…".
8. THE test suite SHALL check that the full name of such a bed is drawn as an Outside_Label, and, where no overlap-free position exists, is reachable as a Hover_Name.
9. THE test suite SHALL check that a bed name containing `<script>` renders as text and creates no script element.
10. THE test suite SHALL check that two blocked chat attempts leave exactly one Access_Code_Message.
11. THE test suite SHALL check that saving an access code removes the Access_Code_Message.
12. THE test suite SHALL check that after a Conversation_Reset the chat holds no Access_Code_Message, and that a blocked attempt after the reset leaves exactly one.
13. THE test suite SHALL check that the Save_Status shows "Saving…" during a request and "Saved" after an edit request or a chat request that changed a design succeeds.
14. THE test suite SHALL check that a successful chat request that changed no design leaves the Save_Status at the text it showed before that request.
15. THE test suite SHALL check that the Demo_Info_Route, if added, answers GET with exactly the fields `demoSeed` and `draftMaxAgeHours`.
16. THE test suite SHALL check that the Demo_Info_Route, if added, rejects a non-GET method.
17. THE test suite SHALL check that the Demo_Info_Route response never contains the access code or the API key, using values set in the test configuration.
18. THE test suite SHALL check that the Draft_Notice shows when `demoSeed` is true, with N from `draftMaxAgeHours`, and is absent when `demoSeed` is false.
19. THE test suite SHALL check that "My yard - low maintenance draft" shows in the Design_Dropdown without a "(draft of My yard)" suffix.
20. THE test suite SHALL check that a draft named "Patio idea" still shows its "(draft of …)" suffix.
21. THE property tests SHALL use `numRuns` of 20.
22. THE test suite SHALL NOT import across packages: Backend tests import only from `backend/`, and Frontend tests import only from `frontend/`.
23. THE optional tests SHALL be skipped.

### Requirement 6: Constraints

**User Story:** As the owner, I want the work to stay small and safe, so that nothing already working breaks.

#### Acceptance Criteria

1. THE changes SHALL be additive and backward compatible. Existing routes, existing API responses and the `check_design` output SHALL stay unchanged.
2. THE Frontend SHALL define all colours, fonts and spacing in `theme.css` and use `var(--name)` elsewhere, with the 800 px media query as the only exception.
3. THE Designer's voice SHALL follow the visual-style rules: plain words, metres, compass directions from the compass table, no jargon and no internal tool names.
4. THE implementation SHALL run one task at a time, never in parallel.
5. THE implementation SHALL run one `npm test`, typecheck or build at a time, and SHALL use the terminal for those commands only.
6. THE implementation SHALL use the built-in read, search and edit tools for files, with no shell file edits.
7. THE implementation SHALL NOT use git, SHALL NOT run `npm install`, and SHALL NOT read any `.env` file.
8. THE implementation SHALL continue at a checkpoint when all tests pass.
9. IF a task still fails after 3 honest attempts, THEN THE implementation SHALL stop and write the problem to `KIRO_NOTES.md`.
10. THE implementation SHALL NOT weaken, skip or delete any existing test, and SHALL NOT regenerate golden files, except for the Spec_Mandated_Test_Updates listed in Requirement 5.
