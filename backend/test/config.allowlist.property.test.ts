import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { DEFAULT_TOOL_ALLOWLIST, parseToolAllowlist } from '../src/config.js';

const ws = fc.stringMatching(/^[ \t]{0,3}$/);
const name = fc.stringMatching(/^[A-Za-z0-9_-]{1,12}$/);
const emptyEntry = ws;

describe('Property 21: Allowlist parsing', () => {
  // Feature: groundskeeper-backend, Property 21: Allowlist parsing
  // **Validates: Requirements 2.15, 2.16**
  it('trims entries, drops empties, preserves order', () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(fc.tuple(ws, name, ws).map(([a, n, b]) => ({ n, raw: a + n + b })), emptyEntry.map((raw) => ({ n: null, raw }))), {
          maxLength: 8,
        }),
        (items) => {
          const raw = items.map((i) => i.raw).join(',');
          const expected = items.flatMap((i) => (i.n === null ? [] : [i.n]));
          expect(parseToolAllowlist(raw)).toEqual(
            expected.length > 0 ? expected : [...DEFAULT_TOOL_ALLOWLIST],
          );
        },
      ),
      { numRuns: 100 },
    );
  });

  // Feature: groundskeeper-backend, Property 21: Allowlist parsing
  // **Validates: Requirements 2.15, 2.16**
  it('arbitrary strings match the reference split/trim/filter behaviour', () => {
    fc.assert(
      fc.property(fc.option(fc.string(), { nil: undefined }), (raw) => {
        const ref = (raw ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
        expect(parseToolAllowlist(raw)).toEqual(ref.length > 0 ? ref : [...DEFAULT_TOOL_ALLOWLIST]);
      }),
      { numRuns: 100 },
    );
  });

  it('returns defaults for undefined and empty input', () => {
    const defaults = [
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
    expect(parseToolAllowlist(undefined)).toEqual(defaults);
    expect(parseToolAllowlist('')).toEqual(defaults);
  });

  // **Validates: Requirements 11.1, 11.2**
  it('default allowlist includes the three plant tools', () => {
    expect(DEFAULT_TOOL_ALLOWLIST).toEqual(
      expect.arrayContaining(['suggest_plants', 'place_plant', 'check_design']),
    );
    expect(DEFAULT_TOOL_ALLOWLIST).not.toContain('list_designs');
  });

  // **Validates: Requirements 9.1, 9.4**
  it('default allowlist includes add_structure alongside the existing tools', () => {
    expect(DEFAULT_TOOL_ALLOWLIST).toContain('add_structure');
    expect(DEFAULT_TOOL_ALLOWLIST).toEqual(
      expect.arrayContaining(['get_design', 'add_bed', 'remove_item']),
    );
    expect(parseToolAllowlist(undefined)).toContain('add_structure');
  });

  // **Validates: Requirements 11.1, 11.2, 11.3, 11.8**
  it('default allowlist includes set_pets', () => {
    expect(DEFAULT_TOOL_ALLOWLIST).toContain('set_pets');
    expect(parseToolAllowlist(undefined)).toContain('set_pets');
    expect(parseToolAllowlist('')).toContain('set_pets');
  });
});
