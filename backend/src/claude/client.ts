import Anthropic from '@anthropic-ai/sdk';

import { logInfo, logWarn } from '../log.js';
import {
  ClaudeClientError,
  type ClaudeClientPort,
  type ClaudeContentBlock,
  type ClaudeMessage,
  type ClaudeResponse,
  type ClaudeToolDef,
} from './types.js';

export const MAX_TOKENS = 8192;
/** Per-request timeout when CLAUDE_TIMEOUT_MS is not set or not valid. */
export const CLAUDE_TIMEOUT_MS = 180_000;

/** A positive whole number of milliseconds in plain digits ("90000"); anything else gives CLAUDE_TIMEOUT_MS. */
export function resolveClaudeTimeoutMs(raw: string | undefined): number {
  if (raw === undefined) return CLAUDE_TIMEOUT_MS;
  const text = raw.trim();
  if (!/^[1-9][0-9]*$/.test(text)) return CLAUDE_TIMEOUT_MS;
  const n = Number(text);
  return Number.isSafeInteger(n) ? n : CLAUDE_TIMEOUT_MS;
}

/** Minimal slice of the SDK used here, so tests can inject a fake. */
export interface AnthropicLike {
  messages: {
    create(
      body: Record<string, unknown>,
      options?: { timeout?: number },
    ): Promise<{ content: unknown[]; stop_reason?: string | null; usage?: unknown }>;
  };
}

export interface AnthropicClaudeClientOptions {
  apiKey: string;
  model: string;
  /** Injected SDK instance (tests). Defaults to a real Anthropic client. */
  sdk?: AnthropicLike;
  timeoutMs?: number;
}

export class AnthropicClaudeClient implements ClaudeClientPort {
  private readonly sdk: AnthropicLike;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly apiKey: string;

  constructor(opts: AnthropicClaudeClientOptions) {
    this.apiKey = opts.apiKey;
    this.model = opts.model;
    this.timeoutMs = opts.timeoutMs ?? CLAUDE_TIMEOUT_MS;
    this.sdk =
      opts.sdk ??
      (new Anthropic({ apiKey: opts.apiKey, maxRetries: 0 }) as unknown as AnthropicLike);
  }

  async send(params: {
    system: string;
    messages: ClaudeMessage[];
    tools: ClaudeToolDef[];
    cacheLastMessage?: boolean;
  }): Promise<ClaudeResponse> {
    let res: { content: unknown[]; stop_reason?: string | null; usage?: unknown };
    try {
      res = await this.sdk.messages.create(
        {
          model: this.model,
          max_tokens: MAX_TOKENS,
          // Cache breakpoints: the last tool (tools come first in the prompt) and the system prompt.
          // Later rounds of one request then reuse both instead of paying for them again.
          system: [{ type: 'text', text: params.system, cache_control: { type: 'ephemeral' } }],
          messages: withMessageCacheBreakpoint(params.messages, params.cacheLastMessage === true),
          tools: withToolCacheBreakpoint(params.tools),
        },
        { timeout: this.timeoutMs },
      );
    } catch (err) {
      // Never forward the SDK message to the caller: it may echo request details. Use only the name/status.
      const status = (err as { status?: unknown })?.status;
      const name = err instanceof Error ? err.name : 'Error';
      const { usageLimit } = logClaudeError(err, this.apiKey);
      const detail = typeof status === 'number' ? ` (status ${status})` : '';
      throw new ClaudeClientError(`Claude request failed: ${name}${detail}`, usageLimit ? 'usage_limit' : undefined);
    }
    const { content, droppedTypes } = mapContent(res.content);
    logInfo('claude_response', {
      stop_reason: typeof res.stop_reason === 'string' ? res.stop_reason : 'none',
      kept: content.length,
      dropped: droppedTypes.length,
      dropped_types: droppedTypes.length > 0 ? droppedTypes.join(',') : 'none',
    });
    const out: ClaudeResponse = { content };
    if (typeof res.stop_reason === 'string') out.stopReason = res.stop_reason;
    const u = (res.usage ?? {}) as {
      input_tokens?: unknown;
      output_tokens?: unknown;
      cache_read_input_tokens?: unknown;
      cache_creation_input_tokens?: unknown;
    };
    if (Number.isFinite(u.input_tokens) && Number.isFinite(u.output_tokens)) {
      out.usage = { inputTokens: u.input_tokens as number, outputTokens: u.output_tokens as number };
      if (Number.isFinite(u.cache_read_input_tokens)) {
        out.usage.cacheReadInputTokens = u.cache_read_input_tokens as number;
      }
      if (Number.isFinite(u.cache_creation_input_tokens)) {
        out.usage.cacheCreationInputTokens = u.cache_creation_input_tokens as number;
      }
    }
    return out;
  }
}

export const ERROR_MESSAGE_LOG_CHARS = 300;

/** Copy of the tool list with cache_control on the last tool. An empty list stays empty. */
function withToolCacheBreakpoint(tools: ClaudeToolDef[]): unknown[] {
  return tools.map((t, i) => (i === tools.length - 1 ? { ...t, cache_control: { type: 'ephemeral' } } : t));
}

/**
 * Copy of the messages for the request body. Any cache_control already on a block is dropped, then
 * (when asked) the last block of the last message gets one. With the system prompt and the last tool
 * that is at most 3 breakpoints, however many rounds ran. The caller's messages are never changed.
 */
function withMessageCacheBreakpoint(messages: ClaudeMessage[], markLast: boolean): unknown[] {
  return messages.map((m, mi) => ({
    ...m,
    content: m.content.map((block, bi) => {
      const { cache_control: _stale, ...clean } = block as ClaudeContentBlock & { cache_control?: unknown };
      const isLast = markLast && mi === messages.length - 1 && bi === m.content.length - 1;
      return isLast ? { ...clean, cache_control: { type: 'ephemeral' } } : clean;
    }),
  }));
}

/** Pulls `{ error: { type, message } }` from the SDK error body, if present. */
function readApiErrorBody(err: unknown): { type?: string; message?: string } {
  const body = (err as { error?: unknown } | null)?.error;
  if (body === null || typeof body !== 'object') return {};
  const inner = (body as { error?: unknown }).error;
  const src = (inner !== null && typeof inner === 'object' ? inner : body) as {
    type?: unknown;
    message?: unknown;
  };
  const out: { type?: string; message?: string } = {};
  if (typeof src.type === 'string') out.type = src.type;
  if (typeof src.message === 'string') out.message = src.message;
  return out;
}

/** Removes anything that looks like an API key, and the configured key itself. */
function scrubSecrets(text: string, apiKey: string): string {
  let out = text.replace(/sk-[A-Za-z0-9_-]{8,}/g, '[redacted]');
  if (apiKey.length >= 8) out = out.split(apiKey).join('[redacted]');
  return out;
}

/**
 * Writes one WARN line for a failed Claude call: HTTP status, error type and the first
 * 300 characters of the error message. Never includes the API key, access code or user text.
 */
function logClaudeError(err: unknown, apiKey: string): { usageLimit: boolean } {
  const rawStatus = (err as { status?: unknown } | null)?.status;
  const body = readApiErrorBody(err);
  const type = body.type ?? (err instanceof Error ? err.name : 'Error');
  const rawMessage = body.message ?? (err instanceof Error ? err.message : String(err));
  const message = scrubSecrets(rawMessage, apiKey).slice(0, ERROR_MESSAGE_LOG_CHARS);
  logWarn('claude_request_failed', {
    status: typeof rawStatus === 'number' ? rawStatus : 'none',
    type: scrubSecrets(type, apiKey).slice(0, 64),
    message: JSON.stringify(message),
  });
  return { usageLimit: USAGE_LIMIT_PATTERN.test(rawMessage) };
}

/** Error text that means the account's spend limit or credit balance is used up. */
const USAGE_LIMIT_PATTERN = /usage limits?|credit balance/i;

function mapContent(raw: unknown[]): { content: ClaudeContentBlock[]; droppedTypes: string[] } {
  const out: ClaudeContentBlock[] = [];
  const droppedTypes: string[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const b = (item ?? {}) as Record<string, unknown>;
    if (b.type === 'text' && typeof b.text === 'string') {
      out.push({ type: 'text', text: b.text });
    } else if (b.type === 'tool_use') {
      out.push({
        type: 'tool_use',
        id: String(b.id),
        name: String(b.name),
        input: (b.input && typeof b.input === 'object' ? b.input : {}) as Record<string, unknown>,
      });
    } else {
      droppedTypes.push(typeof b.type === 'string' ? b.type : 'unknown');
    }
  }
  return { content: out, droppedTypes };
}
