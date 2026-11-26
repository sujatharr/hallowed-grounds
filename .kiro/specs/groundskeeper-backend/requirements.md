# Requirements Document

## Introduction

The Groundskeeper Backend is a Node.js and TypeScript HTTP service, built on the Hono framework, in a new `backend/` folder with its own `package.json`. The `backend/` folder is located at the repository root, next to `src/` and the repository-root `package.json`. The MCP server's `package.json` is the repository-root `package.json`, and the MCP server builds to `dist/index.js`. The Backend keeps its own `package.json` and lockfile, separate from the repository-root files. It lets a web app chat with an AI "groundskeeper" that edits yard designs through the existing Hallowed Grounds MCP server (tools: `create_design`, `get_design`, `list_designs`, `add_bed`, `remove_item`). The backend acts as an MCP client over stdio, calls the Claude API through the official Anthropic TypeScript SDK, and runs a hand-written agent loop. The backend stores no chat history and accesses no design files directly; it reads and writes designs only through MCP tools, and the MCP server alone reads and writes the design files in its Data_Dir. The backend also lets a web app create designs through `POST /api/designs`, and in production it serves the built web app.

Out of scope: building the web page and canvas (the web app's source and its build process), plants, deployment tooling, database, authentication, and rate limiting. Serving the web app's already-built files in production (Requirement 13) is in scope.

## Glossary

- **Backend**: The Node.js and TypeScript HTTP service in `backend/`.
- **MCP_Server**: The existing Hallowed Grounds MCP server, launched by the Backend as a child process over stdio.
- **MCP_Client**: The Backend component that uses the MCP TypeScript SDK client to connect to the MCP_Server, list its tools, and call them.
- **Claude_Client**: The Backend component that calls the Claude API through the official Anthropic TypeScript SDK.
- **Agent_Loop**: The hand-written loop that exchanges messages and tool results between Claude_Client and MCP_Client.
- **Groundskeeper**: The AI persona defined by the System_Prompt.
- **System_Prompt**: The instruction text sent to Claude on every Agent_Loop round.
- **Design**: A yard design stored by the MCP_Server, identified by `id` and having a `name` and `northAngle`.
- **Chat_Request**: The JSON body of `POST /api/chat`, containing `designId` and `messages`.
- **Message**: One conversation entry with a `role` of `user` or `assistant` and text `content`.
- **Tool_Call_Record**: An entry describing one tool call, containing `name`, `arguments`, and a status of `ok` or `error`.
- **Round**: One request to Claude_Client together with the execution of all tool calls that Claude requested in the response.
- **Round_Limit**: The maximum of 8 Rounds per Chat_Request.
- **Env_File**: The optional file `backend/.env` that supplies configuration values for local development. The Env_File is not the sole configuration source; the process environment is the primary source.
- **Env_Example_File**: The committed file `backend/.env.example` that lists every configuration variable with a placeholder value.
- **Process_Environment**: The environment variables of the Backend process, including variables loaded from the Env_File.
- **Log**: Diagnostic output written to stderr.
- **Not_Found_Code**: The error code prefix `NOT_FOUND:` that begins the text of the MCP_Server Error_Result for a missing Design (for example, "NOT_FOUND: No design with the given design_id exists.").
- **Design_Not_Found**: The condition in which an MCP tool result has `isError` set to true and text that starts with the Not_Found_Code.
- **Tool_Allowlist**: The list of MCP tool names that the Backend offers to Claude, set by the `CLAUDE_TOOL_ALLOWLIST` configuration variable. The default is `get_design`, `add_bed`, and `remove_item`. The Tool_Allowlist limits only what Claude is offered; the Backend's own calls (Requirement 5, criterion 6; Requirement 6, criteria 6 and 7; Requirement 9, including `create_design` for `POST /api/designs`) use any MCP tool directly.
- **Design_Snapshot**: The full current Design as JSON, as returned by `get_design` before the first Round of a Chat_Request.
- **Repository_Root**: The directory that contains `backend/`, `src/`, `dist/`, `data/`, and `frontend/`.
- **Data_Dir**: The folder in which the MCP_Server stores Design files. It is set by the `DATA_DIR` environment variable and defaults to `data` under the Repository_Root.
- **Create_Design_Request**: The JSON body of `POST /api/designs`, containing `name`, `postcode`, `lotWidth`, `lotDepth`, and optionally `northAngle`. `lotWidth` and `lotDepth` are in metres and `northAngle` is in degrees.
- **Lot_Boundary**: The rectangular polygon `[[0,0],[w,0],[w,d],[0,d]]` that the Backend builds from `lotWidth` (w) and `lotDepth` (d) of a Create_Design_Request, in metres.
- **Web_Build**: The built web app in `frontend/dist` under the Repository_Root, containing `index.html` and its assets.
- **Production_Mode**: The condition in which the Process_Environment variable `NODE_ENV` equals `production`.

## Requirements

### Requirement 1: Backend project setup

**User Story:** As a developer, I want the backend to be a self-contained project, so that I can install, build, and test it independently of the MCP server.

#### Acceptance Criteria

1. THE Backend SHALL reside in the `backend/` folder at the repository root, next to `src/` and the repository-root `package.json`, with its own `package.json` and its own dependency lockfile, separate from the MCP server's `package.json` (the repository-root `package.json`).
2. THE Backend SHALL declare the MCP TypeScript SDK and the official Anthropic TypeScript SDK as runtime dependencies in the `dependencies` section of the Backend's `package.json`.
3. THE Backend SHALL use Hono as its HTTP framework, declared as a runtime dependency in the `dependencies` section of the Backend's `package.json`.
4. THE Backend SHALL define npm scripts named `build`, `start`, and `test` in the Backend's `package.json`.
5. WHEN `npm install` and then `npm run build` are run inside `backend/` with no MCP server dependencies installed, THE Backend SHALL complete the build with exit code 0 and produce compiled output inside `backend/`.
6. WHEN `npm run test` is run inside `backend/`, THE Backend SHALL execute the unit tests once without watch mode and exit with code 0 if all tests pass, or a non-zero code if any test fails.
7. IF `npm run build` encounters a compilation error, THEN THE Backend SHALL exit with a non-zero code and print the failing file and error to the console.
8. THE Backend SHALL declare `"node": ">=20"` in the `engines` field of the Backend's `package.json`, so that the Backend targets Node.js 20 or later, matching the MCP server's `package.json`.
9. THE Backend SHALL be written in TypeScript, with all source files in `backend/src/` having the extension `.ts`, and SHALL declare `typescript` as a development dependency in the Backend's `package.json`.
10. THE Backend SHALL be an ES module project, declaring `"type": "module"` in the Backend's `package.json`, matching the MCP server's `package.json`.
11. THE Backend SHALL provide a `backend/tsconfig.json` whose `compilerOptions` set `target` to `ES2022`, `module` to `NodeNext`, `moduleResolution` to `NodeNext`, `strict` to `true`, `esModuleInterop` to `true`, and `skipLibCheck` to `true`, matching the MCP server's `tsconfig.json`.

### Requirement 2: Configuration

**User Story:** As a developer, I want configuration to come from environment variables, so that secrets stay out of source control.

#### Acceptance Criteria

1. WHEN the Backend starts, THE Backend SHALL read `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `MCP_SERVER_PATH`, `PORT`, and `CLAUDE_TOOL_ALLOWLIST` from the Process_Environment and use `ANTHROPIC_API_KEY` as the Anthropic API credential for all subsequent Claude requests.
2. THE Backend SHALL list the Env_File in a `.gitignore` entry so that `git status` does not show the Env_File as untracked and `git check-ignore` reports it as ignored, and SHALL NOT list the Env_Example_File in any `.gitignore` entry, so that `git check-ignore` does not report the Env_Example_File as ignored.
3. WHEN the Backend starts and the Env_File exists, THE Backend SHALL load the variables defined in the Env_File into the Process_Environment before reading any configuration value.
4. WHERE a variable is set in the Process_Environment before startup, THE Backend SHALL use that value instead of the value of the same variable in the Env_File.
5. WHEN the Backend starts and the Env_File does not exist, THE Backend SHALL continue startup using only the Process_Environment and SHALL NOT write an error entry to the Log because of the missing Env_File.
6. THE Backend SHALL include a committed Env_Example_File that lists `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `MCP_SERVER_PATH`, `PORT`, and `CLAUDE_TOOL_ALLOWLIST`, one per line in the format `NAME=value`, each with a placeholder value, and SHALL NOT include a real API key in the Env_Example_File.
7. WHERE `PORT` is not set or is an empty string, THE Backend SHALL listen for HTTP requests on port 3000.
8. WHERE `PORT` is set to an integer from 1 to 65535, THE Backend SHALL listen for HTTP requests on that port.
9. IF `PORT` is set to a non-empty value that is not an integer from 1 to 65535, THEN THE Backend SHALL write one error entry naming `PORT` to the Log, exit with a non-zero exit code, and not start listening for requests or launch the MCP_Server.
10. WHEN the Backend starts, THE Backend SHALL read the Claude model name from the environment variable `CLAUDE_MODEL`.
11. WHERE `CLAUDE_MODEL` is not set or is an empty string, THE Backend SHALL use the model `claude-haiku-5-5`.
12. WHEN the Backend starts, THE Backend SHALL read the MCP_Server entry-point path from the environment variable `MCP_SERVER_PATH`, resolving a relative value against the `backend/` directory.
13. WHERE `MCP_SERVER_PATH` is not set or is an empty string, THE Backend SHALL use `../dist/index.js` relative to `backend/`.
14. IF `ANTHROPIC_API_KEY` is missing, an empty string, or contains only whitespace at startup, THEN THE Backend SHALL write one error entry naming `ANTHROPIC_API_KEY` as the missing variable to the Log, exit with exit code 1 within 5 seconds of startup, and not start listening for requests or launch the MCP_Server (the secrecy rule is Requirement 10, criterion 2).
15. WHEN the Backend starts, THE Backend SHALL read the Tool_Allowlist from the environment variable `CLAUDE_TOOL_ALLOWLIST` as a comma-separated list of tool names, with whitespace around each name removed and empty entries ignored.
16. WHERE `CLAUDE_TOOL_ALLOWLIST` is not set, is an empty string, or contains no names after parsing, THE Backend SHALL use the default Tool_Allowlist `get_design`, `add_bed`, `remove_item`.
17. IF a name in the Tool_Allowlist is not the name of a tool exposed by the MCP_Server, THEN THE Backend SHALL write one warning entry naming that tool to the Log and continue startup.
18. WHEN the Backend starts, THE Backend SHALL read the optional environment variable `DATA_DIR` from the Process_Environment. `DATA_DIR` has no default in the Backend and is never required.
19. THE Env_Example_File SHALL document `DATA_DIR` as a commented-out line (`# DATA_DIR=<value>`), so that copying the Env_Example_File to the Env_File does not set `DATA_DIR`.
20. WHEN the Backend starts, THE Backend SHALL read `NODE_ENV` from the Process_Environment to determine whether it is in Production_Mode (Requirement 13). `NODE_ENV` is optional, and a missing or empty value is not Production_Mode.

### Requirement 3: MCP server connection

**User Story:** As a developer, I want the backend to connect to the existing MCP server on startup, so that the agent can use its tools.

#### Acceptance Criteria

1. WHEN the Backend starts, THE MCP_Client SHALL launch the MCP_Server as a child process over stdio and complete the MCP initialization handshake within 10 seconds.
2. WHEN the MCP_Client has completed the initialization handshake, THE MCP_Client SHALL request the list of tools exposed by the MCP_Server, and THE Backend SHALL write the number of tools and their names to the Log.
3. IF the MCP_Client fails to launch the MCP_Server, fails to complete the initialization handshake within 10 seconds, or fails to retrieve the tool list within 10 seconds, THEN THE Backend SHALL write the failure reason to the Log, terminate any MCP_Server child process it started, stop without accepting HTTP requests, and exit with exit code 1.
4. WHEN the Backend receives a termination signal (SIGINT or SIGTERM), THE Backend SHALL stop accepting new HTTP requests, close the MCP_Client, stop the MCP_Server child process, and exit with exit code 0 within 5 seconds.
5. IF the MCP_Server child process does not stop within 5 seconds after the Backend requests it to stop, THEN THE Backend SHALL forcibly terminate the child process, write the event to the Log, and exit with a non-zero exit code.
6. IF the MCP_Server child process exits while the Backend is running and no termination signal has been received, THEN THE Backend SHALL write the event, including the child process exit code or signal, to the Log, and respond to each subsequent request that needs the MCP_Server with HTTP status 503 and an error message indicating that the MCP_Server is unavailable.
7. WHILE the MCP_Server child process is unavailable, THE Backend SHALL continue to serve requests that do not need the MCP_Server (including requests for the Web_Build in Production_Mode) without returning HTTP status 503.
8. WHEN the MCP_Server starts, THE MCP_Server SHALL read its Data_Dir from the environment variable `DATA_DIR`.
9. WHERE `DATA_DIR` is not set or is blank (empty or only whitespace), THE MCP_Server SHALL use the folder `data` under the Repository_Root as its Data_Dir, resolved from the location of the MCP_Server's own module file (so that `dist/index.js` resolves the parent folder of `dist`) and not from the current working directory, so that every client that launches the MCP_Server from any working directory uses the same Designs.
10. WHERE `DATA_DIR` is a relative path, THE MCP_Server SHALL resolve it against the Repository_Root, and WHERE it is an absolute path, THE MCP_Server SHALL use it unchanged.
11. WHEN the Backend launches the MCP_Server and the Backend's Process_Environment (including variables loaded from the Env_File) sets `DATA_DIR` to a non-blank value, THE Backend SHALL include `DATA_DIR` with that value in the environment of the MCP_Server child process.
12. WHERE the Backend's Process_Environment does not set `DATA_DIR` or sets it to a blank value, THE Backend SHALL NOT set `DATA_DIR` in the environment of the MCP_Server child process, so that the default in criterion 9 applies.

### Requirement 4: Tool definition conversion

**User Story:** As a developer, I want MCP tools offered to Claude automatically, so that new MCP tools need no backend changes.

#### Acceptance Criteria

1. WHEN the Agent_Loop receives a list of 0 to 128 MCP tools and the Tool_Allowlist, THE Agent_Loop SHALL convert each MCP tool whose `name` is in the Tool_Allowlist into a Claude tool definition whose `name` equals the MCP tool `name`, whose `description` equals the MCP tool `description`, and whose `input_schema` equals the MCP tool `inputSchema`.
2. WHEN Claude_Client is called, THE Agent_Loop SHALL include all converted tool definitions in the request, with the number of tool definitions in the request equal to the number of valid MCP tools received whose `name` is in the Tool_Allowlist and with no such tool omitted or duplicated.
3. FOR ALL MCP tools in the Tool_Allowlist, converting a tool to a Claude tool definition SHALL preserve the tool name and input schema so that the converted `name` and `input_schema` are deeply equal to the original `name` and `inputSchema`, with no property added, removed, renamed, or reordered in value.
4. IF an MCP tool has no `description`, THEN THE Agent_Loop SHALL convert the tool with an empty string as the `description`, and SHALL still convert all other MCP tools in the list.
5. IF an MCP tool has a missing `name` or a missing `inputSchema`, THEN THE Agent_Loop SHALL exclude that tool from the request, SHALL still convert all other valid MCP tools, and SHALL report an error indicating which tool was invalid.
6. THE Agent_Loop SHALL NOT include an MCP tool whose `name` is not in the Tool_Allowlist in any request to Claude_Client, and SHALL NOT report an error for such a tool. With the default Tool_Allowlist, `create_design` and `list_designs` are never offered to Claude.
7. THE Backend SHALL apply the Tool_Allowlist only to the tools offered to Claude, and SHALL still call `list_designs` and `get_design` directly through the MCP_Client for the read endpoints (Requirement 9, criteria 1 to 5) and for the Chat_Request design lookups (Requirement 5, criterion 6; Requirement 6, criteria 6 and 7), and `create_design` directly through the MCP_Client for `POST /api/designs` (Requirement 9, criteria 6 to 10).

### Requirement 5: Chat endpoint

**User Story:** As a web app developer, I want a chat endpoint that takes the whole conversation, so that the backend stays stateless.

#### Acceptance Criteria

1. WHEN a valid Chat_Request is received at `POST /api/chat`, THE Backend SHALL run the Agent_Loop and respond with HTTP status 200 and a JSON body containing exactly the fields `reply` (string), `toolCalls` (array), and `design` (object or `null`).
2. THE Backend SHALL build the conversation sent to Claude only from the `messages` field of the Chat_Request, in the order given, and SHALL NOT include content from any earlier request.
3. THE Backend SHALL retain no chat history after a response is sent, so that two identical Chat_Requests sent in sequence produce the same conversation input to Claude.
4. WHEN the Agent_Loop finishes, THE Backend SHALL set `reply` to the concatenated text of the final Claude response, and to an empty string if that response contains no text.
5. WHEN the Agent_Loop finishes, THE Backend SHALL set `toolCalls` to the list of Tool_Call_Records in the order the tools were called, and to an empty list (`[]`) if no tools were called.
6. WHEN the Agent_Loop finishes, THE Backend SHALL call `get_design` once for the `designId` of the Chat_Request and set `design` to the returned result.
7. IF the final `get_design` call fails, THEN THE Backend SHALL set `design` to `null`, write the failure to the Log, and still respond with HTTP status 200 with `reply` and `toolCalls` populated.
8. IF the Agent_Loop fails before finishing (Claude is unreachable, returns an error, or does not respond within 60 seconds), THEN THE Backend SHALL respond with HTTP status 502 and a JSON body containing an `error` field, and SHALL write the failure to the Log.
9. WHEN a tool result has `isError` set to true, THE Backend SHALL treat that result as part of the Agent_Loop (see Requirement 7) and not as an HTTP error, and SHALL still respond to the Chat_Request with HTTP status 200 if the Agent_Loop finishes.

### Requirement 6: Chat request validation

**User Story:** As a web app developer, I want clear errors for bad requests, so that I can fix client bugs quickly.

#### Acceptance Criteria

1. IF the Chat_Request body is not valid JSON, THEN THE Backend SHALL respond with HTTP status 400 and a JSON body containing an `error` message that states the body is not valid JSON, without calling the MCP_Server or Claude_Client.
2. IF `designId` is missing, is not a string, or is a string of length 0, THEN THE Backend SHALL respond with HTTP status 400 and an `error` message naming `designId`, without calling the MCP_Server or Claude_Client.
3. IF `messages` is missing, is not an array, contains 0 elements, or contains more than 100 elements, THEN THE Backend SHALL respond with HTTP status 400 and an `error` message naming `messages`, without calling the MCP_Server or Claude_Client.
4. IF a Message is not an object, has a `role` other than `user` or `assistant`, or has `content` that is not a string of 1 to 20,000 characters, THEN THE Backend SHALL respond with HTTP status 400 and an `error` message that names the zero-based index of the first invalid Message, without calling the MCP_Server or Claude_Client.
5. IF the last Message has the role `assistant`, THEN THE Backend SHALL respond with HTTP status 400 and an `error` message stating that the last Message must have the role `user`, without calling the MCP_Server or Claude_Client.
6. IF the `get_design` result for `designId` is a Design_Not_Found, THEN THE Backend SHALL respond with HTTP status 404 and an `error` message naming `designId`, without calling Claude_Client.
7. IF the `get_design` lookup for `designId` fails for any reason other than Design_Not_Found, including a tool result with `isError` set to true whose text does not start with the Not_Found_Code, a connection failure, or no response within 5 seconds, THEN THE Backend SHALL respond with HTTP status 502 and an `error` message stating that the design lookup failed, without calling Claude_Client.
8. WHEN the Backend responds to a Chat_Request with a status of 400, 404, or 502 for a validation or design lookup failure, THE Backend SHALL return a JSON body containing a string field `error` with 1 to 500 characters.

### Requirement 7: Agent loop

**User Story:** As a user, I want the groundskeeper to call design tools and report the results, so that my yard design changes through conversation.

#### Acceptance Criteria

1. WHEN a Round starts, THE Agent_Loop SHALL send the System_Prompt, the complete Messages history accumulated so far, and the converted tool definitions for every tool in the Tool_Allowlist that is exposed by the MCP_Client to Claude_Client.
2. WHEN Claude responds with one or more tool requests, THE Agent_Loop SHALL, subject to criteria 12 and 14, call each requested tool through the MCP_Client exactly once, in the order the requests appear in the response, using the requested arguments unchanged.
3. WHEN all requested tools of a Round have returned, THE Agent_Loop SHALL start the next Round by sending to Claude_Client one tool result for each tool request of the previous Round, each carrying the id of its originating tool request.
4. WHEN an MCP tool result has `isError` set to true, THE Agent_Loop SHALL send that result to Claude_Client with the tool-result error flag set and SHALL continue the loop.
5. IF a tool call raises an exception in the MCP_Client, THEN THE Agent_Loop SHALL send the exception message to Claude_Client as a tool result with the tool-result error flag set, record the call with status `error`, and continue the loop with the remaining requested tools.
6. WHEN Claude responds without tool requests, THE Agent_Loop SHALL end and return the concatenated text of that response as the final answer, without starting another Round.
7. WHEN a tool call completes or raises an exception, THE Agent_Loop SHALL append one Tool_Call_Record to the result, containing `name`, `arguments`, and a `status` of `ok` when the call returned a result with `isError` not true and `error` otherwise, in the order the calls were made.
8. IF the Agent_Loop has completed 8 Rounds (the Round_Limit) and Claude's response in the 8th Round still contains tool requests, THEN THE Agent_Loop SHALL make no further tool calls, SHALL NOT start a 9th Round, and SHALL return a final answer text stating that the Round_Limit of 8 Rounds was reached, together with the Tool_Call_Records collected so far.
9. THE Agent_Loop SHALL execute each Round, tool call, and tool-result submission through its own code, without using the Anthropic SDK automatic tool runner.
10. IF Claude_Client raises an error, THEN THE Backend SHALL write the error to the Log, stop the Agent_Loop without starting another Round, and respond with HTTP status 502 and an `error` message (the secrecy rule is Requirement 10, criterion 2).
11. WHEN an MCP tool result has `isError` set to true, THE Backend SHALL pass that result back to Claude inside the Agent_Loop as described in criterion 4, SHALL NOT respond with an HTTP error status because of that result, and SHALL respond to the Chat_Request with HTTP status 200 once the Agent_Loop finishes (see Requirement 5). THE Backend SHALL use HTTP status 502 only for Claude_Client failures (criterion 10), for design lookup failures before the Agent_Loop starts (Requirement 6, criterion 7), for failures on the read endpoints (Requirement 9, criterion 4), and for failures of `POST /api/designs` (Requirement 9, criterion 9).
12. IF a tool request's arguments include `design_id` and its value is not equal to the `designId` of the Chat_Request, THEN THE Agent_Loop SHALL NOT call the tool through the MCP_Client, SHALL send Claude_Client a tool result with the tool-result error flag set and the text "You can only change the design in this conversation (<id>).", where <id> is the `designId` of the Chat_Request, SHALL append a Tool_Call_Record with the requested `name` and `arguments` and status `error`, and SHALL continue with the remaining requested tools.
13. THE Claude_Client SHALL set `max_tokens` to 1024 on every request it sends to Claude.
14. IF Claude requests a tool whose name is not in the Tool_Allowlist, or is in the Tool_Allowlist but was not offered to Claude because the MCP_Server does not expose it or exposes it invalidly (Requirement 4, criterion 5), THEN THE Agent_Loop SHALL, before any other check or call for that request, NOT call the tool through the MCP_Client, SHALL send Claude_Client a tool result with the tool-result error flag set and the text "Tool <name> is not available", where <name> is the requested tool name, SHALL append a Tool_Call_Record with the requested `name` and `arguments` and status `error`, and SHALL continue with the remaining requested tools.

### Requirement 8: Groundskeeper system prompt

**User Story:** As a user, I want a consistent and careful groundskeeper persona, so that edits are sensible and trustworthy.

#### Acceptance Criteria

1. THE System_Prompt SHALL instruct the Groundskeeper to adopt the persona of a thoughtful garden designer with a dry, gothic tone and to keep each reply brief, usually 2 to 4 sentences, excluding tool calls.
2. WHEN a Chat_Request is processed, THE System_Prompt SHALL contain the `id`, `name`, and `northAngle` (in degrees) of the Design identified by `designId`, and the Design_Snapshot, each equal to the value returned by the MCP_Client fetch.
3. THE System_Prompt SHALL instruct the Groundskeeper to call tools only with the `designId` of the Design identified in the Chat_Request and to make no changes to any other Design.
4. THE System_Prompt SHALL instruct the Groundskeeper to choose a size and position for each element whose size or position the user has not specified, and to state each chosen value with its unit in the same reply.
5. THE System_Prompt SHALL instruct the Groundskeeper to ask the user for explicit confirmation, and to make no tool call for the change until the user confirms, before any change that removes 3 or more elements or that cannot be reversed by a single follow-up tool call.
6. THE System_Prompt SHALL instruct the Groundskeeper to state that a change succeeded only when the corresponding tool result reports success, and otherwise to report that the change failed or is unconfirmed.
7. WHEN a Chat_Request is processed, THE Backend SHALL fetch the Design through the MCP_Client before the first Round and build the System_Prompt using the fetched values, including the Design_Snapshot, for criterion 2.
8. IF the MCP_Client fetch of the Design fails or returns no Design for `designId`, THEN THE Backend SHALL end the Chat_Request without starting a Round and return an error to the caller indicating that the Design could not be retrieved, using HTTP status 404 when the result is a Design_Not_Found and HTTP status 502 when the lookup fails for any other reason (Requirement 6, criteria 6 and 7). This pre-loop lookup failure is distinct from a tool result with `isError` set to true during the Agent_Loop (Requirement 7, criterion 11).
9. THE System_Prompt SHALL present the Design_Snapshot as data, and SHALL instruct the Groundskeeper that the Design_Snapshot was taken at the start of the current Chat_Request, may be stale after tool calls, and that tool results show the latest state of the Design.

### Requirement 9: Design endpoints

**User Story:** As a web app developer, I want to read and create designs through the backend, so that the web app need not know about MCP or the file store.

#### Acceptance Criteria

1. WHEN `GET /api/designs` is received, THE Backend SHALL call the `list_designs` MCP tool and respond with HTTP status 200 and the resulting list as a JSON array, within 2000 ms of receiving the request. An empty list SHALL be returned as an empty JSON array with HTTP status 200.
2. WHEN `GET /api/designs/:id` is received, THE Backend SHALL call the `get_design` MCP tool with `id` and respond with HTTP status 200 and the resulting Design as a JSON object, within 2000 ms of receiving the request.
3. IF the `get_design` MCP tool result is a Design_Not_Found, THEN THE Backend SHALL respond with HTTP status 404 and a JSON body whose `error` field is a message containing the requested id, and SHALL NOT modify any stored Design.
4. IF an MCP tool call for a read endpoint fails for any reason other than Design_Not_Found, including a tool result with `isError` set to true whose text does not start with the Not_Found_Code, a connection failure, or no response within 5000 ms, THEN THE Backend SHALL respond with HTTP status 502 and a JSON body whose `error` field is a non-empty message indicating that the MCP server call failed, and SHALL NOT modify any stored Design.
5. THE Backend SHALL read and write designs only through MCP tools and SHALL NOT read or write design files directly.
6. WHEN `POST /api/designs` is received, THE Backend SHALL validate the Create_Design_Request, and IF the body is not valid JSON or is not a JSON object, or any of the following rules is violated, THEN THE Backend SHALL respond with HTTP status 400 and a JSON body whose `error` field is a message of 1 to 500 characters naming the invalid field (or stating that the body is not valid JSON), without calling the MCP_Server or Claude_Client: `name` is a string that contains at least one non-whitespace character; `postcode` is a string of exactly 4 digits; `lotWidth` and `lotDepth` are finite numbers greater than 0; `northAngle`, when present, is a finite number from 0 to 359 inclusive.
7. WHERE `northAngle` is absent from a Create_Design_Request, THE Backend SHALL use 0.
8. WHEN a Create_Design_Request is valid, THE Backend SHALL build the Lot_Boundary from `lotWidth` (w) and `lotDepth` (d) as `[[0,0],[w,0],[w,d],[0,d]]` and SHALL call the `create_design` MCP tool directly through the MCP_Client with the arguments `name`, `postcode`, `lot_boundary` (the Lot_Boundary), and `northAngle`, without involving Claude_Client and without applying the Tool_Allowlist (see Requirement 4, criterion 7). THE Backend SHALL pass `name` unchanged and `postcode` as the 4-digit string.
9. WHEN the `create_design` call returns a result without `isError` set to true, THE Backend SHALL respond with HTTP status 201 and the new Design as a JSON object. IF the `create_design` call fails for any reason, including a tool result with `isError` set to true, a connection failure, or no response within 5000 ms, THEN THE Backend SHALL respond with HTTP status 502 and a JSON body whose `error` field is a non-empty message indicating that the MCP server call failed.
10. IF the MCP_Server is unavailable (Requirement 3, criterion 6) when `POST /api/designs` is received, THEN THE Backend SHALL respond with HTTP status 503 and a JSON body whose `error` field states that the MCP_Server is unavailable, and SHALL NOT call `create_design`. Validation failures (criterion 6) take precedence and are reported with HTTP status 400 even while the MCP_Server is unavailable.

### Requirement 10: Logging

**User Story:** As an operator, I want safe diagnostic logs, so that I can troubleshoot without leaking secrets.

#### Acceptance Criteria

1. THE Backend SHALL write all Log output to stderr and write zero bytes of Log output to stdout.
2. THE Backend SHALL exclude the value of `ANTHROPIC_API_KEY` from every Log entry and every HTTP response under every condition, including error responses, error paths, errors thrown by the Anthropic SDK, request and response logging, startup failures, and stack traces.
3. WHEN a request completes, THE Backend SHALL write exactly one Log line for that request containing the HTTP method, the request path without the query string, and the numeric status code.
4. IF a request fails with an error before a response is sent, THEN THE Backend SHALL write one Log line for that request containing the HTTP method, the request path without the query string, and the numeric status code of the error response returned to the client.
5. IF writing to stderr fails, THEN THE Backend SHALL continue processing the request and return its normal response to the client.

### Requirement 11: Agent loop unit tests

**User Story:** As a developer, I want the agent loop tested with fakes, so that I can verify it without network access or a running MCP server.

#### Acceptance Criteria

1. THE Backend SHALL include unit tests that run the Agent_Loop with a fake Claude_Client and a fake MCP_Client, and each test SHALL complete with zero outbound network connections and zero spawned MCP server processes.
2. THE Backend SHALL include a test in which the fake Claude_Client first requests exactly one tool call and then returns a final text answer, and the test SHALL assert all of the following: the fake MCP_Client received exactly one call with the requested tool name and arguments, the Agent_Loop returned exactly one Tool_Call_Record containing that tool name, those arguments, and status `ok`, and the returned final text equals the text supplied by the fake Claude_Client.
3. THE Backend SHALL include a test in which the fake Claude_Client requests at least one tool call in each of at least 2 consecutive Rounds and then returns a final text answer, and the test SHALL assert all of the following: the fake MCP_Client received the tool calls in the same order as they were requested, the messages sent to the fake Claude_Client in Round N (N ≥ 2) contain the tool results from every Round before N in their original order, and the Agent_Loop returned one Tool_Call_Record per tool call in the same order.
4. THE Backend SHALL include a test in which the fake MCP_Client returns a tool result with `isError` set to true, and the test SHALL assert all of the following: the next request to the fake Claude_Client contains a tool result for that call with its error flag set to true and the error content returned by the fake MCP_Client, the corresponding Tool_Call_Record has status `error`, and the Agent_Loop does not terminate with an unhandled exception.
5. THE Backend SHALL include a test in which the fake Claude_Client requests at least one tool call in every Round, and the test SHALL assert all of the following: the fake Claude_Client was called exactly 8 times, the Agent_Loop stopped after Round 8 without starting a Round 9, the Agent_Loop returned the Round_Limit message as its final text, and the returned Tool_Call_Records include every tool call executed during the 8 Rounds.
6. THE Backend SHALL include a test in which the fake Claude_Client requests a tool call whose arguments include a `design_id` different from the `designId` of the Chat_Request, and the test SHALL assert all of the following: the fake MCP_Client received no call for that request, the next request to the fake Claude_Client contains a tool result for that call with its error flag set to true and the text "You can only change the design in this conversation (<id>).", the corresponding Tool_Call_Record has status `error`, and a tool call whose `design_id` equals the `designId` is still passed to the fake MCP_Client.
7. THE Backend SHALL include a test in which the fake MCP_Client lists the tools `create_design`, `get_design`, `list_designs`, `add_bed`, and `remove_item` and the default Tool_Allowlist is used, and the test SHALL assert all of the following: the tool definitions sent to the fake Claude_Client are exactly `get_design`, `add_bed`, and `remove_item`, and the tool definitions sent to the fake Claude_Client contain neither `create_design` nor `list_designs`.
8. THE Backend SHALL include a test in which the default Tool_Allowlist is used and the fake Claude_Client requests the tool `create_design`, and the test SHALL assert all of the following: the fake MCP_Client received no call, the next request to the fake Claude_Client contains a tool result for that call with its error flag set to true and the text "Tool create_design is not available", the corresponding Tool_Call_Record has status `error`, and the Agent_Loop does not terminate with an unhandled exception.

### Requirement 12: Documentation

**User Story:** As a developer, I want setup instructions, so that I can run the backend on a fresh checkout.

#### Acceptance Criteria

1. THE Backend SHALL include a README section that describes how to copy the Env_Example_File to the Env_File (`backend/.env.example` to `backend/.env`) and set `ANTHROPIC_API_KEY` in it, including the file names, their location relative to the Backend root, and the line format `ANTHROPIC_API_KEY=<value>`, and that states the Env_File is optional and that real environment variables can be used instead, as in a hosted deployment.
2. THE README section SHALL describe, as separate numbered steps in this order, how to install the Backend dependencies, how to build the MCP_Server (producing `dist/index.js` from the repository root), and how to start the Backend, with one copy-pasteable shell command for each step.
3. THE README section SHALL list the environment variables `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `MCP_SERVER_PATH`, `PORT`, `CLAUDE_TOOL_ALLOWLIST`, and `DATA_DIR` in a table with columns for name, purpose, required or optional, and default value, and SHALL state that `ANTHROPIC_API_KEY` has no default and is required, that `CLAUDE_MODEL` defaults to `claude-haiku-5-5`, that `MCP_SERVER_PATH` defaults to `../dist/index.js` relative to `backend/` and can be overridden for deployment, that `PORT` is optional and defaults to 3000, and that `CLAUDE_TOOL_ALLOWLIST` is optional, holds comma-separated MCP tool names offered to Claude, and defaults to `get_design,add_bed,remove_item`, and that `DATA_DIR` is optional, names the folder in which the MCP_Server stores Designs, is passed to the MCP_Server when set, and otherwise defaults to `data` under the Repository_Root (a relative value is resolved against the Repository_Root).
4. THE README section SHALL describe each of the four HTTP endpoints (`POST /api/chat`, `GET /api/designs`, `GET /api/designs/:id`, and `POST /api/designs`) with its HTTP method, path, and a one-sentence purpose.
5. THE README section SHALL include an example request for `POST /api/chat` and an example request for `POST /api/designs`, each showing the request body and the expected response body, and every endpoint example in the README SHALL use port 3000 (the default `PORT`) and be runnable as written against a Backend started by following the README steps.
6. THE README section SHALL list the prerequisite software and minimum versions needed to complete the steps in criterion 2, including Node.js 20 or later.
7. THE README section SHALL state that, when `NODE_ENV=production`, the Backend serves the Web_Build from `frontend/dist` under the Repository_Root and that the web app must be built first, and SHALL state that outside production the Backend serves only the API.

### Requirement 13: Production static serving

**User Story:** As an operator, I want the backend to serve the built web app in production, so that one process serves both the web app and the API.

#### Acceptance Criteria

1. WHILE the Backend is in Production_Mode, THE Backend SHALL serve the files of the Web_Build, located at `frontend/dist` under the Repository_Root and resolved from the Backend's own module location and not from the current working directory, for `GET` requests whose path does not start with `/api`.
2. WHILE the Backend is in Production_Mode, WHEN a `GET` request whose path does not start with `/api` names a file that does not exist in the Web_Build, THE Backend SHALL respond with HTTP status 200 and the content of `index.html` from the Web_Build.
3. WHILE the Backend is in Production_Mode, THE Backend SHALL respond to a request whose path is `/api` or starts with `/api/` and that matches no API route with HTTP status 404 and a JSON body containing an `error` field, and SHALL NOT respond with `index.html` or any file of the Web_Build.
4. THE Backend SHALL NOT serve any file outside the Web_Build, and SHALL respond to a request whose path would resolve outside `frontend/dist` (for example through `..` segments or encoded separators) without sending the content of any file outside the Web_Build.
5. IF the Backend is in Production_Mode and the Web_Build folder (or its `index.html`) does not exist at startup, THEN THE Backend SHALL write exactly one warning entry to the Log, continue startup, and continue to serve all API routes normally.
6. WHILE the Backend is not in Production_Mode, THE Backend SHALL behave exactly as it does without this requirement: it SHALL NOT serve any Web_Build file, and a request that matches no route SHALL receive the same response as before.
7. THE static serving in this requirement SHALL NOT read or write design files and SHALL NOT call the MCP_Server, so Requirement 9, criterion 5 and the statement that the Backend accesses no design files directly remain true.