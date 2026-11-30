import fc from 'fast-check';
import { describe, it } from 'vitest';
import { buildScene } from './sceneBuilder';
import { colours, designAndCheck } from './testArbitraries';

describe('buildScene one object per item', () => {
  it('produces one ground and exactly one uniquely keyed object per item', () => {
    // Feature: plan-3d-view, Property 2: One Scene_Object per item, uniquely keyed
    // **Validates: Requirements 5.3, 5.4, 5.5, 5.6, 5.7**
    fc.assert(
      fc.property(designAndCheck, ({ design, check }) => {
        const scene = buildScene(design, check, 'summer', colours);
        const items = scene.objects.filter((o) => o.kind !== 'effect');
        const count = (kind: string) => items.filter((o) => o.kind === kind).length;

        if (count('ground') !== 1) return false;
        if (count('bed') !== design.beds.length) return false;
        if (count('structure') !== design.structures.length) return false;
        if (count('plant') !== design.plantPlacements.length) return false;
        if (count('tree') !== (design.trees ?? []).length) return false;
        if (count('window') !== (design.windows ?? []).length) return false;
        if (items.length !== 1 + design.beds.length + design.structures.length + design.plantPlacements.length + (design.trees ?? []).length + (design.windows ?? []).length) return false;

        const keys = items.map((o) => `${o.kind}|${o.sourceId}`);
        if (new Set(keys).size !== keys.length) return false;

        // Effect objects are separate: they never use an item kind and have unique ids.
        const effectIds = scene.objects.filter((o) => o.kind === 'effect').map((o) => o.id);
        return new Set(effectIds).size === effectIds.length;
      }),
      { numRuns: 20 },
    );
  });
});
