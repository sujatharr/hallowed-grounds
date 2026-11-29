import type { ClaudeClientPort, ClaudeMessage, ClaudeToolDef } from '../claude/types.js';
import type { McpClientPort } from '../mcp/types.js';

export interface ToolCallRecord {
  name: string;
  arguments: Record<string, unknown>;
  status: 'ok' | 'error';
}

export interface AgentLoopParams {
  /** The Chat_Request designId; used by the design_id guard. */
  designId: string;
  systemPrompt: string;
  /** Initial user/assistant history from the Chat_Request. */
  messages: ClaudeMessage[];
  claude: ClaudeClientPort;
  mcp: McpClientPort;
  /** Already filtered to the Tool_Allowlist. */
  tools: ClaudeToolDef[];
  /** Defaults to 8. */
  roundLimit?: number;
}

export interface AgentLoopResult {
  finalText: string;
  toolCalls: ToolCallRecord[];
  /** The model's stop reason, or "round_limit" when the loop gave up. */
  stopReason?: string;
  /** Number of model calls made. */
  rounds: number;
}
