import Anthropic from '@anthropic-ai/sdk';

import { logInfo } from '../log.js';
import {
  ClaudeClientError,
  type ClaudeClientPort,
  type ClaudeContentBlock,
  type ClaudeMessage,
  type ClaudeResponse,
  type ClaudeToolDef,
} from './types.js';

export const MAX_TOKENS = 8192;
export const CLAUDE_TIMEOUT_MS = 60_000;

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

  constructor(opts: AnthropicClaudeClientOptions) {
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
  }): Promise<ClaudeResponse> {
    let res: { content: unknown[]; stop_reason?: string | null; usage?: unknown };
    try {
      res = await this.sdk.messages.create(
        {
          model: this.model,
          max_tokens: MAX_TOKENS,
          system: params.system,
          messages: params.messages,
          tools: params.tools,
        },
        { timeout: this.timeoutMs },
      );
    } catch (err) {
      // Never forward the SDK message: it may echo request details. Use only the name/status.
      const status = (err as { status?: unknown })?.status;
      const name = err instanceof Error ? err.name : 'Error';
      const detail = typeof status === 'number' ? ` (status ${status})` : '';
      throw new ClaudeClientError(`Claude request failed: ${name}${detail}`);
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
    const u = (res.usage ?? {}) as { input_tokens?: unknown; output_tokens?: unknown };
    if (Number.isFinite(u.input_tokens) && Number.isFinite(u.output_tokens)) {
      out.usage = { inputTokens: u.input_tokens as number, outputTokens: u.output_tokens as number };
    }
    return out;
  }
}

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
