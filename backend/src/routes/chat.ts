import type { Context } from 'hono';
import { guardReply, runAgentLoop } from '../agent/loop.js';
import { buildSystemPrompt, type PromptDesign } from '../claude/systemPrompt.js';
import { ClaudeClientError, type ClaudeClientPort, type ClaudeToolDef, type ClaudeUsage } from '../claude/types.js';
import { log, logInfo } from '../log.js';
import { isDesignNotFound } from '../mcp/designNotFound.js';
import type { McpCallResult, McpClientPort } from '../mcp/types.js';
import type { WindowLimiter } from '../protection/apiRateGuard.js';
import { checkChatCaps } from '../protection/chatCaps.js';
import type { ChatLimiter } from '../protection/chatLimiter.js';
import { loadProtectionConfig, type ProtectionConfig } from '../protection/config.js';
import type { SeededRegistry } from '../protection/seeded.js';
import { hashVisitor, visitorKey } from '../protection/visitor.js';
import { toErrorBody } from '../server.js';
import { parseJsonBody, validateChatRequest } from '../validation/chatRequest.js';

export const DESIGN_LOOKUP_TIMEOUT_MS = 5_000;

export const USAGE_BUDGET_MESSAGE =
  'The demo has reached its usage budget for now. The 2D and 3D views still work. Please try again later.';

export interface ProtectionContext {
  config: ProtectionConfig;
  limiter: ChatLimiter;
  apiLimiter: WindowLimiter;
  seeded: SeededRegistry;
}

export interface ChatDeps {
  mcp: McpClientPort;
  claude: ClaudeClientPort;
  tools: ClaudeToolDef[];
  /** Demo protection. When absent, no access code, limits, caps or seeded checks apply. */
  protection?: ProtectionContext;
  /** Overrides the 5 s design lookup timeout (tests). */
  lookupTimeoutMs?: number;
  /** Most agent rounds for this request. Absent: the loop falls back to process.env, then 30. */
  maxAgentRounds?: number;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`get_design timed out after ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function extractDesign(result: McpCallResult): PromptDesign {
  let payload: unknown = result.structuredContent;
  if (payload === undefined || payload === null) {
    const block = result.content.find((c) => c.type === 'text' && typeof c.text === 'string');
    if (!block || typeof block.text !== 'string') throw new Error('get_design result has no payload');
    payload = JSON.parse(block.text) as unknown;
  }
  if (!isPlainObject(payload)) throw new Error('get_design result is not an object');
  return payload as unknown as PromptDesign;
}

/** Ids of Drafts of the chat design, read once per request. A failed call means no Drafts. */
async function fetchDraftIds(mcp: McpClientPort, designId: string, timeoutMs: number): Promise<string[]> {
  try {
    const result = await withTimeout(mcp.callTool('list_designs', {}), timeoutMs);
    if (result.isError === true) return [];
    let data: unknown = result.structuredContent;
    if (data === undefined || data === null) {
      const block = result.content.find((c) => c.type === 'text' && typeof c.text === 'string');
      if (!block || typeof block.text !== 'string') return [];
      data = JSON.parse(block.text) as unknown;
    }
    const list = Array.isArray(data)
      ? data
      : isPlainObject(data) && Array.isArray(data.designs)
        ? (data.designs as unknown[])
        : [];
    const ids: string[] = [];
    for (const item of list) {
      if (isPlainObject(item) && typeof item.id === 'string' && item.draftOf === designId) ids.push(item.id);
    }
    return ids;
  } catch {
    return [];
  }
}

async function fetchDesign(
  mcp: McpClientPort,
  designId: string,
  timeoutMs: number,
): Promise<{ kind: 'ok'; design: PromptDesign } | { kind: 'not_found' } | { kind: 'failed'; reason: string }> {
  try {
    const result = await withTimeout(mcp.callTool('get_design', { design_id: designId }), timeoutMs);
    if (isDesignNotFound(result)) return { kind: 'not_found' };
    if (result.isError === true) return { kind: 'failed', reason: 'get_design returned an error result' };
    return { kind: 'ok', design: extractDesign(result) };
  } catch (e) {
    return { kind: 'failed', reason: errMessage(e) };
  }
}

/**
 * Chat_Log_Line: time, hashed visitor, design id, rounds and token counts when known.
 * Takes primitives only, so the raw IP, access code, API key and message text cannot reach it.
 */
function writeChatLogLine(
  c: Context,
  deps: ChatDeps,
  designId: string,
  rounds?: number,
  usage?: ClaudeUsage,
): void {
  const key = visitorKey(c, deps.protection?.config ?? loadProtectionConfig({}));
  logInfo('chat', {
    time: new Date().toISOString(),
    ip: hashVisitor(key),
    design: designId,
    rounds,
    input_tokens: usage?.inputTokens,
    output_tokens: usage?.outputTokens,
    cache_read_input_tokens: usage?.cacheReadInputTokens,
    cache_creation_input_tokens: usage?.cacheCreationInputTokens,
  });
}

export async function handleChat(c: Context, deps: ChatDeps): Promise<Response> {
  const { mcp, claude, tools } = deps;
  const timeoutMs = deps.lookupTimeoutMs ?? DESIGN_LOOKUP_TIMEOUT_MS;

  let raw: string;
  try {
    raw = await c.req.text();
  } catch {
    return c.json(toErrorBody('Request body is not valid JSON'), 400);
  }
  const parsed = parseJsonBody(raw);
  if (!parsed.ok) return c.json(toErrorBody(parsed.error), 400);
  const validated = validateChatRequest(parsed.value);
  if (!validated.ok) return c.json(toErrorBody(validated.error), 400);
  const { designId, messages } = validated.value;

  const protection = deps.protection;
  if (protection) {
    const caps = checkChatCaps(messages, protection.config);
    if (!caps.ok) return c.json(toErrorBody(caps.error), 400);

    const limit = protection.limiter.tryAcquire(visitorKey(c, protection.config));
    if (!limit.ok) {
      c.header('Retry-After', String(limit.retryAfterSeconds));
      return c.json(toErrorBody(limit.message), 429);
    }
  }

  if (mcp.available === false) {
    return c.json(toErrorBody('The MCP server is unavailable'), 503);
  }

  const lookup = await fetchDesign(mcp, designId, timeoutMs);
  if (lookup.kind === 'not_found') {
    return c.json(toErrorBody(`Design not found: designId ${designId}`), 404);
  }
  if (lookup.kind === 'failed') {
    log(`chat design lookup failed: ${lookup.reason}`);
    return c.json(toErrorBody('The design lookup failed'), 502);
  }

  const draftIdsAtStart = await fetchDraftIds(mcp, designId, timeoutMs);

  let loopResult;
  try {
    loopResult = await runAgentLoop({
      designId,
      systemPrompt: buildSystemPrompt(
        lookup.design,
        protection ? { seeded: protection.seeded.has(designId) } : undefined,
      ),
      messages,
      claude,
      mcp,
      tools,
      draftIdsAtStart,
      ...(deps.maxAgentRounds !== undefined ? { roundLimit: deps.maxAgentRounds } : {}),
      ...(protection ? { seeded: protection.seeded } : {}),
    });
  } catch (e) {
    writeChatLogLine(c, deps, designId);
    // Only ClaudeClientError messages are guaranteed key-free; other errors may echo request details.
    log(`chat agent loop failed: ${e instanceof ClaudeClientError ? e.message : e instanceof Error ? e.name : "unknown error"}`);
    if (e instanceof ClaudeClientError && e.reason === 'usage_limit') {
      // A normal assistant message: the frontend shows 502 bodies as its own generic text.
      return c.json({ reply: USAGE_BUDGET_MESSAGE, toolCalls: [], design: null }, 200);
    }
    return c.json(toErrorBody('The Claude request failed'), 502);
  }

  let design: unknown = null;
  try {
    const final = await mcp.callTool('get_design', { design_id: designId });
    if (final.isError === true) throw new Error('get_design returned an error result');
    design = extractDesign(final);
  } catch (e) {
    log(`chat final get_design failed: ${errMessage(e)}`);
    design = null;
  }

  writeChatLogLine(c, deps, designId, loopResult.rounds, loopResult.usage);

  logInfo('chat turn', {
    stop_reason: loopResult.stopReason ?? 'unknown',
    rounds: loopResult.rounds,
    tool_calls: loopResult.toolCalls.length,
  });

  const reply = guardReply(loopResult.finalText, loopResult.toolCalls);
  const body: Record<string, unknown> = { reply, toolCalls: loopResult.toolCalls, design };
  if (loopResult.createdDraftId !== undefined) body.createdDraftId = loopResult.createdDraftId;
  return c.json(body, 200);
}
