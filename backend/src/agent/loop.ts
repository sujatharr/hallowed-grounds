import { logInfo } from '../log.js';
import type { ClaudeContentBlock, ClaudeMessage } from '../claude/types.js';
import type { McpCallResult } from '../mcp/types.js';
import type { AgentLoopParams, AgentLoopResult, ToolCallRecord } from './types.js';

export const DEFAULT_ROUND_LIMIT = 8;

type ToolUseBlock = Extract<ClaudeContentBlock, { type: 'tool_use' }>;
type ToolResultBlock = Extract<ClaudeContentBlock, { type: 'tool_result' }>;

export const MAX_REPLY_CHARS = 20000;
export const CUT_OFF_MESSAGE = 'My reply was cut off — try asking for one thing at a time';

function describeSteps(toolCalls: ToolCallRecord[]): string {
  return toolCalls.map((c) => `${c.name} (${c.status === 'ok' ? 'done' : 'failed'})`).join(', ');
}

export function roundLimitMessage(toolCalls: ToolCallRecord[]): string {
  const steps = toolCalls.length > 0 ? describeSteps(toolCalls) : 'no changes yet';
  return `I ran out of steps before finishing — here's what I did so far: ${steps}`;
}

export function blankReplyFallback(toolCalls: ToolCallRecord[]): string {
  if (toolCalls.length === 0) {
    return 'I did not have anything to say this time, and I made no changes. Please try asking again.';
  }
  return `I finished my steps but did not write a reply. Here is what I did: ${describeSteps(toolCalls)}`;
}

/** Replaces blank text with the fallback and clamps to MAX_REPLY_CHARS. */
export function guardReply(text: string, toolCalls: ToolCallRecord[]): string {
  const base = text.trim().length === 0 ? blankReplyFallback(toolCalls) : text;
  return base.length > MAX_REPLY_CHARS ? base.slice(0, MAX_REPLY_CHARS) : base;
}

function resultToText(result: McpCallResult): string {
  const texts = (result.content ?? [])
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text as string);
  if (texts.length > 0) return texts.join('\n');
  try {
    return JSON.stringify(result.structuredContent ?? result.content ?? null);
  } catch {
    return '';
  }
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * Hand-written agent loop. All I/O goes through the injected ports; the
 * Anthropic SDK tool runner is not used.
 */
export async function runAgentLoop(params: AgentLoopParams): Promise<AgentLoopResult> {
  const { designId, systemPrompt, claude, mcp, tools } = params;
  const roundLimit = params.roundLimit ?? DEFAULT_ROUND_LIMIT;
  const offered = new Set(tools.map((t) => t.name));
  const messages: ClaudeMessage[] = [...params.messages];
  const toolCalls: ToolCallRecord[] = [];

  for (let round = 1; round <= roundLimit; round++) {
    const response = await claude.send({ system: systemPrompt, messages, tools });

    if (response.stopReason === 'max_tokens') {
      return {
        finalText: CUT_OFF_MESSAGE,
        toolCalls,
        stopReason: 'max_tokens',
        rounds: round,
      };
    }

    const toolUses = response.content.filter((b): b is ToolUseBlock => b.type === 'tool_use');

    if (toolUses.length === 0) {
      const finalText = response.content
        .map((b) => (b.type === 'text' ? b.text : ''))
        .join('');
      return {
        finalText: guardReply(finalText, toolCalls),
        toolCalls,
        stopReason: response.stopReason,
        rounds: round,
      };
    }

    if (round === roundLimit) {
      return {
        finalText: guardReply(roundLimitMessage(toolCalls), toolCalls),
        toolCalls,
        stopReason: 'round_limit',
        rounds: round,
      };
    }

    messages.push({ role: 'assistant', content: response.content });

    const results: ToolResultBlock[] = [];
    for (const use of toolUses) {
      const args = use.input;
      let content: string;
      let isError: boolean;

      if (!offered.has(use.name)) {
        content = `Tool ${use.name} is not available`;
        isError = true;
      } else if (
        args !== null &&
        typeof args === 'object' &&
        Object.prototype.hasOwnProperty.call(args, 'design_id') &&
        args.design_id !== designId
      ) {
        content = `You can only change the design in this conversation (${designId}).`;
        isError = true;
      } else {
        try {
          const result = await mcp.callTool(use.name, args);
          isError = result.isError === true;
          content = resultToText(result);
        } catch (err) {
          logInfo('mcp_call_failed', { tool: use.name, mcp_available: mcp.available !== false });
          content = errorMessage(err);
          isError = true;
        }
      }

      toolCalls.push({ name: use.name, arguments: args, status: isError ? 'error' : 'ok' });
      const block: ToolResultBlock = { type: 'tool_result', tool_use_id: use.id, content };
      if (isError) block.is_error = true;
      results.push(block);
    }

    messages.push({ role: 'user', content: results });
  }

  // Only reachable when roundLimit < 1.
  return {
    finalText: guardReply(roundLimitMessage(toolCalls), toolCalls),
    toolCalls,
    stopReason: 'round_limit',
    rounds: 0,
  };
}
