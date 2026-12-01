import { describe, it, expect } from 'vitest';
import { changedDesign } from './designChangeDetection';

// Literal copy of the backend Tool_Allowlist (backend/src/config.ts DEFAULT_TOOL_ALLOWLIST).
// If the backend adds a tool, add it to one of the two lists below.
const CHANGING = [
  'add_bed',
  'add_structure',
  'remove_item',
  'place_plant',
  'set_pets',
  'arrange_bed',
  'add_tree',
  'set_bed_edging',
  'add_area',
  'add_window',
  'set_louvres',
  'set_keep',
  'set_brief',
  'create_draft',
  'apply_layout',
];
const READ_ONLY = ['get_design', 'suggest_plants', 'check_design', 'get_sun_map', 'list_styles', 'find_spot'];

const ok = (name: string) => [{ name, arguments: {}, status: 'ok' as const }];

describe('allowlisted tools are classified', () => {
  it('covers all 21 allowlisted names without overlap', () => {
    expect(CHANGING.length + READ_ONLY.length).toBe(21);
    expect(new Set([...CHANGING, ...READ_ONLY]).size).toBe(21);
  });

  it.each(CHANGING)('%s is design-changing', (name) => {
    expect(changedDesign(ok(name))).toBe(true);
  });

  it.each(READ_ONLY)('%s is read-only', (name) => {
    expect(changedDesign(ok(name))).toBe(false);
  });
});
