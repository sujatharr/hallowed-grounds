/**
 * apply_layout rejects a bed plant that would scorch or sulk in that bed, unless the entry has
 * userRequested: true (designer-polish task 9).
 *
 * Feature: designer-polish, Property 16 (example tests): a rejection changes nothing
 * **Validates: Requirements 15.1 to 15.12**
 */
import { describe, expect, it } from 'vitest';
import { applyLayout } from './applyLayout.js';
import type { LayoutInput } from './applyLayout.js';
import { checkDesign } from './checkDesign.js';
import { createDraft } from './drafts.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import type { Design, Point } from './types.js';

const YEAR = 2025;
const catalogue = loadCatalogue();
const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

let counter = 0;
const idFactory = (): string => {
  counter += 1;
  return `44444444-4444-4444-8444-${counter.toString(16).padStart(12, '0')}`;
};

const lot = (shaded: boolean): Design => ({
  id: `55555555-5555-4555-8555-00000000000${shaded ? 2 : 1}`,
  name: shaded ? 'Shaded lot' : 'Open lot',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: box(0, 0, 14, 14),
  // A tall house on the north (top) side shades the beds below it in winter.
  structures: shaded ? [{ id: 'h', name: 'Tall house', type: 'house', polygon: box(0, 9, 14, 14), height: 12 }] : [],
  beds: [],
  plantPlacements: [],
});

const draftOf = (d: Design): Design => createDraft(d, 'Draft', idFactory()).design;

/** First catalogue plant (small enough for the test bed) for which check_design gives `kind` in `design`. */
function plantWith(kind: 'scorch' | 'sulk' | 'none', shaded: boolean): { id: string; name: string } {
  for (const p of catalogue.searchPlants({})) {
    if (p.matureSpread > 1.2) continue;
    const d: Design = {
      ...lot(shaded),
      beds: [{ id: 'b', name: 'Bed', polygon: box(3, 2, 8, 7), surface: 'mulch' }],
      plantPlacements: [{ id: 'p', plantId: p.id, bedId: 'b', position: [5, 4], spread: 0.5 }],
    };
    const kinds = checkDesign(d, catalogue, YEAR).warnings.filter((w) => w.kind === 'scorch' || w.kind === 'sulk').map((w) => w.kind);
    if (kind === 'none' ? kinds.length === 0 : kinds.includes(kind)) return { id: p.id, name: p.commonName };
  }
  throw new Error(`no plant that gives ${kind} (shaded ${shaded})`);
}

const scorchy = plantWith('scorch', false);
const sulky = plantWith('sulk', true);
const fine = plantWith('none', false);

const layoutFor = (plantId: string, extra: Partial<{ userRequested: boolean | string }> = {}): LayoutInput => ({
  beds: [{ name: 'Bed', polygon: box(3, 2, 8, 7), plants: [{ plantId, count: 2, ...(extra as object) }] }],
});

describe('scorch is rejected', () => {
  const draft = draftOf(lot(false));
  const before = structuredClone(draft);
  const r = applyLayout(draft, layoutFor(scorchy.id), catalogue, idFactory, YEAR);

  it('rejects the whole call with plant_sun_mismatch', () => {
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe('plant_sun_mismatch');
  });

  it('names the plant, the bed, the word scorch and a one-decimal hours figure, within 200 characters', () => {
    if (r.ok) throw new Error('expected a rejection');
    expect(r.message).toContain(scorchy.name);
    expect(r.message).toContain('"Bed"');
    expect(r.message).toMatch(/scorch/);
    expect(r.message).toMatch(/\b\d+\.\d h\b/);
    expect(r.message).not.toMatch(/\d+\.\d{2,}/);
    expect(r.message.length).toBeLessThanOrEqual(200);
  });

  it('leaves the input Draft unchanged', () => {
    expect(draft).toEqual(before);
  });
});

describe('sulk is rejected', () => {
  const draft = draftOf(lot(true));
  const r = applyLayout(draft, layoutFor(sulky.id), catalogue, idFactory, YEAR);

  it('rejects with plant_sun_mismatch and says sulk with one-decimal hours', () => {
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.kind).toBe('plant_sun_mismatch');
    expect(r.message).toContain(sulky.name);
    expect(r.message).toMatch(/sulk/);
    expect(r.message).toMatch(/\b\d+\.\d h\b/);
    expect(r.message.length).toBeLessThanOrEqual(200);
  });
});

describe('userRequested lets a plant through', () => {
  it('accepts a scorching plant when userRequested is true, and check_design still warns', () => {
    const r = applyLayout(draftOf(lot(false)), layoutFor(scorchy.id, { userRequested: true }), catalogue, idFactory, YEAR);
    expect(r.ok, r.ok ? '' : r.message).toBe(true);
    if (!r.ok) return;
    expect(r.design.plantPlacements.length).toBe(2);
    const kinds = checkDesign(r.design, catalogue, YEAR).warnings.map((w) => w.kind);
    expect(kinds).toContain('scorch');
  });

  it('accepts a sulking plant when userRequested is true, and check_design still warns', () => {
    const r = applyLayout(draftOf(lot(true)), layoutFor(sulky.id, { userRequested: true }), catalogue, idFactory, YEAR);
    expect(r.ok, r.ok ? '' : r.message).toBe(true);
    if (!r.ok) return;
    expect(checkDesign(r.design, catalogue, YEAR).warnings.map((w) => w.kind)).toContain('sulk');
  });

  it('still rejects when userRequested is false', () => {
    const r = applyLayout(draftOf(lot(false)), layoutFor(scorchy.id, { userRequested: false }), catalogue, idFactory, YEAR);
    expect(r.ok).toBe(false);
  });

  it('rejects a userRequested that is not a boolean as invalid_layout', () => {
    const r = applyLayout(draftOf(lot(false)), layoutFor(fine.id, { userRequested: 'yes' }), catalogue, idFactory, YEAR);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('invalid_layout');
      expect(r.message).toMatch(/userRequested/);
    }
  });
});

describe('a plant that suits its bed is accepted', () => {
  it('is accepted with no flag', () => {
    const r = applyLayout(draftOf(lot(false)), layoutFor(fine.id), catalogue, idFactory, YEAR);
    expect(r.ok, r.ok ? '' : r.message).toBe(true);
  });
});

describe('a mixed layout is rejected as a whole', () => {
  const draft = draftOf(lot(false));
  const before = structuredClone(draft);
  const layout: LayoutInput = {
    structures: [{ name: 'Patio', type: 'patio', polygon: box(10, 1, 13, 4) }],
    beds: [
      { name: 'Good bed', polygon: box(1, 1, 5, 5), plants: [{ plantId: fine.id, count: 1 }] },
      { name: 'Bad bed', polygon: box(6, 1, 9.5, 5), plants: [{ plantId: scorchy.id, count: 1 }] },
    ],
  };
  const r = applyLayout(draft, layout, catalogue, idFactory, YEAR);

  it('rejects, names the bad bed and not the good one', () => {
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.kind).toBe('plant_sun_mismatch');
    expect(r.message).toContain('Bad bed');
    expect(r.message).not.toContain('Good bed');
  });

  it('applies nothing: the Draft is unchanged (no patio, no beds, no plants)', () => {
    expect(draft).toEqual(before);
    expect(draft.structures).toEqual([]);
    expect(draft.beds).toEqual([]);
  });
});

describe('several failures are listed within 200 characters', () => {
  it('names each bad bed, or says how many more', () => {
    const layout: LayoutInput = {
      beds: [
        { name: 'North bed', polygon: box(1, 1, 5, 5), plants: [{ plantId: scorchy.id, count: 1 }] },
        { name: 'South bed', polygon: box(6, 1, 10, 5), plants: [{ plantId: scorchy.id, count: 1 }] },
      ],
    };
    const r = applyLayout(draftOf(lot(false)), layout, catalogue, idFactory, YEAR);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.message.length).toBeLessThanOrEqual(200);
    expect(r.message).toContain('North bed');
    expect(r.message.includes('South bed') || /and \d+ more/.test(r.message)).toBe(true);
  });
});

describe('a structural failure wins over a sun mismatch', () => {
  it('reports the structural failure with the usual invalid_layout kind', () => {
    const layout: LayoutInput = {
      structures: [{ name: 'Hut', type: 'house', polygon: box(1, 1, 5, 5) }],
      beds: [
        { name: 'On the hut', polygon: box(2, 2, 4, 4) },
        { name: 'Bad bed', polygon: box(6, 1, 9.5, 5), plants: [{ plantId: scorchy.id, count: 1 }] },
      ],
    };
    const r = applyLayout(draftOf(lot(false)), layout, catalogue, idFactory, YEAR);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('invalid_layout');
      expect(r.message).not.toMatch(/scorch|sulk/);
    }
  });
});
