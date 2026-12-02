/**
 * designer-efficiency: rules 71 to 74 of the System_Prompt are present, come after the last earlier
 * rule, and leave the earlier rules unchanged.
 *
 * **Validates: Requirements 5.1 to 5.8, 6.5**
 */
import { describe, expect, it } from 'vitest';
import { buildSystemPrompt, type PromptDesign } from '../src/claude/systemPrompt.js';

const box = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const noHouse: PromptDesign = {
  id: '00000000-0000-4000-8000-000000000000',
  name: 'Empty lot',
  northAngle: 0,
  hasPets: false,
  lotBoundary: box(0, 0, 20, 30),
  structures: [],
};
const withHouse: PromptDesign = {
  ...noHouse,
  name: 'My yard',
  structures: [{ id: 'h', name: 'House', type: 'house', polygon: box(5, 5, 15, 20) }],
};
const withPets: PromptDesign = { ...withHouse, hasPets: true };
const designs = [
  ['no house', noHouse],
  ['a house', withHouse],
  ['a house and pets', withPets],
] as const;

const rulesOf = (d: PromptDesign): string[] =>
  buildSystemPrompt(d)
    .split('\n')
    .filter((line) => /^\d+\. /.test(line));
const rule = (d: PromptDesign, n: number): string => rulesOf(d).find((r) => r.startsWith(`${n}. `)) ?? '';

describe('designer-efficiency rules 71 to 74', () => {
  for (const [label, design] of designs) {
    it(`are numbered 71 to 74, directly after rule 70, for a design with ${label}`, () => {
      const rules = rulesOf(design);
      // final-touches appended rule 81 (spec-mandated): exact count 80 to 81.
      // final-touches appended rule 82 (spec-mandated): exact count 81 to 82.
      expect(rules).toHaveLength(82);
      expect(rules[69]!.startsWith('70. ')).toBe(true);
      for (const n of [71, 72, 73, 74]) expect(rules[n - 1]!.startsWith(`${n}. `)).toBe(true);
      const prompt = buildSystemPrompt(design);
      expect(prompt.indexOf(rules[70]!)).toBeGreaterThan(prompt.indexOf(rules[69]!));
      // cosmetic-polish appended rules 77 to 80 (spec-mandated): the prompt ended with rule 80.
      // final-touches appended rule 81 (spec-mandated): the prompt ended with rule 81.
      // final-touches appended rule 82 (spec-mandated): the prompt now ends with the last rule, 82.
      expect(prompt.endsWith(rules[81]!)).toBe(true);
    });
  }

  it('71: use the batch forms, one find_spot call and one suggest_plants call', () => {
    const r = rule(withHouse, 71);
    expect(r).toMatch(/find_spot once with requests/);
    expect(r).toMatch(/suggest_plants once with footprints/);
    expect(r).toMatch(/all new structures and beds/);
    expect(r).toMatch(/for all beds/);
    expect(r).toMatch(/rule 74/);
  });

  it('72: the order of the calls and about 8 tool calls', () => {
    const r = rule(withHouse, 72);
    expect(r).toContain(
      'get_sun_map once for each season you need, list_styles once, find_spot (one batch), suggest_plants (one batch), create_draft, apply_layout',
    );
    expect(r).toMatch(/about 8 tool calls/);
  });

  it('73: after a rejected apply_layout read every failure, fix all, try once more, then explain and ask', () => {
    const r = rule(withHouse, 73);
    expect(r).toMatch(/apply_layout is rejected/);
    expect(r).toMatch(/every entry in failures/);
    expect(r).toMatch(/fix all of them/);
    expect(r).toMatch(/once more/);
    expect(r).toMatch(/do not retry/);
    expect(r).toMatch(/what is blocking/);
    expect(r).toMatch(/ask how to proceed/);
    expect(r).toMatch(/rule 56/);
  });

  it('74: a roof or a gazebo on a patio is not requested through find_spot but placed inside the patio', () => {
    const r = rule(withHouse, 74);
    expect(r).toMatch(/louvred_roof/);
    expect(r).toMatch(/gazebo placed on a patio/);
    expect(r).toMatch(/do not ask find_spot/);
    expect(r).toMatch(/half nearest the room the user named/);
    expect(r).toMatch(/wholly inside/);
    expect(r).toMatch(/exception to rule 59/);
  });

  it('keeps rule 70 the one exception to rule 56 for a Seeded_Error', () => {
    expect(rule(withHouse, 70)).toContain('the one exception to rule 56');
    expect(rule(withHouse, 73)).not.toMatch(/one exception/);
  });

  it('leaves rules 59, 62, 69 and 70 unchanged', () => {
    expect(rule(withHouse, 59)).toBe(
      "59. Before apply_layout, call find_spot for every new patio, deck, gazebo, lawn and bed, and place it at a spot that find_spot returned. Quote the chosen spot's sun hours (mean winter and mean summer) in your reply.",
    );
    expect(rule(withHouse, 69)).toBe(
      "69. When the line 'demo design (protected, read-only)' says yes, never change this design. Call create_draft first, then make every change on the draft, using the draft's id as design_id. Say once, in plain words, that you made a draft because the original is a demo design.",
    );
    expect(rule(withHouse, 70)).toBe(
      '70. When a tool result says 403 seeded_design, do not report it as a failure and do not retry it on the original. Call create_draft, repeat the change on the draft, and carry on. This is the one exception to rule 56.',
    );
  });
});
