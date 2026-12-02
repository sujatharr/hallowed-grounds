// A usage-limit or credit-balance 400 from Claude shows the budget message; other errors keep the generic 502.
// The chat INFO line carries the cache token counts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { AnthropicClaudeClient, type AnthropicLike } from '../src/claude/client.js';
import { USAGE_BUDGET_MESSAGE } from '../src/routes/chat.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock } from './helpers/fakes.js';

const DESIGN = { id: 'd1', name: 'Plot', northAngle: 0, beds: [] };
const API_KEY = 'sk-ant-api03-SECRETSECRETSECRET';

function apiError(status: number, type: string, message: string): Error {
  const e = new Error(`${status} ${JSON.stringify({ type: 'error', error: { type, message } })}`);
  e.name = 'BadRequestError';
  Object.assign(e, { status, error: { type: 'error', error: { type, message } } });
  return e;
}

function appWithClaudeError(err: Error) {
  const sdk: AnthropicLike = {
    messages: {
      create: vi.fn(async () => {
        throw err;
      }),
    },
  };
  const claude = new AnthropicClaudeClient({ apiKey: API_KEY, model: 'm', sdk });
  const mcp = new FakeMcpClient(() => okResult(JSON.stringify(DESIGN)));
  return buildApp({ mcp, claude, tools: [] });
}

const post = (app: ReturnType<typeof buildApp>) =>
  app.request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ designId: 'd1', messages: [{ role: 'user', content: 'hello' }] }),
  });

function captureStderr() {
  const lines: string[] = [];
  vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stderr.write);
  return lines;
}

afterEach(() => vi.restoreAllMocks());

describe('usage budget message', () => {
  it('has the agreed text', () => {
    expect(USAGE_BUDGET_MESSAGE).toBe(
      'The demo has reached its usage budget for now. The 2D and 3D views still work. Please try again later.',
    );
  });

  it.each([
    ['usage limits', 'You have reached your specified API usage limits. You will regain access on 2026-01-01 at 00:00 UTC.'],
    ['credit balance', 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing.'],
  ])('answers a 400 about %s with the budget message and keeps the WARN line', async (_kind, message) => {
    const lines = captureStderr();
    const res = await post(appWithClaudeError(apiError(400, 'invalid_request_error', message)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: USAGE_BUDGET_MESSAGE, toolCalls: [], design: null });
    const warns = lines.filter((l) => l.includes(' WARN claude_request_failed '));
    expect(warns).toHaveLength(1);
    expect(warns[0]).toContain('status=400');
    expect(lines.join('')).not.toContain('SECRETSECRET');
  });

  it('keeps the generic 502 for other 400 errors', async () => {
    captureStderr();
    const res = await post(appWithClaudeError(apiError(400, 'invalid_request_error', 'tools.3.input_schema: invalid')));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'The Claude request failed' });
  });

  it('keeps the generic 502 for a non-HTTP failure', async () => {
    captureStderr();
    const e = new Error('connect ECONNREFUSED');
    e.name = 'APIConnectionError';
    const res = await post(appWithClaudeError(e));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'The Claude request failed' });
  });
});

describe('chat INFO line cache counts', () => {
  it('logs cache_read_input_tokens and cache_creation_input_tokens summed over the request', async () => {
    const lines = captureStderr();
    const claude = new FakeClaudeClient([
      {
        ...response(textBlock('Hi')),
        usage: { inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 700, cacheCreationInputTokens: 30 },
      },
    ]);
    const mcp = new FakeMcpClient(() => okResult(JSON.stringify(DESIGN)));
    const res = await post(buildApp({ mcp, claude, tools: [] }));
    expect(res.status).toBe(200);
    const chat = lines.filter((l) => l.includes(' INFO chat time='));
    expect(chat).toHaveLength(1);
    expect(chat[0]).toContain('input_tokens=100');
    expect(chat[0]).toContain('cache_read_input_tokens=700');
    expect(chat[0]).toContain('cache_creation_input_tokens=30');
  });
});
