/**
 * Designer spec task 2.1: the chat reply limit.
 * The MAX_TOKENS value tests fail until task 2.2 raises the limit to 8192.
 *
 * **Validates: Requirements 7.2**
 */
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { runAgentLoop, CUT_OFF_MESSAGE } from '../src/agent/loop.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';
import { AnthropicClaudeClient, MAX_TOKENS, type AnthropicLike } from '../src/claude/client.js';
import type { ClaudeResponse, ClaudeToolDef } from '../src/claude/types.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpToolDef } from '../src/mcp/types.js';
import {
  FakeClaudeClient,
  FakeMcpClient,
  okResult,
  response,
  textBlock,
  toolUse,
} from './helpers/fakes.js';

const withStop = (r: ClaudeResponse, stopReason: string): ClaudeResponse =>
  ({ ...r, stopReason }) as ClaudeResponse;

const loopTools: ClaudeToolDef[] = [
  { name: 'get_design', description: '', input_schema: { type: 'object' } },
  { name: 'add_bed', description: '', input_schema: { type: 'object' } },
];

const runLoop = (claude: FakeClaudeClient, mcp: FakeMcpClient) =>
  runAgentLoop({
    designId: 'd1',
    systemPrompt: 'sys',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
    claude,
    mcp,
    tools: loopTools,
  });

const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design', 'add_bed', 'remove_item'].map(
  (name) => ({ name, description: name, inputSchema: schema }),
);
const { tools: routeTools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);

const postChat = async (claude: FakeClaudeClient, mcp: FakeMcpClient) => {
  const app = buildApp({ mcp, claude, tools: routeTools });
  const res = await app.request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ designId: 'd1', messages: [{ role: 'user', content: 'hello' }] }),
  });
  return { res, body: (await res.json()) as { reply: string } };
};

describe('max_tokens: cut-off tool call', () => {
  const cutOffToolCall = () =>
    new FakeClaudeClient([
      withStop(
        response(textBlock('Adding a bed'), toolUse('t1', 'add_bed', { design_id: 'd1', name: 'cut' })),
        'max_tokens',
      ),
    ]);

  it('does not run the tool and returns the cut-off message', async () => {
    const mcp = new FakeMcpClient();
    const out = await runLoop(cutOffToolCall(), mcp);
    expect(mcp.calls.filter((c) => c.name === 'add_bed')).toHaveLength(0);
    expect(out.finalText).toContain('reply was cut off');
    expect(out.finalText).toBe(CUT_OFF_MESSAGE);
    expect(out.finalText.trim().length).toBeGreaterThan(0);
    expect(out.stopReason).toBe('max_tokens');
  });

  it('returns the cut-off message to the user through the chat route', async () => {
    const mcp = new FakeMcpClient(() => okResult(JSON.stringify({ id: 'd1', name: 'Plot', beds: [] })), mcpToolDefs);
    const { res, body } = await postChat(cutOffToolCall(), mcp);
    expect(mcp.calls.filter((c) => c.name === 'add_bed')).toHaveLength(0);
    expect(res.status).toBe(200);
    expect(body.reply).toContain('reply was cut off');
  });
});

describe('max_tokens: partial text and no tool call', () => {
  const partial = () => new FakeClaudeClient([withStop(response(textBlock('Here is a lay')), 'max_tokens')]);

  it('replaces the partial text with the cut-off message', async () => {
    const out = await runLoop(partial(), new FakeMcpClient());
    expect(out.finalText).toContain('reply was cut off');
    expect(out.finalText).not.toBe('');
    expect(out.stopReason).toBe('max_tokens');
  });

  it('returns the cut-off message to the user through the chat route', async () => {
    const mcp = new FakeMcpClient(() => okResult(JSON.stringify({ id: 'd1', name: 'Plot', beds: [] })), mcpToolDefs);
    const { res, body } = await postChat(partial(), mcp);
    expect(res.status).toBe(200);
    expect(body.reply).toContain('reply was cut off');
  });
});

describe('MAX_TOKENS value', () => {
  it('equals 8192 and is the value the Claude client sends as max_tokens', async () => {
    expect(MAX_TOKENS).toBe(8192);
    const create = vi.fn(
      async (_body: Record<string, unknown>, _options?: { timeout?: number }) =>
        ({ content: [] }) as { content: unknown[] },
    );
    const sdk: AnthropicLike = { messages: { create } };
    const client = new AnthropicClaudeClient({ apiKey: 'k', model: 'm', sdk });
    await client.send({ system: 's', messages: [], tools: [] });
    expect(create.mock.calls[0]![0]).toMatchObject({ max_tokens: 8192 });
  });
});
