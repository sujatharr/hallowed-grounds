import { describe, expect, it } from 'vitest';
import { isAllowedDesignId } from '../src/agent/loop.js';
import { DEFAULT_TOOL_ALLOWLIST, parseToolAllowlist } from '../src/config.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';

// Feature: designer, task 16.1. MUST FAIL until tasks 16.2 and 16.3 are done.
// **Validates: Requirements 7.1, 7.2, 7.27**

const NEW_TOOLS = ['set_brief', 'get_sun_map', 'list_styles', 'suggest_plants', 'create_draft', 'apply_layout'] as const;

describe('designer: Tool_Allowlist', () => {
  it('contains the six designer tools', () => {
    for (const t of NEW_TOOLS) expect(DEFAULT_TOOL_ALLOWLIST).toContain(t);
    for (const t of NEW_TOOLS) expect(parseToolAllowlist(undefined)).toContain(t);
  });

  it('keeps the existing landscape tools', () => {
    for (const t of ['get_design', 'add_bed', 'arrange_bed', 'set_keep', 'check_design']) {
      expect(DEFAULT_TOOL_ALLOWLIST).toContain(t);
    }
  });

  it('sends Claude exactly the intersection of the allowlist and the tools the server offers', () => {
    const offered = [
      ...NEW_TOOLS,
      'get_design',
      'list_designs', // offered by the server, not on the allowlist
      'create_design', // offered by the server, not on the allowlist
      'some_future_tool', // offered by the server, not on the allowlist
    ].map((name) => ({ name, description: name, inputSchema: { type: 'object' as const } }));
    const sent = mcpToolsToClaudeTools(offered, DEFAULT_TOOL_ALLOWLIST).tools.map((t) => t.name);
    const expected = offered.map((t) => t.name).filter((n) => DEFAULT_TOOL_ALLOWLIST.includes(n));
    expect(sent).toEqual(expected);
    expect(sent).toEqual(expect.arrayContaining([...NEW_TOOLS]));
    expect(sent).not.toContain('list_designs');
    expect(sent).not.toContain('create_design');
    expect(sent).not.toContain('some_future_tool');
  });
});

describe('designer: isAllowedDesignId', () => {
  const CHAT = 'chat-design';
  const atStart = new Set(['draft-at-start']);
  const created = new Set(['draft-created-in-request']);

  it.each([
    ['the Chat_Design', CHAT, true],
    ['a Draft listed at request start', 'draft-at-start', true],
    ['an id from an earlier successful create_draft in the request', 'draft-created-in-request', true],
    ['a Draft of another Design', 'draft-of-other', false],
    ['an unrelated id', 'unrelated', false],
    ['an id from a failed create_draft', 'draft-failed', false],
    ['an empty id', '', false],
  ])('%s -> %s', (_label, requested, expected) => {
    expect(isAllowedDesignId(CHAT, requested, atStart, created)).toBe(expected);
  });

  it('allows only the Chat_Design when both sets are empty', () => {
    expect(isAllowedDesignId(CHAT, CHAT, new Set(), new Set())).toBe(true);
    expect(isAllowedDesignId(CHAT, 'x', new Set(), new Set())).toBe(false);
  });
});
