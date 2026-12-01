# Requirements Document

## Introduction

The app will be public on AWS for the Kiroween judges. Every chat message is paid for by the owner's Anthropic API key, and anyone with the URL can edit or delete designs. This spec protects the key and the demo without building user accounts. Viewing stays open. Changing things needs an access code.

The spec has five requirements, in the order of the source prompt (`docs/demo-protection-spec-prompt.md`): the access code (1), rate limits and a daily cap on chat (2), the demo designs reset (3), logging and safety (4) and tests (5). Constraints on the work are in Requirement 6.

This spec depends on the designer, groundskeeper-behaviour and designer-polish specs, which define the chat route, the agent loop and the designs routes.

**Open points for the design phase.**

- The source prompt says the seed may run in "the backend (or MCP server)". The design phase picks one place after reading where designs are stored.
- The exact list of routes under `/api/designs` is read from the code in the design phase. Requirement 1 covers every POST, PUT and DELETE there, whatever they are named.
- Only My yard is seeded. The Home design is a normal, unseeded design that visitors may edit and delete. The seeded id is the fixed id of My yard, `00000000-0000-4000-8000-000000000000`, set in `src/fixtures/myYard.ts`.

## Glossary

- **Backend**: The Node server in `backend/` that serves `/api`.
- **MCP_Server**: The server at the repository root that stores designs and runs the design tools.
- **Access_Code**: The value of the environment variable `DEMO_ACCESS_CODE`.
- **Protected_Route**: A route that costs money or changes data: `POST /api/chat` and every POST, PUT and DELETE route under `/api/designs`.
- **Open_Route**: A GET route (list, get, check, sun map). Open_Routes need no Access_Code.
- **Access_Header**: The request header `X-Access-Code`.
- **Protection_Mode**: The state in which `DEMO_ACCESS_CODE` is set and non-empty.
- **Dev_Mode**: The state in which `DEMO_ACCESS_CODE` is not set.
- **Chat_Route**: `POST /api/chat`.
- **Trusted_Hops**: The number of proxies in front of the Backend that append to `X-Forwarded-For` (CloudFront is one). Set by `TRUST_PROXY_HOPS`, default 1.
- **Visitor_Key**: The client IP taken from the request. When `TRUST_PROXY` is `true`, it is the address that sits Trusted_Hops entries from the end of `X-Forwarded-For` (with 1 hop, the last entry, which CloudFront appended). Otherwise it is the socket address.
- **Max_History_Messages**: The most messages one chat request may carry. Set by `CHAT_MAX_HISTORY_MESSAGES`, default 40.
- **Max_Total_Chars**: The most characters all messages of one chat request may hold together. Set by `CHAT_MAX_TOTAL_CHARS`, default 20,000.
- **IP_Hash**: A one-way hash of the Visitor_Key that is written to logs in place of the raw IP.
- **Hourly_Limit**: The number of Chat_Route requests one Visitor_Key may make in a rolling hour. Set by `CHAT_RATE_PER_HOUR`, default 20.
- **Daily_Cap**: The number of Chat_Route requests all visitors together may make in one Brisbane day. Set by `CHAT_DAILY_CAP`, default 200.
- **Brisbane_Day**: A calendar day in the Australia/Brisbane time zone, which runs from midnight to midnight.
- **Max_Message_Length**: The longest single user message accepted. Set by `CHAT_MAX_MESSAGE_CHARS`, default 2,000 characters.
- **Round_Limit**: The existing cap on agent loop rounds per chat request.
- **Seeded_Design**: The one design that Demo_Seed restores: My yard (from `src/fixtures/myYard.ts`).
- **Api_Limit**: The number of requests of any kind to `/api/` that one Visitor_Key may make in a rolling minute. Set by `API_RATE_PER_MINUTE`, default 300.
- **Demo_Seed**: The startup step that restores Seeded_Designs. It runs only when `DEMO_SEED` is `true`.
- **Visitor_Draft**: A design with a `draftOf` field that a visitor made through the designer. It is not a Seeded_Design.
- **Draft_Max_Age**: The age in hours after which a Visitor_Draft is deleted. Set by `DEMO_DRAFT_MAX_AGE_HOURS`, default 24. A draft's age is the time since its file was last written.
- **System_Prompt**: The prompt built by `backend/src/claude/systemPrompt.ts`.
- **Seeded_Flag**: A line in the System_Prompt that says whether the Chat_Design is a Seeded_Design.
- **Seeded_Error**: The tool error "This is a demo design; make a draft to change it" that the Backend returns to the model, with the code 403, when a tool call would change a Seeded_Design.
- **Chat_Log_Line**: The one INFO log line written for each chat request.
- **Secret**: The Access_Code, the Anthropic API key, or the text of a chat message.
- **Logger**: The Backend's logging facility, which tests can spy on.
- **Access_Code_Field**: The small "Enter access code" input in the Frontend header.
- **Access_Prompt**: The text "Enter the access code to chat or edit".
- **Frontend**: The web app in `frontend/`.
- **Api_Client**: The Frontend module in `frontend/src/api/` that makes the calls to `/api`.
- **Env_Example**: The committed file `.env.example` in the Backend.

## Requirements

### Requirement 1: Access code instead of accounts

**User Story:** As the owner, I want changes and chat to need an access code that I give to the judges, so that strangers with the URL cannot spend my API credit or delete designs, and anyone can still look.

#### Acceptance Criteria

1. THE Backend SHALL read the Access_Code from the environment variable `DEMO_ACCESS_CODE`.
2. THE Backend SHALL NOT write the Access_Code to any log, response body, response header or committed file.
3. THE Env_Example SHALL list `DEMO_ACCESS_CODE` with a placeholder value, and SHALL NOT contain a real code.
4. WHILE in Protection_Mode, THE Backend SHALL require the Access_Header on every Protected_Route, and the Access_Header value SHALL equal the Access_Code.
5. WHILE in Protection_Mode, WHEN a request to a Protected_Route has a missing Access_Header or a wrong value, THE Backend SHALL answer with status 401 and a plain message, and SHALL NOT run the route.
6. THE 401 message SHALL NOT contain the Access_Code or the value the caller sent.
7. THE Backend SHALL compare the Access_Header value with the Access_Code in constant time, and a value of a different length SHALL NOT make the comparison return early in a way that depends on the matching prefix.
8. WHILE in Protection_Mode, THE Backend SHALL answer every Open_Route without checking the Access_Header.
9. WHILE in Dev_Mode, THE Backend SHALL behave exactly as it did before this spec on every route, and SHALL NOT require the Access_Header.
10. THE Access_Code check SHALL run before the rate limits of Requirement 2 and before any call to the Anthropic API, so that a request without the code costs nothing and does not use up a limit.
11. THE Frontend SHALL show an Access_Code_Field in the header.
12. WHEN a person enters a code, THE Frontend SHALL keep it in `sessionStorage`, with every `sessionStorage` call wrapped in try/catch so that a blocked or full store does not break the app.
13. IF `sessionStorage` is not available, THEN THE Frontend SHALL keep the code in memory for the page's lifetime.
14. THE Api_Client SHALL send the stored code in the Access_Header on every call to a Protected_Route, and SHALL NOT send it on calls to an Open_Route.
15. WHEN a Protected_Route answers 401, THE Frontend SHALL show the Access_Prompt in the chat and in the edit controls, and SHALL NOT fail silently.
16. WHILE no code is stored, THE Frontend SHALL let a person browse designs, the plan, the 3D view, checks and the sun map, since those use Open_Routes only.
17. THE Frontend SHALL NOT write the code to the console, to a URL or to a query string.

### Requirement 2: Rate limits and a daily cap on chat

**User Story:** As the owner, I want chat limited per visitor and per day, so that one person or a loop cannot run up my Anthropic bill.

#### Acceptance Criteria

1. THE Backend SHALL derive the Visitor_Key from the request. WHEN `TRUST_PROXY` is `true`, THE Backend SHALL split `X-Forwarded-For` into its entries and use the entry that sits Trusted_Hops from the end (the last entry when Trusted_Hops is 1), because the client controls the first entries and only the trusted proxies control the last ones. WHEN `TRUST_PROXY` is not `true`, THE Backend SHALL ignore `X-Forwarded-For` and use the socket address.
1a. WHEN `TRUST_PROXY_HOPS` is not set or is not a positive whole number, THE Trusted_Hops SHALL be 1.
1b. WHEN `TRUST_PROXY` is `true` and `X-Forwarded-For` is missing or has fewer entries than Trusted_Hops, THE Backend SHALL use the socket address.
1c. A client that adds or changes entries at the start of `X-Forwarded-For` SHALL NOT change its Visitor_Key and SHALL NOT bypass the Hourly_Limit.
2. THE Backend SHALL allow each Visitor_Key at most Hourly_Limit Chat_Route requests in any rolling hour. WHEN `CHAT_RATE_PER_HOUR` is not set, THE Hourly_Limit SHALL be 20.
3. THE Backend SHALL allow all visitors together at most Daily_Cap Chat_Route requests in one Brisbane_Day. WHEN `CHAT_DAILY_CAP` is not set, THE Daily_Cap SHALL be 200.
4. THE Backend SHALL reset the daily count at midnight Brisbane time.
5. WHEN a Chat_Route request would exceed the Hourly_Limit or the Daily_Cap, THE Backend SHALL answer with status 429 and a plain message that says when to try again, and SHALL NOT call the Anthropic API.
6. THE 429 message for the Hourly_Limit SHALL give the time until the oldest counted request leaves the rolling hour. THE 429 message for the Daily_Cap SHALL give the time of the next Brisbane midnight.
7. THE Backend SHALL send a `Retry-After` header, in seconds, on a 429 answer.
8. THE Backend SHALL count a request toward the limits only when it passes the Access_Code check and the message checks of criteria 11 and 12.
9. THE Backend MAY keep the counters in memory, and the counters MAY reset when the Backend restarts.
10. WHEN a value of `CHAT_RATE_PER_HOUR` or `CHAT_DAILY_CAP` is not a positive whole number, THE Backend SHALL use the default for it.
11. THE Backend SHALL reject a chat request that holds a user message longer than Max_Message_Length with status 400 and a plain message, and SHALL NOT call the Anthropic API. WHEN `CHAT_MAX_MESSAGE_CHARS` is not a positive whole number, THE Max_Message_Length SHALL be 2,000.
11a. THE Backend SHALL reject a chat request with more than Max_History_Messages messages, or with more than Max_Total_Chars characters in all its messages together, with status 400 and a plain message that says to start a new conversation, and SHALL NOT call the Anthropic API.
11b. WHEN `CHAT_MAX_HISTORY_MESSAGES` or `CHAT_MAX_TOTAL_CHARS` is not set or is not a positive whole number, THE Backend SHALL use 40 and 20,000.
11c. THE checks of criteria 11 and 11a SHALL run before the rate limits are counted and before any MCP or Anthropic call.
12. THE Backend SHALL keep the existing Round_Limit on the agent loop for each chat request, and SHALL NOT raise it.
13. WHEN the Chat_Route answers 429, THE Frontend SHALL show the message in the chat, with the wait time the Backend gave.
14. WHEN the Chat_Route answers 400 for message length or conversation size, THE Frontend SHALL show the message in the chat.
15. THE Backend SHALL allow each Visitor_Key at most Api_Limit requests of any method to any route under `/api/` in any rolling minute, counted with the same Visitor_Key rule as Requirement 2.1. WHEN `API_RATE_PER_MINUTE` is not set or is not a positive whole number, THE Api_Limit SHALL be 300.
16. THE Api_Limit check SHALL run after the access code check, so a request that fails the access check gets 401 and uses no Api_Limit, and SHALL run before the route handler and the chat limits.
17. WHEN a request would exceed the Api_Limit, THE Backend SHALL answer with status 429, a plain message that says when to try again, and a `Retry-After` header in seconds, and SHALL NOT run the route.
18. A request rejected by the Api_Limit SHALL NOT count toward the Api_Limit, the Hourly_Limit or the Daily_Cap.
19. THE Api_Limit SHALL apply to Open_Routes as well as Protected_Routes, and SHALL NOT apply to static files outside `/api/`.
20. WHEN the Frontend gets a 429 from a call that is not the Chat_Route, THE Frontend SHALL show the Backend's message in plain words next to the control or view that made the call.

### Requirement 3: Demo designs reset

**User Story:** As the owner, I want the demo designs restored on every start and protected from edits, so that a judge always finds a clean My yard and Home design, however the last visitor left them.

#### Acceptance Criteria

1. WHEN `DEMO_SEED` is `true`, THE Demo_Seed SHALL run at startup, before the Backend accepts requests.
2. WHEN `DEMO_SEED` is not `true`, THE Backend SHALL NOT run Demo_Seed and SHALL NOT delete any design.
3. THE Demo_Seed SHALL restore My yard from `src/fixtures/myYard.ts`, and SHALL NOT restore, protect or delete any other fixed design, including the Home design.
4. THE Demo_Seed SHALL keep the existing id of My yard.
5. WHEN a Seeded_Design is missing, THE Demo_Seed SHALL create it from its fixture.
6. WHEN a Seeded_Design differs from its fixture, THE Demo_Seed SHALL overwrite it with the fixture.
7. WHEN a Seeded_Design equals its fixture, THE Demo_Seed SHALL leave it unchanged.
8. THE Demo_Seed SHALL keep every Visitor_Draft that is younger than Draft_Max_Age, and SHALL delete every Visitor_Draft that is older. A draft's age is the time since it was last written, so a draft a visitor is still working on is kept. WHEN `DEMO_DRAFT_MAX_AGE_HOURS` is not set, THE Draft_Max_Age SHALL be 24 hours.
9. WHEN `DEMO_DRAFT_MAX_AGE_HOURS` is not a positive number, THE Backend SHALL use 24.
10. THE Demo_Seed SHALL NOT delete a Seeded_Design or a design that is neither a Seeded_Design nor a Visitor_Draft.
11. WHEN `DEMO_SEED` is `true`, THE Backend SHALL refuse a delete or an edit of a Seeded_Design with status 403 and the message "This is a demo design; make a draft to change it".
12. THE 403 rule SHALL cover every PUT and DELETE route, and every POST route that changes a design, under `/api/designs` for a Seeded_Design id, and SHALL cover chat tool calls that would change a Seeded_Design.
13. THE designer SHALL still be able to make a draft of a Seeded_Design, and SHALL still be able to change that draft.
14. THE 403 check SHALL run after the Access_Code check, so that a caller without the code gets 401 first.
15. THE Demo_Seed SHALL log one INFO line per design it restores or deletes, with the design id only and no design content.
16. WHEN a Frontend edit control gets the 403, THE Frontend SHALL show the Backend's message in plain words next to the control, and SHALL NOT fail silently.
17. THE Backend SHALL know the Seeded_Design ids from the same place that seeds them, and SHALL NOT hard-code them a second time.
18. WHEN the Chat_Design is a Seeded_Design, THE System_Prompt SHALL carry the Seeded_Flag set to yes. OTHERWISE it SHALL carry the Seeded_Flag set to no.
19. THE System_Prompt SHALL contain a rule that, when the Seeded_Flag is yes, the designer calls `create_draft` first and makes every change on the draft, and does not try to change the original.
20. THE System_Prompt SHALL contain a rule that, WHEN a tool call returns the Seeded_Error, the designer creates a draft, repeats the change on the draft and carries on, and does not report the error as a failure or retry the same call on the original. This rule SHALL be an exception to the existing rule that a rejected tool call is retried once.
21. WHEN a chat tool call would change a Seeded_Design, THE Backend SHALL return the Seeded_Error to the model as a tool error and SHALL NOT run the tool. A tool is treated as changing a design unless it is on a fixed list of read-only tools and `create_draft`, so that a tool added later is blocked by default.
22. THE Seeded_Error SHALL name the next step ("make a draft") so the model can act on it.

### Requirement 4: Logging and safety

**User Story:** As the owner, I want a usage log that lets me see abuse without leaking my keys or my visitors' messages, and a server that will not start unprotected in production.

#### Acceptance Criteria

1. THE Backend SHALL write one Chat_Log_Line at INFO level for each chat request that reaches the agent loop.
2. THE Chat_Log_Line SHALL contain the time, the IP_Hash, the design id, the rounds used, and the input and output token counts when the Anthropic response gives them.
3. WHEN the token counts are not available, THE Chat_Log_Line SHALL omit them or mark them as unavailable.
4. THE Chat_Log_Line SHALL NOT contain the raw Visitor_Key.
5. THE Backend SHALL NOT write any Secret to any log line.
6. THE Backend SHALL write the Access_Header value, the `ANTHROPIC_API_KEY` value and the message text to no log line, including error and debug lines.
7. THE Backend SHALL refuse to start WHEN `NODE_ENV` is `production` and `DEMO_ACCESS_CODE` is missing or empty, and SHALL print a clear error that names the missing variable and not any value.
8. WHEN `NODE_ENV` is not `production`, THE Backend SHALL start without `DEMO_ACCESS_CODE`.
9. THE IP_Hash SHALL be the same for the same Visitor_Key within one Backend run, and SHALL differ for different Visitor_Keys.

### Requirement 5: Tests

**User Story:** As the owner, I want tests that prove each protection works and that no secret leaks, so that I can trust the public deployment.

#### Acceptance Criteria

1. THE Backend tests SHALL check that a Protected_Route answers 401 without the Access_Header and with a wrong one, and 200 with the right one.
2. THE Backend tests SHALL check that Open_Routes answer without a code in Protection_Mode.
3. THE Backend tests SHALL check that Dev_Mode leaves every route unchanged.
4. THE Backend tests SHALL check 429 after the Hourly_Limit and 429 after the Daily_Cap, including the daily reset at Brisbane midnight, using a controllable clock.
4a. THE Backend tests SHALL check that the Api_Limit gives 429 with `Retry-After` on Open_Routes and Protected_Routes, that the rolling minute frees a slot, that a request without the code gets 401 and uses no Api_Limit, that different Visitor_Keys have separate counts, and that a bad `API_RATE_PER_MINUTE` falls back to 300.
5. THE Backend tests SHALL check that X-Forwarded-For is used only when `TRUST_PROXY` is `true`, that Trusted_Hops picks the right entry (1 and 2 hops), that fewer entries than hops fall back to the socket address, and that a spoofed first entry changes neither the Visitor_Key nor the limit.
6. THE Backend tests SHALL check 400 for a user message over Max_Message_Length, for more than Max_History_Messages messages, and for more than Max_Total_Chars characters in total, each with no call to the Anthropic API and no count against the limits, and SHALL check that the env values fall back to the defaults when they are not positive whole numbers.
7. THE Backend tests SHALL check 403 on Seeded_Designs for edit and delete, and that making a draft of a Seeded_Design still works.
7a. THE Backend tests SHALL check that a chat tool call that changes a Seeded_Design returns the Seeded_Error and does not run the tool, that read-only tools and `create_draft` still run, that a tool call on the draft runs, and that the System_Prompt carries the Seeded_Flag and the two rules of Requirement 3.
8. THE Backend tests SHALL check that Visitor_Drafts are deleted by age and that younger ones are kept.
9. THE Backend tests SHALL check that Demo_Seed restores a changed My yard with its id kept.
10. THE Backend tests SHALL check, with a spy on the Logger, that no Secret appears in any log line, including after a 401 and a failed chat request.
11. THE Backend tests SHALL check that the Backend refuses to start with `NODE_ENV` set to `production` and no Access_Code.
12. THE Frontend tests SHALL check that the Access_Code_Field stores the code and that the Api_Client sends the Access_Header on Protected_Routes only.
13. THE Frontend tests SHALL check that a 401 shows the Access_Prompt, a 429 shows its message in the chat, and a 403 shows its message by the edit control.
13a. THE Frontend tests SHALL check that the code is kept in memory when `sessionStorage` throws.
14. THE Frontend tests SHALL check that read-only browsing works without a code.
15. THE tests SHALL read no `.env` file and SHALL set environment variables inside the test.

### Requirement 6: Constraints on the work

**User Story:** As the owner, I want this spec built under the same run rules as the earlier specs, so that the work stays safe and checkable.

#### Acceptance Criteria

1. THE implementation SHALL do one task at a time and SHALL NOT run tasks in parallel.
2. THE implementation SHALL run only one `npm test`, `npm run typecheck` or `npm run build` at a time.
3. THE implementation SHALL use the terminal only for `npm test`, `npm run typecheck` and `npm run build`, optionally followed by `--` and a file path.
4. THE implementation SHALL read, search and edit files with the built-in file tools only, and SHALL NOT edit files through the shell.
5. THE implementation SHALL NOT read, print or search `backend/.env` or any other `.env` file, and SHALL ask the owner for any config value it needs.
6. THE implementation SHALL NOT run git commands and SHALL NOT run `npm install`.
7. THE implementation SHALL NOT add a dependency without asking the owner first.
8. WHEN every check passes at a checkpoint, THE implementation SHALL continue to the next task.
9. WHEN a task still fails after 3 honest attempts, THE implementation SHALL stop and write the problem to the KIRO_NOTES_File.
10. THE implementation SHALL NOT weaken, skip or delete a test, and SHALL NOT regenerate Golden_Files.
