import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { buildApp } from '../../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../../src/config.js';
import { mcpToolsToClaudeTools } from '../../src/mcp/toolConversion.js';
import type { McpToolDef } from '../../src/mcp/types.js';
import { WindowLimiter } from '../../src/protection/apiRateGuard.js';
import { ChatLimiter } from '../../src/protection/chatLimiter.js';
import { loadProtectionConfig } from '../../src/protection/config.js';
import { SeededRegistry } from '../../src/protection/seeded.js';
import type { ClaudeResponse } from '../../src/claude/types.js';
import {
  FakeClaudeClient,
  FakeMcpClient,
  okResult,
  response,
  textBlock,
  toolUse,
  type ClaudeScriptStep,
} from '../helpers/fakes.js';

const CODE = 'real-code-123';
const DESIGN_ID = '11111111-1111-4111-8111-111111111111';
const RAW_IP = '203.0.113.77';

const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design'].map((name) => ({
  name,
  description: name,
  inputSchema: schema,
}));
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);

let written: string[];
let spy: MockInstance;

beforeEach(() => {
  written = [];
  spy = vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
    written.push(String(chunk));
    return true;
  }) as never);
});

afterEach(() => {
  spy.mockRestore();
});

/** Lines written by the Chat_Log_Line (event name `chat` followed by `time=`). */
const chatLines = () => written.join('').split('\n').filter((l) => /INFO chat time=/.test(l));

function fieldsOf(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of line.split(' INFO chat ')[1]!.split(' ')) {
    const eq = part.indexOf('=');
    if (eq > 0) out[part.slice(0, eq)] = part.slice(eq + 1);
  }
  return out;
}

function setup(script: ClaudeScriptStep[], env: Record<string, string> = {}) {
  const mcp = new FakeMcpClient(
    () => okResult(JSON.stringify({ id: DESIGN_ID, name: 'Plot', beds: [] })),
    mcpToolDefs,
  );
  const claude = new FakeClaudeClient(script, true);
  const config = loadProtectionConfig({ DEMO_ACCESS_CODE: CODE, TRUST_PROXY: 'true', ...env });
  const now = () => Date.UTC(2025, 5, 10, 2, 0, 0);
  const protection = {
    config,
    limiter: new ChatLimiter({ perHour: config.chatRatePerHour, dailyCap: config.chatDailyCap }, now),
    apiLimiter: new WindowLimiter(config.apiRatePerMinute, 60_000, now),
    seeded: new SeededRegistry([]),
  };
  const app = buildApp({ mcp, claude, tools, protection });
  const chat = (
    messages: unknown[],
    o: { code?: string | null } = {},
  ): Promise<Response> => {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-forwarded-for': RAW_IP,
    };
    const code = o.code === undefined ? CODE : o.code;
    if (code !== null) headers['X-Access-Code'] = code;
    return Promise.resolve(
      app.request('/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({ designId: DESIGN_ID, messages }),
      }),
    );
  };
  return { chat };
}

const hello = [{ role: 'user', content: 'hello' }];

describe('Chat_Log_Line', () => {
  it('writes one line with time, hashed ip, design, rounds and token counts when usage is present', async () => {
    const reply: ClaudeResponse = { ...response(textBlock('Hi')), usage: { inputTokens: 123, outputTokens: 45 } };
    const { chat } = setup([reply]);
    expect((await chat(hello)).status).toBe(200);

    const lines = chatLines();
    expect(lines).toHaveLength(1);
    const f = fieldsOf(lines[0]!);
    expect(Number.isNaN(Date.parse(f.time!))).toBe(false);
    expect(f.ip).toMatch(/^[0-9a-f]{12}$/);
    expect(f.design).toBe(DESIGN_ID);
    expect(f.rounds).toBe('1');
    expect(f.input_tokens).toBe('123');
    expect(f.output_tokens).toBe('45');
    expect(lines[0]).not.toContain(RAW_IP);
  });

  it('sums usage across rounds and reports the round count', async () => {
    const first: ClaudeResponse = {
      ...response(toolUse('t1', 'get_design', { design_id: DESIGN_ID })),
      usage: { inputTokens: 10, outputTokens: 2 },
    };
    const second: ClaudeResponse = { ...response(textBlock('Done')), usage: { inputTokens: 20, outputTokens: 3 } };
    const { chat } = setup([first, second]);
    expect((await chat(hello)).status).toBe(200);

    const f = fieldsOf(chatLines()[0]!);
    expect(f.rounds).toBe('2');
    expect(f.input_tokens).toBe('30');
    expect(f.output_tokens).toBe('5');
  });

  it('omits the token fields when no usage was reported', async () => {
    const { chat } = setup([response(textBlock('Hi'))]);
    expect((await chat(hello)).status).toBe(200);

    const lines = chatLines();
    expect(lines).toHaveLength(1);
    const f = fieldsOf(lines[0]!);
    expect(f.rounds).toBe('1');
    expect(f).not.toHaveProperty('input_tokens');
    expect(f).not.toHaveProperty('output_tokens');
  });

  it('is written even when the agent loop fails', async () => {
    const { chat } = setup([new Error('boom')]);
    expect((await chat(hello)).status).toBe(502);

    const lines = chatLines();
    expect(lines).toHaveLength(1);
    const f = fieldsOf(lines[0]!);
    expect(f.ip).toMatch(/^[0-9a-f]{12}$/);
    expect(f.design).toBe(DESIGN_ID);
  });

  it('writes no line for requests rejected before the loop (401, 400, 429)', async () => {
    const { chat } = setup([response(textBlock('Hi'))], { CHAT_RATE_PER_HOUR: '1', CHAT_MAX_MESSAGE_CHARS: '10' });

    expect((await chat(hello, { code: null })).status).toBe(401);
    expect((await chat(hello, { code: 'wrong' })).status).toBe(401);
    expect((await chat([{ role: 'user', content: 'x'.repeat(11) }])).status).toBe(400);
    expect(chatLines()).toHaveLength(0);

    expect((await chat(hello)).status).toBe(200);
    expect(chatLines()).toHaveLength(1);
    expect((await chat(hello)).status).toBe(429);
    expect(chatLines()).toHaveLength(1);
  });
});
