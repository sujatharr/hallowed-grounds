# Bugfix Requirements Document

## Introduction

Asking the Groundskeeper "Add a path linking beds to the house and add another bed" produced an empty assistant bubble with no text and no steps. The frontend stored that empty reply, so every later request in the same conversation failed with 400 `messages[N] is invalid: role must be "user" or "assistant" and content a string of 1 to 20000 characters`. The same investigation found two further defects on the tool side: a path that touches or overlaps a bed or the house may be rejected by the MCP validator, and `place_plant` saves the plant but returns an output-format error, which the chat shows as a red ✗ step.

Four defects are covered:

1. The backend can return an empty or unhelpful reply (empty text, truncated response, terse round-limit message).
2. The frontend stores and re-sends an empty reply, which breaks the whole conversation.
3. The MCP validator may reject a path that touches or overlaps beds or the house (to be confirmed by a test).
4. `place_plant` returns an output-format error although the design is saved.

### Root-cause analysis

**Defect 1 (empty reply).** In `backend/src/agent/loop.ts`, when a response has no `tool_use` blocks the final text is the joined text blocks, which can be `""`. `backend/src/claude/client.ts` sets `MAX_TOKENS = 1024` and `mapContent` drops the SDK `stop_reason`, so `ClaudeResponse` (`backend/src/claude/types.ts`) carries only `content`. The likely cause is that large polygon `tool_use` inputs hit the 1024 token cap, so the response was truncated and had no usable text or tool call. This is not yet confirmed by a log. The stop-reason logging added by this fix will confirm it. `backend/src/routes/chat.ts` returns `200 {reply, toolCalls, design}` without checking the reply, and loop exceptions already map to 502 "The Claude request failed".

**Defect 2 (broken chat).** In `frontend/src/chat/conversation.ts` the `receive_reply` reducer stores `content` as is, and `toWireMessages` maps `{role, content}` with no filtering. `frontend/src/chat/useChat.ts` builds the POST body with `toWireMessages([...state.messages, userMessage])`. The backend validator in `backend/src/validation/chatRequest.ts` correctly rejects blank content, so one blank assistant message poisons every later request.

**Regression verdict for defect 2: this is NOT a regression from haunted-ui task 4.2.** `git diff 1f16c2c 115587d` shows that before 4.2 the reducer stored `response.reply` as is and `useChat` sent `[...state.messages, userMessage]`. Task 4.2 only wrapped that in `toWireMessages`, which strips `toolCalls`. Neither version filtered empty content, so the defect existed before 4.2.

**Defect 3 (path validator).** `addStructure` in `src/operations.ts` rejects any non-enclosure structure whose polygon shares interior area with a bed (`bed_overlap`) and any obstacle that overlaps another obstacle such as the house (`structureObstacleOverlapWarning`). The only `path` exemption today is for enclosures. A path that links beds to the house will touch or overlap them, so it is expected to be rejected. This is read from the code and is not yet proven. Task 1 adds a test that adds such a path through the MCP server. If the test shows the path is accepted, this defect is recorded here as "not reproduced" and the test is kept as a preservation test.

**Defect 4 (`place_plant` output error).** `place_plant` returns the design merged with `warnings`, and registers `placePlantOutput = { ...DesignSchema.shape, warnings: z.array(WarningSchema) }`. The MCP SDK client validates `structuredContent` against the declared output schema and returns an error when it does not match, even though `mutate` has already saved the design. The existing `src/server.outputSchema.test.ts` passes for the arguments it uses (`chives`, `vietnamese_mint`), so the mismatch is triggered by some other input or output shape. The exact mismatch (extra or missing field, wrong shape, or `structuredContent` versus schema) is not yet identified. Task 1 adds a test that calls every registered tool and finds it.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the model's response has no `tool_use` blocks and its text is empty or whitespace THEN the system returns `200` with `reply: ""` and the chat shows an empty assistant bubble.

1.2 WHEN the model's response stops with `stop_reason` `"max_tokens"` THEN the system drops the stop reason, may execute a truncated `tool_use` block or return no usable text, logs nothing about why, and the 1024 token cap makes this likely for large polygon inputs.

1.3 WHEN the agent loop reaches the round limit THEN the system replies "I reached the Round_Limit of N Rounds before finishing, so I stopped here.", which is jargon and does not tell the user what was done.

1.4 WHEN the backend returns a blank reply and the user sends another message THEN the frontend stores the blank assistant message and sends it, and the backend answers every later request with 400.

1.5 WHEN an assistant message has blank content THEN the chat panel renders an empty assistant bubble.

1.6 WHEN a path polygon touches or overlaps a bed or the house THEN the system may reject `add_structure` with `type: "path"` (`bed_overlap` or a structure overlap warning). To be confirmed by the Task 1 test.

1.7 WHEN `place_plant` succeeds in saving a plant THEN the system returns an output-format error, and the chat shows a red ✗ step although the design changed.

### Expected Behavior (Correct)

2.1 WHEN the final model text is empty or whitespace THEN the system SHALL reply with a plain fallback sentence that mentions the steps taken, and the reply SHALL never be empty or whitespace and SHALL be at most 20000 characters. `chat.ts` SHALL apply the same guard as defence in depth.

2.2 WHEN a response stops with `stop_reason` `"max_tokens"` THEN the system SHALL keep the stop reason on `ClaudeResponse.stopReason`, SHALL NOT execute that response's `tool_use` blocks, SHALL reply "My reply was cut off — try asking for one thing at a time", and SHALL return the tool calls made so far. `MAX_TOKENS` SHALL be 4096. The system SHALL log one INFO line per chat turn with the stop reason, round count and tool-call count, and never message content or keys, using a minimal INFO-level helper in `backend/src/log.ts`.

2.3 WHEN the agent loop reaches the round limit THEN the system SHALL reply "I ran out of steps before finishing — here's what I did so far: …" listing the tool calls, and SHALL return every tool call made.

2.4 WHEN a reply is blank THEN the frontend reducer SHALL store an exported plain fallback text and keep the `toolCalls`. `toWireMessages` SHALL never emit blank content: a blank assistant message becomes the fallback, blank user messages are dropped, and content is clamped to 20000 characters. A new message after an empty reply SHALL send a valid request.

2.5 WHEN an assistant message has blank content THEN the chat panel SHALL show the fallback text plus the steps summary, never an empty bubble.

2.6 WHEN a path polygon touches or overlaps a bed or the house, and lies inside the lot THEN `add_structure` SHALL accept it. The other rules, such as staying inside the lot, duplicate names, and non-path overlap rules, SHALL stay as they are.

2.7 WHEN `place_plant` succeeds THEN the system SHALL return a result whose `structuredContent` validates against the declared output schema, and the design SHALL be saved exactly once. Every registered tool SHALL validate its successful result against its declared output schema.

2.8 WHEN the model call fails THEN the system SHALL continue to return the existing 502 "The Claude request failed" and never an empty 200.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the model replies with non-blank text and no tool calls THEN the system SHALL CONTINUE TO return that text unchanged as the reply.

3.2 WHEN the model makes tool calls and finishes within the round limit with `stop_reason` other than `"max_tokens"` THEN the system SHALL CONTINUE TO execute them in order, record `ok` or `error` status, and return the final text and tool calls.

3.3 WHEN a tool call names a `design_id` other than the conversation's design THEN the system SHALL CONTINUE TO refuse it with the existing error result, and tools outside the allowlist SHALL CONTINUE TO be refused.

3.4 WHEN a request is malformed, the design is missing, the MCP server is unavailable, or the lookup or model call fails THEN the system SHALL CONTINUE TO return 400, 404, 503 and 502 as before.

3.5 WHEN a chat message has non-blank content of 1 to 20000 characters THEN the frontend SHALL CONTINUE TO store and send it with its role and content unchanged.

3.6 WHEN a response arrives after a conversation reset THEN the frontend SHALL CONTINUE TO discard it using the conversation counter, and the Step_Summary SHALL CONTINUE TO render as before for non-blank replies.

3.7 WHEN a structure other than a path overlaps a bed, an obstacle, or an enclosure, or any polygon lies outside the lot THEN `add_structure` SHALL CONTINUE TO reject it with the same messages. Enclosure rules SHALL CONTINUE TO behave as before.

3.8 WHEN any tool other than `place_plant` is called with valid arguments THEN the system SHALL CONTINUE TO return the same structured result, and `place_plant` failures (unknown bed, unknown plant, outside bed, overlap) SHALL CONTINUE TO return the same error results.

### Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type ChatTurn | StructureInput | ToolCall
  OUTPUT: boolean

  RETURN (X is ChatTurn AND finalModelText(X) is blank AND no tool_use in final response)
      OR (X is ChatTurn AND X.stopReason = "max_tokens")
      OR (X is ChatTurn AND X.roundLimitReached)
      OR (X is ChatTurn AND X.history contains a blank assistant message)
      OR (X is StructureInput AND X.type = "path" AND insideLot(X) AND touchesOrOverlaps(X, beds ∪ house))
      OR (X is ToolCall AND X.tool = "place_plant" AND validArgs(X) AND outputInvalid(X))
END FUNCTION
```

```pascal
// Property: Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  result ← F'(X)
  ASSERT reply(result) is non-blank AND length(reply(result)) <= 20000
     AND (X.stopReason = "max_tokens" ⇒ no tool_use executed AND reply is the cut-off sentence)
     AND (X.history blank ⇒ request body has only valid messages)
     AND (X is path StructureInput ⇒ result.ok)
     AND (X is place_plant ToolCall ⇒ structuredContent validates AND design saved once)
END FOR

// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT F(X) = F'(X)
END FOR
```

## Task 1 Results: Bug Condition Exploration (run on UNFIXED code)

Tests written and run before any fix. No source code was changed.

| Bug | Test file | Result on unfixed code | Expected? |
| --- | --- | --- | --- |
| 1 Backend blank or unhelpful reply | `backend/test/emptyReply.test.ts` | 7 of 8 tests FAIL (the 502 test passes, as it should: it checks preserved behaviour 2.8) | Yes |
| 2 Frontend stores and sends blank reply | `frontend/src/chat/emptyReply.test.ts`, `frontend/src/chat/ChatPanel.test.tsx` (new test at the top of the file) | 4 of 4 new tests FAIL | Yes |
| 3 Path rejected when overlapping a bed or the house | `src/server.pathTouching.test.ts` | 1 of 3 FAILS (overlap case). Edge-touching path passes. Path outside the lot is rejected as it should be. | Yes (partly, see below) |
| 4 `place_plant` output-format error | `src/server.everyTool.outputSchema.test.ts` | All 5 tests PASS | **No, unexpected pass** |

### Bug 1 counterexamples (backend)

- Model returns `[]`, `""` or `"   \n "` with no tool use: the route answers `200` with `reply: ""` (length 0).
- Response with `stopReason: "max_tokens"` and a `tool_use`: the truncated `add_bed` call is executed (2 `add_bed` calls reach MCP, expected 1) and no cut-off sentence is returned.
- Round limit: reply is `"I reached the Round_Limit of 8 Rounds before finishing, so I stopped here."`, not the plain-words "I ran out of steps before finishing — here's what I did so far: …".
- No INFO log line is written for a turn (0 lines, expected 1).
- `AnthropicClaudeClient` sends `max_tokens: 1024` (expected 4096) and `ClaudeResponse` has no `stopReason`.
- Model call failure returns 502 today. That test passes and is a preservation check for 2.8.

### Bug 2 counterexamples (frontend)

- Reducer receives `reply: ""` and the user sends a new message: `toWireMessages` returns the blank assistant message with `content: ""`. A blank content string is exactly what the backend validator rejects with 400.
- Reducer stores `content: "  "` as is, with no fallback.
- Property test counterexample after shrinking: `[{"role":"user","content":""}]` gives a wire list with an empty content. Over-long content (over 20000 characters) is also passed through unclamped.
- `ChatPanel` renders an assistant bubble whose `.chat-panel__text` paragraph is empty for a blank reply with tool calls.

### Bug 3 outcome (path validator): reproduced for overlap

- Path `rect(5,5,13,13)` that overlaps the bed `rect(2,2,6,6)` and reaches the house `rect(12,12,18,18)` is rejected: `Structure overlaps bed "Bed"; structure not added.` (`bed_overlap` from `addStructure`). The bed check runs first, so the house overlap message is not reached in this input. The same code path, `structureObstacleOverlapWarning`, applies to the house and is still to be covered by the fix-time test on a path that overlaps only the house.
- A path that only shares an edge or corner with the bed and the house (`rect(6,6,12,12)`) is already accepted, because `sharesInterior` ignores boundary contact. So paths that merely touch are fine. Only paths with shared interior area are rejected.
- A path outside the lot is still rejected (kept as a preservation check).

### Bug 4 outcome (`place_plant` output schema): NOT reproduced at the MCP level

The mismatch named in the root-cause analysis was not found. Every check passed on unfixed code:

- `place_plant` was called through the real MCP SDK `Client` (in memory) for every plant in `src/plants/catalogue.json`, in three designs: no pets, `has_pets: true`, and `has_pets: true` with a house, an enclosure over the bed and a path. Every result was a success and every `structuredContent` validated against the schema advertised by `listTools`. No field was missing, extra or of the wrong type.
- `place_plant` called `store.save` exactly once (spy count 1).
- Every tool that declares an output schema has a conformance case in the existing `src/server.outputSchema.test.ts` and in the new file.
- `backend/test/mcp.realServer.integration.test.ts` (backend MCP client over stdio against `dist/index.js`) also passes, including two `place_plant` calls.

Field-level result: expected and actual schema agree for `place_plant` (`DesignSchema.shape` plus `warnings: WarningSchema[]`). Hypotheses 5 (warning field or kind missing from `WarningSchema`, design field absent or stricter in `DesignSchema`, `structuredContent` versus text content) are not supported by any input tried.

Remaining candidates that Task 1 did not cover, to check before deciding about sub-task 3.5:

1. A stale or differently built `dist/` server in the user's run, or a design file on disk created by an older version (extra or missing fields).
2. A `place_plant` input outside the catalogue and layouts tried, for example an unusual lot or bed shape, or a design already holding placements from earlier turns.
3. The red ✗ came from a different cause (for example a failed placement such as `outside_bed` or `overlap`, which is an error result by design, not an output-format error).

Because the Bug 4 test passes on unfixed code, it is kept as a preservation test (every tool conforms, `place_plant` saves once) and sub-task 3.5 needs a decision from the user.
