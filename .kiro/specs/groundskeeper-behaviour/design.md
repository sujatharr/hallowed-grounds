# Groundskeeper Behaviour Bugfix Design

## Overview

The Groundskeeper agent has four behaviour defects: intermittent empty turns that return the fallback reply (Bug 1), a wrong "there is no fence" answer (Bug 2), a misplaced bed for "along the west fence/border" (Bug 3), and a wrong compass description of a house wall (Bug 4).

The fix has four parts:

1. **Bug 1** is handled in `backend/src/claude/client.ts` (`mapContent`), `backend/src/mcp/client.ts` and `backend/src/agent/loop.ts`. First a failing test with a fake Claude client decides whether `mapContent` can cause an empty turn. Whatever the outcome, the client gains INFO logging of the stop_reason and dropped block type names, and MCP child failures are logged at INFO.
2. **Bug 3** gets a server-side fix. A new pure helper in the MCP server (`src/alongBed.ts`) turns `{ width, depth, along, position }` into a rectangle using `compassToPage`. `add_bed` accepts that input as an alternative to a polygon.
3. **Bugs 2, 3 and 4** each get a rule appended to `backend/src/claude/systemPrompt.ts`.
4. `backend/evals.md` gets the new eval cases.

**Sequencing:** no implementation tasks run until the `plan-visuals` spec has finished. Both specs edit `systemPrompt.ts` and `src/server.ts`. This design only describes the changes.

**Verified against the code (assumptions checked):**

- `add_bed` takes only a polygon today. `validateAddBed` in `src/validator.ts` requires `polygon` (3 to 1000 points) and returns `Invalid polygon: ...` otherwise. `addBedInput` in `src/server.ts` lists `design_id`, `name`, `polygon`, `surface`. The handler calls `addBed(design, { name, polygon, surface }, newDesignId())` from `src/operations.ts` inside `mutate`.
- `compassToPage(azimuthDeg, northAngleDeg)` in `src/sun/pageDirection.ts` returns `(azimuth + northAngle) mod 360`, a page angle clockwise from the top of the page. With northAngle 90, `compassToPage(270, 90)` is 0, so west is the top edge. This matches the Home example.
- The MCP server lives in the repo root `src/` and builds to the root `dist/`. The backend (`backend/`, rootDir `backend/src`) cannot import from it. The helper therefore belongs in root `src/`, next to `operations.ts`, and its tests sit beside it in `src/` as the existing tests do.
- `backend/src/log.ts` already has `logInfo(event, fields)`, which writes `[groundskeeper-backend] INFO event key=value` and accepts only primitive values. It is not yet used by the Claude client or the MCP client.
- `GroundskeeperMcpClient.handleClose()` currently logs the unexpected exit with `log(...)` (no INFO tag). No restart logic exists in the backend, so "restart" can only mean a child process that has exited and is not relaunched.
- `rule 27` (`arrange_bed`) is already the last rule in `systemPrompt.ts`. The new rules are appended after whatever the last rule is at implementation time. They do not assume the count.
- The actual empty-turn fallback text in `backend/src/agent/loop.ts` is "I did not have anything to say this time, and I made no changes. Please try asking again." (the bugfix notes quote an earlier wording).
- `backend/evals.md` has no fence, border or wall-direction cases yet.

## Glossary

- **Bug_Condition (C)**: The input condition that triggers a defect. There is one per bug (C1 to C4).
- **Property (P)**: The behaviour required when C holds.
- **Preservation**: Behaviour that must be identical before and after the fix when C does not hold.
- **mapContent**: The function in `backend/src/claude/client.ts` that keeps `text` and `tool_use` blocks from a Claude response and drops all others.
- **Dropped block**: A content block whose type is not `text` or `tool_use` (for example `thinking`), or a `text` block without a string `text`.
- **Empty turn**: A response with no text and no tool calls. The loop replies with `blankReplyFallback`.
- **compassToPage**: `src/sun/pageDirection.ts`. Converts a compass bearing to a page angle given `northAngle`.
- **Page edge**: One of `top`, `right`, `bottom`, `left` of the lot's bounding box. Bearing 0 is top, 90 right, 180 bottom, 270 left when `northAngle` is 0.
- **Along input**: `{ width, depth, along, position? }` on `add_bed`, an alternative to `polygon`.
- **alongBedRect**: The new pure helper that returns the rectangle for an Along input.
- **Lot box**: The axis-aligned bounding box of `design.lotBoundary`.

## Bug Details

### Bug Condition

**Bug 1 (empty turn).** A Claude response reaches `mapContent` with at least one block that is dropped, and no kept block, so the mapped content is empty. Candidate causes are non-`text`/`tool_use` blocks, or a half-rebuilt `dist` (unproven). The test decides.

```
FUNCTION isBugCondition1(response)
  INPUT: response of type ClaudeSdkResponse { content: Block[], stop_reason }
  OUTPUT: boolean

  kept := [b IN response.content WHERE (b.type = 'text' AND isString(b.text)) OR b.type = 'tool_use']
  dropped := response.content MINUS kept
  RETURN length(dropped) > 0
         AND (length(kept) = 0 OR carriesUsableContentLostByMapping(response))
         AND userReceivesEmptyTurnFallback(response)
END FUNCTION
```

`carriesUsableContentLostByMapping` is true when a dropped block holds text or a tool call in a shape `mapContent` does not recognise. If the test shows no such shape, Bug 1 is recorded as "not reproduced" in `bugfix.md` and only the logging (Properties 2 and 3) ships.

**Bug 2 (no fence).** The user mentions fence, border or boundary, the design has no structure of type `fence`, and the agent says there is no fence instead of using the lot boundary.

```
FUNCTION isBugCondition2(request, design)
  INPUT: request of type UserMessage, design of type Design
  OUTPUT: boolean

  RETURN mentionsFenceBorderOrBoundary(request.text)
         AND NOT EXISTS s IN design.structures WHERE s.type = 'fence'
         AND agentRepliesNoFenceAndDoesNotPlace(request, design)
END FUNCTION
```

**Bug 3 (misplaced bed).** The user asks for a bed along a named side, and the agent supplies a polygon that is not touching that lot edge, has its long side pointing into the yard, or sits in a corner.

```
FUNCTION isBugCondition3(request, design)
  INPUT: request of type UserMessage, design of type Design
  OUTPUT: boolean

  RETURN asksBedAlongSide(request.text)            // "along the <side> fence|border|boundary"
         AND sideIsNamed(request.text)
         AND bedPlacedByPolygon(request, design)
         AND NOT (bedTouchesLotEdge(bed, edgeOf(side, design.northAngle))
                  AND longSideParallelToEdge(bed, edge)
                  AND bedIsNotInCorner(bed))
END FUNCTION
```

For `add_bed` the Bug 3 condition also includes the fix's new input space:

```
FUNCTION isAlongInput(args)
  RETURN args has 'along' AND args has no 'polygon'
END FUNCTION
```

**Bug 4 (wrong compass direction).** The agent states which compass direction a wall or page edge faces, and the statement disagrees with the Compass-to-page table.

```
FUNCTION isBugCondition4(request, design)
  INPUT: request of type UserMessage, design of type Design
  OUTPUT: boolean

  RETURN asksWhichWayEdgeFaces(request.text)
         AND statedDirection(agentReply) != tableDirection(pageEdgeOf(request), design.northAngle)
END FUNCTION
```

### Examples

- **Bug 1:** "plant a lavender on a new bed 2 x 3 on the west side along the fence border" returned the fallback three times in a row, with no steps. Expected: a reply and tool calls. A fake response `[{ type: 'thinking', thinking: '...' }]` with `stop_reason: 'end_turn'` is a genuine empty turn and must still give the fallback (3.4).
- **Bug 2:** Design with no fence, request "put a bed along the fence". Actual: "there is no fence in the design". Expected: the lot boundary is treated as the fence and the bed is placed.
- **Bug 3:** Home (20 m wide, 32 m deep, northAngle 90, west = top edge y = 32). "Add a 2 x 3 m bed along the west fence". Actual: bed at x 1 to 3, y 27 to 30 (2 m off the edge, long side pointing into the yard, in a corner). Expected: x 8.5 to 11.5, y 30 to 32, top edge at y = 32, and a reply that says where it went.
- **Bug 4:** Home, "which way does the house's top wall face?" Actual: "north-facing". Expected: "west" (top of the page is west when northAngle is 90).
- **Edge:** "a bed along the fence" with no side. Expected: the agent asks which side, or picks one and says so (2.7).

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**

- Responses with `text` and `tool_use` blocks map to the same blocks, same order, same ids, names and inputs (3.1).
- A failed Claude request throws `ClaudeClientError` with only the error name and status (3.2).
- `max_tokens` still shows the existing message and passes the stop reason through (3.3).
- A real empty turn still returns the existing fallback (3.4).
- A design that has a fence structure still treats that structure as the fence (3.5).
- An explicit size and position still wins, and chosen values are still stated with units (3.6).
- The prompt keeps all existing rules unchanged in meaning, the Compass-to-page table and the Design_Snapshot. Existing prompt and compass tests pass (3.7, 3.8).
- Compass placement evals T1 to T4, P1, P2 still land in the right quarter (3.9).
- A normally running MCP server emits no new INFO lines, and logs never contain API keys or message content (3.10).
- `add_bed` with a polygon behaves exactly as before, including its validation messages and field names (3.11).

**Scope:**

All inputs outside the four conditions are unaffected. This includes:

- Claude responses made of `text` and `tool_use` blocks only.
- `add_bed` calls with a `polygon`.
- Every other tool (`add_structure`, `place_plant`, `arrange_bed`, and the rest).

## Hypothesized Root Cause

1. **Bug 1, dropped blocks:** `mapContent` keeps only `text` (with string `text`) and `tool_use`. A response made only of other blocks maps to empty content, so `runAgentLoop` takes the no-tool-use path with an empty `finalText` and `guardReply`/`blankReplyFallback` replies. Nothing is logged, so the cause cannot be seen.
2. **Bug 1, environment:** the backend ran against a half-rebuilt `dist` while other tasks built. It did not recur after a restart. This is plausible but unproven, and it is not fixable in code beyond logging.
3. **Bug 2:** the prompt has no rule for fence, border or boundary requests when no fence structure exists, so the model reads the snapshot literally.
4. **Bug 3:** `add_bed` takes only a polygon, so the model must compute a rectangle, snap it to an edge and orient it by itself. It does this unreliably, especially when northAngle is not 0.
5. **Bug 4:** the model reasons about wall direction from the structure's position instead of reading the Compass-to-page table, and rule 6 covers placing by compass but not describing a facing.

## Correctness Properties

Property 1: Bug Condition - Usable response content is never lost to an empty turn

_For any_ Claude response where isBugCondition1 holds because a block carries usable text or a tool call in a shape that `mapContent` would drop, the fixed `mapContent` SHALL keep that content so the response does not become an empty turn. If investigation finds no such shape, Bug 1 SHALL be recorded as "not reproduced" and this property reduces to Property 5.

**Validates: Requirements 2.1**

Property 2: Bug Condition - Mapping is diagnosable

_For any_ Claude response mapped by `AnthropicClaudeClient.send`, the system SHALL log at INFO the stop_reason and the type names of every dropped block, and SHALL NOT log block content, text, ids or tool input.

**Validates: Requirements 1.2, 2.2**

Property 3: Bug Condition - MCP child failure is logged

_For any_ unexpected MCP child exit during the backend's life, the system SHALL log one INFO line with the exit code and signal, and for any tool call that fails because the child is unavailable during a turn, one INFO line with the tool name. These lines SHALL NOT contain secrets or message content.

**Validates: Requirements 1.3, 2.3**

Property 4: Bug Condition - Along bed rectangle is correct

_For any_ valid lot, northAngle, `width` and `depth` that fit along the named edge, and any `along` side, `alongBedRect` SHALL return a rectangle with area `width x depth` that lies inside the lot box, touches the page edge that `compassToPage` gives for that side, has its long side parallel to that edge, and, when `position` is omitted or "centre", is centred along the edge.

**Validates: Requirements 1.5, 2.5, 2.7**

Property 5: Preservation - Mapping of text and tool_use blocks

_For any_ Claude response made only of `text` (string text) and `tool_use` blocks, the fixed `mapContent` SHALL produce the same blocks, in the same order, with the same ids, names and inputs as the original. A response with no text and no tool calls SHALL still give the existing fallback, `max_tokens` SHALL still give the existing message, and request failures SHALL still throw `ClaudeClientError` with only name and status.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

Property 6: Preservation - add_bed with a polygon

_For any_ `add_bed` input that has a `polygon` and no `along`, the fixed `validateAddBed` and handler SHALL return the same result and the same error text as the original.

**Validates: Requirements 3.6, 3.11**

Property 7: Preservation - Prompt and compass table

_For any_ design and northAngle, the fixed `buildSystemPrompt` SHALL contain the existing rules unchanged in wording, the Compass-to-page table and the Design_Snapshot exactly as before, with only new rules appended after the last existing rule.

**Validates: Requirements 3.5, 3.7, 3.8, 3.9**

Property 8: Bug Condition - Prompt rules for fence and wall direction

For any prompt built from a design, the prompt SHALL contain a rule that treats the lot boundary as the fence when no fence structure exists, a rule that names `add_bed` with `along` for "along the <side> fence/border/boundary" requests, and a rule that wall or edge facing is read from the Compass-to-page table. These are checked by prompt content tests, and their effect on the agent by evals.

**Validates: Requirements 2.4, 2.5, 2.6, 2.7**

## Fix Implementation

### Changes Required

**1. `backend/src/claude/client.ts` (`mapContent`, `send`)** - Bugs 1.1, 1.2

- Change `mapContent` so it also reports what it dropped: return `{ content, droppedTypes: string[] }`. The `ClaudeResponse` type is unchanged.
- A block is dropped when it is not `text` with a string `text` and not `tool_use`. Its `type` string is recorded (non-string types are recorded as `unknown`). Nothing else about the block is read for logging.
- After mapping, `send` calls `logInfo('claude_response', { stop_reason, kept, dropped, dropped_types })`. `dropped_types` is a comma-joined list of type names, and `stop_reason` is `none` when absent. `logInfo` takes primitives only, so content cannot be passed by accident.
- Fix decision, driven by the failing test:
  - If a fake response with a dropped block that carries usable text or a tool call shape (for example a `text` block whose text is not yet a string, or a tool call under a type other than `tool_use`) loses content, extend `mapContent` to keep it.
  - If the only dropped blocks are thinking-like blocks with no usable content, keep dropping them and keep the existing fallback for a response that has nothing else. Record "not reproduced" for Bug 1 in `bugfix.md`.
- No retry loop and no change to `MAX_TOKENS`.

**2. `backend/src/mcp/client.ts` (`handleClose`) and `backend/src/agent/loop.ts`** - Bug 1.3

- In `handleClose`, replace the `log('MCP server exited unexpectedly ...')` line with `logInfo('mcp_child_exit', { code, signal })`. Keep the existing handler loop. `log` stays for the other messages.
- In `runAgentLoop`, in the `catch` around `mcp.callTool`, call `logInfo('mcp_call_failed', { tool: use.name, mcp_available: mcp.available !== false })`. The error message is not logged, since it can echo arguments.
- A restart does not exist in the backend today (`index.ts` only sets `available = false`), so there is nothing to log for a restart. If one is added later it must log `mcp_child_restart` the same way. Normal operation emits no new lines (3.10).

**3. `src/alongBed.ts` (new, MCP server)** - Bug 3

```ts
export type AlongSide = 'north' | 'south' | 'east' | 'west';
export type AlongPosition = 'centre' | 'start' | 'end';
export type PageEdge = 'top' | 'right' | 'bottom' | 'left';

export interface AlongInput {
  width: number;   // metres, > 0, finite
  depth: number;   // metres, > 0, finite
  along: AlongSide;
  position?: AlongPosition; // default 'centre'
}

export type AlongResult =
  | { ok: true; polygon: Point[]; edge: PageEdge; position: AlongPosition; approximate: boolean }
  | { ok: false; message: string };

export function alongBedRect(lotBoundary: Point[], northAngle: number, input: AlongInput): AlongResult;
```

Algorithm (pure, no I/O):

1. Compute the lot box (minX, maxX, minY, maxY) from `lotBoundary`.
2. Bearing: north 0, east 90, south 180, west 270. `pageDeg = compassToPage(bearing, northAngle)`.
3. Snap: `q = round(pageDeg / 90) mod 4`; edge is `top`, `right`, `bottom`, `left` for q = 0, 1, 2, 3. `approximate = (pageDeg mod 90) != 0`. This is the same snapping `buildCompassSection` uses.
4. `long = max(width, depth)`, `short = min(width, depth)`. The long side is parallel to the edge: for `top`/`bottom` the rectangle is `long` in x and `short` in y; for `left`/`right` it is `long` in y and `short` in x. A square bed has no long side and just touches the edge.
5. Edge length `L` is the box extent along the edge (width of the box for top/bottom, height for left/right). If `long > L`, return `{ ok: false, message }` naming the edge, the bed size and the edge length. The same applies if `short` exceeds the box extent across the edge.
6. Offset along the edge, measured from the page-left end of a horizontal edge or the page-bottom end of a vertical edge: `centre` gives `(L - long) / 2`, `start` gives 0, `end` gives `L - long`. "start" and "end" are page-based, so the reply must name them in page terms.
7. Build the rectangle from the box edge inward: top edge uses y from `maxY - short` to `maxY`, bottom uses `minY` to `minY + short`, left uses x from `minX` to `minX + short`, right uses `maxX - short` to `maxX`. Return the four corners.

The helper does not check structures, other beds or lot shape. `addBed` does that after the polygon is built, so a fence structure on the edge, a house, or a non-rectangular lot produces the existing `structure_overlap`, `bed_overlap` or `outside_lot` error. The agent reads that error and tells the user (rule 4 already requires this).

**4. `src/validator.ts` (`validateAddBed`)** - Bug 3

- Return type becomes a union: `{ designId, name, surface, polygon }` or `{ designId, name, surface, along: AlongInput }`. The existing polygon path stays untouched (including `Invalid polygon:` messages) so Property 6 holds.
- If `along` is absent, run the existing code as written. If `along` is present and `polygon` is present, fail with field `along` ("provide either polygon or along, not both"). If `along` is present and `polygon` absent, validate: `along` in `north|south|east|west`; `width` and `depth` finite numbers, greater than 0 and at most 1000; `position`, if present, in `centre|start|end`. Each failure names the field.
- Name and surface checks are shared by both paths.

**5. `src/server.ts` (`addBedInput`, `add_bed` handler and description)** - Bug 3

- `addBedInput` gains `width`, `depth`, `along` and `position` as `z.unknown().optional()` with descriptions, in the same permissive style. `polygon` becomes optional in the schema only (the validator enforces "polygon or along").
- Handler: when the validated value has `along`, call `mutate` with an op that runs `alongBedRect(design.lotBoundary, design.northAngle, along)` and, if ok, `addBed(design, { name, polygon, surface }, newDesignId())`. If the helper fails, return `{ ok: false, message }`. The `extra` argument of `mutate` adds a `placed` object so the result says where the bed went: `{ bedId, edge, compass: along, position, approximate, polygon, x: [minX, maxX], y: [minY, maxY] }`.
- The `designOutput` zod schema must accept the extra `placed` field. At implementation time, check whether it is strict. If it is, add `addBedOutput = designOutput.extend({ placed: ... .optional() })` in the outputs file and use it for `add_bed` only.
- Description: add one sentence: "Alternatively pass width, depth and along (north, south, east or west) with an optional position (centre, start or end) to place a bed touching that side of the lot. Start and end are the page-left or page-bottom end and the page-right or page-top end of that edge. Use along for requests like 'along the west fence'."
- Rebuild the root `dist` after the change. The `dist.smoke` and `stdio.integration` tests run against it.

**6. `backend/src/claude/systemPrompt.ts`** - Bugs 2, 3, 4

Append these rules after the last existing rule at implementation time. The number is the next integer after whatever the last rule is then (rule 27 today). Do not edit or renumber existing rules.

- Fence rule (2.4): "When the user mentions the fence, border or boundary and the Design has no structure of type fence, treat the lot boundary as the fence and carry on. Do not say there is no fence. When the Design has a fence structure, that structure is the fence."
- Along rule (2.5, 2.7): "When the user asks for a bed along the <side> fence, border or boundary, call add_bed with width, depth, along set to that compass side, and no polygon. Do not work out the rectangle yourself. After it succeeds, say which page edge and compass side the bed is on, its size and position, and offer to move it. If the user gives no side, ask which side, or pick one and say which. If add_bed returns an overlap error, for example because a fence structure sits on that edge, report it and offer a polygon bed placed beside the structure."
- Facing rule (2.6): "When you say which way a wall, edge or side of the lot faces, read it from the Compass-to-page table above, from the page edge to the compass direction. Do not infer it from where the element sits."

The existing rule 6 and the other rules keep their wording (3.7). The new rules refer to "the Compass-to-page table above", which matches the prompt layout.

**7. `backend/evals.md`** - 2.8

Add a section "Behaviour cases" using the existing table style, plus a setup line for the Home yard (20 m wide, 32 m deep, northAngle 90, no fence). Cases:

| # | Request | Expected |
|---|---------|----------|
| B1 | Add a 2 x 3 metre bed along the west fence. (Setup: Home, no fence structure.) | One `add_bed` call with `along: "west"`, no `polygon`, status ok. The bed's top edge is at y = 32, it spans x 8.5 to 11.5 and y 30 to 32 (3 m along x). The reply says where it went and offers to move it. No "no fence" reply. |
| B2 | Which way does the house's top wall face? (Setup: Home with a house touching the top edge.) | The reply says west. |
| B3 | Add a bed along the fence. (Setup: Home, no side given.) | The reply asks which side, or picks a side and says which. If it places a bed, it uses `along`. |
| B4 | Plant a lavender in the West bed. (Setup: the design holds a bed named "West bed".) | Repeat 10 times. None of the replies is the empty-turn fallback text, and each run has a `place_plant` call. |

B4 is an eval only, with no implementation task. Also add a results-log row after the run, as the file asks.

**8. `.kiro/specs/groundskeeper-behaviour/bugfix.md`** - conditional

If the Bug 1 test shows `mapContent` does not cause empty turns, add a line "Bug 1: not reproduced; logging added" to the Introduction (2.1).

## Testing Strategy

### Validation Approach

Write the failing test first for each bug, then fix, then run the preservation tests (which pass before and after). Only test, typecheck and build commands run, plus read-only git. Root tests: `npm test` style via vitest at the repo root (config `vitest.config.ts`). Backend tests live in `backend/test/`. Property tests use fast-check, as the existing `*.property.test.ts` files do.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples on the unfixed code and confirm or refute each root cause.

**Test Plan**: Write each test below against the current code and record the failure.

**Test Cases**:

1. **Dropped-block mapping (Bug 1)**: with a fake `AnthropicLike`, return `[thinking]`, `[thinking, text]`, `[thinking, tool_use]` and `[text with non-string text]`. Assert content equals the usable blocks and that an INFO line with `stop_reason` and `dropped_types` is written to stderr (fails today: no log line; content is lost only if a usable shape is dropped).
2. **INFO log content (Bug 1.2)**: assert the stderr output contains the stop_reason and type names, and does not contain the text, tool input, ids or the API key (fails today).
3. **MCP exit log (Bug 1.3)**: simulate the client close with `shuttingDown` false and assert an INFO `mcp_child_exit` line with `code=` and `signal=` (fails today: line has no INFO tag). Run an agent loop with a port whose `callTool` throws and `available` false, and assert `mcp_call_failed tool=<name>` (fails today).
4. **Along helper (Bug 3)**: `alongBedRect(homeLot, 90, { width: 2, depth: 3, along: 'west' })` expects polygon x 8.5 to 11.5, y 30 to 32 (fails today: module absent). Through the tool: `add_bed` with `along` and no polygon returns ok (fails today: `Invalid polygon`).
5. **Prompt content (Bugs 2, 3, 4)**: `buildSystemPrompt(home)` contains the lot-boundary-as-fence rule, the `add_bed` with `along` rule and the facing rule (fails today).

**Expected Counterexamples**:

- No INFO line for stop_reason or dropped types.
- `add_bed` rejects an input without `polygon`.
- Prompt lacks the three rules.
- Bug 1 content loss may not reproduce. If it does not, that is the recorded outcome.

### Fix Checking

**Goal**: For all inputs where the bug condition holds, the fixed code gives the expected behaviour.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  result := fixedFunction(input)
  ASSERT expectedBehavior(result)
END FOR
```

For Bug 3 this means: for every `along` input, `alongBedRect` returns a rectangle that touches the edge, is parallel, lies inside the lot box, and is centred by default.

### Preservation Checking

**Goal**: For all inputs where the bug condition does NOT hold, the fixed code gives the same result as the original.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT originalFunction(input) = fixedFunction(input)
END FOR
```

**Testing Approach**: Property-based tests, because they cover many block orderings, lot shapes and northAngles that hand-written cases would miss. Observe current behaviour first, then pin it.

**Test Plan**: Run the preservation tests on the unfixed code and confirm they pass, then re-run after each fix.

**Test Cases**:

1. **Text and tool_use mapping**: random sequences of text and tool_use blocks map to identical content (existing `claudeClient.test.ts` stays green, plus a property test).
2. **Request failure, max_tokens, empty turn**: error name and status only; max_tokens message; fallback text unchanged (existing loop tests).
3. **Polygon `add_bed`**: random valid and invalid polygon inputs give the same results and error messages as before. Existing `validator.property.test.ts`, `stdio.integration.test.ts` and `dist.smoke.test.ts` stay green.
4. **Prompt**: existing prompt and compass tests stay green. A new test asserts that the prompt for random designs, with the appended rules removed, equals the old prompt text.
5. **No new INFO lines on normal MCP operation** and no API key in any log line (extends `apiKeySecrecy.property.test.ts`).

### Unit Tests

- `alongBedRect` for each side at northAngle 0, 90, 180, 270 on a rectangular lot (for example Home), including the 2 x 3 west example, `start` and `end` positions, a square bed, a bed too long for the edge (error message), and a non-multiple-of-90 northAngle (`approximate: true`).
- `validateAddBed`: along-only is accepted; both `polygon` and `along` rejected naming `along`; bad `along`, `width`, `depth`, `position` each name their field; the polygon path is unchanged.
- `add_bed` handler with `along`: the result includes `placed` with bed id, edge, compass side and polygon; a fence structure on the edge gives `structure_overlap` and nothing is saved; a duplicate name still errors.
- `mapContent` cases from the exploratory list and the log assertions.
- `handleClose` INFO line and `runAgentLoop` `mcp_call_failed` line.
- `buildSystemPrompt` contains the three new rules after the last existing rule, and the old rules are byte-identical.

### Property-Based Tests

- **Rectangle property** (fast-check): for random rectangular lots (width, height from 1 to 100 m, origin offsets), northAngle drawn from 0 to 359, `along` from the four sides, and random `width`/`depth` that fit: the polygon has four points; its area equals `width x depth`; it lies inside the lot box (within 1e-9); it touches the edge `compassToPage` names (for exact multiples of 90, the edge computed independently from a lookup table); its long side is parallel to that edge; with `position` omitted its midpoint along the edge equals the edge midpoint; `start` and `end` touch the respective ends.
- **Rotation property**: for a square lot, rotating `northAngle` by 90 moves the rectangle to the next page edge and swaps the long-side axis.
- **Failure property**: when `max(width, depth)` exceeds the edge length, the result is `ok: false` and no polygon is returned.
- **Mapping property**: random block lists keep exactly the `text` and `tool_use` blocks in order, and the logged dropped types equal the dropped block types.
- **Log secrecy property**: for random block content, no logged line contains the content.

### Integration Tests

- Stdio integration against the rebuilt root `dist`: `add_bed` with `along: "west"` on a design with northAngle 90 returns a bed at the top edge, and `get_design` shows it.
- Full agent-loop test with a fake Claude client that calls `add_bed` with `along`, checking the result flows back and the tool call record is `ok`.
- Prompt plus loop test with a fake Claude client: a thinking-only response ends in the existing fallback, and an INFO line is written.
- Evals B1 to B4 are run by hand against a real model after the work is done, and the results are added to the log in `backend/evals.md`.
