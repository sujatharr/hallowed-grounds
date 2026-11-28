import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/claude/systemPrompt.js';

const design = {
  id: '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b',
  name: 'Test',
  northAngle: 0,
  lotBoundary: [
    [0, 0],
    [10, 0],
    [10, 20],
    [0, 20],
  ],
};

describe('System_Prompt plant rules', () => {
  const prompt = buildSystemPrompt(design);

  // **Validates: Requirements 12.1**
  it('ties sun and warning claims to the latest check_design result', () => {
    expect(prompt).toContain('latest check_design result');
    expect(prompt).toMatch(/sun hours, sun fit and plant warnings/);
  });

  // **Validates: Requirements 12.2**
  it('requires suggest_plants before recommending, and only its results', () => {
    expect(prompt).toContain('call suggest_plants before recommending a plant');
    expect(prompt).toContain('recommend only the Plants it returns');
  });

  // **Validates: Requirements 12.3**
  it('requires check_design after placing a plant and reporting its Warnings', () => {
    expect(prompt).toContain('After placing a plant, call check_design');
    expect(prompt).toContain('report the Warnings');
  });

  // **Validates: Requirements 12.4**
  it('requires pet_safe true when pets are mentioned', () => {
    expect(prompt).toContain('pet_safe true');
    expect(prompt).toContain('mentions pets');
  });

  // **Validates: Requirements 12.5**
  it('offers a netted_enclosure or shade_house for possum favourites in unprotected Beds', () => {
    expect(prompt).toContain('possum favourite');
    expect(prompt).toContain('no enclosureId');
    expect(prompt).toMatch(/offer a netted_enclosure or a shade_house/);
  });

  // **Validates: Requirements 12.6**
  it('says pet status has not been checked against the ASPCA list when verified is false', () => {
    expect(prompt).toContain("pet status has not been checked against the ASPCA list");
    expect(prompt).not.toContain('data is unverified');
  });

  // **Validates: Requirements 12.9, 12.10**
  it('tells the model to call set_pets when pets are mentioned or denied', () => {
    expect(prompt).toContain('call set_pets with has_pets true or false');
    expect(prompt).toContain('says they have none');
  });

  // **Validates: Requirements 12.11**
  it('contains the verbatim pet_safe rule', () => {
    expect(prompt).toContain('If the design has pets, call suggest_plants with pet_safe');
  });

  // **Validates: Requirements 12.12, 12.13**
  describe('snapshot hasPets', () => {
    const snapshotOf = (p: string): Record<string, unknown> => {
      const m = /<design_snapshot>\n([\s\S]*?)\n<\/design_snapshot>/.exec(p);
      return JSON.parse(m![1]!) as Record<string, unknown>;
    };

    it('includes hasPets true', () => {
      expect(snapshotOf(buildSystemPrompt({ ...design, hasPets: true })).hasPets).toBe(true);
    });

    it('includes hasPets false', () => {
      expect(snapshotOf(buildSystemPrompt({ ...design, hasPets: false })).hasPets).toBe(false);
    });

    it('includes hasPets false for a Design with none', () => {
      const snap = snapshotOf(buildSystemPrompt(design));
      expect('hasPets' in snap).toBe(true);
      expect(snap.hasPets).toBe(false);
    });
  });

  // **Validates: Requirements 12.14**
  it('says pet_safe applies to suggestions only', () => {
    expect(prompt).toContain('The pet_safe filter applies to suggestions only');
    expect(prompt).toContain('pet_safe. This applies to suggestions only');
  });

  // **Validates: Requirements 12.15**
  it('places a specifically requested plant even if toxic or unlisted, then reports the check_design warning', () => {
    expect(prompt).toContain('asks for a specific plant, place it with place_plant even if it is toxic to pets or not on the ASPCA list');
    expect(prompt).toContain('call check_design and tell the user about the Warning it shows');
    expect(prompt).toContain('pet_toxic');
  });

  // **Validates: Requirements 12.16**
  it('never refuses a plant only for pet reasons', () => {
    expect(prompt).toContain('Never refuse to place a plant only for pet reasons');
    expect(prompt).toContain('Bed not found, plant too large, overlap, outside the Bed');
  });

  // **Validates: Requirements 12.17**
  it('does not call set_pets when hasPets already has that value', () => {
    expect(prompt).toContain('Do not call set_pets when hasPets already has that value');
  });

  // **Validates: Requirements 12.18**
  it('contains the new-information rule without a "data that wasn\'t from a tool" exception', () => {
    const rule25 = prompt.split('\n').find((l) => l.startsWith('25. '));
    expect(rule25).toBeDefined();
    expect(rule25).toContain(
      "When new information (like pets) changes your suggestions, say what changed and why, e.g. 'Now that I know you have a dog, here are the pet-safe options.'",
    );
    expect(rule25).toContain(
      'Only call an earlier answer a mistake if it broke one of these rules for the Design as it was at the time.',
    );
    expect(rule25).not.toContain("data that wasn't from a tool");
    expect(prompt).not.toContain("data that wasn't from a tool");
    expect(prompt).not.toContain('verbatim');
  });

  // **Validates: Requirements 12.20**
  it('tells the model earlier suggestions came from suggest_plants and must not be retracted', () => {
    const rule26 = prompt.split('\n').find((l) => l.startsWith('26. '));
    expect(rule26).toBeDefined();
    expect(rule26).toContain('do not show the tool calls behind them');
    expect(rule26).toContain('as having come from suggest_plants');
    expect(rule26).toContain('for the Design as it was then');
    expect(rule26).toContain('never a reason to call an earlier answer a mistake, apologise for it, retract it, or tell the user to disregard it');
    expect(rule26).toContain('Say what changed and why, then give the new results.');
  });

  // **Validates: Requirements 12.20**
  it('scopes the mistake-correction rule to directions and positions', () => {
    const rule7 = prompt.split('\n').find((l) => l.startsWith('7. '));
    expect(rule7).toContain('a mistake about a direction or position');
    expect(rule7).toContain(
      'This applies to directions and positions only, not to plant suggestions that changed because of new information.',
    );
  });

  // **Validates: Requirements 12.8**
  it('keeps the plant rules after the earlier numbered rules', () => {
    for (const n of [14, 15, 16, 17, 18]) {
      expect(prompt).toContain(`\n${n}. `);
    }
    expect(prompt.indexOf('\n13. ')).toBeLessThan(prompt.indexOf('\n14. '));
  });
});
