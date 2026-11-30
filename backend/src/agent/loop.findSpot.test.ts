// Feature: designer-polish. find_spot is on the default allowlist and the designId guard applies to it.
// **Validates: Requirements 2.20**
import { describe, expect, it } from 'vitest';
import { DEFAULT_TOOL_ALLOWLIST } from '../config.js';
import type { ClaudeClientPort, ClaudeResponse, ClaudeToolDef } from '../claude/types.js';
import type { McpCallResult, McpClientPort } from '../mcp/types.js';
import { runAgentLoop } from './loop.js';

const CHAT = 'chat-design';
const TOOLS: ClaudeToolDef[] = [{ name: 'find_spot', description: 'x', input_schema: { type: 'object' } }];

function setup(designIdInCall: string) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const mcp: McpClientPort = {
    listTools: async () => [],
    callTool: async (name, args): Promise<McpCallResult> => {
      calls.push({ name, args });
      return { content: [{ type: 'text', text: '{"candidates":[]}' }], structuredContent: { candidates: [] } };
    },
  };
  const responses: ClaudeResponse[] = [
    {
      content: [{ type: 'tool_use', id: 't1', name: 'find_spot', input: { design_id: designIdInCall, width: 3, depth: 3 } }],
      stopReason: 'tool_use',
    },
    { content: [{ type: 'text', text: 'done' }], stopReason: 'end_turn' },
  ];
  let i = 0;
  const claude: ClaudeClientPort = { send: async () => responses[i++]! };
  return { calls, run: () => runAgentLoop({ designId: CHAT, systemPrompt: 's', messages: [], claude, mcp, tools: TOOLS }) };
}

describe('find_spot in the backend', () => {
  it('is on the default allowlist', () => {
    expect(DEFAULT_TOOL_ALLOWLIST).toContain('find_spot');
  });

  it('is called for the chat design', async () => {
    const s = setup(CHAT);
    const r = await s.run();
    expect(s.calls.map((c) => c.name)).toEqual(['find_spot']);
    expect(r.toolCalls[0]!.status).toBe('ok');
  });

  it('is refused, without calling the MCP server, for another design id', async () => {
    const s = setup('someone-elses-design');
    const r = await s.run();
    expect(s.calls).toEqual([]);
    expect(r.toolCalls[0]!.status).toBe('error');
  });
});
