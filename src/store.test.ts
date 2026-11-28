import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { withDerivedEnclosureIds } from './deriveEnclosures.js';
import { newDesignId } from './ids.js';
import { DesignSchema } from './schema.js';
import { DesignStore } from './store.js';
import type { Design, Point } from './types.js';

let dir: string;
let store: DesignStore;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-store-'));
  store = new DesignStore(dir);
  await store.init();
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

// JSON cannot represent -0, so normalise it.
const coord = fc
  .double({ noNaN: true, noDefaultInfinity: true })
  .map((n) => (Object.is(n, -0) ? 0 : n));
const point = fc.tuple(coord, coord) as fc.Arbitrary<Point>;
const polygon = fc.array(point, { minLength: 3, maxLength: 8 });
const text = fc.string({ minLength: 1, maxLength: 30 });

const designArb: fc.Arbitrary<Design> = fc
  .record({
    id: fc.uuid({ version: 4 }),
    name: text,
    postcode: fc.stringMatching(/^[0-9]{4}$/),
    northAngle: fc.integer({ min: 0, max: 359 }),
    lotBoundary: polygon,
    ids: fc.uniqueArray(fc.uuid({ version: 4 }), { minLength: 12, maxLength: 12 }),
    structures: fc.array(
      fc.record({
        name: text,
        type: fc.constantFrom('house', 'shed', 'fence' as const),
        polygon,
      }),
      { maxLength: 3 },
    ),
    beds: fc.array(
      fc.record({ name: text, polygon, surface: fc.constantFrom('mulch', 'gravel' as const) }),
      { maxLength: 3 },
    ),
    placements: fc.array(
      fc.record({
        plantId: text,
        bedIndex: fc.nat(100),
        position: point,
        spread: fc.double({ min: 0.01, max: 150, noNaN: true }),
      }),
      { maxLength: 3 },
    ),
  })
  .map((r) => {
    let n = 0;
    const structures = r.structures.map((s) => ({ id: r.ids[n++], ...s }));
    const beds = r.beds.map((b) => ({ id: r.ids[n++], ...b }));
    const plantPlacements =
      beds.length === 0
        ? []
        : r.placements.map((p) => ({
            id: r.ids[n++],
            plantId: p.plantId,
            bedId: beds[p.bedIndex % beds.length].id,
            position: p.position,
            spread: p.spread,
          }));
    return {
      id: r.id,
      name: r.name,
      postcode: r.postcode,
      northAngle: r.northAngle,
      lotBoundary: r.lotBoundary,
      structures,
      beds,
      plantPlacements,
      hasPets: false,
    } as Design;
  });

const baseDesign = (): Design => ({
  id: newDesignId(),
  name: 'Back yard',
  postcode: '0800',
  northAngle: 0,
  lotBoundary: [
    [0, 0],
    [20, 0],
    [20, 15],
  ],
  structures: [],
  beds: [],
  plantPlacements: [],
  hasPets: false,
});

describe('DesignStore', () => {
  // Feature: hallowed-grounds-mcp-server, Property 1: Design serialization round trip
  // **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 2.3, 2.5, 3.1, 10.5**
  it('Feature: hallowed-grounds-mcp-server, Property 1: save then load returns an equal design', async () => {
    await fc.assert(
      fc.asyncProperty(designArb, async (design) => {
        expect(DesignSchema.safeParse(design).success).toBe(true);
        expect(await store.save(design)).toEqual({ status: 'ok' });
        const loaded = await store.load(design.id);
        expect(loaded).toEqual({ status: 'ok', design });
      }),
      { numRuns: 20 },
    );
  }, 30_000);

  it('keeps the leading zero of postcode "0800"', async () => {
    const design = baseDesign();
    await store.save(design);
    const loaded = await store.load(design.id);
    expect(loaded.status === 'ok' && loaded.design.postcode).toBe('0800');
  });

  it('returns not_found for a valid but unsaved ID', async () => {
    expect(await store.load(newDesignId())).toEqual({ status: 'not_found' });
  });

  it('returns not_found for an invalid ID without touching the filesystem', async () => {
    expect(await store.load('../etc/passwd')).toEqual({ status: 'not_found' });
  });

  describe('derived enclosureId on load', () => {
    const rect = (x: number, y: number, w: number, h: number): Point[] => [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
    const rectArb = fc
      .tuple(
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 1, max: 8 }),
        fc.integer({ min: 1, max: 8 }),
      )
      .map(([x, y, w, h]) => rect(x, y, w, h));

    const enclosureDesignArb = fc
      .record({
        id: fc.uuid({ version: 4 }),
        ids: fc.uniqueArray(fc.uuid({ version: 4 }), { minLength: 8, maxLength: 8 }),
        structures: fc.array(
          fc.record({
            type: fc.constantFrom(
              'house',
              'path',
              'netted_enclosure',
              'shade_house',
              'glasshouse',
            ),
            polygon: rectArb,
          }),
          { maxLength: 4 },
        ),
        beds: fc.array(
          fc.record({
            polygon: rectArb,
            stored: fc.option(fc.string({ minLength: 1, maxLength: 12 }), { nil: undefined }),
          }),
          { maxLength: 4 },
        ),
      })
      .map((r) => {
        const structures = r.structures.map((s, i) => ({
          id: r.ids[i],
          name: `s${i}`,
          type: s.type,
          polygon: s.polygon,
        }));
        const beds = r.beds.map((b, i) => ({
          id: r.ids[4 + i],
          name: `b${i}`,
          polygon: b.polygon,
          surface: 'mulch' as const,
        }));
        const stored = r.beds.map((b) => b.stored);
        const design = {
          id: r.id,
          name: 'D',
          postcode: '4000',
          northAngle: 0,
          lotBoundary: rect(0, 0, 20, 20),
          structures,
          beds,
          plantPlacements: [],
          hasPets: false,
        } as Design;
        return { design, stored };
      });

    // Feature: yard-structures-and-enclosures, Property 20: Loading always returns the derived view, never the stored value
    // **Validates: Requirements 5.2, 5.3, 5.5**
    it('Feature: yard-structures-and-enclosures, Property 20: loading returns the derived view, never the stored value', async () => {
      await fc.assert(
        fc.asyncProperty(enclosureDesignArb, async ({ design, stored }) => {
          const withStored = {
            ...design,
            beds: design.beds.map((b, i) =>
              stored[i] === undefined ? b : { ...b, enclosureId: stored[i] },
            ),
          };
          await writeFile(path.join(dir, `${design.id}.json`), JSON.stringify(withStored), 'utf8');
          const loaded = await store.load(design.id);
          const expected = withDerivedEnclosureIds(design);
          expect(loaded).toEqual({ status: 'ok', design: expected });
        }),
        { numRuns: 20 },
      );
    }, 30_000);

    // Feature: yard-structures-and-enclosures, Property 1: Backward-compatible loading of legacy designs
    // **Validates: Requirements 1.4, 15.7**
    it('Feature: yard-structures-and-enclosures, Property 1: legacy designs load ok and gain no height', async () => {
      await fc.assert(
        fc.asyncProperty(designArb, async (design) => {
          const legacy = {
            ...design,
            beds: design.beds.map(({ enclosureId: _e, ...b }) => b),
            structures: design.structures.map(({ height: _h, ...s }) => s),
          };
          await writeFile(path.join(dir, `${design.id}.json`), JSON.stringify(legacy), 'utf8');
          const loaded = await store.load(design.id);
          expect(loaded.status).toBe('ok');
          if (loaded.status === 'ok') {
            expect(loaded.design.structures).toHaveLength(legacy.structures.length);
            for (const s of loaded.design.structures) expect('height' in s).toBe(false);
          }
        }),
        { numRuns: 20 },
      );
    }, 30_000);

    const fixture = (): Design => ({
      ...baseDesign(),
      lotBoundary: rect(0, 0, 20, 20),
      structures: [
        { id: newDesignId(), name: 'Net', type: 'netted_enclosure', polygon: rect(0, 0, 5, 5) },
      ],
      beds: [
        { id: newDesignId(), name: 'Herbs', polygon: rect(1, 1, 2, 2), surface: 'mulch' },
        { id: newDesignId(), name: 'Open', polygon: rect(10, 10, 2, 2), surface: 'mulch' },
      ],
    });

    it('loads ok with the derived value when the stored enclosureId is wrong', async () => {
      const d = fixture();
      const raw = {
        ...d,
        beds: [
          { ...d.beds[0], enclosureId: 'wrong-id' },
          { ...d.beds[1], enclosureId: d.structures[0].id },
        ],
      };
      await writeFile(path.join(dir, `${d.id}.json`), JSON.stringify(raw), 'utf8');
      const loaded = await store.load(d.id);
      expect(loaded.status).toBe('ok');
      if (loaded.status === 'ok') {
        expect(loaded.design.beds[0].enclosureId).toBe(d.structures[0].id);
        expect('enclosureId' in loaded.design.beds[1]).toBe(false);
      }
    });

    it('loads ok with the derived value when the stored enclosureId is dangling', async () => {
      const d = fixture();
      const raw = {
        ...d,
        structures: [],
        beds: [{ ...d.beds[0], enclosureId: d.structures[0].id }],
      };
      await writeFile(path.join(dir, `${d.id}.json`), JSON.stringify(raw), 'utf8');
      const loaded = await store.load(d.id);
      expect(loaded.status).toBe('ok');
      if (loaded.status === 'ok') {
        expect('enclosureId' in loaded.design.beds[0]).toBe(false);
      }
    });

    it('does not add a height to structures stored without one', async () => {
      const d = fixture();
      await store.save(d);
      const loaded = await store.load(d.id);
      expect(loaded.status).toBe('ok');
      if (loaded.status === 'ok') expect('height' in loaded.design.structures[0]).toBe(false);
    });

    it.each([-0.1, 30.1, 1000, -5])('reports height %s as corrupt', async (height) => {
      const d = fixture();
      const raw = { ...d, structures: [{ ...d.structures[0], height }] };
      await writeFile(path.join(dir, `${d.id}.json`), JSON.stringify(raw), 'utf8');
      expect((await store.load(d.id)).status).toBe('corrupt');
    });

    it.each([0, 30])('accepts the boundary height %s', async (height) => {
      const d = fixture();
      const raw = { ...d, structures: [{ ...d.structures[0], height }] };
      await writeFile(path.join(dir, `${d.id}.json`), JSON.stringify(raw), 'utf8');
      expect((await store.load(d.id)).status).toBe('ok');
    });
  });

  // Feature: hallowed-grounds-mcp-server, Property 4: Corrupt files are rejected and left unchanged
  // **Validates: Requirements 2.5, 2.6**
  describe('Feature: hallowed-grounds-mcp-server, Property 4: corrupt files', () => {
    const malformedJson = fc.string({ maxLength: 60 }).filter((s) => {
      try {
        JSON.parse(s);
        return false;
      } catch {
        return true;
      }
    });

    const schemaInvalid = fc.oneof(
      fc
        .json()
        .filter((s) => !DesignSchema.safeParse(JSON.parse(s)).success),
      designArb.map((d) => JSON.stringify({ ...d, postcode: 'abc' })),
      designArb.map((d) => JSON.stringify({ ...d, northAngle: 360 })),
      designArb.map((d) => JSON.stringify({ ...d, lotBoundary: d.lotBoundary.slice(0, 2) })),
      designArb.map((d) => JSON.stringify({ ...d, id: 'not-a-uuid' })),
      designArb.map((d) => {
        const { beds: _beds, ...rest } = d;
        return JSON.stringify(rest);
      }),
    );

    it.each([
      ['malformed JSON', malformedJson],
      ['schema-invalid JSON', schemaInvalid],
    ])('rejects %s and leaves the file unchanged', async (_label, content) => {
      await fc.assert(
        fc.asyncProperty(content, async (body) => {
          const id = newDesignId();
          const file = path.join(dir, `${id}.json`);
          const bytes = Buffer.from(body, 'utf8');
          await writeFile(file, bytes);

          const result = await store.load(id);

          expect(result.status).toBe('corrupt');
          expect((await readFile(file)).equals(bytes)).toBe(true);
        }),
        { numRuns: 20 },
      );
    }, 30_000);
  });
});
