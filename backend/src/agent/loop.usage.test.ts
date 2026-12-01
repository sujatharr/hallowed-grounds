// Feature: demo-protection. The agent loop sums token usage across rounds.
// **Validates: Requirements 4.2, 4.3**
import { describe, expect, it } from 'vitest';
import type { ClaudeClientPort, ClaudeResponse, ClaudeToolDef } from '../claude/types.js';
import type { McpCallResult, McpClientPort } from '../mcp/types.js';
import { runAgentLoop } from './loop.js';

const DESIGN = 'design-1';
const TOOLS: ClaudeToolDef[] = [
  { name: 'get_design', description: 'x', input_schema: { type: 'object' } },
];

const mcp: McpClientPort = {
  listTools: async () => [],
  callTool: async (): Promise<McpCallResult> => ({ content: [{ type: 'text', text: '{}' }] }),
};

const toolRound = (usage?: { inputTokens: number; outputTokens: number }): ClaudeResponse => ({
  content: [{ type: 'tool_use', id: 't', name: 'get_design', input: { design_id: DESIGN } }],
  stopReason: 'tool_use',
  ...(usage ? { usage } : {}),
});
const finalRound = (usage?: { inputTokens: number; outputTokens: number }): ClaudeResponse => ({
  content: [{ type: 'text', text: 'done' }],
  stopReason: 'end_turn',
  ...(usage ? { usage } : {}),
});

function run(responses: ClaudeResponse[]) {
  let i = 0;
  const claude: ClaudeClientPort = { send: async () => responses[i++]! };
  return runAgentLoop({
    designId: DESIGN,
    systemPrompt: 's',
    messages: [],
    claude,
    mcp,
    tools: TOOLS,
  });
}

describe('runAgentLoop usage', () => {
  it('sums usage across rounds', async () => {
    const result = await run([
      toolRound({ inputTokens: 100, outputTokens: 10 }),
      toolRound({ inputTokens: 200, outputTokens: 20 }),
      finalRound({ inputTokens: 300, outputTokens: 30 }),
    ]);
    expect(result).toHaveProperty('usage', { inputTokens: 600, outputTokens: 60 });
  });

  it('leaves usage absent when no round reported it', async () => {
    const result = await run([toolRound(), finalRound()]);
    expect(result).not.toHaveProperty('usage');
  });

  it('sums only the rounds that reported usage', async () => {
    const result = await run([toolRound({ inputTokens: 5, outputTokens: 2 }), finalRound()]);
    expect(result).toHaveProperty('usage', { inputTokens: 5, outputTokens: 2 });
  });
});
