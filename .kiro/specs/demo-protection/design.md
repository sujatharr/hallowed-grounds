# Design Document

## Overview

This design adds five protections to the public demo without user accounts:

1. An access code on every route that costs money or changes data.
2. Per-visitor and daily limits on chat, plus size caps on a chat request.
3. A startup step that restores the demo designs, deletes stale drafts, and makes the seeded originals read-only for visitors and for the designer.
4. A one-line usage log that holds no secrets, and a refusal to start in production without an access code.
5. Frontend support: an access-code field and plain messages for 401, 403 and 429.

Most of the work is in `backend/` (Hono). The seed and the draft cleanup run in the MCP server (root `src/`), because that process owns the design store and the fixtures. The frontend adds one small module and extends its error handling.

### Decisions

| Decision | Choice | Reason |
| --- | --- | --- |
| Where protection lives | Hono middleware in `backend/src/protection/` | One place, runs before any route handler, covers future routes. |
| Which routes are protected | Every non-GET/HEAD/OPTIONS request under `/api/` | Fails closed. A route added later is protected without edits. This covers all of Requirement 1.4. |
| Where the seed runs | MCP server startup | It owns `DesignStore` and imports the fixtures. The backend cannot import root `src/` (its tsconfig `rootDir` is `src`). |
| How the backend learns seeded ids | New MCP tool `get_demo_info`, not on the model allowlist | Single source of truth (Requirement 3.17). The model cannot call it. |
| Where the 403 is enforced | Backend: a route middleware and a check in the agent loop | One enforcement point for both the HTTP routes and chat tool calls. |
| Draft age | File modification time | The schema has no `createdAt`. No schema change, no golden change. A draft in use stays alive. |
| New limits when `protection` is not injected | Off | Existing tests build the app without it and stay unchanged. |
| Counters | In memory | One EC2 instance. Approved in the spec. |
| New dependencies | None | `node:crypto` and Hono only. |

### Open points to confirm

- **Frontend error files.** `frontend/src/api/errors.ts` and `errorMessage.ts` exist but were not read for this design. The tasks read them before editing.

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|X-Access-Code on writes| CF[CloudFront]
  CF -->|X-Forwarded-For appended| H[Hono app]
  H --> RL[requestLog]
  RL --> AG[accessGuard: 401]
  AG --> AR[apiRateGuard: 429]
  AR --> SG[seededGuard: 403]
  SG --> R[route handlers]
  R -->|chat only| CV[validate + size caps: 400]
  CV --> LIM[limiter: 429]
  LIM --> LOOP[agent loop]
  LOOP -->|tool calls, seeded check| MCP[MCP server]
  R --> MCP
  MCP --> ST[DesignStore]
  SEED[seed at MCP startup] --> ST
```

Order matters and is fixed:

1. `requestLog` (existing, outermost).
2. `accessGuard`: 401 before anything else, so a caller without the code costs nothing and uses no limit (Req 1.10).
3. `apiRateGuard`: 429 when the visitor has made more than `API_RATE_PER_MINUTE` requests to `/api/` in the last minute (Req 2.15 to 2.19). It runs after the access guard, so a 401 request uses none of the allowance.
4. `seededGuard`: 403 for a non-GET request on a seeded id (Req 3.14, after 401).
5. Route handler. For chat: parse, validate, size caps (400), then the limiter (429), then MCP and Anthropic calls (Req 2.8, 2.11c).

## Components

### Backend: configuration (`backend/src/protection/config.ts`)

Pure. Reads values from a merged env object and returns a `ProtectionConfig`. It does not touch `loadConfig`, so existing config tests are unaffected. `index.ts` calls it with the same merge that `loadConfig` uses (`loadEnvFile` plus `process.env`).

```ts
export interface ProtectionConfig {
  accessCode?: string;            // undefined = Dev_Mode
  trustProxy: boolean;            // TRUST_PROXY === 'true'
  trustedHops: number;            // TRUST_PROXY_HOPS, default 1
  apiRatePerMinute: number;       // API_RATE_PER_MINUTE, default 300
  chatRatePerHour: number;        // CHAT_RATE_PER_HOUR, default 20
  chatDailyCap: number;           // CHAT_DAILY_CAP, default 200
  maxMessageChars: number;        // CHAT_MAX_MESSAGE_CHARS, default 2000
  maxHistoryMessages: number;     // CHAT_MAX_HISTORY_MESSAGES, default 40
  maxTotalChars: number;          // CHAT_MAX_TOTAL_CHARS, default 20000
  demoSeed: boolean;              // DEMO_SEED === 'true'
  draftMaxAgeHours: number;       // DEMO_DRAFT_MAX_AGE_HOURS, default 24
}
export function parsePositiveInt(raw: string | undefined, fallback: number): number;
export function parsePositiveNumber(raw: string | undefined, fallback: number): number;
export function loadProtectionConfig(env: Record<string, string | undefined>): ProtectionConfig;
```

- `parsePositiveInt` accepts `^\d+$` with value ≥ 1. Anything else (empty, `0`, `-5`, `abc`, `1.5`) gives the fallback (Req 2.1a, 2.10, 2.11b).
- `parsePositiveNumber` is used for `DEMO_DRAFT_MAX_AGE_HOURS` (allows `0.5`).
- A blank `DEMO_ACCESS_CODE` counts as not set.

**Production guard (Req 4.7).** A separate pure function `assertProductionProtected(env, config)` returns an error string when `NODE_ENV === 'production'` and `accessCode` is undefined. `index.ts` calls it after `loadConfig` and exits with code 1 and the message "DEMO_ACCESS_CODE is required when NODE_ENV=production" (names the variable, never a value). It lives outside `loadConfig` so existing `loadConfig` tests that set production without a code are not broken.

### Backend: access guard (`backend/src/protection/accessGuard.ts`)

```ts
export function isProtectedRequest(method: string, path: string): boolean;
export function codesEqual(supplied: string | undefined, expected: string): boolean;
export function accessGuard(cfg: ProtectionConfig): MiddlewareHandler;
```

- `isProtectedRequest`: true when the path starts with `/api/` and the method is not GET, HEAD or OPTIONS. This covers `POST /api/chat` and every POST/PUT/DELETE under `/api/designs`, and fails closed for new routes.
- `codesEqual`: hashes both values with SHA-256 and compares the digests with `crypto.timingSafeEqual`. Digests always have the same length, so the length of the supplied value does not change the comparison path (Req 1.7). A missing header compares as the empty string and fails.
- `accessGuard`: in Dev_Mode it calls `next()` and does nothing else (Req 1.9). In Protection_Mode, for a protected request with a wrong or missing code, it returns `401` with `toErrorBody('Enter the access code to chat or edit.')`. The message is a constant. It never contains the supplied or expected value (Req 1.6).

### Backend: visitor key and hashing (`backend/src/protection/visitor.ts`)

```ts
export function visitorKey(c: Context, cfg: ProtectionConfig): string;
export function hashVisitor(key: string): string;   // 12 hex chars
```

`visitorKey`:

1. Socket address: `c.env?.incoming?.socket?.remoteAddress`, or `'unknown'` when absent (tests using `app.request`). Tests pass `env` as the third argument of `app.request`.
2. When `cfg.trustProxy` is false, return the socket address and ignore `X-Forwarded-For`.
3. When true, split `X-Forwarded-For` on commas, trim, drop empty entries. If the list has fewer than `trustedHops` entries, return the socket address (Req 1b). Otherwise return `entries[entries.length - trustedHops]`.

Why from the end: CloudFront appends the connecting client's IP. The client controls only what it sent before that. With one hop the last entry is the one CloudFront added, so a spoofed first entry changes nothing (Req 1c). With two trusted proxies (hops 2), the second-to-last entry is the client as seen by the outer proxy.

Deployment note for the design record: this is only safe when the origin accepts traffic from CloudFront alone (security group or CloudFront prefix list). Otherwise a direct caller could send a one-entry `X-Forwarded-For` of its own choosing. This is an operations step, not code, and is listed under Deployment notes.

`hashVisitor`: `HMAC-SHA256(key, processSalt)` where `processSalt` is `crypto.randomBytes(16)` created once at module load, truncated to 12 hex characters. Same input gives the same hash within one run, different inputs differ (Req 4.9). The raw IP never reaches a log call.

### Backend: chat limiter (`backend/src/protection/chatLimiter.ts`)

```ts
export type LimitResult =
  | { ok: true }
  | { ok: false; scope: 'hour' | 'day'; retryAfterSeconds: number; message: string };

export class ChatLimiter {
  constructor(cfg: { perHour: number; dailyCap: number }, now: () => number = Date.now);
  /** Checks both limits and, only when both pass, records the request. */
  tryAcquire(key: string): LimitResult;
}
```

State:

- `hourly: Map<string, number[]>` holds request timestamps (ms) per key, oldest first.
- `dayKey: number` and `dayCount: number` for the global count.

`tryAcquire(key)`:

1. `now = this.now()`. Compute `day = Math.floor((now + 10h) / 24h)`. Brisbane is UTC+10 all year (no daylight saving), so a fixed offset is exact. If `day !== dayKey`, set `dayKey = day`, `dayCount = 0` (Req 2.4).
2. Drop timestamps older than `now - 1h` from `hourly.get(key)`.
3. If the list length is at least `perHour`, return `{ ok: false, scope: 'hour', retryAfterSeconds: ceil((oldest + 1h - now) / 1000) }`.
4. If `dayCount >= dailyCap`, return `{ ok: false, scope: 'day', retryAfterSeconds: ceil((nextMidnight - now) / 1000) }` where `nextMidnight = (day + 1) * 24h - 10h`.
5. Otherwise push `now`, increment `dayCount`, return `{ ok: true }`. A rejected request counts toward neither limit.

Order of the two checks: the hourly check comes first so a visitor who is over their own limit is told that, not told the demo is full.

Messages (plain, with the time to wait):

- Hour: "You have reached the chat limit for this hour. Try again in about N minutes." (N rounded up, at least 1.)
- Day: "The demo has reached its chat limit for today. It resets at midnight Brisbane time, in about H hours." Under one hour it says minutes.

Memory bound: when `hourly.size` exceeds 10,000 keys, the next call first removes keys whose lists are empty after pruning. This is a safety net against a flood of spoofed keys; the number is a constant in the file and not configurable.

The route adds the `Retry-After` header (seconds) to the 429 (Req 2.7).

### Backend: API rate guard (`backend/src/protection/apiRateGuard.ts`)

A simple rolling-window counter, kept apart from `ChatLimiter` so the chat limiter stays small.

```ts
export class WindowLimiter {
  constructor(limit: number, windowMs: number, now?: () => number);
  /** Records the request only when it is allowed. */
  tryAcquire(key: string): { ok: true } | { ok: false; retryAfterSeconds: number };
}
export function apiRateGuard(cfg: ProtectionConfig, limiter: WindowLimiter): MiddlewareHandler;
```

- `WindowLimiter` keeps `Map<string, number[]>` of timestamps. A call prunes entries older than the window, rejects when the list holds `limit` entries (wait = oldest + window - now, rounded up, at least 1 s), and otherwise pushes `now`. A rejected call changes nothing (Req 2.18). It has the same 10,000-key memory bound as `ChatLimiter`.
- `apiRateGuard` applies only to paths that start with `/api/` (static files and the SPA fallback are untouched, Req 2.19). It uses `visitorKey(c, cfg)`, so it shares the proxy and hop rules and the spoof resistance of Requirement 2.1.
- On rejection it returns 429 with `toErrorBody("You are sending requests too quickly. Try again in about N seconds.")` and a `Retry-After` header (Req 2.17).
- `ProtectionContext` gains `apiLimiter: WindowLimiter` (built with `apiRatePerMinute` and 60,000 ms).

### Backend: chat request caps (`backend/src/protection/chatCaps.ts`)

```ts
export function checkChatCaps(
  messages: ClaudeMessage[],
  caps: { maxMessageChars: number; maxHistoryMessages: number; maxTotalChars: number },
): { ok: true } | { ok: false; error: string };
```

It runs on the messages that `validateChatRequest` already returned, so it counts the `text` of each message's single text block. Checks, in order:

1. `messages.length > maxHistoryMessages` gives "This conversation is too long. Start a new conversation."
2. Any `user` message longer than `maxMessageChars` gives "Your message is too long. Keep it under N characters."
3. Total characters over `maxTotalChars` gives "This conversation is too long. Start a new conversation."

`validateChatRequest` and its constants (`MAX_MESSAGES = 100`, `MAX_CONTENT_LENGTH = 20_000`) stay unchanged. The new caps are stricter and configurable, and sit in a separate function so existing validation tests do not change.

The 2,000-character limit applies to user messages only. Assistant messages are the designer's own earlier replies that the frontend sends back as history, and they can be longer than 2,000 characters; the total cap bounds them.

**Known effect to tell the owner.** A very long designer reply counts toward the 20,000 total on every later request. A long conversation can reach the total cap and then returns 400 "Start a new conversation". That is the intended trade-off for cost control. The 400 message tells the visitor what to do.

### Backend: seeded designs

#### Registry (`backend/src/protection/seeded.ts`)

```ts
export class SeededRegistry {
  constructor(ids: Iterable<string>);
  has(id: string): boolean;
  get size(): number;
}
export const EMPTY_REGISTRY: SeededRegistry;
export const SEEDED_MESSAGE = 'This is a demo design; make a draft to change it';
export const SEEDED_ERROR_CODE = 'seeded_design';
export const READ_ONLY_TOOLS: ReadonlySet<string>;
export function isChangingTool(name: string): boolean;
export function seededGuard(registry: SeededRegistry): MiddlewareHandler;
```

- The registry holds ids only when `DEMO_SEED=true`. When seeding is off it is empty and nothing is blocked (Req 3.2, 3.11).
- `READ_ONLY_TOOLS` = `get_design`, `check_design`, `get_sun_map`, `list_styles`, `suggest_plants`, `find_spot`, `list_designs`, `create_draft`. `create_draft` copies a design and does not change the original, so it is allowed. `isChangingTool(name)` is `!READ_ONLY_TOOLS.has(name)`, so a tool added later is blocked on seeded designs until someone adds it to the list (Req 21: fail closed).
- `seededGuard`: for a non-GET/HEAD/OPTIONS request whose path matches `^/api/designs/([^/]+)`, if the id is in the registry, return `403` with `toErrorBody(SEEDED_MESSAGE)`. `POST /api/designs` (create) has no id and passes. This covers every PUT, DELETE and change-making POST in the route list: `pets`, `louvres`, `items/:itemId` DELETE, `items/:itemId/keep`, `clear-plants`, and `beds/:bedId/arrange`.

#### Loading the ids

At startup, after the MCP connect and tool listing, `index.ts` calls the `get_demo_info` tool once (only when `demoSeed` is true). It returns `{ seededIds: string[] }`. The call is wrapped: if it fails, the Backend logs a clear line and exits with code 1, because running with `DEMO_SEED=true` and no registry would leave the demo designs open (fail closed).

#### Agent loop check (`backend/src/agent/loop.ts`)

`AgentLoopParams` gets an optional `seeded?: SeededRegistry`. Inside the tool loop, after the existing `offered` and `design_id` guard checks and before `mcp.callTool`:

```ts
} else if (
  params.seeded?.has(String(args.design_id)) && isChangingTool(use.name)
) {
  content = `403 ${SEEDED_ERROR_CODE}: ${SEEDED_MESSAGE}. Call create_draft for this design, then repeat the change on the draft.`;
  isError = true;
}
```

The tool is not run, the result is recorded as an error `ToolCallRecord`, and the model sees the message (Req 21, 22). `list_designs` has no `design_id`, so it is not affected. The existing `isAllowedDesignId` guard already lets the model use drafts it creates in the request, so the model's recovery path (create a draft, then apply the change to it) needs no new guard code.

#### System prompt (`backend/src/claude/systemPrompt.ts`)

`buildSystemPrompt(design, options?: { seeded?: boolean })`. The second argument is optional, so existing call sites and tests keep working.

1. A new line in the header block: `- demo design (protected, read-only): yes` or `no`. This is the Seeded_Flag. It is a separate line and is not added to the embedded `design_snapshot`, so the snapshot and any golden stay unchanged (Req 18).
2. Two new rules appended after rule 68, numbered 69 and 70:

   - **69.** "When the line 'demo design (protected, read-only)' says yes, never change this design. Call create_draft first, then make every change on the draft, using the draft's id as design_id. Say once, in plain words, that you made a draft because the original is a demo design."
   - **70.** "When a tool result says 403 seeded_design, do not report it as a failure and do not retry it on the original. Call create_draft, repeat the change on the draft, and carry on. This is the one exception to rule 56."

The existing rule 1 says to call tools only with the chat design's id. Rule 39 already lets the designer work on a draft, and the loop guard allows drafts, so rule 69 does not conflict. Rule 69 states the draft id explicitly to remove any doubt.

`handleChat` passes `{ seeded: deps.seeded?.has(designId) === true }`.

#### Seed and cleanup in the MCP server (`src/demoSeed.ts`, root)

```ts
export interface SeedEntry { id: string; build: () => Design }
export const SEED_ENTRIES: SeedEntry[];            // My yard, Home
export function seededIds(): string[];
export async function runDemoSeed(store: DesignStore, opts: {
  entries: SeedEntry[]; draftMaxAgeHours: number; now?: () => number;
}): Promise<SeedReport>;
```

`SEED_ENTRIES` holds:

- My yard only: id `00000000-0000-4000-8000-000000000000` (from `src/fixtures/myYard.ts`, which already uses fixed ids), `build` calls the fixture's exported builder. The Home design is a normal, unseeded design: it is not restored, not protected and not deleted by the seed.

`runDemoSeed`, for each entry:

1. `store.load(id)`. If `not_found` or `corrupt`, `store.save(build())`, log "seed restored <id>".
2. If `ok`, compare to the fixture by canonical JSON (keys sorted recursively, then `JSON.stringify`). If different, save the fixture over it and log. If equal, do nothing (Req 3.7).

Then the draft cleanup:

1. `store.listIds()`; for each id that is not a seeded id, load it. If `design.draftOf` is a string and the file's last-write time is older than `draftMaxAgeHours`, delete it and log "seed deleted draft <id>".
2. Designs without `draftOf` are never deleted (Req 3.10). Corrupt files are skipped.

`DesignStore` gets two small methods: `modifiedAt(id): Promise<number | undefined>` (uses `fs.stat`, `mtimeMs`) and `delete(id): Promise<boolean>` (uses `unlink`, under `withLock`). Both go through `pathFor`, so the id check still applies. Existing store tests are untouched.

`src/index.ts` runs the seed after `store.init()` and before `server.connect(...)`, when `process.env.DEMO_SEED === 'true'`. It reads `DEMO_DRAFT_MAX_AGE_HOURS` with the same positive-number fallback of 24. A seed failure is logged and exits with code 1 (a half-restored demo should not serve).

The seed log lines carry the design id only (Req 3.15). They use the existing MCP server `log`, which writes to stderr, and the backend child is started with `stderr: 'inherit'`.

#### The `get_demo_info` tool

Added in `src/server.ts` beside the other tools. Input: none. Output: `{ seededIds: string[] }`, or an empty list when `DEMO_SEED` is not `true`. It is not added to `DEFAULT_TOOL_ALLOWLIST`, so the model never receives it. The `index.ts` startup log of tools "exposed but not allowlisted" will list it; that line is informational and expected.

#### Passing env to the MCP child

`GroundskeeperMcpClient.connect` currently passes an `env` only when `dataDir` is set. The MCP child needs `DEMO_SEED` and `DEMO_DRAFT_MAX_AGE_HOURS` too, and these may come from `backend/.env` (merged in `loadConfig`), not from `process.env`. The `options` argument gets an `extraEnv?: Record<string, string>`. The child env becomes `{ ...getDefaultEnvironment(), ...(dataDir ? { DATA_DIR } : {}), ...extraEnv }`, set whenever either is present. `index.ts` builds `extraEnv` from the `ProtectionConfig`. Existing behaviour is unchanged when no extra env is given.

### Backend: chat route changes (`backend/src/routes/chat.ts`)

`ChatDeps` gets optional `protection?: ProtectionContext` where

```ts
export interface ProtectionContext {
  config: ProtectionConfig;
  limiter: ChatLimiter;
  apiLimiter: WindowLimiter;
  seeded: SeededRegistry;
}
```

`handleChat` flow after the existing parse and `validateChatRequest`:

1. If `protection` is set: `checkChatCaps(messages, caps)`. On failure return 400 (Req 2.11c).
2. If `protection` is set: `key = visitorKey(c, config)`, `result = limiter.tryAcquire(key)`. On failure return 429 with `Retry-After` and the message.
3. Existing MCP availability check, design lookup, drafts lookup.
4. `buildSystemPrompt(lookup.design, { seeded: protection?.seeded.has(designId) === true })`.
5. `runAgentLoop({ ..., seeded: protection?.seeded })`.
6. Replace the existing `logInfo('chat turn', ...)` with the Chat_Log_Line (below).

When `protection` is undefined (all existing tests), none of steps 1, 2, 4's flag or the seeded loop check runs, so existing behaviour and tests are unchanged.

### Backend: usage and the chat log line

The Anthropic response has `usage.input_tokens` and `usage.output_tokens`. Changes:

- `ClaudeResponse` gets optional `usage?: { inputTokens: number; outputTokens: number }`.
- `AnthropicLike.messages.create` return type gets optional `usage?: { input_tokens?: number; output_tokens?: number }`. `AnthropicClaudeClient.send` copies them only when both are finite numbers.
- `runAgentLoop` sums usage across rounds and returns `usage?` in `AgentLoopResult` (absent when no round reported usage).

The Chat_Log_Line, written with the existing `logInfo` (primitive fields only, so message text cannot be passed by accident):

```
[groundskeeper-backend] INFO chat time=2025-01-01T00:00:00.000Z ip=ab12cd34ef56 design=<id> rounds=3 input_tokens=1234 output_tokens=567
```

- `ip` is `hashVisitor(key)`.
- When usage is absent, the two token fields are omitted.
- The existing `chat turn` line already carries `stop_reason`, `rounds` and `tool_calls` and no IP. It stays, so existing tests are untouched; the new line is additional. If the owner prefers one line, the two can be merged later.
- The line is written for each request that reaches the agent loop (Req 4.1), including ones where the loop later fails, by writing it in a `finally`-style block with the data available at that point.

Secrets: the loop and route code already log only error names. The new code never passes an access code, API key or message text to `log` or `logInfo`. The access guard and limiter do not log at all except the existing `requestLog` line, which has method, path and status only. The path contains design ids, not secrets.

### Backend: `buildApp` wiring (`backend/src/app.ts`)

`AppDeps` gets optional `protection?: ProtectionContext`. In `buildApp`, right after `app.use('*', requestLog)`:

```ts
if (deps.protection) {
  app.use('/api/*', accessGuard(deps.protection.config));
  app.use('/api/*', apiRateGuard(deps.protection.config, deps.protection.apiLimiter));
  app.use('/api/designs/*', seededGuard(deps.protection.seeded));
}
```

and `handleChat(c, deps)` already receives `deps`, which now carries `protection`. `index.ts` builds the context from the loaded config, a fresh `ChatLimiter`, and the registry from `get_demo_info`.

### Frontend

#### Access code store (`frontend/src/access/accessCode.ts`, pure, no React)

```ts
export function getAccessCode(): string;           // '' when none
export function setAccessCode(code: string): void;
export function clearAccessCode(): void;
export function hasAccessCode(): boolean;
export function subscribeAccessCode(fn: () => void): () => void;
export const ACCESS_HEADER = 'X-Access-Code';
```

- Key: `hg.accessCode` in `sessionStorage`.
- Every `sessionStorage` call is in try/catch. A module-level `memoryCode` variable always holds the latest value. Reads try storage first and fall back to `memoryCode`; writes set `memoryCode` and then try storage. If storage throws, the code lives in memory for the page's lifetime (Req 1.12, 1.13).
- The code is never logged and never placed in a URL.
- `subscribeAccessCode` lets the header field and the controls re-render when the code changes.

#### Api client (`frontend/src/api/client.ts`)

- `request` gets a `protected` option, or each write function builds its init through a helper `withAccess(init)` that adds `X-Access-Code` when a code is stored. It is applied to `createDesign`, `setPets`, `removeItem`, `clearPlants`, `arrangeBed`, `setLouvres`, `setKeep` and `postChat`. The GET functions do not call it, so the header is never sent on open routes (Req 1.14).
- `statusError` maps `401` to a new kind `unauthorized`, `403` to `forbidden`, and `429` to `rate_limited`. The message for `401` is the fixed Access_Prompt ("Enter the access code to chat or edit"). For `403` and `429` the backend's own message is used, as `mapErrorMessage` already does for other statuses.
- `ApiError` gets the three new kinds, and for `rate_limited` an optional `retryAfterSeconds` read from the `Retry-After` header. The message already says when to try again, so the number is for tests and later use.

#### Header field (`frontend/src/header/AccessCodeField.tsx`)

A small password-type input with the label "Access code" and a Save button. The theme variables are used for all colours and spacing; no new colours. States: no code stored (placeholder "Enter access code"), code stored (shows "Access code set" with a Clear button). The field never shows the code back. It is placed in the existing header beside the design selector.

#### Showing 401, 403, 429

- **Chat.** `useChat` already turns an `ApiError` into a message in the conversation. The reducer in `conversation.ts` shows `unauthorized` as the Access_Prompt, and `rate_limited` and `bad_request` with the backend's text. A 401 does not drop the typed message. The stale-tag rule is unchanged.
- **Edit controls.** The code that calls `removeItem`, `clearPlants`, `arrangeBed`, `setLouvres`, `setKeep` and `setPets` already catches `ApiError` somewhere in `App.tsx` or the panels. The tasks read those call sites and route `unauthorized` and `forbidden` to the same visible message area that those controls already use for errors, so they stop failing silently (Req 1.15, 3.16).
- **Read-only browsing.** No change is needed: GET calls carry no header and the backend leaves them open (Req 1.16). A test covers it.

## Data models

- No change to `Design` or its Zod schema.
- New wire shapes: `{ seededIds: string[] }` from `get_demo_info`; the 401/403/429/400 bodies use the existing `{ error: string }` from `toErrorBody`.
- New env vars (document all in `backend/.env.example` with placeholders and defaults; never real values): `DEMO_ACCESS_CODE`, `TRUST_PROXY`, `TRUST_PROXY_HOPS`, `API_RATE_PER_MINUTE`, `CHAT_RATE_PER_HOUR`, `CHAT_DAILY_CAP`, `CHAT_MAX_MESSAGE_CHARS`, `CHAT_MAX_HISTORY_MESSAGES`, `CHAT_MAX_TOTAL_CHARS`, `DEMO_SEED`, `DEMO_DRAFT_MAX_AGE_HOURS`.
- Editing `.env.example` is allowed (it is not a `.env` file read); the real `.env` is never read or edited.

## Correctness properties

These are universal statements for property tests (fast-check). Each is tested with a fixed clock and in-memory fakes.

1. **Constant guard path.** For any supplied string `s` and expected code `e`, `codesEqual(s, e)` is true if and only if `s === e`.
2. **Fail closed on method.** For any path under `/api/` and any method other than GET, HEAD, OPTIONS, `isProtectedRequest` is true. For GET it is false.
3. **No echo.** For any supplied code, the 401 body and headers do not contain it, and do not contain the expected code.
4. **Hourly limit.** For any sequence of calls from one key with timestamps in a window of one hour, the number of `ok: true` results is at most `perHour`. After the oldest accepted call is older than one hour, a call is accepted again.
5. **Daily cap.** Across any set of keys within one Brisbane day, the number of `ok: true` results is at most `dailyCap`. At the first instant of the next Brisbane day the count restarts.
6. **Rejection is free.** A rejected call does not change any counter (calling again right away gives the same result and the same wait).
7. **Spoof resistance.** For any `X-Forwarded-For` prefix `p` and a fixed trusted suffix of `hops` entries, `visitorKey` returns the same key for every `p`.
8. **Hop selection.** For a list of `n >= hops` entries, `visitorKey` returns entry `n - hops`. For `n < hops` it returns the socket address.
9. **Caps.** `checkChatCaps` accepts exactly the message lists with length ≤ `maxHistoryMessages`, every user message ≤ `maxMessageChars`, and total ≤ `maxTotalChars`.
10. **Env fallback.** For any string `s`, `parsePositiveInt(s, d)` returns `Number(s)` when `s` is a positive whole number and `d` otherwise.
11. **Seed idempotent.** Running `runDemoSeed` twice gives the same store contents as running it once, and the second run writes no seeded design.
12. **Seed restores.** For any change to a seeded design (or its removal), after `runDemoSeed` the stored design equals the fixture and keeps its id.
13. **Cleanup by age.** After `runDemoSeed`, every design with `draftOf` and age over the limit is gone; every other design is still present.
14. **Seeded block.** For any tool name and a `design_id` in the registry, the loop does not call the MCP tool when `isChangingTool(name)`, and does call it when the name is in `READ_ONLY_TOOLS`.
15. **No secret in logs.** For any access code, API key and message text used in a request, none appears in any line written through the logger spy.

## Error handling

| Case | Status | Message |
| --- | --- | --- |
| Missing or wrong code on a protected request | 401 | "Enter the access code to chat or edit." |
| Chat over history, per-message or total cap | 400 | Plain text naming the limit and what to do |
| Per-minute `/api/` limit | 429 + `Retry-After` | "You are sending requests too quickly. Try again in about N seconds." |
| Hourly limit | 429 + `Retry-After` | "You have reached the chat limit for this hour. Try again in about N minutes." |
| Daily cap | 429 + `Retry-After` | "The demo has reached its chat limit for today. It resets at midnight Brisbane time, in about H hours." |
| Non-GET on a seeded id | 403 | "This is a demo design; make a draft to change it" |
| Chat tool call that changes a seeded design | tool error to the model | "403 seeded_design: ..." with the next step |
| Production start with no code | exit 1 | "DEMO_ACCESS_CODE is required when NODE_ENV=production" |
| `get_demo_info` fails with `DEMO_SEED=true` | exit 1 | Logs the failure, no values |
| Seed fails in the MCP server | exit 1 | Logs the design id and a short reason |

## Testing strategy

All tests use the existing stack: Vitest and fast-check in `backend/` and the root; Vitest and React Testing Library in `frontend/`. Frontend and root tests sit next to the file they test. Backend tests for this spec live under `backend/test/` (not `backend/src/`), because they import `backend/test/helpers/fakes.ts` and the backend `tsconfig.json` has `rootDir` set to `src`. No test reads a `.env` file; env values are passed as objects (Req 5.15). The run rules apply: one task at a time, one `npm test`, `typecheck` or `build` at a time.

Backend (`backend/test/protection/*.test.ts`, plus route tests that build the app with a fake `McpClientPort` and fake `ClaudeClientPort`):

- `config.test.ts`: defaults, fallbacks for bad values, blank code means Dev_Mode, production guard (properties 10).
- `accessGuard.test.ts`: 401 without and with a wrong code, 200 with the right one, GETs open, Dev_Mode unchanged, no echo, properties 1 to 3. Every protected route in `app.ts` is covered by a table-driven test.
- `visitor.test.ts`: socket address with proxy off, hop selection for 1 and 2 hops, fewer entries than hops, spoofed first entry, properties 7 and 8. A route test shows a spoofed first entry cannot get past the hourly limit.
- `chatLimiter.test.ts`: controllable clock, hourly, daily and the Brisbane midnight reset, properties 4 to 6.
- `apiRateGuard.test.ts`: 429 with `Retry-After` on a GET and on a write, the rolling minute frees a slot, separate keys, 401 before the limit and no allowance used by a 401, a spoofed `X-Forwarded-For` prefix does not bypass it, non-`/api/` paths are not limited, fallback to 300.
- `chatCaps.test.ts` and a route test: 400 for each cap, no Anthropic call (fake client call count 0), no count against the limit, property 9.
- `seeded.test.ts` and route tests: 403 on every changing route for a seeded id, 200 on an unseeded id, 401 before 403, draft still works, loop blocks changing tools on seeded ids with the Seeded_Error, then a model that creates a draft and repeats the call succeeds; property 14.
- `systemPrompt.test.ts` (existing file gets new cases): the Seeded_Flag line yes and no, rules 69 and 70 present, existing output unchanged when the option is omitted.
- Log test: spy on `process.stderr.write` and `log`, send requests with a known code, API key string and message text, including failures (401, 429, Claude error), and assert none appears (property 15). The Chat_Log_Line is asserted to hold the IP hash and not the raw IP.
- `claude/client.test.ts`: usage copied when present, absent otherwise.
- Index-level startup tests for the production guard use the pure `assertProductionProtected`.

Root (MCP server, `src/demoSeed.test.ts`): temp-dir store tests following the project's disk-test conventions (see the `disk-touching-tests-windows-conventions` memory). Cases: missing seeded design created with its id; changed My yard restored; unchanged left alone (write count 0); drafts deleted by age using `utimes` to set mtime, younger drafts kept; non-draft designs never deleted; `DEMO_SEED` off does nothing; properties 11 to 13. A tool test for `get_demo_info`.

Frontend:

- `accessCode.test.ts`: store, read, clear, `sessionStorage` that throws on get and set falls back to memory.
- `client.test.ts` additions: header sent on each write call and absent on each GET; 401, 403, 429 map to the new error kinds with the right messages.
- `AccessCodeField.test.tsx`: typing and saving stores the code and does not echo it.
- `ChatPanel` and edit-control tests: 401 shows the Access_Prompt, 429 shows its message, 403 shows its message by the control, browsing with no code works.

Goldens are not touched. No test is weakened, skipped or deleted. Existing tests that build the app without `protection` keep their behaviour. If a task finds an existing test that fails because of this work, it stops and reports it to the owner (it does not edit that test).

## Deployment notes

These are operations steps for the AWS deploy and do not change code:

- Restrict the origin (EC2 security group) to CloudFront, for example with the CloudFront managed prefix list. Without this, `TRUST_PROXY=true` can be bypassed by a direct caller that supplies its own `X-Forwarded-For`.
- Set `TRUST_PROXY=true` and leave `TRUST_PROXY_HOPS=1` when CloudFront is the only proxy. Add 1 for each extra proxy (for example an ALB) between CloudFront and the Backend.
- Configure CloudFront with a no-cache policy for all of `/api/*`, GET included, and an origin request policy that forwards the `X-Access-Code` header, all query strings (the sun map uses `season` and `cell`) and `X-Forwarded-For` to the origin. Caching a GET would show one visitor's design to another and would hide requests from the Api_Limit. A policy that drops `X-Access-Code` would turn every write into a 401.
- Set `NODE_ENV=production`, `DEMO_ACCESS_CODE`, `DEMO_SEED=true` and `ANTHROPIC_API_KEY` in the instance environment or its `.env`.
- Counters are per process. A restart resets them, which the spec allows.

## Files to add or change

Backend: `src/protection/{config,accessGuard,visitor,chatLimiter,apiRateGuard,chatCaps,seeded}.ts` and tests (new); `src/app.ts`, `src/routes/chat.ts`, `src/agent/loop.ts`, `src/agent/types.ts`, `src/claude/{types,client,systemPrompt}.ts`, `src/mcp/client.ts`, `src/index.ts`, `.env.example` (changes).

Root: `src/demoSeed.ts` and test (new); `src/store.ts` (two methods), `src/server.ts` (`get_demo_info`), `src/index.ts` (seed call), `src/fixtures/myYard.ts` (export its builder if it is not already exported).

Frontend: `src/access/accessCode.ts`, `src/header/AccessCodeField.tsx` and tests (new); `src/api/{client,errors,errorMessage}.ts`, `src/chat/conversation.ts`, `src/App.tsx`, the edit-control call sites, and `src/styles/theme.css` only if a variable is missing (changes).
