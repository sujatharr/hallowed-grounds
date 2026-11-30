// Feature: designer-polish. Preservation: the existing designer tools stay on the default
// allowlist and the designId guard still rejects another design id.
// **Validates: Requirements 2.20, 18.1**
import { describe, expect, it } from 'vitest';
import { isAllowedDesignId } from './agent/loop.js';
import { DEFAULT_TOOL_ALLOWLIST } from './config.js';

const EXISTING_TOOLS = [
  'get_design',
  'add_bed',
  'add_structure',
  'remove_item',
  'suggest_plants',
  'place_plant',
  'check_design',
  'set_pets',
  'arrange_bed',
  'add_tree',
  'set_bed_edging',
  'add_area',
  'add_window',
  'set_louvres',
  'set_keep',
  'set_brief',
  'get_sun_map',
  'list_styles',
  'create_draft',
  'apply_layout',
];

describe('default tool allowlist keeps the existing tools', () => {
  for (const name of EXISTING_TOOLS) {
    it(`allows ${name}`, () => {
      expect(DEFAULT_TOOL_ALLOWLIST).toContain(name);
    });
  }
});

describe('designId guard', () => {
  const chat = 'design-1';
  it('allows the chat design', () => {
    expect(isAllowedDesignId(chat, chat, new Set(), new Set())).toBe(true);
  });
  it('allows a draft of the chat design', () => {
    expect(isAllowedDesignId(chat, 'draft-1', new Set(['draft-1']), new Set())).toBe(true);
    expect(isAllowedDesignId(chat, 'draft-2', new Set(), new Set(['draft-2']))).toBe(true);
  });
  it('rejects another design id', () => {
    expect(isAllowedDesignId(chat, 'other', new Set(['draft-1']), new Set())).toBe(false);
  });
  it('rejects a missing or non-string design id', () => {
    expect(isAllowedDesignId(chat, undefined, new Set(), new Set())).toBe(false);
    expect(isAllowedDesignId(chat, 5, new Set(), new Set())).toBe(false);
  });
});
