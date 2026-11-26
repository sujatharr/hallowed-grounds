# Implementation Plan: Groundskeeper Backend

## Overview

Build the Hono/TypeScript backend in `backend/` bottom-up: project setup and shared types, then the pure units (config, tool conversion, validation, system prompt, agent loop), then the I/O adapters (MCP client, Claude client), then HTTP routes, app wiring, the entry point, and the README. Each property test is its own sub-task placed next to the code it checks. Tests live in `backend/test/`, one file per test task, and use vitest and fast-check. Implementation language is TypeScript (from the design).

## Tasks

- [x] 1. Set up the backend project
  - [x] 1.1 Scaffold `backend/` project files
    - Create `backend/package.json` (`"type": "module"`, `engines.node >=20`, scripts `build` = `tsc`, `start` = `node dist/index.js`, `test` = `vitest --run`; dependencies `hono`, `@hono/node-server`, `@modelcontextprotocol/sdk`, `@anthropic-ai/sdk`; devDependencies `typescript`, `vitest`, `fast-check`, `@types/node`)
    - Create `backend/tsconfig.json` (ES2022, NodeNext module and resolution, strict, esModuleInterop, skipLibCheck, `src` to `dist`)
    - Create `backend/.env.example` with `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `MCP_SERVER_PATH`, `PORT`, `CLAUDE_TOOL_ALLOWLIST` as `NAME=value` placeholders (no real key)
    - Add `backend/.env` to `.gitignore` without ignoring `.env.example`
    - Create `backend/src/log.ts` (stderr-only, swallows write errors) and `backend/src/server.ts` (error body helper that truncates to 500 chars)
    - Run `npm install` inside `backend/` to create its own lockfile
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.8, 1.9, 1.10, 1.11, 2.2, 2.6, 10.1, 10.5_

  - [x] 1.2 Define shared types
    - `backend/src/mcp/types.ts`: `McpToolDef`, `McpCallResult`, `McpClientPort`
    - `backend/src/claude/types.ts`: `ClaudeMessage`, `ClaudeContentBlock`, `ClaudeResponse`, `ClaudeToolDef`, `ClaudeClientPort`
    - `backend/src/agent/types.ts`: `ToolCallRecord`, `AgentLoopParams`, `AgentLoopResult`
    - _Requirements: 4.1, 5.1, 7.1_

- [x] 2. Implement configuration
  - [x] 2.1 Implement `backend/src/config.ts`
    - `parseToolAllowlist`, `loadEnvFile` (missing file is not an error), `loadConfig` (Env_File first, real environment overrides)
    - Validate `PORT` (1 to 65535, default 3000) and `ANTHROPIC_API_KEY` (non-blank), each failure naming the variable
    - Apply defaults: model `claude-haiku-5-5`, MCP path `../dist/index.js` resolved against `backend/`, allowlist `get_design,add_bed,remove_item`
    - _Requirements: 2.1, 2.3, 2.4, 2.5, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15, 2.16_

  - [x] 2.2 Write property test for config precedence
    - **Property 1: Config precedence — process environment wins over Env_File**
    - **Validates: Requirements 2.3, 2.4**

  - [x] 2.3 Write property test for valid PORT parsing
    - **Property 2: Valid PORT strings parse to the same integer**
    - **Validates: Requirements 2.7, 2.8**

  - [x] 2.4 Write property test for invalid PORT rejection
    - **Property 3: Invalid PORT values are rejected by name**
    - **Validates: Requirements 2.9**

  - [x] 2.5 Write property test for blank API key rejection
    - **Property 4: Blank ANTHROPIC_API_KEY is rejected by name**
    - **Validates: Requirements 2.14**

  - [x] 2.6 Write property test for MCP_SERVER_PATH resolution
    - **Property 5: MCP_SERVER_PATH resolution**
    - **Validates: Requirements 2.12, 2.13**

  - [x] 2.7 Write property test for allowlist parsing
    - **Property 21: Allowlist parsing**
    - **Validates: Requirements 2.15, 2.16**

  - [x] 2.8 Write unit tests for config
    - Defaults, `.env` present and absent, malformed lines ignored, `.env.example` lists all five variables, `.gitignore` ignores `backend/.env` but not `.env.example`
    - _Requirements: 2.2, 2.5, 2.6, 2.11, 2.13_

- [x] 3. Implement the MCP layer
  - [x] 3.1 Implement `backend/src/mcp/designNotFound.ts`
    - `NOT_FOUND_PREFIX = 'NOT_FOUND:'` with a comment pointing to `src/server.ts`, and `isDesignNotFound(result)`
    - _Requirements: 6.6, 6.7, 9.3, 9.4_

  - [x] 3.2 Implement `backend/src/mcp/toolConversion.ts`
    - Pure `mcpToolsToClaudeTools(mcpTools, allowlist)`: drop non-allowlisted tools silently, default missing description to `""`, exclude tools missing `name` or `inputSchema` and report an error naming each
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [x] 3.3 Implement `backend/src/mcp/client.ts`
    - `GroundskeeperMcpClient` using `StdioClientTransport` and the SDK `Client`: `connect` (10 s handshake and tool-list timeout, kill child on failure), `listTools`, `callTool`, `close` (5 s grace then force kill), `available` flag, `onExit` handler
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.7, 9.5_

  - [x] 3.4 Write property test for `isDesignNotFound`
    - **Property 17: `isDesignNotFound` matches exactly the `NOT_FOUND:`-prefixed error results**
    - **Validates: Requirements 6.6, 6.7, 9.3, 9.4**

  - [x] 3.5 Write property test for tool conversion
    - **Property 6: Tool conversion preserves valid tools and excludes invalid ones**
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**

  - [x] 3.6 Write unit tests for tool conversion and the MCP client
    - Default allowlist with the five server tools yields `get_design`, `add_bed`, `remove_item` only
    - Client with a fake transport: handshake timeout, tool-list failure, unexpected exit flips `available`, forced kill after 5 s (fake timers)
    - _Requirements: 3.1, 3.3, 3.5, 3.6, 4.6, 11.7_

- [x] 4. Implement chat request validation
  - [x] 4.1 Implement `backend/src/validation/chatRequest.ts`
    - `parseJsonBody` and `validateChatRequest`, checking in order: JSON, `designId`, `messages` length 1 to 100, first invalid Message index (role, content 1 to 20,000 chars), last Message role `user`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.8_

  - [x] 4.2 Write property test for `designId` validation
    - **Property 13: `designId` validation rejects every non-identifying value**
    - **Validates: Requirements 6.2**

  - [x] 4.3 Write property test for `messages` validation
    - **Property 14: `messages` length and type validation**
    - **Validates: Requirements 6.3**

  - [x] 4.4 Write property test for first invalid Message index
    - **Property 15: The first invalid Message is identified by index**
    - **Validates: Requirements 6.4**

  - [x] 4.5 Write property test for trailing assistant Message
    - **Property 16: A trailing assistant Message is rejected regardless of the rest of the conversation**
    - **Validates: Requirements 6.5**

- [x] 5. Implement the system prompt
  - [x] 5.1 Implement `backend/src/claude/systemPrompt.ts`
    - `buildSystemPrompt(design)` covering persona and tone, design `id`/`name`/`northAngle` and snapshot JSON, designId restriction, stating chosen sizes with units, confirmation before large or irreversible changes, success reporting rule, snapshot staleness note
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.9_

  - [x] 5.2 Write property test for system prompt content
    - **Property 12: The System_Prompt embeds the fetched Design's identifying values and snapshot verbatim**
    - **Validates: Requirements 8.2**

  - [x] 5.3 Write unit tests for system prompt instructions
    - Assert the fixed instruction text for each of criteria 8.1, 8.3, 8.4, 8.5, 8.6, 8.9
    - _Requirements: 8.1, 8.3, 8.4, 8.5, 8.6, 8.9_

  - [x] 5.4 Add a compass-to-page table to `buildSystemPrompt`
    - From design.northAngle (degrees clockwise from the top of the page to true north) compute a table of the page side for north, east, south and west (e.g. northAngle 90: north = right edge (x = max), east = bottom (y = 0), south = left (x = 0), west = top (y = max)), plus the page coordinates of the NE, NW, SE and SW corners of the lot's bounding box (from `lotBoundary`), and embed it in the prompt. Keep the function pure. Handle non-multiples of 90 by naming the nearest side or stating the angle, and handle a missing or empty `lotBoundary` without throwing
    - Instruct the groundskeeper to use this table instead of working out directions itself, and to say plainly when it corrects its own mistake
    - Follow the coordinate convention in `.kiro/steering/structure.md` (metres, origin bottom-left, x right, y up)
    - _Requirements: 8.2_

  - [x] 5.5 Write unit tests for the compass table
    - Cover northAngle 0, 90, 180, 270, a non-multiple of 90, corner coordinates for a non-square lot not at the origin, the instruction text, and that existing system prompt tests still pass
    - _Requirements: 8.2_
- [x] 6. Implement the Claude client
  - [x] 6.1 Implement `backend/src/claude/client.ts`
    - `AnthropicClaudeClient` wrapping `messages.create` with `max_tokens` 1024, 60 s timeout, mapping SDK content to port types, throwing `ClaudeClientError` with an API-key-free message
    - _Requirements: 5.8, 7.10, 7.13, 10.2_

  - [x] 6.2 Write unit tests for the Claude client
    - Fake SDK: content mapping, `max_tokens` 1024 on every request, safe error on SDK failure (key not in message), 60 s timeout (fake timers)
    - _Requirements: 5.8, 7.10, 7.13, 10.2_

- [x] 7. Implement the agent loop
  - [x] 7.1 Implement `backend/src/agent/loop.ts` and test fakes
    - `runAgentLoop` with Round_Limit 8, allowlist guard (`Tool <name> is not available`), `design_id` guard (`You can only change the design in this conversation (<id>).`), exception handling, one Tool_Call_Record per call in order, no SDK tool runner
    - Create `backend/test/helpers/fakes.ts` with scriptable fake `ClaudeClientPort` and `McpClientPort` that record their calls
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.12, 7.14_

  - [x] 7.2 Write property test for call order and arguments
    - **Property 7: Tool calls are executed once each, in request order, with unchanged arguments**
    - **Validates: Requirements 7.2**

  - [x] 7.3 Write property test for tool-result status
    - **Property 8: Tool-result status reflects outcome, including thrown exceptions**
    - **Validates: Requirements 7.4, 7.5, 7.7**

  - [x] 7.4 Write property test for text-only responses
    - **Property 9: A tool-call batch with no requests ends the loop with the concatenated text**
    - **Validates: Requirements 7.6**

  - [x] 7.5 Write property test for carried-forward tool results
    - **Property 10: Later Rounds carry forward every prior Round's tool results, matched by id**
    - **Validates: Requirements 7.1, 7.3**

  - [x] 7.6 Write property test for the Round_Limit
    - **Property 11: The Round_Limit stops the loop without a further Round**
    - **Validates: Requirements 7.8, 11.5**

  - [x] 7.7 Write property test for the design_id guard
    - **Property 20: Tool calls aimed at another design are never executed**
    - **Validates: Requirements 7.12, 11.6**

  - [x] 7.8 Write property test for the allowlist guard
    - **Property 22: Tools that were not offered are never executed**
    - **Validates: Requirements 7.14, 11.8**

  - [x] 7.9 Write the required agent loop unit tests
    - Single tool call then final text; two consecutive tool Rounds in order; `isError` result; Round_Limit of 8 reached; mismatched `design_id` plus matching `design_id` still called; default allowlist tools sent to Claude; `create_design` requested and rejected
    - No network and no spawned processes
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8_

- [x] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Implement HTTP routes and app wiring
  - [x] 9.1 Implement `backend/src/routes/designs.ts`
    - `handleListDesigns` (`list_designs`, empty list as `[]`) and `handleGetDesign` (`get_design`; 404 naming the id on Design_Not_Found; 502 on other failures or 5 s timeout; 503 when MCP unavailable)
    - _Requirements: 3.6, 3.7, 9.1, 9.2, 9.3, 9.4, 9.5_

  - [x] 9.2 Implement `backend/src/routes/chat.ts`
    - Parse and validate body (400), pre-loop `get_design` with 5 s timeout (404 Design_Not_Found, 502 otherwise), build system prompt, run loop, final `get_design` (`design: null` on failure), respond `{ reply, toolCalls, design }`; Claude failure to 502; 503 when MCP unavailable; no chat history kept
    - _Requirements: 3.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 6.1, 6.6, 6.7, 6.8, 7.10, 7.11, 8.7, 8.8_

  - [x] 9.3 Implement `backend/src/requestLog.ts`
    - Hono middleware writing exactly one stderr line per request (method, path without query, final status), including requests that end in an error response
    - _Requirements: 10.1, 10.3, 10.4, 10.5_

  - [x] 9.4 Implement `backend/src/app.ts`
    - `buildApp(deps)` registers `POST /api/chat`, `GET /api/designs`, `GET /api/designs/:id`, the logging middleware, and an `onError` hook returning a 502 JSON body without leaking secrets
    - _Requirements: 5.1, 9.1, 9.2, 10.2, 10.3, 10.4_

  - [x] 9.5 Write property test for request logging
    - **Property 18: Every completed request produces exactly one log line naming its method, path without query, and final status**
    - **Validates: Requirements 10.3, 10.4**

  - [x] 9.6 Write property test for API key secrecy
    - **Property 19: The Anthropic API key never appears in logs or responses**
    - **Validates: Requirements 10.2**

  - [x] 9.7 Write unit tests for the chat route
    - Fake ports via `buildApp`: exact `{ reply, toolCalls, design }` fields, 400/404/502/503 mappings, final `get_design` failure gives `design: null` with 200, `isError` tool result still gives 200, tools sent to Claude exclude `create_design` and `list_designs`, identical requests produce identical Claude input
    - _Requirements: 4.6, 5.1, 5.2, 5.3, 5.6, 5.7, 5.8, 5.9, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 7.11, 8.8_

  - [x] 9.8 Write unit tests for design routes and logging
    - `GET /api/designs` calls `list_designs` under the default allowlist, empty list, 404 and 502 mappings, 503 while MCP unavailable, logging writes nothing to stdout and survives a throwing stderr write
    - _Requirements: 3.7, 4.7, 9.1, 9.2, 9.3, 9.4, 10.1, 10.5_

- [x] 10. Wire the entry point
  - [x] 10.1 Implement `backend/src/index.ts`
    - Load config (log and exit 1 on failure before launching MCP or listening), connect MCP, log tool count and names, warn on allowlist names the server does not expose, convert tools once, build the app with `AnthropicClaudeClient` and `GroundskeeperMcpClient`, serve on the configured port
    - Handle MCP startup failure (exit 1), unexpected MCP exit (log, mark unavailable), and SIGINT/SIGTERM (stop accepting requests, close MCP, exit 0 within 5 s; forced kill logged with non-zero exit)
    - _Requirements: 2.1, 2.9, 2.14, 2.17, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.5_

- [x] 11. Write documentation
  - [x] 11.1 Add a Groundskeeper Backend section to the repository `README.md`
    - Prerequisites (Node.js 20 or later), `.env.example` to `.env` setup with `ANTHROPIC_API_KEY=<value>` and the note that the file is optional, numbered steps for install, MCP server build (`dist/index.js`), and start, environment variable table with defaults, the three endpoints, and a `POST /api/chat` example on port 3000
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_

- [x] 12. Update requirements and design for the new additions
  - [x] 12.1 Update `requirements.md` and `design.md`
    - Add requirements and design for: (a) MCP server `DATA_DIR` env var (default `data` under the repository root resolved from the module location, not the current directory) and the Backend passing `DATA_DIR` through to the MCP_Server child process; (b) `POST /api/designs` with `{ name, postcode, lotWidth, lotDepth, northAngle }` (metres, degrees), building lot boundary `[[0,0],[w,0],[w,d],[0,d]]`, calling `create_design` directly through the MCP_Client (not through Claude), validating inputs (400 with `error`), returning 201 with the new design, 502/503 mappings as for the other design routes; (c) production static serving of `frontend/dist` with `index.html` fallback for unknown non-`/api` paths (unknown `/api` paths keep returning JSON 404)
    - Update the glossary, endpoint list, the configuration table and the README requirement as needed; keep existing numbering and the correctness-property list consistent
    - _Requirements: 2, 3, 9, 12_

- [x] 13. Share the data folder through `DATA_DIR`
  - [x] 13.1 Implement `DATA_DIR` in the MCP server (`src/index.ts`, `src/store.ts` as needed)
    - Read `DATA_DIR`; when unset or blank default to `data` under the repository root, resolved from the module's own location (so `dist/index.js` resolves the parent of `dist`), not `process.cwd()`; relative values in `DATA_DIR` resolve against the repository root; keep the store's constructor behaviour for tests
    - Update the root `README.md` data folder sentence
    - _Requirements: 3_

  - [x] 13.2 Pass `DATA_DIR` through from the backend
    - Add optional `DATA_DIR` to backend config (documented in `backend/.env.example` and the README table); when set, include it in the environment of the launched MCP_Server child; when unset, do not set it so the MCP server default applies
    - _Requirements: 2, 3_

  - [x] 13.3 Write tests for `DATA_DIR`
    - MCP server: default resolves to repository root `data` regardless of cwd, env var override, blank treated as unset; backend: child env contains `DATA_DIR` only when configured
    - _Requirements: 2, 3_

- [x] 14. Add `POST /api/designs`
  - [x] 14.1 Implement the route in `backend/src/routes/designs.ts` and register it in `backend/src/app.ts`
    - Validate `name` (non-blank string), `postcode` (4 digits, as the MCP server requires), `lotWidth` and `lotDepth` (finite numbers > 0), `northAngle` (finite number 0 to 359, optional default 0); 400 with `error` naming the field otherwise, also for non-JSON bodies; build `[[0,0],[w,0],[w,d],[0,d]]` and call `create_design` directly through the MCP_Client; 201 with the new design; 502 on tool failure or `isError`, 503 when MCP unavailable; never involve Claude
    - _Requirements: 9_

  - [x] 14.2 Write unit tests and a property test for `POST /api/designs`
    - Fake MCP port: exact `create_design` arguments (boundary order), 201 body, each validation failure, 502/503, Claude port never called; property: valid inputs always produce the rectangular boundary with the given width and depth
    - _Requirements: 9_

- [x] 15. Serve the built web app in production
  - [x] 15.1 Implement static serving in `backend/src/app.ts` (or a small `backend/src/static.ts`)
    - When `NODE_ENV` is `production`, serve files from `frontend/dist` (resolved from the repository root, not cwd) and send `index.html` for unknown non-`/api` GET paths; `/api` paths never fall back to HTML; no behaviour change outside production; missing `frontend/dist` logs one warning and the API still works; prevent path traversal
    - _Requirements: 13_

  - [x] 15.2 Write tests for static serving
    - Temp `dist` folder: existing asset served, unknown path returns `index.html`, unknown `/api/...` returns JSON 404, traversal attempt rejected, nothing served when not production
    - _Requirements: 13_
- [x] 16. Update the README for the additions
  - [x] 16.1 Update the Groundskeeper Backend section of `README.md`
    - Document `DATA_DIR` (default, passthrough), the `POST /api/designs` endpoint with a curl example, and production serving of `frontend/dist` with `NODE_ENV=production`, per Requirement 12 criteria; keep `src/readme.test.ts` and any backend README test passing
    - _Requirements: 12_
- [ ] 17. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each property test is a separate sub-task, tagged `Feature: groundskeeper-backend, Property N: ...`, and runs at least 100 iterations.
- Each test task writes to its own file under `backend/test/`.
- The backend consumes the MCP server only as the compiled `dist/index.js` and never imports from the repository-root `src/`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1", "3.1", "3.2", "3.3", "4.1", "5.1", "6.1", "7.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4", "2.5", "2.6", "2.7", "2.8", "3.4", "3.5", "3.6", "4.2", "4.3", "4.4", "4.5", "5.2", "5.3", "5.4", "6.2", "7.2", "7.3", "7.4", "7.5", "7.6", "7.7", "7.8", "7.9"] },
    { "id": 4, "tasks": ["5.5", "8"] },
    { "id": 5, "tasks": ["9.1", "9.2", "9.3"] },
    { "id": 6, "tasks": ["9.4"] },
    { "id": 7, "tasks": ["9.5", "9.6", "9.7", "9.8", "10.1", "11.1"] },
    { "id": 8, "tasks": ["12.1"] },
    { "id": 9, "tasks": ["13.1", "13.2", "14.1", "15.1"] },
    { "id": 10, "tasks": ["13.3", "14.2", "15.2"] },
    { "id": 11, "tasks": ["16.1"] },
    { "id": 12, "tasks": ["17"] }
  ]
}
```
