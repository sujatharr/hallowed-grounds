import type { ClaudeContentBlock, ClaudeMessage } from '../claude/types.js';
import type { McpCallResult } from '../mcp/types.js';
import type { AgentLoopParams, AgentLoopResult, ToolCallRecord } from './types.js';

export const DEFAULT_ROUND_LIMIT = 8;

type ToolUseBlock = Extract<ClaudeContentBlock, { type: 'tool_use' }>;
type ToolResultBlock = Extract<ClaudeContentBlock, { type: 'tool_result' }>;

export function roundLimitMessage(limit: number): string {
  return `I reached the Round_Limit of ${limit} Rounds before finishing, so I stopped here.`;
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
    const toolUses = response.content.filter((b): b is ToolUseBlock => b.type === 'tool_use');

    if (toolUses.length === 0) {
      const finalText = response.content
        .map((b) => (b.type === 'text' ? b.text : ''))
        .join('');
      return { finalText, toolCalls };
    }

    if (round === roundLimit) {
      return { finalText: roundLimitMessage(roundLimit), toolCalls };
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
  return { finalText: roundLimitMessage(roundLimit), toolCalls };
}
