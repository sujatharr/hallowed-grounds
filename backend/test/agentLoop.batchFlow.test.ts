import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runAgentLoop } from '../src/agent/loop.js';
import type { ClaudeToolDef } from '../src/claude/types.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock, toolUse } from './helpers/fakes.js';

// Feature: designer-efficiency, Requirement 6.4: a whole-yard design with the batch flow
// finishes well inside the round limit.
// **Validates: Requirements 5.3, 6.4**

const DESIGN_ID = 'design-1';
const DRAFT_ID = 'draft-1';
const names = [
  'get_design',
  'get_sun_map',
  'list_styles',
  'find_spot',
  'suggest_plants',
  'create_draft',
  'apply_layout',
  'check_design',
];
const tools: ClaudeToolDef[] = names.map((name) => ({ name, description: name, input_schema: { type: 'object' } }));

let savedEnv: string | undefined;
beforeEach(() => {
  savedEnv = process.env.MAX_AGENT_ROUNDS;
  delete process.env.MAX_AGENT_ROUNDS;
});
afterEach(() => {
  if (savedEnv === undefined) delete process.env.MAX_AGENT_ROUNDS;
  else process.env.MAX_AGENT_ROUNDS = savedEnv;
});

const mcpHandler = (name: string) => {
  switch (name) {
    case 'create_draft':
      return okResult(JSON.stringify({ id: DRAFT_ID, name: 'Draft', draftOf: DESIGN_ID }));
    case 'find_spot':
      return okResult(JSON.stringify({ results: [] }));
    case 'suggest_plants':
      return okResult(JSON.stringify({ results: [] }));
    default:
      return okResult('{}');
  }
};

describe('agent loop with the batch flow', () => {
  it('finishes a whole-yard design in 8 rounds, well inside the limit of 30 and within 10', async () => {
    const claude = new FakeClaudeClient([
      response(toolUse('t1', 'get_sun_map', { design_id: DESIGN_ID, season: 'winter' })),
      response(toolUse('t2', 'get_sun_map', { design_id: DESIGN_ID, season: 'summer' })),
      response(toolUse('t3', 'list_styles', {})),
      response(
        toolUse('t4', 'find_spot', {
          design_id: DESIGN_ID,
          requests: [
            { label: 'Patio', width: 4, depth: 3, near_id: 'Bedroom' },
            { label: 'Herb bed', width: 2, depth: 1 },
            { label: 'Lawn', width: 5, depth: 5 },
          ],
        }),
      ),
      response(
        toolUse('t5', 'suggest_plants', {
          design_id: DESIGN_ID,
          footprints: [
            { label: 'Herb bed', polygon: [[0, 0], [2, 0], [2, 1], [0, 1]] },
            { label: 'Side bed', polygon: [[5, 0], [7, 0], [7, 1], [5, 1]] },
          ],
        }),
      ),
      response(toolUse('t6', 'create_draft', { design_id: DESIGN_ID, name: 'Draft' })),
      response(toolUse('t7', 'apply_layout', { design_id: DRAFT_ID, layout: { structures: [], beds: [] } })),
      response(textBlock('Here is a layout for your brief: ...')),
    ]);
    const mcp = new FakeMcpClient((name) => mcpHandler(name));

    const result = await runAgentLoop({
      designId: DESIGN_ID,
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Design my yard' }] }],
      claude,
      mcp,
      tools,
    });

    expect(result.stopReason).not.toBe('round_limit');
    expect(result.finalText).toBe('Here is a layout for your brief: ...');
    expect(result.finalText).not.toContain('ran out of steps');
    expect(result.rounds).toBe(8);
    expect(result.rounds).toBeLessThanOrEqual(10);
    expect(claude.calls).toHaveLength(8);
    expect(result.toolCalls.map((c) => c.name)).toEqual([
      'get_sun_map',
      'get_sun_map',
      'list_styles',
      'find_spot',
      'suggest_plants',
      'create_draft',
      'apply_layout',
    ]);
    expect(result.toolCalls.every((c) => c.status === 'ok')).toBe(true);
    expect(result.createdDraftId).toBe(DRAFT_ID);
    // One batched find_spot call and one batched suggest_plants call.
    expect(mcp.calls.filter((c) => c.name === 'find_spot')).toHaveLength(1);
    expect(mcp.calls.filter((c) => c.name === 'suggest_plants')).toHaveLength(1);
    expect(Array.isArray(mcp.calls.find((c) => c.name === 'find_spot')!.args.requests)).toBe(true);
    expect(Array.isArray(mcp.calls.find((c) => c.name === 'suggest_plants')!.args.footprints)).toBe(true);
  });

  it('lets the model fix a rejected apply_layout from the failures list and succeed on the second try', async () => {
    const failures = [
      { item: 'Patio', itemType: 'structure', kind: 'overlap', message: 'Structure overlaps obstacle "House"; structure not added.' },
      { item: 'Herb bed', itemType: 'bed', kind: 'plant_sun_mismatch', message: 'x', details: { suggestedPlantIds: ['a', 'b'] } },
    ];
    let applyCalls = 0;
    const claude = new FakeClaudeClient([
      response(toolUse('c1', 'create_draft', { design_id: DESIGN_ID, name: 'Draft' })),
      response(toolUse('a1', 'apply_layout', { design_id: DRAFT_ID, layout: { structures: [{ name: 'Patio' }] } })),
      response(toolUse('a2', 'apply_layout', { design_id: DRAFT_ID, layout: { structures: [{ name: 'Patio', fixed: true }] } })),
      response(textBlock('Done')),
    ]);
    const mcp = new FakeMcpClient((name) => {
      if (name !== 'apply_layout') return mcpHandler(name);
      applyCalls += 1;
      if (applyCalls > 1) return okResult('{"ok":true}');
      return {
        isError: true,
        content: [
          { type: 'text', text: 'Layout not applied: "Patio" (structure_overlap); "Herb bed" (plant_sun_mismatch)' },
          { type: 'text', text: JSON.stringify({ failures }) },
        ],
      };
    });

    const result = await runAgentLoop({
      designId: DESIGN_ID,
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Design my yard' }] }],
      claude,
      mcp,
      tools,
    });

    expect(result.finalText).toBe('Done');
    expect(result.toolCalls.map((c) => c.status)).toEqual(['ok', 'error', 'ok']);
    // The rejected result reaches the model with every failure in it.
    const rejected = claude.calls[2]!.messages.at(-1)!.content as Array<{ type: string; content: string; is_error?: boolean }>;
    expect(rejected[0]!.is_error).toBe(true);
    expect(rejected[0]!.content).toContain('"item":"Patio"');
    expect(rejected[0]!.content).toContain('"item":"Herb bed"');
    expect(rejected[0]!.content).toContain('suggestedPlantIds');
  });
});
