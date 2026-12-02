import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runAgentLoop } from '../src/agent/loop.js';
import type { ClaudeToolDef } from '../src/claude/types.js';
import { FakeClaudeClient, FakeMcpClient, response, textBlock, toolUse } from './helpers/fakes.js';

/**
 * Bug 1.3 exploration: a failing `callTool` must write an INFO `mcp_call_failed tool=<name>` line,
 * without the error message. MUST FAIL on unfixed code.
 *
 * **Validates: Requirements 1.3, 2.3**
 */

const tools: ClaudeToolDef[] = [{ name: 'add_bed', description: '', input_schema: { type: 'object' } }];
let lines: string[];

beforeEach(() => {
  lines = [];
  vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  }) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('runAgentLoop MCP failure logging', () => {
  it('logs mcp_call_failed with the tool name and never the error message', async () => {
    const claude = new FakeClaudeClient([
      response(toolUse('t1', 'add_bed', { design_id: 'd1', name: 'x' })),
      response(textBlock('done')),
    ]);
    const mcp = new FakeMcpClient(() => {
      throw new Error('MCP_Server is unavailable ERROR-DETAIL-zzz');
    });
    await runAgentLoop({
      designId: 'd1',
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
      claude,
      mcp,
      tools,
    });
    const line = lines.find((l) => l.includes('INFO mcp_call_failed'));
    expect(line).toBeDefined();
    expect(line).toContain('tool=add_bed');
    expect(line).toContain('error_name=Error');
    expect(lines.join('')).not.toContain('ERROR-DETAIL-zzz');
  });
});
