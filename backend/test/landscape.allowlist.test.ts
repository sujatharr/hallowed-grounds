import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { runAgentLoop } from '../src/agent/loop.js';
import { DEFAULT_TOOL_ALLOWLIST, parseToolAllowlist } from '../src/config.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import { FakeClaudeClient, FakeMcpClient, response, textBlock, toolUse } from './helpers/fakes.js';

const NEW_TOOLS = ['add_tree', 'set_bed_edging', 'add_area', 'add_window', 'set_louvres', 'set_keep'] as const;
// designer-polish adds find_spot at the end of the default allowlist.
const DESIGNER_TOOLS = ['set_brief', 'get_sun_map', 'list_styles', 'create_draft', 'apply_layout', 'find_spot'];
const OLD_TOOLS = [
  'get_design',
  'add_bed',
  'add_structure',
  'remove_item',
  'suggest_plants',
  'place_plant',
  'check_design',
  'set_pets',
  'arrange_bed',
];

// **Validates: Requirements 15.1, 15.2, 21.2**
describe('landscape-elements: Tool_Allowlist', () => {
  it('keeps every existing tool and appends the six new tools in order', () => {
    expect([...DEFAULT_TOOL_ALLOWLIST]).toEqual([...OLD_TOOLS, ...NEW_TOOLS, ...DESIGNER_TOOLS]);
    expect(parseToolAllowlist(undefined)).toEqual([...OLD_TOOLS, ...NEW_TOOLS, ...DESIGNER_TOOLS]);
  });

  it('passes each new tool through the default allowlist conversion', () => {
    const defs = NEW_TOOLS.map((name) => ({
      name,
      description: name,
      inputSchema: { type: 'object' as const },
    }));
    const names = mcpToolsToClaudeTools(defs, DEFAULT_TOOL_ALLOWLIST).tools.map((t) => t.name);
    expect(names).toEqual([...NEW_TOOLS]);
  });
});

// Feature: landscape-elements, Property: the designId guard applies to the six new tools
// **Validates: Requirements 15.2, 21.2**
describe('landscape-elements: designId guard for the new tools', () => {
  const tools = DEFAULT_TOOL_ALLOWLIST.map((name) => ({
    name,
    description: 'd',
    input_schema: { type: 'object' as const },
  }));
  const idArb = fc.string({ minLength: 1, maxLength: 12 });

  it('forwards a call for the right design and blocks one for another design', async () => {
    await fc.assert(
      fc.asyncProperty(idArb, idArb, fc.constantFrom(...NEW_TOOLS), async (designId, otherId, tool) => {
        fc.pre(otherId !== designId);
        const claude = new FakeClaudeClient([
          response(
            toolUse('ok', tool, { design_id: designId }),
            toolUse('bad', tool, { design_id: otherId }),
          ),
          response(textBlock('done')),
        ]);
        const mcp = new FakeMcpClient();
        const result = await runAgentLoop({
          designId,
          systemPrompt: 's',
          messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
          claude,
          mcp,
          tools,
        });
        expect(mcp.calls).toEqual([{ name: tool, args: { design_id: designId } }]);
        expect(result.toolCalls.map((c) => c.status)).toEqual(['ok', 'error']);
        const last = claude.calls[1]!.messages.at(-1)!;
        const blocks = last.content as Array<Record<string, unknown>>;
        expect(blocks[1]!.is_error).toBe(true);
        expect(blocks[1]!.content).toBe(`You can only change the design in this conversation (${designId}).`);
      }),
      { numRuns: 20 },
    );
  });
});
