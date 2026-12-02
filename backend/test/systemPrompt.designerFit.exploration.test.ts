/**
 * designer-fit task 1 (bug condition exploration): the prompt has 80 rules, and rules 75 and 76 are
 * the fit rule and the bright-flowers rule. MUST FAIL on unfixed code (74 rules).
 *
 * Feature: designer-fit, Property 1
 * **Validates: Requirements 2.3, 2.10**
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
const designs = [
  ['no house', noHouse],
  ['a house', withHouse],
  ['a house and pets', { ...withHouse, hasPets: true }],
] as const;

const RULE_75 =
  '75. Use only plants with fits: true unless the user named the plant. If a bed has fitCount 0, move or resize it with find_spot before apply_layout.';
const RULE_76 =
  '76. When the user asks for bright or colourful flowers, prefer plants tagged bright_flowers and name the flower colour.';

const rulesOf = (d: PromptDesign): string[] =>
  buildSystemPrompt(d)
    .split('\n')
    .filter((line) => /^\d+\. /.test(line));

describe('designer-fit rules 75 and 76', () => {
  for (const [label, design] of designs) {
    it(`has 82 rules, with rule 75 then rule 76 as written, for a design with ${label}`, () => {
      const rules = rulesOf(design);
      // final-touches appended rule 81 (spec-mandated): exact count 80 to 81.
    // final-touches appended rule 82 (spec-mandated): exact count 81 to 82.
    expect(rules).toHaveLength(82);
      expect(rules[74]).toBe(RULE_75);
      expect(rules[75]).toBe(RULE_76);
      const prompt = buildSystemPrompt(design);
      expect(prompt.indexOf(RULE_76)).toBeGreaterThan(prompt.indexOf(RULE_75));
    });
  }
});
