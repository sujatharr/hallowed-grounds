/**
 * final-touches: rules 81 and 82 of the System_Prompt, and the preservation of rules 1 to 80.
 *
 * Feature: final-touches
 * **Validates: Requirements 1.7, 1.8, 6.10 to 6.13, 7.1, 7.2**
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
  ['pets', withPets],
] as const;

/** The numbered rule lines of a prompt, in order. */
function rulesOf(design: PromptDesign): string[] {
  return buildSystemPrompt(design)
    .split('\n')
    .filter((line) => /^\d+\. /.test(line));
}

const RULE_81 =
  "81. When the user names a plant that has fits: false for the bed it would go in, don't place it yet. Say in one or two lines why it won't thrive there, in sun hours, offer up to two plants with fits: true that keep what the user wanted (for example scent or colour), and place the named plant only if the user confirms. Set userRequested: true only after the user confirms.";

const RULE_82 =
  '82. If apply_layout notes a bed as under-planted, top it up to the recommended count unless the user asked for fewer.';

describe('rules 81 and 82', () => {
  for (const [label, design] of designs) {
    it(`rule 81 is the approved text, word for word, directly before rule 82, for a design with ${label}`, () => {
      const rules = rulesOf(design);
      expect(rules[80]).toBe(RULE_81);
      expect(rules[80]).toContain('Set userRequested: true only after the user confirms.');
    });

    it(`rule 82 is the approved text, word for word, and the last rule, for a design with ${label}`, () => {
      const rules = rulesOf(design);
      expect(rules[81]).toBe(RULE_82);
      expect(buildSystemPrompt(design).endsWith(RULE_82)).toBe(true);
    });

    it(`gives exactly 82 rules numbered 1 to 82 with no gaps for a design with ${label}`, () => {
      const rules = rulesOf(design);
      expect(rules).toHaveLength(82);
      rules.forEach((r, i) => expect(r.startsWith(`${i + 1}. `), `rule ${i + 1}`).toBe(true));
    });
  }
});

describe('rules 1 to 80 are unchanged', () => {
  for (const [label, design] of designs) {
    it(`match the snapshot taken before final-touches for a design with ${label}`, () => {
      expect(rulesOf(design).slice(0, 80)).toMatchSnapshot();
    });
  }
});
