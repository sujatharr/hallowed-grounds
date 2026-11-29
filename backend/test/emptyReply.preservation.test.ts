/**
 * Preservation tests for the empty-chat-reply bugfix (Property 2, backend).
 * Written on UNFIXED code; they must pass before and after the fix.
 *
 * **Validates: Requirements 3.1, 3.2, 3.3, 3.4**
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpToolDef } from '../src/mcp/types.js';
import {
  FakeClaudeClient,
  FakeMcpClient,
  errorResult,
  okResult,
  response,
  textBlock,
  toolUse,
  type ClaudeScriptStep,
} from './helpers/fakes.js';

const DESIGN = { id: 'd1', name: 'Plot', beds: [] };
const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design', 'add_bed', 'remove_item'].map(
  (name) => ({ name, description: name, inputSchema: schema }),
);
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);

function setup(script: ClaudeScriptStep[], handler?: (name: string) => ReturnType<typeof okResult>) {
  const claude = new FakeClaudeClient(script);
  const mcp = new FakeMcpClient((name) => (handler ? handler(name) : okResult(JSON.stringify(DESIGN))), mcpToolDefs);
  const app = buildApp({ mcp, claude, tools });
  const post = (body: unknown = { designId: 'd1', messages: [{ role: 'user', content: 'hello' }] }) =>
    app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  return { claude, mcp, post };
}

const nonBlank = fc.string({ minLength: 1, maxLength: 300 }).filter((s) => s.trim().length > 0);

describe('Preservation: chat route', () => {
  it('returns non-blank text with no tool calls unchanged', async () => {
    await fc.assert(
      fc.asyncProperty(nonBlank, async (text) => {
        const { post } = setup([response(textBlock(text))]);
        const res = await post();
        expect(res.status).toBe(200);
        const out = (await res.json()) as { reply: string; toolCalls: unknown[] };
        expect(out.reply).toBe(text);
        expect(out.toolCalls).toEqual([]);
      }),
      { numRuns: 30 },
    );
  });

  it('runs tool calls within the round limit in order with ok/error statuses, then returns the final text', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.boolean(), { minLength: 1, maxLength: 5 }), // true = tool succeeds
        nonBlank,
        async (outcomes, finalText) => {
          const script: ClaudeScriptStep[] = outcomes.map((_, i) =>
            response(toolUse(`t${i}`, 'add_bed', { design_id: 'd1', n: i })),
          );
          script.push(response(textBlock(finalText)));
          let n = 0;
          const { post, mcp } = setup(script, (name) => {
            if (name !== 'add_bed') return okResult(JSON.stringify(DESIGN));
            const ok = outcomes[n++]!;
            return ok ? okResult('added') : errorResult('nope');
          });
          const res = await post();
          expect(res.status).toBe(200);
          const out = (await res.json()) as {
            reply: string;
            toolCalls: { name: string; arguments: { n: number }; status: string }[];
          };
          expect(out.reply).toBe(finalText);
          expect(out.toolCalls.map((c) => c.status)).toEqual(outcomes.map((ok) => (ok ? 'ok' : 'error')));
          expect(out.toolCalls.map((c) => c.arguments.n)).toEqual(outcomes.map((_, i) => i));
          expect(mcp.calls.filter((c) => c.name === 'add_bed').map((c) => c.args.n)).toEqual(
            outcomes.map((_, i) => i),
          );
        },
      ),
      { numRuns: 25 },
    );
  });

  it('refuses a tool call naming another design_id and a tool outside the allowlist, without calling MCP', async () => {
    const { post, mcp } = setup([
      response(
        toolUse('a', 'add_bed', { design_id: 'other' }),
        toolUse('b', 'create_design', { name: 'x' }),
      ),
      response(textBlock('done')),
    ]);
    const res = await post();
    const out = (await res.json()) as { reply: string; toolCalls: { name: string; status: string }[] };
    expect(out.reply).toBe('done');
    expect(out.toolCalls.map((c) => c.status)).toEqual(['error', 'error']);
    expect(mcp.calls.filter((c) => c.name === 'add_bed' || c.name === 'create_design')).toEqual([]);
  });

  it('keeps the 400, 404, 502 and 503 mappings', async () => {
    // 400: invalid message content.
    const bad = setup([]);
    expect((await bad.post({ designId: 'd1', messages: [{ role: 'user', content: '' }] })).status).toBe(400);

    // 404: design not found.
    const nf = setup([], () => errorResult('NOT_FOUND: no such design'));
    expect((await nf.post()).status).toBe(404);

    // 502: model call fails.
    const fail = setup([new Error('boom')]);
    expect((await fail.post()).status).toBe(502);

    // 503: MCP unavailable.
    const claude = new FakeClaudeClient([]);
    const mcp = new FakeMcpClient(() => okResult(), mcpToolDefs);
    Object.defineProperty(mcp, 'available', { value: false });
    const app = buildApp({ mcp, claude, tools });
    const res = await app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ designId: 'd1', messages: [{ role: 'user', content: 'hello' }] }),
    });
    expect(res.status).toBe(503);
  });
});
