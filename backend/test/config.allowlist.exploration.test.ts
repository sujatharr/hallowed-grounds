import { describe, expect, it } from 'vitest';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';

/**
 * designer-fit task 1: the backend allowlist equals the literal 21-name list that the frontend
 * label test also holds. Keeps the two in step without a cross-package import.
 *
 * Feature: designer-fit, Property 1
 * **Validates: Requirements 2.5, 3.9**
 */
const EXPECTED_ALLOWLIST = [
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
  'find_spot',
];

describe('DEFAULT_TOOL_ALLOWLIST', () => {
  it('is the 21 tools in the literal list, in the same order', () => {
    expect(EXPECTED_ALLOWLIST).toHaveLength(21);
    expect([...DEFAULT_TOOL_ALLOWLIST]).toEqual(EXPECTED_ALLOWLIST);
  });
});
