// Diagnostic test for hypothesis A (haunted-ui, Requirement 23.1): the post-loop get_design fails
// after the agent loop changed the design, and the route returns 200 with `design: null`.
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpToolDef } from '../src/mcp/types.js';
import {
  errorResult,
  FakeClaudeClient,
  FakeMcpClient,
  okResult,
  response,
  textBlock,
  toolUse,
} from './helpers/fakes.js';

const DESIGN = { id: 'd1', name: 'Plot', beds: [{ id: 'b1' }] };
const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['get_design', 'remove_item'].map((name) => ({
  name,
  description: name,
  inputSchema: schema,
}));
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);

function run(finalFails: 'error' | 'throw') {
  let gets = 0;
  const claude = new FakeClaudeClient([
    response(toolUse('t1', 'remove_item', { design_id: 'd1', item_id: 'b1' })),
    response(textBlock('Removed.')),
  ]);
  const mcp = new FakeMcpClient((name) => {
    if (name === 'get_design') {
      if (++gets > 1) {
        if (finalFails === 'throw') throw new Error('gone');
        return errorResult('late failure');
      }
      return okResult(JSON.stringify(DESIGN));
    }
    return okResult('removed');
  }, mcpToolDefs);
  const app = buildApp({ mcp, claude, tools });
  return app.request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ designId: 'd1', messages: [{ role: 'user', content: 'remove the bed' }] }),
  });
}

describe('POST /api/chat when the post-loop get_design fails (hypothesis A precondition)', () => {
  it.each(['error', 'throw'] as const)(
    'returns 200 with design null and the ok tool call when the final lookup %ss',
    async (mode) => {
      const res = await run(mode);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        reply: 'Removed.',
        toolCalls: [{ name: 'remove_item', arguments: { design_id: 'd1', item_id: 'b1' }, status: 'ok' }],
        design: null,
      });
    },
  );
});
