import { describe, expect, it } from 'vitest';
import { loadCatalogue } from '../src/plants/jsonPlantCatalogue.js';
import { validatePlant } from '../src/plants/validatePlant.js';
import { checkDesign } from '../src/checkDesign.js';
import { checkDesignOutput } from '../src/outputSchemas.js';
import type { Design } from '../src/types.js';

// Bug condition exploration (plan-visuals-polish task 1). These FAIL on unfixed code.
// Validates: Requirements 1.3, 2.3, 2.3b, 2.3c

const FORM_VALUES = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'];

const MAPPING: Record<string, string[]> = {
  // Entries after the first 37 were added by the designer catalogue merge (14 plants); designer-fit added 4 more (canna_lily, dwarf_ixora, dwarf_golden_penda, pentas).
  canopy: [
    'lilly_pilly',
    'meyer_lemon',
    'finger_lime',
    'passionfruit',
    'lemon_myrtle',
    'tahitian_lime',
    'lilly_pilly_resistant',
  ],
  flowering: [
    'murraya',
    'port_wine_magnolia',
    'brunfelsia',
    'lavender',
    'frangipani',
    'hibiscus',
    'grevillea',
    'bottlebrush',
    'gardenia',
    'azalea',
    'camellia',
    'plumbago',
    'dwarf_ixora',
    'dwarf_golden_penda',
    'pentas',
  ],
  herb: [
    'basil',
    'rosemary',
    'oregano',
    'vietnamese_mint',
    'cherry_tomato',
    'chilli',
    'eggplant',
    'silverbeet',
    'thyme',
    'sage',
    'mint',
    'cuban_oregano',
  ],
  strappy: [
    'blushing_bromeliad',
    'liriope',
    'lomandra',
    'lemongrass',
    'chives',
    'society_garlic',
    'kangaroo_paw',
    'pineapple',
    'cast_iron_plant',
    'clivia',
    'canna_lily',
  ],
  groundcover: ['star_jasmine', 'dichondra', 'native_violet', 'pigface', 'scaevola', 'sweet_potato'],
  fern: ['boston_fern', 'birds_nest_fern', 'dwarf_banana', 'pawpaw'],
};
const EXPECTED_FORM: Record<string, string> = {};
for (const [form, ids] of Object.entries(MAPPING)) for (const id of ids) EXPECTED_FORM[id] = form;

const catalogue = loadCatalogue();
const plants = catalogue.searchPlants({});

describe('validatePlant form (2.3b)', () => {
  const base = plants[0] as unknown as Record<string, unknown>;

  it.each(FORM_VALUES)('accepts form %s', (form) => {
    expect(validatePlant({ ...base, form })).toEqual({ ok: true });
  });

  it('rejects a missing form', () => {
    const { form: _omit, ...rest } = base;
    expect(validatePlant(rest).ok).toBe(false);
  });

  it('rejects an unknown or non-string form', () => {
    expect(validatePlant({ ...base, form: 'tree' }).ok).toBe(false);
    expect(validatePlant({ ...base, form: 3 }).ok).toBe(false);
  });
});

describe('catalogue form (2.3, 2.3c)', () => {
  it('has all 55 plants in the mapping', () => {
    expect(plants.length).toBe(55);
    expect(Object.keys(EXPECTED_FORM).length).toBe(55);
  });

  it('gives every plant the form from requirement 2.3', () => {
    for (const p of plants) {
      const form = (p as unknown as { form?: string }).form;
      expect(FORM_VALUES, `plant ${p.id}`).toContain(form);
      expect(form, `plant ${p.id}`).toBe(EXPECTED_FORM[p.id]);
    }
  });
});

describe('check_design plants form (1.3, 2.3)', () => {
  const design: Design = {
    id: 'd1',
    name: 'D',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 20],
      [0, 20],
    ],
    structures: [],
    beds: [
      {
        id: 'b1',
        name: 'Front',
        polygon: [
          [8, 8],
          [12, 8],
          [12, 12],
          [8, 12],
        ],
        surface: 'mulch',
      },
    ],
    plantPlacements: [
      { id: 'pl1', plantId: 'lavender', bedId: 'b1', position: [9, 9], spread: 0.5 },
      { id: 'pl2', plantId: 'lemongrass', bedId: 'b1', position: [11, 11], spread: 0.5 },
    ],
  };
  const result = checkDesign(design, catalogue, 2025);

  it('carries the catalogue form in each plants entry', () => {
    expect((result.plants.lavender as unknown as { form?: string }).form).toBe('flowering');
    expect((result.plants.lemongrass as unknown as { form?: string }).form).toBe('strappy');
  });

  it('parses against the output schema with form present', () => {
    expect(checkDesignOutput.plants.safeParse(result.plants).success).toBe(true);
    const entry = { commonName: 'a', botanicalName: 'b', category: 'herb' };
    // Schema must require a valid form.
    expect(checkDesignOutput.plants.safeParse({ x: entry }).success).toBe(false);
    expect(checkDesignOutput.plants.safeParse({ x: { ...entry, form: 'strappy' } }).success).toBe(true);
    expect(checkDesignOutput.plants.safeParse({ x: { ...entry, form: 'tree' } }).success).toBe(false);
  });
});
