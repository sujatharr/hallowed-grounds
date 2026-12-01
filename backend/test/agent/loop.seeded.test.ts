// Feature: demo-protection. The agent loop refuses changing tool calls on seeded designs.
// **Validates: Requirements 3.12, 3.21, 3.22, 5.7a**
import { describe, expect, it } from 'vitest';
import { runAgentLoop } from '../../src/agent/loop.js';
import type { AgentLoopParams } from '../../src/agent/types.js';
import type {
  ClaudeClientPort,
  ClaudeContentBlock,
  ClaudeMessage,
  ClaudeResponse,
  ClaudeToolDef,
} from '../../src/claude/types.js';
import type { McpCallResult, McpClientPort } from '../../src/mcp/types.js';
import { READ_ONLY_TOOLS, SeededRegistry } from '../../src/protection/seeded.js';

const S = '00000000-0000-4000-8000-000000000000';
const D = '11111111-1111-4111-8111-111111111111';

const READ_ONLY_NAMES = [...READ_ONLY_TOOLS];
const TOOL_NAMES = [...READ_ONLY_NAMES, 'place_plant', 'brand_new_tool'];
const TOOLS: ClaudeToolDef[] = TOOL_NAMES.map((name) => ({
  name,
  description: name,
  input_schema: { type: 'object' },
}));

const ok = (data: unknown): McpCallResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
  structuredContent: data as Record<string, unknown>,
});

function makeMcp(): { port: McpClientPort; calls: Array<{ name: string; args: unknown }> } {
  const calls: Array<{ name: string; args: unknown }> = [];
  const port: McpClientPort = {
    listTools: async () => [],
    callTool: async (name, args): Promise<McpCallResult> => {
      calls.push({ name, args });
      if (name === 'create_draft') return ok({ id: D });
      if (name === 'list_designs') return ok([]);
      return ok({ ok: true });
    },
  };
  return { port, calls };
}

const toolUse = (id: string, name: string, input: Record<string, unknown>): ClaudeContentBlock => ({
  type: 'tool_use',
  id,
  name,
  input,
});

function script(rounds: ClaudeContentBlock[][]): {
  claude: ClaudeClientPort;
  seen: ClaudeMessage[][];
} {
  const seen: ClaudeMessage[][] = [];
  let i = 0;
  const claude: ClaudeClientPort = {
    send: async (req) => {
      seen.push(req.messages.map((m) => ({ ...m })));
      const content = rounds[i++] ?? [{ type: 'text', text: 'done' }];
      const isTool = content.some((b) => b.type === 'tool_use');
      return { content, stopReason: isTool ? 'tool_use' : 'end_turn' } as ClaudeResponse;
    },
  };
  return { claude, seen };
}

function toolResults(msgs: ClaudeMessage[]): Array<{ content: string; is_error?: boolean }> {
  const out: Array<{ content: string; is_error?: boolean }> = [];
  for (const m of msgs) {
    if (typeof m.content === 'string') continue;
    for (const b of m.content) {
      if (b.type === 'tool_result') {
        out.push({ content: String(b.content), ...(b.is_error ? { is_error: true } : {}) });
      }
    }
  }
  return out;
}

function run(
  rounds: ClaudeContentBlock[][],
  mcpPort: McpClientPort,
  opts: { seeded?: SeededRegistry } = {},
) {
  const { claude, seen } = script(rounds);
  const params: AgentLoopParams = {
    designId: S,
    systemPrompt: 's',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'go' }] }],
    claude,
    mcp: mcpPort,
    tools: TOOLS,
    ...(opts.seeded ? { seeded: opts.seeded } : {}),
  };
  return { promise: runAgentLoop(params), seen };
}

const registry = new SeededRegistry([S]);

describe('runAgentLoop on a seeded design', () => {
  it('blocks a changing call, tells the model why, and records an error', async () => {
    const { port, calls } = makeMcp();
    const { promise, seen } = run(
      [[toolUse('t1', 'place_plant', { design_id: S })]],
      port,
      { seeded: registry },
    );
    const result = await promise;

    expect(calls.filter((c) => c.name === 'place_plant')).toHaveLength(0);
    const results = toolResults(seen[1]!);
    expect(results).toHaveLength(1);
    expect(results[0]!.is_error).toBe(true);
    expect(results[0]!.content).toContain('403');
    expect(results[0]!.content).toContain('seeded_design');
    expect(results[0]!.content).toContain('make a draft');
    expect(result.toolCalls).toEqual([
      {
        name: 'place_plant',
        arguments: { design_id: S },
        status: 'error',
        reason:
          '403 seeded_design: This is a demo design; make a draft to change it. Call create_draft for this design, then repeat the change on the draft.',
      },
    ]);
  });

  it.each(READ_ONLY_NAMES)('sends read-only tool %s to the MCP port', async (name) => {
    const { port, calls } = makeMcp();
    const { promise } = run([[toolUse('t1', name, { design_id: S })]], port, { seeded: registry });
    const result = await promise;
    // The loop itself calls list_designs once with {} at start, so match on the model's arguments.
    const fromModel = calls.filter(
      (c) => c.name === name && (c.args as { design_id?: string }).design_id === S,
    );
    expect(fromModel).toHaveLength(1);
    expect(result.toolCalls[0]!.status).toBe('ok');
  });

  it('blocks a tool that is not on the read-only list', async () => {
    const { port, calls } = makeMcp();
    const { promise } = run([[toolUse('t1', 'brand_new_tool', { design_id: S })]], port, {
      seeded: registry,
    });
    const result = await promise;
    expect(calls.filter((c) => c.name === 'brand_new_tool')).toHaveLength(0);
    expect(result.toolCalls[0]!.status).toBe('error');
  });

  it('recovers through a draft and never changes the original', async () => {
    const { port, calls } = makeMcp();
    const { promise } = run(
      [
        [toolUse('t1', 'place_plant', { design_id: S })],
        [toolUse('t2', 'create_draft', { design_id: S })],
        [toolUse('t3', 'place_plant', { design_id: D })],
        [{ type: 'text', text: 'done' }],
      ],
      port,
      { seeded: registry },
    );
    const result = await promise;

    expect(result.createdDraftId).toBe(D);
    const names = calls.map((c) => c.name);
    expect(names).toContain('create_draft');
    expect(calls.some((c) => c.name === 'place_plant' && (c.args as { design_id: string }).design_id === D)).toBe(true);
    expect(calls.some((c) => c.name === 'place_plant' && (c.args as { design_id: string }).design_id === S)).toBe(false);
    expect(result.toolCalls.map((c) => c.status)).toEqual(['error', 'ok', 'ok']);
  });

  it('runs a changing call on S when no registry is given', async () => {
    const { port, calls } = makeMcp();
    const { promise } = run([[toolUse('t1', 'place_plant', { design_id: S })]], port);
    const result = await promise;
    expect(calls.filter((c) => c.name === 'place_plant')).toHaveLength(1);
    expect(result.toolCalls[0]!.status).toBe('ok');
  });

  it('does not affect a call without design_id', async () => {
    const { port, calls } = makeMcp();
    const { promise } = run([[toolUse('t1', 'list_designs', {})]], port, { seeded: registry });
    const result = await promise;
    expect(calls.filter((c) => c.name === 'list_designs').length).toBeGreaterThanOrEqual(1);
    expect(result.toolCalls[0]!.status).toBe('ok');
  });
});
