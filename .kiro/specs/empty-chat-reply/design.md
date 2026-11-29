# Empty Chat Reply Bugfix Design

## Overview

A chat turn can end with an empty assistant reply. The likely trigger is a response truncated at `max_tokens = 1024` while writing a large polygon `tool_use`. The frontend then stores and re-sends the blank message, so every later request fails with 400. The same investigation covers two tool-side defects: the MCP validator may reject paths that touch beds or the house, and `place_plant` saves the plant but returns an output-format error.

The fix has four parts:

1. Backend: keep `stop_reason`, log one INFO line per turn, raise `MAX_TOKENS` to 4096, stop executing tools from truncated responses, give plain-words round-limit and cut-off replies, and never return a blank reply.
2. Frontend: never store, render, or send a blank message.
3. MCP validator: let paths touch or overlap beds and the house (only if the test proves rejection).
4. MCP `place_plant`: make its result match its declared output schema, proven by a test that covers every registered tool.

Each part starts with a failing test written against the unfixed code.

## Glossary

- **Bug_Condition (C)**: The input conditions listed in `isBugCondition` below.
- **Property (P)**: The behaviour required for those inputs: a non-blank bounded reply, a valid request body, an accepted path, a schema-valid `place_plant` result.
- **Preservation**: Behaviour for all other inputs, which must not change.
- **runAgentLoop**: Function in `backend/src/agent/loop.ts` that drives model rounds and tool calls.
- **handleChat**: Function in `backend/src/routes/chat.ts` that validates the request, runs the loop and returns `200 {reply, toolCalls, design}`.
- **AnthropicClaudeClient**: Class in `backend/src/claude/client.ts`. `MAX_TOKENS` and `mapContent` live there.
- **ClaudeResponse**: Type in `backend/src/claude/types.ts`. Currently has only `content`.
- **receive_reply / toWireMessages**: The reducer case and the wire mapper in `frontend/src/chat/conversation.ts`.
- **addStructure**: Function in `src/operations.ts` that validates and adds a structure.
- **placePlantOutput**: Output schema in `src/outputSchemas.ts`, registered in `src/server.ts`.
- **Blank**: Empty or whitespace-only string.

## Bug Details

### Bug Condition

The bug manifests in four places. In the backend, a model response with no tool calls and blank text, a `max_tokens` stop, or a round-limit stop produces an empty or unhelpful reply. In the frontend, a blank assistant message in history is stored, rendered, and sent. In the MCP server, `addStructure` may reject a path that shares interior area with a bed or the house, and `place_plant` returns a result that does not validate against `placePlantOutput`.

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X of type ChatTurn | StructureInput | ToolCall
  OUTPUT: boolean

  RETURN (X is ChatTurn AND blank(finalModelText(X)) AND noToolUse(X.finalResponse))
      OR (X is ChatTurn AND X.stopReason = "max_tokens")
      OR (X is ChatTurn AND X.roundLimitReached)
      OR (X is ChatTurn AND X.history contains an assistant message with blank content)
      OR (X is StructureInput AND X.type = "path" AND insideLot(X.polygon)
          AND sharesInteriorOrTouches(X.polygon, beds ∪ houseStructures))
      OR (X is ToolCall AND X.tool = "place_plant" AND validArguments(X)
          AND NOT validatesAgainst(placePlantOutput, resultOf(X)))
END FUNCTION
```

### Examples

- Model returns `[]` or `[{text: "  "}]` with no tool use. Actual: `200 {reply: ""}`. Expected: a non-blank fallback that mentions the steps taken.
- Model returns `stop_reason: "max_tokens"` with a half-written `add_structure` tool_use. Actual: the call may run or the reply is blank. Expected: no tool executed and the reply "My reply was cut off — try asking for one thing at a time".
- The model uses 8 rounds. Actual: "I reached the Round_Limit of 8 Rounds…". Expected: "I ran out of steps before finishing — here's what I did so far: …" followed by the tool calls.
- History is `[user, assistant "", user]`. Actual: the POST body contains `content: ""` and the backend answers 400. Expected: the body contains only valid messages.
- `add_structure` with `type: "path"` over a bed corner and the house wall. Actual (expected from code reading): rejected with `bed_overlap` or an overlap warning. Expected: accepted.
- `place_plant` with valid arguments. Actual: error result while the design file changed. Expected: schema-valid result and one save.
- Edge case: a path outside the lot is still rejected.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Non-blank replies pass through unchanged, with their tool calls and statuses.
- The `design_id` guard and the tool allowlist behave as before.
- 400, 404, 502 and 503 mapping behaves as before. A model call failure is still 502.
- Stale-response discard in the frontend, and Step_Summary rendering for non-blank replies, behave as before.
- Non-path structures keep every overlap rule. Paths keep the lot, duplicate-name and height rules, and the existing enclosure behaviour.
- Every tool other than `place_plant` returns the same results.

**Scope:**
Inputs that do not meet `isBugCondition` are unaffected. This includes normal replies, normal tool runs, valid non-blank history, non-path structures, and all other tools.

## Hypothesized Root Cause

1. **Token cap truncation**: `MAX_TOKENS = 1024` is too small for large polygon inputs, and `mapContent` discards `stop_reason`, so the loop cannot tell a truncated response from a finished one. A truncated response yields no usable text or tool call.
2. **No reply guard**: `runAgentLoop` returns the joined text blocks unchecked, and `handleChat` returns `loopResult.finalText` unchecked. The round-limit message names an internal term and omits the work done.
3. **No frontend guard**: `receive_reply` and `toWireMessages` pass content through. `ChatPanel` renders content directly. This predates haunted-ui task 4.2 (see bugfix.md).
4. **Path exemption missing**: `addStructure` exempts `path` only against enclosures. Beds (`bed_overlap`) and obstacles (`structureObstacleOverlapWarning`) have no path exemption. To be confirmed by test. If the test passes on unfixed code, this cause is refuted.
5. **Output shape mismatch for `place_plant`**: `mutate` merges `{ warnings }` into the design, and the schema is `DesignSchema.shape` plus `warnings`. The mismatch is not yet found. Candidates are a warning field or kind missing from `WarningSchema`, a design field present at runtime but absent or stricter in `DesignSchema` (for example enclosure or structure fields), or `structuredContent` and the text content disagreeing. The every-tool test identifies it before the fix.

## Correctness Properties

Property 1: Bug Condition - Replies are never blank, requests are never invalid, paths and place_plant work

_For any_ input where the bug condition holds (isBugCondition returns true), the fixed code SHALL return a non-blank reply of at most 20000 characters (cut-off sentence on `max_tokens` with no tool executed, "ran out of steps" sentence listing every tool call at the round limit, a fallback mentioning the steps on blank text), SHALL keep the frontend request body free of blank messages and clamped to 20000 characters, SHALL accept a path that touches or overlaps a bed or the house inside the lot, and SHALL return a schema-valid `place_plant` result with the design saved exactly once.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8**

Property 2: Preservation - Existing behaviour is unchanged

_For any_ input where the bug condition does NOT hold (isBugCondition returns false), the fixed code SHALL produce the same result as the original code, preserving normal replies, tool calls and statuses, the design_id guard, the 400/404/502/503 mapping, the stale-response guard, Step_Summary rendering, non-path overlap rules, and the results of all tools other than `place_plant`.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8**

## Fix Implementation

### Changes Required

Assuming the root causes above hold:

**Backend** (`backend/src/`)

1. `claude/types.ts` and `claude/client.ts`: add `stopReason?: string` to `ClaudeResponse`, read `stop_reason` in `send` (the `AnthropicLike` return type gains `stop_reason?`), and set `MAX_TOKENS = 4096`.
2. `log.ts`: add `logInfo(...)` that writes `[groundskeeper-backend] INFO …` to stderr with the same swallow-on-failure behaviour. It accepts only primitive fields so message content and keys cannot be passed by accident.
3. `agent/loop.ts`:
   - Add `stopReason` and `rounds` to `AgentLoopResult` (extend `agent/types.ts`).
   - When a response has `stopReason === "max_tokens"`, return the cut-off reply before running its tool_use blocks, with the tool calls so far.
   - Replace `roundLimitMessage` text with the plain-words message that lists each tool call (name and status). Keep the function name so callers and tests stay simple.
   - When final text is blank, return a fallback that mentions the steps taken (or "I did not make any changes" when there are none).
   - Clamp to 20000 characters.
4. `routes/chat.ts`: after the loop, log one INFO line (`stop_reason`, `rounds`, `tool_calls`). Apply a guard that replaces a blank reply with the fallback and truncates to 20000 characters. Loop exceptions still return 502.

**Frontend** (`frontend/src/chat/`)

5. `conversation.ts`: export `EMPTY_REPLY_FALLBACK`, a plain sentence. `receive_reply` stores the fallback when content is blank and keeps `toolCalls`. `toWireMessages` drops blank user messages, turns blank assistant content into the fallback, and clamps content to 20000 characters. `useChat.ts` needs no change because it already calls `toWireMessages`.
6. `ChatPanel.tsx`: render the fallback text when an assistant message is blank, plus the existing steps summary. Colours stay `var(--name)` only. No import from outside `frontend/`.
7. `toWireMessages.property.test.ts`: restrict the existing exact-preservation property to non-blank content under 20000 characters, and add the blank and over-length properties.

**MCP root** (`src/`)

8. `operations.ts` `addStructure`: skip the bed overlap check for `type === "path"`, and skip the obstacle overlap check when the new structure is a path. Keep the lot containment, duplicate name and enclosure rules. If the Task 1 test shows paths are already accepted, make no change and keep the test as preservation.
9. `place_plant` mismatch: after the Task 1 test names the mismatch, fix the schema (`outputSchemas.ts` or `schema.ts`) or the result shape (`server.ts`), whichever disagrees with the actual design. Do not loosen the schema to accept anything. Confirm the design is saved once (one `store.save`).
10. `server.outputSchema.test.ts` (or a new file): add the every-tool test described below.

## Testing Strategy

### Validation Approach

First write tests that fail on unfixed code and show the counterexamples. Then apply the fixes and confirm the same tests pass, and that the existing suites (root 477, backend 255, frontend 422) still pass.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples before the fix and confirm or refute the root causes.

**Test Plan**: Fake `ClaudeClientPort` and `McpClientPort` for the backend, reducer and `ChatPanel` render tests for the frontend, and the real MCP SDK `Client` over `InMemoryTransport` against `createServer` for the root tests, as in `src/server.errorCode.test.ts`.

**Test Cases**:
1. **Blank final text** (`backend/test`): fake model returns blank text and no tool use. Assert the route reply is non-blank (fails on unfixed code).
2. **max_tokens** (`backend/test`): fake response has `stopReason: "max_tokens"` and a `tool_use`. Assert the tool is not called, the cut-off sentence is returned, and prior tool calls are kept. Also assert `AnthropicClaudeClient` forwards `stop_reason` and sends `max_tokens: 4096` (fails on unfixed code).
3. **Round limit** (`backend/test`): assert the "I ran out of steps before finishing — here's what I did so far:" text and that all tool calls are returned (fails on unfixed code).
4. **Frontend empty reply** (`frontend/src/chat`): reducer with a blank reply, then `toWireMessages` after a new user message. Assert every message has a valid role and 1 to 20000 non-blank characters. A `ChatPanel` test asserts no empty assistant bubble (fails on unfixed code).
5. **Path touching beds and house** (root): add house and bed through the MCP server, then `add_structure` with a path overlapping both. Assert success. If it passes on unfixed code, the cause is refuted and the test becomes a preservation test.
6. **Every tool output schema** (root): call every registered tool with valid arguments through the SDK client, validate each successful result against its declared output schema, fail if a tool with an output schema has no case, and assert `place_plant` saves exactly once. Must fail for `place_plant` before the fix.

**Expected Counterexamples**:
- `reply: ""` in a 200 response.
- A `tool_use` executed after a `max_tokens` stop.
- A request body containing `content: ""`.
- `add_structure` returns `isError` with a bed or structure overlap message for a path.
- `place_plant` returns an output validation error naming the failing field.

### Fix Checking

**Goal**: For all inputs where the bug condition holds, the fixed code gives the expected behaviour.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  result := fixed(input)
  ASSERT expectedBehavior(result)
END FOR
```

where
```
FUNCTION expectedBehavior(result)
  RETURN nonBlank(result.reply) AND length(result.reply) <= 20000
     AND (stopReason = "max_tokens" ⇒ noToolExecuted AND reply = cutOffSentence)
     AND (roundLimit ⇒ reply lists every tool call AND all tool calls returned)
     AND (historyHadBlank ⇒ allWireMessagesValid)
     AND (pathTouchesBedOrHouse ⇒ result.ok)
     AND (placePlant ⇒ validatesAgainst(outputSchema) AND saveCount = 1)
END FUNCTION
```

### Preservation Checking

**Goal**: For all inputs where the bug condition does not hold, the fixed code matches the original.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT original(input) = fixed(input)
END FOR
```

**Testing Approach**: Property-based tests with fast-check, written first on unfixed code. They cover generated non-blank text and tool sequences, non-blank wire messages, non-path structures against beds, obstacles and enclosures, and every other tool's output.

**Test Cases**:
1. **Normal reply**: non-blank text with no tool calls returns unchanged with an empty tool call list.
2. **Tool sequence**: tool calls within the round limit run in order with the same statuses, and the design_id guard and allowlist still refuse as before.
3. **Route mapping**: 400, 404, 502 and 503 cases return the same bodies.
4. **Wire messages**: non-blank content under 20000 characters keeps role and content exactly.
5. **Stale guard and Step_Summary**: existing tests continue to pass.
6. **Structure rules**: non-path structures over beds, obstacles and enclosures are rejected as before, and a path outside the lot is rejected.
7. **Other tools**: all tools except `place_plant` return schema-valid results as before.

### Unit Tests

- `AnthropicClaudeClient` stop reason mapping and `max_tokens` value.
- `logInfo` format and that it never includes message content.
- Loop: blank text, `max_tokens`, round limit, fallback wording.
- `chat.ts` blank-reply guard and 20000 character clamp.
- `receive_reply`, `toWireMessages` (blank assistant, blank user, over-length).
- `addStructure` path cases.

### Property-Based Tests

- Any blank final text produces a non-blank reply of at most 20000 characters.
- Any message list, including blank content, yields a valid wire list: roles valid, content 1 to 20000 non-blank characters.
- Any non-blank content under 20000 characters passes through `toWireMessages` unchanged.
- Any path rectangle inside the lot is accepted regardless of beds and house; any non-path rectangle over a bed is still rejected.

### Integration Tests

- Chat route with a fake model: empty reply, then a follow-up request, both return 200 with non-blank replies.
- Real MCP server through the SDK client: path linking a bed and the house, then `place_plant`, then `get_design`.
- Every-tool schema conformance test (case 6 above).
