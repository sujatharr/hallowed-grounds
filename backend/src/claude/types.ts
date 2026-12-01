export type ClaudeContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };

export interface ClaudeMessage {
  role: 'user' | 'assistant';
  content: ClaudeContentBlock[];
}

export interface ClaudeResponse {
  content: ClaudeContentBlock[];
  /** Why the model stopped (e.g. "end_turn", "tool_use", "max_tokens"). */
  stopReason?: string;
  /** Token counts for this call; absent when the API did not report numbers. */
  usage?: { inputTokens: number; outputTokens: number };
}

export interface ClaudeToolDef {
  name: string;
  description: string;
  input_schema: unknown;
}

/** Thrown by the Claude client on any failure; message never contains the API key. */
export class ClaudeClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClaudeClientError';
  }
}

export interface ClaudeClientPort {
  send(params: {
    system: string;
    messages: ClaudeMessage[];
    tools: ClaudeToolDef[];
  }): Promise<ClaudeResponse>;
}
