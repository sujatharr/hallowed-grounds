# Hallowed Grounds: how a request flows

```mermaid
sequenceDiagram
  participant B as Browser (React)
  participant K as Backend (Hono, agent loop)
  participant C as Claude API
  participant M as MCP server (child process)
  participant F as Design files
  B->>K: POST /api/chat (designId + whole conversation)
  K->>M: get_design (for the snapshot)
  M->>F: read design
  M-->>K: design
  K->>C: system prompt + snapshot + compass table, conversation, allowlisted tools
  loop Agent loop, up to the round limit
    C-->>K: tool_use place_plant(design_id, bed, chives)
    Note over K: Checks in code: tool on allowlist? design_id = open design?
    K->>M: place_plant (stdio)
    Note over M: Yard rules: bed exists? inside bed? no overlap?
    M->>F: save design
    M-->>K: tool_result (design + warnings)
    K->>C: tool_result
  end
  C-->>K: final text
  K->>M: get_design (fresh copy)
  M-->>K: design
  K-->>B: reply, toolCalls (steps), design
  B->>K: GET /api/designs/:id/check
  K->>M: check_design
  M-->>K: beds, warnings (pet_toxic), winterShadows
  K-->>B: check result
  Note over B: warningToEffect(pet_toxic) = skull on the plan
```