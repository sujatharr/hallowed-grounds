/**
 * designer-fit task 1 (bug condition exploration): schema and catalogue.
 * MUST FAIL on unfixed code: no `bright_flowers` tag, no `flowerColour`, four plants not merged.
 *
 * Feature: designer-fit, Property 1
 * **Validates: Requirements 2.8, 2.9, 2.10**
 */
import { describe, expect, it } from 'vitest';
import { loadCatalogue } from './jsonPlantCatalogue.js';
import { validatePlant } from './validatePlant.js';

const catalogue = loadCatalogue();
const all = catalogue.searchPlants({});
const get = (id: string): Record<string, unknown> | undefined =>
  catalogue.getPlant(id) as unknown as Record<string, unknown> | undefined;

const FLOWER_COLOURS: Record<string, string> = {
  canna_lily: 'red, orange or yellow',
  dwarf_ixora: 'orange-red',
  dwarf_golden_penda: 'golden yellow',
  pentas: 'red, pink or white',
  hibiscus: 'red, pink, orange or yellow',
  grevillea: 'red',
  bottlebrush: 'red',
  kangaroo_paw: 'yellow-green',
  pigface: 'magenta',
  clivia: 'orange',
  azalea: 'pink, red or white',
  lavender: 'purple',
  society_garlic: 'lilac',
  plumbago: 'pale blue',
  scaevola: 'purple-blue',
  frangipani: 'white, yellow or pink',
  gardenia: 'white',
  star_jasmine: 'white',
};

const BRIGHT = ['hibiscus', 'grevillea', 'bottlebrush', 'kangaroo_paw', 'pigface', 'clivia'];

function basePlant(): Record<string, unknown> {
  const hibiscus = get('hibiscus');
  if (!hibiscus) throw new Error('hibiscus missing from the catalogue');
  const copy = structuredClone(hibiscus);
  copy.tags = (copy.tags as string[]).filter((t) => t !== 'bright_flowers');
  delete copy.flowerColour;
  return copy;
}

describe('plant schema: bright_flowers and flowerColour', () => {
  it('accepts the tag bright_flowers', () => {
    const p = basePlant();
    p.tags = [...(p.tags as string[]), 'bright_flowers'];
    expect(validatePlant(p)).toEqual({ ok: true });
  });

  it('accepts a plant with no flowerColour', () => {
    expect(validatePlant(basePlant())).toEqual({ ok: true });
  });

  it('accepts a non-empty flowerColour', () => {
    expect(validatePlant({ ...basePlant(), flowerColour: 'red' })).toEqual({ ok: true });
  });

  it.each([[''], ['   '], [5], [null], [['red']], [{}]])('rejects flowerColour %j', (bad) => {
    const r = validatePlant({ ...basePlant(), flowerColour: bad });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.field).toBe('flowerColour');
  });
});

describe('catalogue: bright flowers', () => {
  it('has unique ids', () => {
    const ids = all.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('contains canna_lily, dwarf_ixora, dwarf_golden_penda and pentas', () => {
    for (const id of ['canna_lily', 'dwarf_ixora', 'dwarf_golden_penda', 'pentas']) {
      expect(get(id), `${id} missing`).toBeDefined();
    }
  });

  it('carries the 18 exact flowerColour values', () => {
    for (const [id, colour] of Object.entries(FLOWER_COLOURS)) {
      expect(get(id)?.flowerColour, id).toBe(colour);
    }
  });

  it('tags hibiscus, grevillea, bottlebrush, kangaroo_paw, pigface and clivia bright_flowers', () => {
    for (const id of BRIGHT) {
      expect(get(id)?.tags as string[] | undefined, id).toContain('bright_flowers');
    }
  });
});
