# Design Document

## Overview

The Groundskeeper Backend is a Node.js/TypeScript HTTP service in a new `backend/` folder at the repository root, next to `src/` and the repository-root `package.json`. It exposes four HTTP endpoints (`POST /api/chat`, `GET /api/designs`, `GET /api/designs/:id`, `POST /api/designs`) built on Hono, and in production (`NODE_ENV=production`) it also serves the built web app from `frontend/dist`. It launches the existing Hallowed Grounds MCP server (`dist/index.js`, built from the repository-root `src/`) as a stdio child process, using the MCP TypeScript SDK's `Client` and `StdioClientTransport`. It calls Claude through `@anthropic-ai/sdk`, driving a hand-written agent loop (no SDK tool runner) that exchanges tool calls and tool results between Claude and the MCP server. The Backend keeps no chat history and reads or writes no design files directly (all design access, including creation, goes through MCP tools; static serving touches only `frontend/dist`, never the data folder); `backend/` has its own `package.json`, lockfile, and `tsconfig.json`, independent of the MCP server's build.

Key design decisions:

- **Separate project, same conventions.** `backend/package.json` mirrors the repository root's conventions (ESM, `"node": ">=20"`, `tsc` build, `vitest --run` test) but is fully independent: its own dependencies, its own lockfile, no dependency on the MCP server's `package.json`. The MCP server is consumed only as a compiled artifact (`dist/index.js`), launched as a subprocess — never imported as a library. This satisfies Requirement 1 and keeps `npm install && npm run build` inside `backend/` working with zero MCP server dependencies installed.
- **MCP client over stdio, one persistent connection.** On startup the Backend spawns the MCP server with `StdioClientTransport({ command: 'node', args: [mcpServerPath] })` and connects an `@modelcontextprotocol/sdk/client` `Client`. The connection is held for the Backend's lifetime; a `GroundskeeperMcpClient` wrapper exposes `listTools()`, `callTool(name, args)`, and tracks an `available` flag that flips to `false` when the child process exits unexpectedly (Requirement 3.6) so read/chat routes can return 503 without trying a dead connection.
- **Hand-rolled agent loop, no automatic tool runner.** `runAgentLoop` is a single pure-ish async function parameterized over a `ClaudeClient` port and an `McpClient` port (both narrow interfaces, easy to fake in tests — Requirement 11). It owns the Round counter, the Round_Limit of 8, the message array, and Tool_Call_Record collection. This satisfies Requirement 7.9 and makes the loop testable with fakes and zero network/process I/O.
- **Tool conversion is a pure function.** `mcpToolsToClaudeTools(mcpTools, allowlist)` keeps only tools whose `name` is on the allowlist, then maps `{ name, description, inputSchema }` → Claude's `{ name, description, input_schema }`, defaulting a missing `description` to `""` and dropping (with a collected error) any tool missing `name` or `inputSchema`. This isolates Requirement 4 behind a pure, directly property-testable function.
- **Tool allowlist for Claude only.** Config holds a `toolAllowlist` (env `CLAUDE_TOOL_ALLOWLIST`, comma-separated, default `get_design,add_bed,remove_item`). `mcpToolsToClaudeTools` keeps only allowlisted tools, so a tool not on the list is never converted and never reaches Claude. This keeps `create_design` and `list_designs` away from the model (plant tools will be added to the list later). The allowlist is not applied to `McpClientPort.callTool`: the read endpoints and the chat route's own `get_design` calls still call `list_designs` and `get_design` directly, and `POST /api/designs` calls `create_design` directly.
- **Stateless chat, snapshot-based system prompt.** `POST /api/chat` never persists messages. Each request: validate body → `get_design(designId)` (pre-loop fetch, Requirement 8.7/8.8) → build System_Prompt from the fetched Design (Design_Snapshot) → run the Agent_Loop with the client-supplied `messages` → a final `get_design` call to return fresh `design` state (Requirement 5.6/5.7). The Design_Snapshot embedded in the prompt is explicitly described to Claude as a start-of-request snapshot that tool results supersede (Requirement 8.9).
- **NOT_FOUND detection by prefix, shared constant.** The MCP server already exports `NOT_FOUND_PREFIX = 'NOT_FOUND:'` from `src/server.ts`. The Backend does not import across the package boundary (it's a different npm project); instead `backend/src/mcp/designNotFound.ts` defines the identical literal `'NOT_FOUND:'` with a comment pointing at the source of truth, and a helper `isDesignNotFound(result)` that checks `result.isError && typeof text === 'string' && text.startsWith(NOT_FOUND_PREFIX)`. Argument names sent to tools remain the MCP server's snake_case (`design_id`, `item_id`, `name`, `polygon`, `surface`), matching `src/validator.ts`.
- **One shared data folder via `DATA_DIR`.** The MCP server reads `DATA_DIR` (blank means unset). Its default is `data` under the repository root, computed from the server module's own location (`dist/index.js` resolves the parent of `dist`), not from `process.cwd()`, so every client that launches the server sees the same designs. A relative `DATA_DIR` resolves against the repository root. The Backend config has an optional `dataDir`; when set, `GroundskeeperMcpClient.connect` passes `DATA_DIR` in the child's environment, and when unset it passes nothing so the server default applies. The Backend never opens the folder itself (Requirements 3.8 to 3.12).
- **Design creation is a direct MCP call.** `POST /api/designs` validates `{ name, postcode, lotWidth, lotDepth, northAngle? }` in a pure function, builds the rectangular lot boundary `[[0,0],[w,0],[w,d],[0,d]]`, and calls `create_design` through `McpClientPort`. Like the read routes and the chat route's `get_design` calls, it is not subject to the Tool_Allowlist, and Claude is never involved. The Backend still accesses design files only through MCP tools (Requirement 9.5, 9.6 to 9.10).
- **Production static serving is separate from the API.** A small `static.ts` module is installed by `buildApp` only when `NODE_ENV=production`. It serves files from `frontend/dist` (resolved from the repository root via the module location), falls back to `index.html` for unknown non-`/api` GET paths, never falls back for `/api` paths (those keep a JSON 404), refuses paths that resolve outside `frontend/dist`, and logs one warning at startup if the folder is missing. It does not touch MCP or the data folder (Requirement 13).
- **Errors never leak the API key.** `ANTHROPIC_API_KEY` is read once into a module-local variable inside the Anthropic client wrapper and never interpolated into a Log line or HTTP response; a dedicated unit test asserts this for the main error paths (Requirement 10.2).
- **Logging is structured but minimal.** `backend/src/log.ts` mirrors `src/log.ts` (stderr-only, one line per call) plus a tiny Hono middleware that writes exactly one line per request with method, path (no query string), and status code (Requirement 10.3/10.4).

Research notes (sources paraphrased, ≤30 words quoted per source):

- The MCP TypeScript SDK client connects over `StdioClientTransport`, which spawns a child process and talks newline-delimited JSON-RPC over its stdio; the client exposes `listTools()` and `callTool({ name, arguments })` ([MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)).
- The Anthropic TypeScript SDK's `messages.create` accepts a `tools` array of `{ name, description, input_schema }` and returns `content` blocks that may include `tool_use` blocks with `id`, `name`, `input`; a follow-up request includes a `tool_result` content block referencing that `id` ([Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript), [Claude tool use docs](https://docs.claude.com/en/docs/agents-and-tools/tool-use/overview)).
- Hono supports Node via `@hono/node-server`'s `serve()`, and defines routes with `app.get`/`app.post`, reading JSON bodies with `c.req.json()` and setting status with `c.json(body, status)` ([Hono docs](https://hono.dev/docs/getting-started/nodejs)).

## Architecture

```mermaid
flowchart TD
    Web[Web app] -- HTTP --> Hono[Hono app]
    Hono --> ChatRoute["POST /api/chat"]
    Hono --> ListRoute["GET /api/designs"]
    Hono --> GetRoute["GET /api/designs/:id"]
    Hono --> CreateRoute["POST /api/designs"]
    Hono -. "production only" .-> Static["static.ts: frontend/dist + index.html fallback"]

    CreateRoute --> ValidateCreate[validateCreateDesignRequest]
    CreateRoute --> McpClient
    ChatRoute --> Validate[validateChatRequest]
    ChatRoute --> AgentLoop[runAgentLoop]
    AgentLoop --> ClaudeClient[ClaudeClient - Anthropic SDK]
    AgentLoop --> ToolConv[mcpToolsToClaudeTools]
    AgentLoop --> McpClient[GroundskeeperMcpClient]
    ChatRoute --> SysPrompt[buildSystemPrompt]

    ListRoute --> McpClient
    GetRoute --> McpClient

    McpClient -- stdio JSON-RPC --> MCP[MCP Server child process - dist/index.js]

    Hono --> LogMw[request logging middleware]
    LogMw --> Stderr[(stderr)]

    Config[config.ts: env + .env loader] --> Hono
    Config --> McpClient
    Config --> ClaudeClient
```

Startup sequence:

```mermaid
sequenceDiagram
    participant M as main()
    participant Cfg as config.ts
    participant Mcp as GroundskeeperMcpClient
    participant Proc as MCP server child process
    participant H as Hono app

    M->>Cfg: loadConfig() (reads .env, then process.env)
    Cfg-->>M: Config or fatal error
    M->>Mcp: connect(mcpServerPath)
    Mcp->>Proc: spawn via StdioClientTransport
    Proc-->>Mcp: initialize handshake
    Mcp->>Proc: tools/list
    Proc-->>Mcp: tool definitions
    M->>M: log tool count and names
    M->>H: serve(app, { port })
    H-->>M: listening
```

`POST /api/chat` sequence:

```mermaid
sequenceDiagram
    participant C as Client (web app)
    participant R as chat route handler
    participant Mcp as GroundskeeperMcpClient
    participant L as runAgentLoop
    participant A as ClaudeClient

    C->>R: POST /api/chat {designId, messages}
    R->>R: validateChatRequest(body)
    alt invalid
        R-->>C: 400 {error}
    end
    R->>Mcp: callTool('get_design', {design_id})
    alt Design_Not_Found
        R-->>C: 404 {error}
    else other failure
        R-->>C: 502 {error}
    end
    Mcp-->>R: Design_Snapshot
    R->>R: buildSystemPrompt(design)
    R->>L: runAgentLoop({systemPrompt, messages, claude, mcp})
    loop until no tool_use or Round_Limit
        L->>A: messages.create(system, messages, tools)
        A-->>L: response (text and/or tool_use blocks)
        opt tool_use blocks present
            L->>Mcp: callTool(name, args) for each, in order
            Mcp-->>L: result or thrown error
            L->>L: append Tool_Call_Record; build tool_result messages
        end
    end
    L-->>R: {finalText, toolCalls}
    alt Claude_Client failed
        R-->>C: 502 {error}
    end
    R->>Mcp: callTool('get_design', {design_id})
    Mcp-->>R: design or failure (-> null)
    R-->>C: 200 {reply, toolCalls, design}
```

Proposed layout:

```
backend/
  package.json
  tsconfig.json
  .env.example
  src/
    index.ts               # entry: loadConfig, connect MCP, build app, serve, signal handling
    config.ts              # env + .env loading, validation, defaults
    log.ts                 # stderr logger (mirrors src/log.ts)
    app.ts                 # buildApp(deps): Hono instance, routes, logging middleware
    routes/
      chat.ts              # POST /api/chat handler
      designs.ts           # GET /api/designs, GET /api/designs/:id, POST /api/designs handlers
    static.ts              # production-only static serving of frontend/dist + index.html fallback
    mcp/
      client.ts            # GroundskeeperMcpClient: connect/listTools/callTool/close/available
      designNotFound.ts    # NOT_FOUND_PREFIX literal + isDesignNotFound()
      toolConversion.ts    # mcpToolsToClaudeTools (pure)
    claude/
      client.ts            # ClaudeClient wrapping Anthropic SDK (thin, mockable)
      systemPrompt.ts       # buildSystemPrompt(design) (pure)
    agent/
      loop.ts              # runAgentLoop (pure given ClaudeClient/McpClient ports)
      types.ts             # Message, ToolCallRecord, Round types, port interfaces
    validation/
      chatRequest.ts       # validateChatRequest (pure)
      createDesign.ts      # validateCreateDesignRequest + buildLotBoundary (pure)
    server.ts              # HTTP status/body constants, JSON error helper
  test/
    *.test.ts              # vitest unit tests
    *.property.test.ts     # vitest + fast-check property tests
README.md section (appended to repository README.md, see Requirement 12)
```

Runtime: Node 20+, ESM (`"type": "module"`), Hono, `@modelcontextprotocol/sdk` (client side), `@anthropic-ai/sdk`, `vitest` + `fast-check` for tests, matching the root project's stack.

## Components and Interfaces

### Configuration (`config.ts`)

```ts
interface Config {
  anthropicApiKey: string;
  claudeModel: string;       // default 'claude-haiku-5-5'
  mcpServerPath: string;     // absolute, resolved against backend/
  port: number;               // default 3000
  toolAllowlist: string[];    // tools offered to Claude; default ['get_design', 'add_bed', 'remove_item']
  dataDir?: string;           // optional DATA_DIR; undefined when unset or blank, passed to the MCP child only when defined
  production: boolean;        // NODE_ENV === 'production'
}

type ConfigResult =
  | { ok: true; config: Config }
  | { ok: false; error: string };  // names the offending variable

function loadEnvFile(path: string): Record<string, string>;   // best-effort, missing file is not an error
function loadConfig(env: NodeJS.ProcessEnv, envFilePath: string): ConfigResult;
```

`loadConfig` loads the Env_File first (if present) into a local copy, then overlays real `process.env` values on top (Requirement 2.4), then validates `PORT` (1–65535 integer or empty → 3000) and `ANTHROPIC_API_KEY` (non-blank). `CLAUDE_MODEL` and `MCP_SERVER_PATH` fall back to their defaults when unset or empty. `CLAUDE_TOOL_ALLOWLIST` is split on commas, each name is trimmed, empty entries are dropped, and the default list is used when nothing remains (Requirement 2, criteria 15 and 16). A pure helper `parseToolAllowlist(raw: string | undefined): string[]` implements this. `DATA_DIR` is trimmed and becomes `dataDir` only when non-blank; `production` is `NODE_ENV === 'production'` (Requirement 2, criteria 18 to 20). `backend/.env.example` lists `DATA_DIR` as a commented line (`# DATA_DIR=<value>`) so copying it does not set the variable.

| Variable | Purpose | Required | Default |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | Anthropic API credential | yes | none |
| `CLAUDE_MODEL` | Claude model name | no | `claude-haiku-5-5` |
| `MCP_SERVER_PATH` | MCP server entry point (relative to `backend/`) | no | `../dist/index.js` |
| `PORT` | HTTP listen port | no | `3000` |
| `CLAUDE_TOOL_ALLOWLIST` | Tool names offered to Claude | no | `get_design,add_bed,remove_item` |
| `DATA_DIR` | Folder where the MCP server stores designs; passed to the child only when set. Server default is `data` under the repository root, relative values resolve against the repository root | no | unset |
| `NODE_ENV` | `production` turns on static serving of `frontend/dist` | no | unset (not production) |

The MCP server side (repository-root `src/`) resolves its data folder with a small helper, for example `resolveDataDir(env, moduleUrl)`: blank or unset `DATA_DIR` gives `<repositoryRoot>/data`, a relative value resolves against `<repositoryRoot>`, an absolute value is used unchanged, where `<repositoryRoot>` is the parent of the folder holding the compiled `dist/index.js` (derived from `import.meta.url`, never `process.cwd()`). The store constructor keeps accepting an explicit directory so existing tests are unaffected (Requirement 3, criteria 8 to 10). `index.ts` calls `loadConfig`; on `{ ok: false }` it logs one error line naming the variable and calls `process.exit(1)`.

### MCP client (`mcp/client.ts`)

```ts
interface McpToolDef { name: string; description?: string; inputSchema: unknown }
interface McpCallResult { isError?: boolean; content: Array<{ type: string; text?: string }>; structuredContent?: unknown }

interface McpClientPort {
  listTools(): Promise<McpToolDef[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<McpCallResult>;
}

class GroundskeeperMcpClient implements McpClientPort {
  available: boolean;
  async connect(serverPath: string, timeoutMs = 10_000, options?: { dataDir?: string }): Promise<void>;
  async listTools(): Promise<McpToolDef[]>;
  async callTool(name: string, args: Record<string, unknown>): Promise<McpCallResult>;
  async close(graceMs = 5_000): Promise<void>;
  onExit(handler: (info: { code: number | null; signal: string | null }) => void): void;
}
```

`connect` builds a `StdioClientTransport` (command `node`, args `[serverPath]`; when `options.dataDir` is defined, an `env` that adds `DATA_DIR` to the SDK's default safe environment, and no `DATA_DIR` otherwise; Requirement 3, criteria 11 and 12), creates an SDK `Client`, calls `client.connect(transport)`, then `client.listTools()`, racing a 10 s timeout; on failure it logs the reason, kills the child, and rejects so `index.ts` can exit 1 (Requirement 3.1–3.3). The transport's underlying child process `exit`/`close` event flips `available = false` and invokes the registered `onExit` handler when no shutdown was requested (Requirement 3.6); route handlers check `available` before calling `callTool` for MCP-dependent routes and short-circuit with 503.

### Tool conversion (`mcp/toolConversion.ts`)

```ts
interface ClaudeToolDef { name: string; description: string; input_schema: unknown }
interface ToolConversionResult { tools: ClaudeToolDef[]; errors: string[] }

function mcpToolsToClaudeTools(mcpTools: McpToolDef[], allowlist: readonly string[]): ToolConversionResult;
```

Pure function: drops every tool whose `name` is not in `allowlist` (no error is reported for these), then maps each remaining tool with `description ?? ''`; a tool missing `name` or `inputSchema` is omitted and produces one entry in `errors` naming the tool (by name if present, otherwise its index). `errors` is logged by the caller but never blocks startup. At startup `index.ts` also logs one warning for each allowlist name that the MCP server does not expose (Requirement 2, criterion 17), then converts once and passes the result as `tools` to the chat route.

### `NOT_FOUND` detection (`mcp/designNotFound.ts`)

```ts
const NOT_FOUND_PREFIX = 'NOT_FOUND:'; // must match src/server.ts NOT_FOUND_PREFIX
function isDesignNotFound(result: McpCallResult): boolean;
```

### Claude client (`claude/client.ts`)

```ts
interface ClaudeMessage { role: 'user' | 'assistant'; content: ClaudeContentBlock[] }
type ClaudeContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };

interface ClaudeResponse { content: ClaudeContentBlock[] }

interface ClaudeClientPort {
  send(params: { system: string; messages: ClaudeMessage[]; tools: ClaudeToolDef[] }): Promise<ClaudeResponse>;
}

class AnthropicClaudeClient implements ClaudeClientPort {
  constructor(apiKey: string, model: string);
  async send(params): Promise<ClaudeResponse>;
}
```

`send` wraps `anthropic.messages.create({ model, system, messages, tools, max_tokens: 1024 })` (a module constant `MAX_TOKENS = 1024`, applied to every Claude request, one per Round), maps the SDK's response `content` into the port's plain `ClaudeContentBlock[]`, and applies a 60 s timeout (Requirement 5.8). On any SDK error it throws a `ClaudeClientError` carrying a safe (API-key-free) message; the chat route catches this, logs it, and returns 502.

### System prompt (`claude/systemPrompt.ts`)

```ts
function buildSystemPrompt(design: Design): string;
```

Pure function producing the System_Prompt text: persona and tone instructions (Requirement 8.1), the `id`/`name`/`northAngle` and full Design_Snapshot JSON (8.2), the designId restriction (8.3), the "state chosen sizes/positions" instruction (8.4), the confirm-before-large-or-irreversible-change instruction (8.5), the "only report success when the tool result says so" instruction (8.6), and the snapshot-staleness note (8.9).

### Agent loop (`agent/loop.ts`, `agent/types.ts`)

```ts
interface ToolCallRecord { name: string; arguments: Record<string, unknown>; status: 'ok' | 'error' }

interface AgentLoopParams {
  designId: string;                // the Chat_Request designId; used by the design_id guard
  systemPrompt: string;
  messages: ClaudeMessage[];       // initial user/assistant history from the Chat_Request
  claude: ClaudeClientPort;
  mcp: McpClientPort;
  tools: ClaudeToolDef[];          // already filtered to the Tool_Allowlist
  roundLimit?: number;             // default 8
}

interface AgentLoopResult { finalText: string; toolCalls: ToolCallRecord[] }

async function runAgentLoop(params: AgentLoopParams): Promise<AgentLoopResult>;
```

Loop body, once per Round (1..roundLimit):
1. Call `claude.send({ system, messages, tools })`.
2. Partition the response's content blocks into text blocks and `tool_use` blocks.
3. If there are no `tool_use` blocks, concatenate text blocks and return `{ finalText, toolCalls }` — loop ends (Requirement 7.6).
4. If this is Round `roundLimit` and there are `tool_use` blocks, stop without calling tools and return a fixed Round_Limit message plus `toolCalls` collected so far (Requirement 7.8).
5. Otherwise, append the assistant message (the raw response content) to `messages`. For each `tool_use` block in order, first apply the two guards below, allowlist guard then design_id guard; if neither blocks the call, call `mcp.callTool(name, input)`; on a resolved result, append a `ToolCallRecord` with `status: result.isError ? 'error' : 'ok'`; on a thrown exception, append a `ToolCallRecord` with `status: 'error'` using the exception message as content. Build one `tool_result` content block per call (`tool_use_id`, `content` = stringified result/message, `is_error` set when status is `error`), append a single `user` message containing all of them, and continue to the next Round.

**Allowlist guard (Requirement 7.14).** Before anything else for a tool request, `runAgentLoop` checks that `name` is one of the tools it was given in `params.tools`. Those are the allowlisted tools that the MCP server exposes validly, so a tool that is on the allowlist but was dropped as invalid or missing from the server is also rejected. If the name is not offered, the loop does not call `mcp.callTool`. It produces a `tool_result` block with `is_error: true` and the content `Tool <name> is not available`, appends a `ToolCallRecord` with the requested `name`, the `arguments` as requested, and `status: 'error'`, and continues with the remaining tool requests of the Round. The design_id guard is not evaluated for such a request. This covers a model that requests a tool it was never offered (for example `create_design`), which the allowlist alone would not stop because the loop passes any requested name to the MCP client.

**design_id guard (Requirement 7.12).** Before calling any tool, `runAgentLoop` checks whether the tool request's `input` has an own property `design_id`. If it does and `input.design_id !== designId` (strict equality, so a non-string value also fails), the loop does not call `mcp.callTool`. It instead produces a `tool_result` block with `is_error: true` and the content `You can only change the design in this conversation (<designId>).`, where `<designId>` is the Chat_Request `designId`. It appends a `ToolCallRecord` with the requested `name`, the `arguments` as requested, and `status: 'error'`. The loop then continues with the remaining tool requests of the Round and counts the Round as usual. Tools whose input has no `design_id` (`create_design`, `list_designs`) are not affected. The check lives in the loop, not only in the System_Prompt, so a model that ignores the prompt still cannot touch another Design.

`runAgentLoop` never calls `JSON.parse`/network/process APIs directly — all I/O goes through the two injected ports, which is what makes Requirement 11's fakes-only tests possible.

### Chat request validation (`validation/chatRequest.ts`)

```ts
type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

function parseJsonBody(raw: string): ValidationResult<unknown>;
function validateChatRequest(body: unknown): ValidationResult<{ designId: string; messages: ClaudeMessage[] }>;
```

Checks, in order (short-circuiting, matching Requirement 6): JSON parse; `designId` present/string/non-empty; `messages` present/array/length 1–100; each message is an object with `role` in `{user, assistant}` and `content` a string of length 1–20000 (reporting the first bad index); last message's `role` is `user`.

### Routes

```ts
// routes/chat.ts
async function handleChat(c: HonoContext, deps: { mcp: McpClientPort; claude: ClaudeClientPort; tools: ClaudeToolDef[] }): Promise<Response>;

// routes/designs.ts
async function handleListDesigns(c: HonoContext, deps: { mcp: McpClientPort }): Promise<Response>;
async function handleGetDesign(c: HonoContext, deps: { mcp: McpClientPort }): Promise<Response>;
async function handleCreateDesign(c: HonoContext, deps: { mcp: McpClientPort }): Promise<Response>;

// validation/createDesign.ts (pure)
interface CreateDesignRequest { name: string; postcode: string; lotWidth: number; lotDepth: number; northAngle: number }
function validateCreateDesignRequest(body: unknown): ValidationResult<CreateDesignRequest>;  // northAngle defaults to 0
function buildLotBoundary(w: number, d: number): [number, number][];                         // [[0,0],[w,0],[w,d],[0,d]]

// static.ts
function installStaticServing(app: Hono, opts: { distDir: string }): void;  // called by buildApp only when production
```

`handleCreateDesign` parses the body (400 for non-JSON or a non-object), validates (400 with `error` naming the field: `name` non-blank string, `postcode` exactly 4 digits, `lotWidth`/`lotDepth` finite numbers > 0, `northAngle` finite 0 to 359 when present), then checks `mcp.available` (503), then calls `mcp.callTool('create_design', { name, postcode, lot_boundary, northAngle })` with a 5 s timeout. A result without `isError` gives 201 with the Design; `isError`, a thrown error, or a timeout gives 502. Validation runs before the availability check, so bad input is always 400. Claude_Client is not a dependency of this handler. The handler converts the tool result with the same helper the read routes use.

`installStaticServing` registers, after all API routes, a `GET *` handler: paths equal to `/api` or starting with `/api/` get the JSON 404 `{ error }`; for other paths it decodes and normalises the path, resolves it against `distDir`, and refuses (falls through to the `index.html` response, never reading the target) any path whose resolved location is not inside `distDir`; an existing regular file inside `distDir` is served, anything else gets `index.html`. If `distDir` or its `index.html` is missing, `buildApp` logs one warning and installs nothing static (the `/api` JSON 404 still applies). `distDir` is `<repositoryRoot>/frontend/dist`, resolved from the module location, and `buildApp` receives it (and the `production` flag) through its deps so tests can point at a temp folder. Outside production, no static handler is registered and unmatched requests behave as before.

`app.ts`'s `buildApp(deps)` wires these into a Hono instance plus the logging middleware, so the same app can be built in tests with fake `mcp`/`claude` ports and in `index.ts` with the real ones.

### Logging middleware

A Hono middleware wraps `next()`, measures nothing timing-related (not required), and after the handler resolves (or throws, producing the error response) writes one `log()` line: `METHOD path status`. Errors thrown inside a handler are caught by a Hono `onError` hook that converts them to a JSON 502/500 response *before* the logging middleware records the final status, so exactly one line is written per request (Requirement 10.3/10.4).

## Data Models

The Backend introduces no persisted data model of its own — it is stateless (Requirement 5.3) — but defines these wire/in-memory shapes:

```ts
// Chat_Request body
interface ChatRequestBody {
  designId: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}

// Chat_Request response body (200)
interface ChatResponseBody {
  reply: string;
  toolCalls: ToolCallRecord[];
  design: Design | null;   // Design shape from src/types.ts, as returned by get_design
}

// Error response body (400 / 404 / 502)
interface ErrorResponseBody {
  error: string; // 1..500 characters
}
```

`Design` itself is not redefined in the Backend; it is treated as the opaque JSON object returned by the MCP server's `get_design`/`create_design`/`add_bed`/`remove_item` tools (see `src/types.ts` in the MCP server for the authoritative shape: `id`, `name`, `postcode`, `northAngle`, `lotBoundary`, `structures`, `beds`, `plantPlacements`). The Backend never validates or reshapes this object beyond passing it through as `design` or embedding it as JSON text in the System_Prompt.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below were derived from the acceptance-criteria prework analysis. Several related criteria are covered by a single, more general property after a redundancy pass (for example, Requirement 7.7's "one record per call, in order" is subsumed into Property 7's ordering guarantee together with Properties 8 and 9's status rules; Requirement 7.1's "full accumulated history" is subsumed into Property 10's round-to-round correspondence; Requirement 10.4 is folded into Property 16 alongside 10.3).

### Property 1: Config precedence — process environment wins over Env_File

For all sets of configuration keys with arbitrary string values present in an Env_File, a process environment that defines a (possibly overlapping, possibly disjoint) set of the same keys, loading configuration SHALL use, for each key present in both, the process-environment value, and for each key present only in one, that source's value.

**Validates: Requirements 2.3, 2.4**

### Property 2: Valid PORT strings parse to the same integer

For all strings that represent an integer from 1 to 65535 with no extra characters, loading configuration with `PORT` set to that string SHALL succeed and SHALL set the listening port to that integer; for all strings that are unset or empty, the listening port SHALL be 3000.

**Validates: Requirements 2.7, 2.8**

### Property 3: Invalid PORT values are rejected by name

For all non-empty strings that are not integers from 1 to 65535 (non-numeric, out of range, fractional, or negative), loading configuration with `PORT` set to that string SHALL return a failure result naming `PORT`.

**Validates: Requirements 2.9**

### Property 4: Blank ANTHROPIC_API_KEY is rejected by name

For all values of `ANTHROPIC_API_KEY` that are missing, the empty string, or composed only of whitespace characters, loading configuration SHALL return a failure result naming `ANTHROPIC_API_KEY`.

**Validates: Requirements 2.14**

### Property 5: MCP_SERVER_PATH resolution

For all non-empty string values of `MCP_SERVER_PATH`, resolving the configured path SHALL equal that value unchanged when it is an absolute path, and SHALL equal the value resolved against the `backend/` directory when it is a relative path; for an unset or empty value, resolution SHALL equal `../dist/index.js` resolved against `backend/`.

**Validates: Requirements 2.12, 2.13**

### Property 6: Tool conversion preserves valid tools and excludes invalid ones

For all lists of 0 to 128 MCP tool definitions, each possibly missing `name`, `description`, or `inputSchema`, and all allowlists, converting the list to Claude tool definitions SHALL: include exactly one converted entry, in the same relative order, for every input tool whose `name` is on the allowlist and that has both `name` and `inputSchema`, with `name` and `input_schema` deeply equal to the original `name` and `inputSchema` (no property added, removed, renamed, or reordered in value) and `description` equal to the original `description` or `""` when the original is missing; exclude every tool missing `name` or `inputSchema` and report one error identifying each such tool; exclude every tool whose `name` is not on the allowlist without reporting an error; and the total count of converted entries, invalid tools, and tools not on the allowlist SHALL equal the length of the input list.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**

### Property 7: Tool calls are executed once each, in request order, with unchanged arguments

For all Claude responses containing zero or more `tool_use` blocks in a given order, running one Round of the Agent_Loop SHALL call the MCP client exactly once per block, in that same order, passing each block's `input` unchanged as the call arguments, except for a block whose `input` has a `design_id` different from the Chat_Request `designId` (see Property 20), and except for a block whose tool name was not offered to Claude (see Property 22).

**Validates: Requirements 7.2**

### Property 8: Tool-result status reflects outcome, including thrown exceptions

For all tool calls that resolve to an MCP result, the Agent_Loop SHALL record a Tool_Call_Record with status `ok` when the result's `isError` is not `true` and status `error` when it is `true`, and SHALL send Claude a `tool_result` block with the error flag set exactly when the status is `error`; for all tool calls that instead throw an exception, the Agent_Loop SHALL record status `error`, send Claude a `tool_result` block with the error flag set and the exception message as content, and continue executing the remaining requested tool calls of that Round without the loop terminating.

**Validates: Requirements 7.4, 7.5, 7.7**

### Property 9: A tool-call batch with no requests ends the loop with the concatenated text

For all Claude responses whose content blocks are all text blocks (zero or more), the Agent_Loop SHALL end after that Round and return the concatenation of those text blocks as the final answer, without starting another Round.

**Validates: Requirements 7.6**

### Property 10: Later Rounds carry forward every prior Round's tool results, matched by id

For all sequences of 2 or more Rounds in which each Round's Claude response requests at least one tool call, the messages sent to Claude in Round N (N ≥ 2) SHALL contain, in their original order, one `tool_result` block for every tool request of every Round before N, each `tool_result`'s id matching the id of the tool request it answers.

**Validates: Requirements 7.1, 7.3**

### Property 11: The Round_Limit stops the loop without a further Round

For all scenarios in which the Agent_Loop's Claude response requests at least one tool call in every one of 8 consecutive Rounds, the Agent_Loop SHALL call the Claude client exactly 8 times, SHALL NOT start a 9th Round, SHALL return the fixed Round_Limit message as the final text, and the returned Tool_Call_Records SHALL include every tool call executed during those 8 Rounds, in the order executed.

**Validates: Requirements 7.8, 11.5**

### Property 20: Tool calls aimed at another design are never executed

For all Chat_Request `designId` values and all tool requests whose `input` contains a `design_id` that is not strictly equal to `designId`, the Agent_Loop SHALL NOT call the MCP client for that request, SHALL send Claude a `tool_result` block with the error flag set and the content `You can only change the design in this conversation (<designId>).`, and SHALL record a Tool_Call_Record with the requested `name` and `arguments` and status `error`; requests whose `design_id` equals `designId`, or that have no `design_id`, SHALL be called as usual.

**Validates: Requirements 7.12, 11.6**

### Property 21: Allowlist parsing

For all strings used as `CLAUDE_TOOL_ALLOWLIST`, `parseToolAllowlist` SHALL return the comma-separated entries with surrounding whitespace removed and empty entries dropped, in their original order; for an undefined value, an empty string, or a value with no non-empty entries, it SHALL return `get_design`, `add_bed`, `remove_item`.

**Validates: Requirements 2.15, 2.16**

### Property 22: Tools that were not offered are never executed

For all tool requests whose `name` is not the name of a tool in the `tools` given to the Agent_Loop, the Agent_Loop SHALL NOT call the MCP client for that request, SHALL send Claude a `tool_result` block with the error flag set and the content `Tool <name> is not available`, and SHALL record a Tool_Call_Record with the requested `name` and `arguments` and status `error`; requests for offered tools SHALL be handled as usual, and the Round SHALL continue with the remaining requests.

**Validates: Requirements 7.14, 11.8**

### Property 23: Valid create requests build the rectangular lot boundary

For all finite `lotWidth` w > 0 and `lotDepth` d > 0, a valid name and 4-digit postcode, and `northAngle` absent or any finite number from 0 to 359, `POST /api/designs` SHALL call `create_design` exactly once with `lot_boundary` equal to `[[0,0],[w,0],[w,d],[0,d]]`, `name` and `postcode` unchanged, and `northAngle` equal to the given value or 0 when absent, and SHALL respond 201 with the Design returned by the tool.

**Validates: Requirements 9.7, 9.8, 9.9**

### Property 24: Invalid create requests are rejected by field without any tool call

For all bodies in which at least one of `name` (not a string or blank), `postcode` (not exactly 4 digits), `lotWidth` or `lotDepth` (not a finite number, zero, or negative), or `northAngle` (present but not a finite number from 0 to 359) is invalid, `POST /api/designs` SHALL respond 400 with an `error` of 1 to 500 characters naming an invalid field, and neither the MCP client nor the Claude client SHALL be called.

**Validates: Requirements 9.6**

### Property 25: DATA_DIR reaches the MCP child only when configured

For all values of `DATA_DIR` in the Backend's environment, the environment given to the MCP server child SHALL contain `DATA_DIR` equal to the trimmed value when that value is non-blank, and SHALL contain no `DATA_DIR` entry when the value is unset or blank.

**Validates: Requirements 3.11, 3.12**

### Property 26: The MCP server's data folder does not depend on the working directory

For all working directories and all `DATA_DIR` values, the resolved Data_Dir SHALL equal `<repositoryRoot>/data` when `DATA_DIR` is unset or blank, the value resolved against `<repositoryRoot>` when it is relative, and the value unchanged when it is absolute; the result SHALL be identical for any two working directories.

**Validates: Requirements 3.8, 3.9, 3.10**

### Property 27: Static serving never leaves `frontend/dist` and never shadows the API

For all GET paths (including `..` segments, encoded separators, and arbitrary segments) in Production_Mode, the response SHALL never contain the content of a file outside the Web_Build; a path that names an existing Web_Build file SHALL return that file; every other path not starting with `/api` SHALL return `index.html`; and every path equal to `/api` or starting with `/api/` that matches no API route SHALL return a JSON 404 and never HTML. Outside Production_Mode, no Web_Build file SHALL be served.

**Validates: Requirements 13.1, 13.2, 13.3, 13.4, 13.6**

### Property 12: The System_Prompt embeds the fetched Design's identifying values and snapshot verbatim

For all Design objects (arbitrary `id`, `name`, `northAngle`, and structure/bed/plant contents), building the System_Prompt from that Design SHALL produce text containing the exact `id`, the exact `name`, the exact `northAngle`, and a JSON representation of the Design_Snapshot whose parsed value is deeply equal to the input Design.

**Validates: Requirements 8.2**

### Property 13: `designId` validation rejects every non-identifying value

For all values of `designId` that are missing, not a string, or a string of length 0, validating a Chat_Request body with that `designId` SHALL fail with an error naming `designId`.

**Validates: Requirements 6.2**

### Property 14: `messages` length and type validation

For all values of `messages` that are missing, not an array, an array of length 0, or an array of length greater than 100, validating a Chat_Request body with that `messages` value SHALL fail with an error naming `messages`.

**Validates: Requirements 6.3**

### Property 15: The first invalid Message is identified by index

For all arrays of otherwise-valid Messages (1 to 100 entries) in which exactly one entry at a chosen index is replaced with an invalid Message (not an object, a `role` other than `user`/`assistant`, or `content` outside 1–20,000 characters), validating a Chat_Request body with that array SHALL fail with an error naming that chosen index, and for all such arrays with multiple invalid entries, the named index SHALL be the lowest index among the invalid entries.

**Validates: Requirements 6.4**

### Property 16: A trailing assistant Message is rejected regardless of the rest of the conversation

For all otherwise-valid arrays of 1 to 100 Messages whose last entry has role `assistant`, validating a Chat_Request body with that array SHALL fail with an error stating that the last Message must have role `user`.

**Validates: Requirements 6.5**

### Property 17: `isDesignNotFound` matches exactly the `NOT_FOUND:`-prefixed error results

For all MCP call results, `isDesignNotFound` SHALL return `true` if and only if the result's `isError` is `true` and its text content starts with the literal `NOT_FOUND:`; for every other combination of `isError` and text (including `isError` true with non-matching text, and `isError` not true regardless of text), it SHALL return `false`.

**Validates: Requirements 6.6, 6.7, 9.3, 9.4**

### Property 18: Every completed request produces exactly one log line naming its method, path without query, and final status

For all combinations of HTTP method, request path, query string, and an outcome that resolves either to a normal response or to an error response produced before any response is sent, handling that request SHALL write exactly one Log line containing the method, the path with the query string removed, and the numeric status code of the response actually returned to the client.

**Validates: Requirements 10.3, 10.4**

### Property 19: The Anthropic API key never appears in logs or responses

For all non-empty strings used as `ANTHROPIC_API_KEY` and for each of the Backend's error-producing paths (missing/blank key at startup, Claude_Client failure, design-lookup failure, invalid request), triggering that path SHALL produce no Log line and no HTTP response body that contains the key string as a substring.

**Validates: Requirements 10.2**

## Error Handling

| Condition | Detected where | HTTP status | Body | Log |
|---|---|---|---|---|
| Malformed JSON body | `parseJsonBody` in chat route | 400 | `{ error: "..." }` naming the body as invalid JSON | one line: `POST /api/chat 400` |
| Invalid `designId` / `messages` / Message / trailing-assistant | `validateChatRequest` | 400 | `{ error }` naming the field or index | one line |
| `designId` not found (pre-loop `get_design`) | `isDesignNotFound` on the pre-loop fetch | 404 | `{ error }` naming `designId` | one line |
| Pre-loop `get_design` fails otherwise (timeout, connection, non-NOT_FOUND `isError`) | same fetch, `isDesignNotFound` false | 502 | `{ error }` stating the lookup failed | one line, with reason |
| Claude_Client throws or exceeds 60 s | `AnthropicClaudeClient.send`, caught in chat route | 502 | `{ error }` (API-key-free) | one line, with reason |
| Agent loop otherwise fails before finishing | chat route catch block | 502 | `{ error }` | one line |
| Final `get_design` (after loop) fails for any reason | chat route, after `runAgentLoop` | 200 (unchanged) | `design: null`, `reply`/`toolCalls` still populated | one line noting the failure |
| MCP tool result `isError: true` during the loop | `runAgentLoop` | — (not an HTTP error) | surfaces in `toolCalls` / `reply` text | none beyond the per-request line |
| MCP child process unavailable (`available === false`) for an MCP-dependent route | route handler, checked before calling `mcp.callTool` | 503 | `{ error }` stating the MCP server is unavailable | one line |
| `GET /api/designs/:id` not found | `isDesignNotFound` | 404 | `{ error }` naming the id | one line |
| `GET /api/designs(/:id)` fails otherwise | route handler | 502 | `{ error }` non-empty | one line |
| `POST /api/designs` body not JSON, not an object, or a field invalid | `validateCreateDesignRequest` | 400 | `{ error }` naming the field | one line |
| `POST /api/designs` while MCP unavailable (valid body) | `handleCreateDesign`, `available === false` | 503 | `{ error }` stating the MCP server is unavailable | one line |
| `POST /api/designs` `create_design` fails (`isError`, exception, 5 s timeout) | `handleCreateDesign` | 502 | `{ error }` non-empty | one line, with reason |
| Unknown `/api` path (any mode) | Hono not-found handler | 404 | `{ error }` | one line |
| Unknown non-`/api` GET path in production | `static.ts` | 200 | `index.html` | one line |
| Production and `frontend/dist` missing | `buildApp` at startup | n/a | n/a | one warning, API still served |
| Startup: invalid `PORT`/blank `ANTHROPIC_API_KEY`/other config error | `loadConfig`, checked in `index.ts` before serving | n/a (process exits 1) | n/a | one line naming the variable |
| Startup: MCP handshake/tool-list failure | `GroundskeeperMcpClient.connect`, checked in `index.ts` | n/a (process exits 1) | n/a | one line with the reason, child process killed first |
| SIGINT/SIGTERM | `index.ts` signal handlers | n/a (process exits 0, or non-zero if forced kill needed) | n/a | one line if a forced kill was needed |
| `process.stderr.write` throws | `log()` | unchanged | unchanged | write failure is swallowed; request processing continues |

All error bodies are `{ error: string }` with `error` constrained to 1–500 characters (Requirement 6.8); route handlers build these messages from fixed templates plus a small number of safe interpolated values (field names, ids, HTTP-safe reasons) so the bound holds without per-call truncation logic in the common case, and a shared `toErrorBody(message)` helper truncates defensively to 500 characters as a backstop.

Uncaught exceptions inside a route handler are caught by a Hono `onError` hook, converted to a 502 (`{ error: "Internal error" }`) with the real error logged (API-key-free) in the Log, and counted as the request's single Log line — mirroring the MCP server's own `guard()` pattern in `src/server.ts`.

## Testing Strategy

**Unit tests** (vitest, representative examples and edge cases):
- `config.ts`: default values, `.env` file present/absent, malformed `.env` lines ignored, each specific default documented in Requirement 2 (`claude-haiku-5-5`, `../dist/index.js`, port 3000).
- `GroundskeeperMcpClient`: connects via a fake `StdioClientTransport`/child process, handshake timeout, tool-list failure, unexpected exit flips `available`, `close()` escalates to force-kill after 5 s (using fake timers).
- `claude/client.ts`: wraps a fake Anthropic SDK client; maps response content blocks; throws a safe, API-key-free error on SDK failure; enforces the 60 s timeout (fake timers).
- Tool allowlist (`mcp/toolConversion.test.ts` and `routes/chat.test.ts`): given an MCP tool list of `create_design`, `get_design`, `list_designs`, `add_bed`, `remove_item` and the default allowlist, `mcpToolsToClaudeTools` returns exactly `get_design`, `add_bed`, `remove_item`. A chat route test with a fake Claude_Client that records its requests asserts that the `tools` sent contain neither `create_design` nor `list_designs`. A companion route test asserts `GET /api/designs` still calls `list_designs` with the default allowlist. A config unit test covers the default, a custom list, whitespace and empty entries, and the startup warning for an unknown name. Requirements 4.6, 4.7, 11.7.
- Agent_Loop allowlist guard (`agent/loop.test.ts`): the loop is given the default tools (`get_design`, `add_bed`, `remove_item`) and a fake Claude_Client that requests `create_design`. The test asserts the fake MCP_Client was never called, the next Claude request contains an error `tool_result` with the text `Tool create_design is not available`, the Tool_Call_Record is `{ name: 'create_design', arguments, status: 'error' }`, and the loop returns the final text without throwing. A companion case requests `create_design` and an offered tool in the same Round and asserts only the offered tool reaches the fake MCP_Client. Requirement 11.8.
- Agent_Loop design_id guard (`agent/loop.test.ts`): a fake Claude_Client requests `add_bed` with a `design_id` that differs from the Chat_Request `designId`; the test asserts the fake MCP_Client received no call, the next Claude request contains an error `tool_result` with the text `You can only change the design in this conversation (<designId>).`, and the Tool_Call_Record has status `error`. A companion case asserts a matching `design_id` is called normally. Requirement 11.6.
- Routes (`routes/chat.ts`, `routes/designs.ts`): built via `app.ts` with fake `McpClientPort`/`ClaudeClientPort` implementations — covers Requirements 11.2–11.5's mandated concrete scenarios (single tool call, multi-round, `isError` result, Round_Limit reached), the 404/502/503/400 status mappings, and the exact `{ reply, toolCalls, design }` field set.
- `POST /api/designs` (`routes/designs.ts`, via `app.ts` with a fake MCP port): exact `create_design` arguments and boundary order, 201 body, each validation failure (400 naming the field, non-JSON body), default `northAngle` 0, 502 for `isError`/exception/timeout, 503 when unavailable, and the Claude port never called. Requirement 9, criteria 6 to 10.
- `DATA_DIR`: the MCP server's resolver returns `<repositoryRoot>/data` regardless of `process.cwd()`, honours the env var, and treats blank as unset; the Backend's child environment contains `DATA_DIR` only when configured; `.env.example` has `DATA_DIR` only as a comment. Requirement 3, criteria 8 to 12; Requirement 2, criteria 18 and 19.
- Static serving (`static.ts`): with a temp `dist` folder, an existing asset is served, an unknown path returns `index.html`, an unknown `/api/...` path returns a JSON 404, a traversal attempt is refused, nothing is served when not in production, and a missing `dist` logs exactly one warning while `/api/designs` still works. Requirement 13.
- Logging middleware: asserts one line per request, no bytes to stdout, survives a throwing `process.stderr.write`.
- README-adjacent: `.env.example` content, `.gitignore` entries — simple file-content assertions.

**Property tests** (vitest + `fast-check`, ≥100 iterations each, one test per Correctness Property):
- Library: `fast-check`, matching the root project's existing use in `src/*.property.test.ts`.
- Each property test is tagged with a comment in the form **Feature: groundskeeper-backend, Property {number}: {property text}** immediately above the `it`/`test` block, and is implemented as a single `fc.assert(fc.property(...))` (or `fc.asyncProperty` for the async loop/route properties) per correctness property, run with `{ numRuns: 100 }` or higher.
- The Agent_Loop properties (7–11) run against the fake `ClaudeClientPort`/`McpClientPort` from the unit tests, parameterized by `fast-check` generators for tool-call lists, round counts, and `isError`/exception outcomes — this keeps iteration cost low (in-memory, no real network or process).
- The config properties (1–5) generate random environment-variable maps and strings directly against `loadConfig`, with no file or process I/O beyond an in-memory `Record<string,string>` standing in for `process.env` and a temp-file-free in-memory stand-in for the Env_File loader (the loader itself is unit-tested separately for actual file reads).
- The validation properties (13–16) generate random Chat_Request bodies (valid skeletons with one field mutated to an invalid value) against `validateChatRequest`.
- Property 17 (`isDesignNotFound`) generates random `CallToolResult`-shaped objects, including boundary cases where the text starts with a similar-but-different prefix.
- Property 18 (logging) drives the logging middleware through `app.ts` with random method/path/query/status combinations using a spy in place of `process.stderr.write`.
- Properties 23 and 24 (create design) generate valid and invalid Create_Design_Request bodies against `buildApp` with a recording fake MCP port and a fake Claude port. Properties 25 and 26 (`DATA_DIR`) generate arbitrary strings and working directories against the child-environment builder and the data-folder resolver. Property 27 (static serving) generates request paths, including traversal-like ones, against `buildApp` pointed at a temp folder that holds a sibling secret file outside `dist`.
- Property 19 (API key secrecy) generates random non-empty key strings, injects each as `ANTHROPIC_API_KEY`, triggers each error path with fakes, and scans all captured Log lines and response bodies for the substring.

Property-based tests cover universal behavior across the input space (arbitrary tool lists, message arrays, env combinations, round sequences); unit tests cover the specific named scenarios the requirements call out explicitly (the four README-mandated defaults, the five Requirement 11 scenarios, the error-status table above) and integration points between components (Hono wiring, SDK wrapping). Together they give comprehensive coverage without duplicating effort: properties are not re-asserted example-by-example beyond the scenarios the requirements explicitly mandate.
