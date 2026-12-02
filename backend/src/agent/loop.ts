import { logInfo, logWarn } from '../log.js';
import type { ClaudeContentBlock, ClaudeMessage, ClaudeUsage } from '../claude/types.js';
import type { McpCallResult } from '../mcp/types.js';
import { SEEDED_ERROR_CODE, SEEDED_MESSAGE, isChangingTool } from '../protection/seeded.js';
import type { AgentLoopParams, AgentLoopResult, ToolCallRecord } from './types.js';

/** Most agent rounds one chat request may use when MAX_AGENT_ROUNDS is not set or not valid. */
export const DEFAULT_ROUND_LIMIT = 30;

/** A positive whole number written in plain digits ("12"); anything else gives DEFAULT_ROUND_LIMIT. */
export function resolveRoundLimit(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_ROUND_LIMIT;
  const text = raw.trim();
  if (!/^[1-9][0-9]*$/.test(text)) return DEFAULT_ROUND_LIMIT;
  const n = Number(text);
  return Number.isSafeInteger(n) ? n : DEFAULT_ROUND_LIMIT;
}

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

/** The class name of a thrown value, kept to plain identifier characters so it is safe to log. */
function safeErrorName(err: unknown): string {
  const name = err instanceof Error ? err.name : typeof err;
  return /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name) ? name : 'Error';
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * The designId guard: a design tool call may target the Chat_Design, a Draft of it
 * that existed at request start, or a Draft created earlier in this request.
 */
export function isAllowedDesignId(
  chatDesignId: string,
  requestedId: unknown,
  draftsAtRequestStart: ReadonlySet<string>,
  draftsCreatedInRequest: ReadonlySet<string>,
): boolean {
  if (typeof requestedId !== 'string') return false;
  return (
    requestedId === chatDesignId ||
    draftsAtRequestStart.has(requestedId) ||
    draftsCreatedInRequest.has(requestedId)
  );
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Reads Drafts of the Chat_Design from list_designs. Failure means no Drafts. */
async function loadDraftIds(params: AgentLoopParams, offered: Set<string>): Promise<Set<string>> {
  const ids = new Set<string>(params.draftIdsAtStart ?? []);
  // Only when the caller's tool list includes list_designs; otherwise there is nothing to read.
  if (!offered.has('list_designs')) return ids;
  try {
    const result = await params.mcp.callTool('list_designs', {});
    if (result.isError === true) return ids;
    const data = result.structuredContent ?? parseJson(resultToText(result));
    const list = Array.isArray(data)
      ? data
      : data !== null && typeof data === 'object' && Array.isArray((data as { designs?: unknown }).designs)
        ? (data as { designs: unknown[] }).designs
        : [];
    for (const item of list) {
      if (item === null || typeof item !== 'object') continue;
      const s = item as { id?: unknown; draftOf?: unknown };
      if (typeof s.id === 'string' && s.draftOf === params.designId) ids.add(s.id);
    }
  } catch {
    // Treated as no Drafts at request start.
  }
  return ids;
}

function parseCreatedDraftId(result: McpCallResult): string | undefined {
  const data = result.structuredContent ?? parseJson(resultToText(result));
  if (data !== null && typeof data === 'object') {
    const id = (data as { id?: unknown }).id;
    if (typeof id === 'string') return id;
  }
  return undefined;
}

/**
 * Hand-written agent loop. All I/O goes through the injected ports; the
 * Anthropic SDK tool runner is not used.
 */
export async function runAgentLoop(params: AgentLoopParams): Promise<AgentLoopResult> {
  const { designId, systemPrompt, claude, mcp, tools } = params;
  const roundLimit = params.roundLimit ?? resolveRoundLimit(process.env.MAX_AGENT_ROUNDS);
  const offered = new Set(tools.map((t) => t.name));
  const messages: ClaudeMessage[] = [...params.messages];
  const toolCalls: ToolCallRecord[] = [];
  const draftsAtStart = await loadDraftIds(params, offered);
  const draftsCreated = new Set<string>();
  let lastCreatedDraftId: string | undefined;
  let usage: ClaudeUsage | undefined;
  const withDraft = <T extends AgentLoopResult>(r: T): T => {
    let out: T = r;
    if (lastCreatedDraftId !== undefined) out = { ...out, createdDraftId: lastCreatedDraftId };
    if (usage !== undefined) out = { ...out, usage: { ...usage } };
    return out;
  };

  for (let round = 1; round <= roundLimit; round++) {
    const response = await claude.send({
      system: systemPrompt,
      messages,
      tools,
      // Round 1 has no tool results yet; from round 2 the growing conversation is cached too.
      cacheLastMessage: round > 1,
    });
    if (response.usage) {
      const next: ClaudeUsage = {
        inputTokens: (usage?.inputTokens ?? 0) + response.usage.inputTokens,
        outputTokens: (usage?.outputTokens ?? 0) + response.usage.outputTokens,
      };
      // Cache counts are summed only once some round has reported them.
      const read = response.usage.cacheReadInputTokens;
      if (read !== undefined || usage?.cacheReadInputTokens !== undefined) {
        next.cacheReadInputTokens = (usage?.cacheReadInputTokens ?? 0) + (read ?? 0);
      }
      const created = response.usage.cacheCreationInputTokens;
      if (created !== undefined || usage?.cacheCreationInputTokens !== undefined) {
        next.cacheCreationInputTokens = (usage?.cacheCreationInputTokens ?? 0) + (created ?? 0);
      }
      usage = next;
    }

    if (response.stopReason === 'max_tokens') {
      return withDraft({
        finalText: CUT_OFF_MESSAGE,
        toolCalls,
        stopReason: 'max_tokens',
        rounds: round,
      });
    }

    const toolUses = response.content.filter((b): b is ToolUseBlock => b.type === 'tool_use');

    if (toolUses.length === 0) {
      const finalText = response.content
        .map((b) => (b.type === 'text' ? b.text : ''))
        .join('');
      return withDraft({
        finalText: guardReply(finalText, toolCalls),
        toolCalls,
        stopReason: response.stopReason,
        rounds: round,
      });
    }

    if (round === roundLimit) {
      return withDraft({
        finalText: guardReply(roundLimitMessage(toolCalls), toolCalls),
        toolCalls,
        stopReason: 'round_limit',
        rounds: round,
      });
    }

    messages.push({ role: 'assistant', content: response.content });

    const results: ToolResultBlock[] = [];
    for (const use of toolUses) {
      const args = use.input;
      let content: string;
      let isError: boolean;
      let thrownName: string | undefined;

      if (!offered.has(use.name)) {
        content = `Tool ${use.name} is not available`;
        isError = true;
      } else if (
        args !== null &&
        typeof args === 'object' &&
        Object.prototype.hasOwnProperty.call(args, 'design_id') &&
        !isAllowedDesignId(designId, args.design_id, draftsAtStart, draftsCreated)
      ) {
        content = `You can only change the design in this conversation (${designId}).`;
        isError = true;
      } else if (
        params.seeded !== undefined &&
        args !== null &&
        typeof args === 'object' &&
        typeof args.design_id === 'string' &&
        params.seeded.has(args.design_id) &&
        isChangingTool(use.name)
      ) {
        content = `403 ${SEEDED_ERROR_CODE}: ${SEEDED_MESSAGE}. Call create_draft for this design, then repeat the change on the draft.`;
        isError = true;
      } else {
        try {
          const result = await mcp.callTool(use.name, args);
          isError = result.isError === true;
          content = resultToText(result);
          if (use.name === 'create_draft' && !isError) {
            const id = parseCreatedDraftId(result);
            if (id !== undefined) {
              draftsCreated.add(id);
              lastCreatedDraftId = id;
            }
          }
        } catch (err) {
          // The error name only (for example McpError), never the message text.
          logInfo('mcp_call_failed', {
            tool: use.name,
            mcp_available: mcp.available !== false,
            error_name: safeErrorName(err),
          });
          content = errorMessage(err);
          isError = true;
          thrownName = safeErrorName(err);
        }
      }

      if (isError) {
        // A thrown call logs the error name only, never its message. Other error text
        // (tool result or our own guard message) is logged as JSON, cut to 300 characters.
        if (thrownName !== undefined) {
          logWarn('tool_failed', { tool: use.name, round, design_id: designId, error_name: thrownName });
        } else {
          logWarn('tool_failed', {
            tool: use.name,
            round,
            design_id: designId,
            error: JSON.stringify(content.slice(0, 300)),
          });
        }
      }

      const record: ToolCallRecord = { name: use.name, arguments: args, status: isError ? 'error' : 'ok' };
      // Tool-written and guard rejection text. A thrown call's message is not exposed.
      if (isError && thrownName === undefined) {
        const reason = (content.split(/\r?\n/)[0] ?? '').trim().slice(0, 200);
        if (reason.length > 0) record.reason = reason;
      }
      toolCalls.push(record);
      const block: ToolResultBlock = { type: 'tool_result', tool_use_id: use.id, content };
      if (isError) block.is_error = true;
      results.push(block);
    }

    messages.push({ role: 'user', content: results });
  }

  // Only reachable when roundLimit < 1.
  return withDraft({
    finalText: guardReply(roundLimitMessage(toolCalls), toolCalls),
    toolCalls,
    stopReason: 'round_limit',
    rounds: 0,
  });
}
