import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { newDesignId } from './ids.js';
import { DesignSchema } from './schema.js';
import { DesignStore } from './store.js';

const square = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
] as [number, number][];

const baseDesign = (id: string) => ({
  id,
  name: 'Test',
  postcode: '3000',
  northAngle: 0,
  lotBoundary: square,
  structures: [],
  beds: [],
  plantPlacements: [],
});

// Feature: plants-and-sun, Property 56: hasPets round-trips and defaults to false
// **Validates: Requirements 17.18, 20.1, 20.2, 20.3, 20.4**
describe('Property 56: hasPets round-trips and defaults to false', () => {
  it('round-trips a boolean hasPets through JSON and DesignSchema', () => {
    fc.assert(
      fc.property(fc.boolean(), (hasPets) => {
        const d = { ...baseDesign(newDesignId()), hasPets };
        expect(DesignSchema.parse(JSON.parse(JSON.stringify(d))).hasPets).toBe(hasPets);
      }),
      { numRuns: 100 },
    );
  });

  it('defaults to false when hasPets is absent', () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const parsed = DesignSchema.parse(JSON.parse(JSON.stringify(baseDesign(newDesignId()))));
        expect(parsed.hasPets).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('rejects a non-boolean hasPets', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.integer(), fc.constant(null)), (hasPets) => {
        expect(DesignSchema.safeParse({ ...baseDesign(newDesignId()), hasPets }).success).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('loads a stored Design file with no hasPets from DesignStore with hasPets false', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'hg-pets-'));
    try {
      const store = new DesignStore(dir);
      await store.init();
      const d = baseDesign(newDesignId());
      await writeFile(path.join(dir, `${d.id}.json`), JSON.stringify(d));
      const loaded = await store.load(d.id);
      expect(loaded.status).toBe('ok');
      if (loaded.status === 'ok') expect(loaded.design.hasPets).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
