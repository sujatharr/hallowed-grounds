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
  usage?: ClaudeUsage;
}

export interface ClaudeUsage {
  inputTokens: number;
  outputTokens: number;
  /** Prompt tokens read from the cache; present only when the API reported a number. */
  cacheReadInputTokens?: number;
  /** Prompt tokens written to the cache; present only when the API reported a number. */
  cacheCreationInputTokens?: number;
}

export interface ClaudeToolDef {
  name: string;
  description: string;
  input_schema: unknown;
}

/** Thrown by the Claude client on any failure; message never contains the API key. */
export class ClaudeClientError extends Error {
  /** "usage_limit" when the API said the spend limit or credit balance is used up. */
  readonly reason: 'usage_limit' | undefined;

  constructor(message: string, reason?: 'usage_limit') {
    super(message);
    this.name = 'ClaudeClientError';
    this.reason = reason;
  }
}

export interface ClaudeClientPort {
  send(params: {
    system: string;
    messages: ClaudeMessage[];
    tools: ClaudeToolDef[];
    /** Put a cache breakpoint on the last block of the last message (the loop sets this from round 2). */
    cacheLastMessage?: boolean;
  }): Promise<ClaudeResponse>;
}
