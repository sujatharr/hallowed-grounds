import type { ClaudeClientPort, ClaudeMessage, ClaudeToolDef } from '../claude/types.js';
import type { McpClientPort } from '../mcp/types.js';
import type { SeededRegistry } from '../protection/seeded.js';

export interface ToolCallRecord {
  name: string;
  arguments: Record<string, unknown>;
  status: 'ok' | 'error';
  /** First line of the tool's error text (at most 200 characters). Only on failed steps, never for thrown calls. */
  reason?: string;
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
  /** Defaults to MAX_AGENT_ROUNDS from the environment, then 30. */
  roundLimit?: number;
  /** Ids of Drafts of the Chat_Design that existed at request start. Defaults to none. */
  draftIdsAtStart?: readonly string[];
  /** Demo designs that changing tool calls may not touch. Absent means nothing is protected. */
  seeded?: SeededRegistry;
}

export interface AgentLoopResult {
  finalText: string;
  toolCalls: ToolCallRecord[];
  /** The model's stop reason, or "round_limit" when the loop gave up. */
  stopReason?: string;
  /** Number of model calls made. */
  rounds: number;
  /** Id from the last successful create_draft in this request; absent if none. */
  createdDraftId?: string;
  /** Token usage summed over all rounds; absent when no round reported usage. */
  usage?: { inputTokens: number; outputTokens: number };
}

// Wire types mirrored from the MCP server (src/types.ts DesignSummary, src/sunMap.ts).

/** One entry of the design list. `draftOf` is present only for Drafts. */
export interface DesignSummary {
  id: string;
  name: string;
  postcode: string;
  draftOf?: string;
}

export interface SunMapCell {
  x: number;
  y: number;
  hours: number;
}

export interface AreaSunSummary {
  area: string;
  min: number;
  mean: number;
  max: number;
  sunniestCell: SunMapCell;
  shadiestCell: SunMapCell;
}

export interface SunMap {
  cellSize: number;
  cells: SunMapCell[];
  areas: AreaSunSummary[];
}
