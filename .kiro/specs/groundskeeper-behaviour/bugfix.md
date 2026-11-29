# Bugfix Requirements Document

## Introduction

The Groundskeeper agent has four behaviour defects seen in use: intermittent empty turns that return the fallback "I did not have anything to say for that one…", a wrong "there is no fence" answer, a misplaced bed for "along the west fence/border", and a wrong compass description of a house wall. Bugs 2 and 4 are fixed by system-prompt rules (`backend/src/claude/systemPrompt.ts`). Bug 3 is fixed by a server-side bed-placement helper built as part of this fix, which `add_bed` exposes through a new `along` input, plus a prompt rule telling the agent to use it. Bug 1 is fixed in `backend/src/claude/client.ts` and its logging.

Bug 1: not reproduced; logging added

**Sequencing note:** Do not run implementation tasks for this spec until the `plan-visuals` spec has finished. Both specs change the system prompt (plan-visuals adds the `arrange_bed` rule), and the edits must not collide. Writing the requirements and design in the meantime is fine.

**Out of scope:** a `move_item` tool (later feature). Today, centring a bed means deleting and re-creating it with its plants.

**Working constraints for implementation:** write the failing test first for each bug, and add preservation tests for existing behaviour. Run only test, typecheck and build commands, plus read-only git. Do not edit files with PowerShell.

**Bug 1 investigation notes.** Three ordinary requests in a row (for example "plant a lavender on a new bed 2 x 3 on the west side along the fence border") returned the empty-turn fallback with no steps. The max_tokens message never appeared, so it was not the token cut-off. It did not recur after a backend restart. Other spec tasks were building and testing at the time, so a backend running against a half-rebuilt `dist` is a possible but unproven cause. No backend INFO lines were captured. In `mapContent` (`backend/src/claude/client.ts`), only `text` and `tool_use` blocks are kept, and every other block type (for example `thinking`) is silently dropped, so a response made only of other blocks yields empty content. This is a candidate cause to confirm with a test.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the Claude response contains content blocks that are neither `text` nor `tool_use` (for example `thinking`) and no kept block THEN the system maps the response to empty content and the user receives the empty-turn fallback with no steps
1.2 WHEN a response is mapped and blocks are dropped, or a response ends with any stop_reason THEN the system logs neither the stop_reason nor the types of the dropped blocks, so an empty turn cannot be diagnosed
1.3 WHEN the MCP server child process fails or restarts during a turn THEN the system logs nothing at INFO level about it
1.4 WHEN the user mentions the fence, border or boundary and the design has no fence structure THEN the agent replies that there is no fence in the design and does not place the element
1.5 WHEN the user asks for a bed "along the <side> fence/border/boundary" (for example a 2 x 3 m bed on the west side of Home, northAngle 90, west edge y = 32) THEN the agent places it away from the boundary (x 1–3, y 27–30, 2 m off the edge), with its long side pointing into the yard, in a corner, and gives no explanation
1.6 WHEN the agent names which way a wall or page edge faces (for example the house's top edge with northAngle 90) THEN the agent can state the wrong compass direction ("north-facing") instead of the direction from the Compass-to-page table (west)

### Expected Behavior (Correct)

2.1 WHEN the Claude response contains content blocks of types other than `text` and `tool_use` THEN the system SHALL NOT turn a response that carries usable text or tool calls into an empty turn, and SHALL handle blocks that cannot be kept in a way that is covered by a failing-then-passing test using a fake Claude client. If investigation finds that `mapContent` does not cause empty turns, the system SHALL record "not reproduced" for Bug 1 in this document and keep the logging in 2.2 and 2.3
2.2 WHEN a Claude response is mapped THEN the system SHALL log at INFO the stop_reason and the type names of any dropped blocks, and SHALL NOT log block content
2.3 WHEN the MCP server child process fails or restarts mid-turn THEN the system SHALL log the failure or restart at INFO, without secrets or message content
2.4 WHEN the user mentions the fence, border or boundary and no fence structure exists THEN the system prompt SHALL instruct the agent to treat the lot boundary as the fence and proceed
2.5 WHEN the user asks for a bed "along the <side> fence/border/boundary" THEN the system SHALL accept, as an alternative to a polygon, an `add_bed` input of the form `{ width, depth, along: "north"|"south"|"east"|"west", position?: "centre"|"start"|"end" }`. The server SHALL compute the rectangle with a pure helper that uses `compassToPage` to turn the compass side into a page edge, SHALL place the bed touching that lot edge with its long side parallel to the edge, SHALL keep it inside the lot, SHALL default `position` to "centre", and SHALL return where the bed went. The system prompt SHALL instruct the agent to use this input for "along the <side> fence/border/boundary", to state where the bed went, and to offer to move it. The helper SHALL have unit tests and property tests covering: the rectangle lies inside the lot, touches the named edge, has its long side parallel to that edge, and is centred along the edge by default. For Home (northAngle 90, west = top edge y = 32), "add a 2 × 3 m bed along the west fence" SHALL give a bed 3 m along x and 2 m in y, with its top edge at y = 32, centred near x = 10, and the reply SHALL say where it went
2.6 WHEN the agent names which way a wall or edge faces THEN the system prompt SHALL instruct the agent to use the Compass-to-page table (page edge to compass direction). For Home, "which way does the house's top wall face?" SHALL be answered "west"
2.7 WHEN the user asks for "a bed along the fence" with no side given THEN the agent SHALL either ask which side or pick one and say so
2.8 WHEN the work is done THEN `backend/evals.md` SHALL contain eval cases for: the Home west-fence bed (2.5), the house top-wall direction (2.6), the fence request with no side (2.7), and ordinary requests (for example "plant a lavender in the West bed") never producing the empty-turn fallback. The last case is an eval only, not a requirement with its own implementation or test task

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a Claude response contains `text` and `tool_use` blocks THEN the system SHALL CONTINUE TO map them to the same content blocks, in the same order, with the same ids, names and inputs
3.2 WHEN the Claude request fails THEN the system SHALL CONTINUE TO throw `ClaudeClientError` with only the error name and status, never the SDK message
3.3 WHEN a response is cut off by max_tokens THEN the system SHALL CONTINUE TO show the existing max_tokens message and pass the stop reason through
3.4 WHEN a real empty turn happens (no text and no tool calls) THEN the system SHALL CONTINUE TO return the existing fallback message
3.5 WHEN the design contains a fence structure THEN the system SHALL CONTINUE TO treat that structure as the fence, not the lot boundary
3.6 WHEN the user gives an explicit size and position for a bed THEN the system SHALL CONTINUE TO use those values and state any value the agent chose with its unit
3.7 WHEN the system prompt is built THEN it SHALL CONTINUE TO contain the existing rules unchanged in meaning, the Compass-to-page table and the Design_Snapshot, and the existing prompt and compass tests SHALL CONTINUE TO pass. New prompt rules from this spec are appended after the last existing rule at implementation time, without assuming the rule count (the `plan-visuals` spec adds one)
3.8 WHEN the compass table is built for any northAngle THEN the system SHALL CONTINUE TO produce the same page-edge to compass mapping and lot corner coordinates as before
3.9 WHEN the agent places elements by compass direction (evals T1 to T4, P1, P2) THEN the system SHALL CONTINUE TO put them in the correct page quarter
3.10 WHEN the MCP server runs normally THEN the system SHALL CONTINUE TO emit no new INFO log lines for it, and logs SHALL CONTINUE TO exclude API keys and message content
3.11 WHEN `add_bed` is called with a polygon THEN the system SHALL CONTINUE TO behave exactly as before, and the `along` input SHALL NOT change polygon handling
