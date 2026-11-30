import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CheckResult, Design } from '../api/types';
import { buildScene } from './sceneBuilder';
import { colours, designAndCheck, richCheckFor } from './testArbitraries';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v);
  }
  return value;
}

const input = designAndCheck.chain(({ design, check }) =>
  fc.record({
    design: fc.constant(design),
    check: richCheckFor(design, check?.warnings ?? []).map((rich) => rich ?? check),
    season: fc.constantFrom('summer' as const, 'winter' as const),
  }),
);

describe('buildScene determinism and non-mutation', () => {
  it('gives deep-equal scenes for equal arguments and leaves its inputs unchanged', () => {
    // Feature: plan-3d-view, Property 3: Scene_Builder is deterministic and non-mutating
    // **Validates: Requirements 5.8, 5.9**
    fc.assert(
      fc.property(input, fc.boolean(), ({ design, check, season }, freeze) => {
        const designBefore: Design = structuredClone(design);
        const checkBefore: CheckResult | null = structuredClone(check);
        if (freeze) {
          deepFreeze(design);
          deepFreeze(check);
        }

        const first = buildScene(design, check, season, colours);
        const second = buildScene(design, check, season, colours);

        expect(second).toEqual(first);
        expect(design).toEqual(designBefore);
        expect(check).toEqual(checkBefore);
      }),
      { numRuns: 20 },
    );
  });
});
