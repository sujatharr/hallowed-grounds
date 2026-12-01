/**
 * designer-fit task 2 (preservation): every existing plant keeps its id, sun class, mature spread
 * and tags. The table below was captured from the unfixed catalogue.json.
 *
 * The six plants that gain `bright_flowers` in task 3.2 are compared with that tag removed, so the
 * test passes on both the unfixed and the merged catalogue. (The tag itself is asserted in task 1.)
 * Plants added later are not in the table and are not checked here.
 *
 * Feature: designer-fit, Property 2: Preservation
 * **Validates: Requirements 3.7**
 */
import { describe, expect, it } from 'vitest';
import { loadCatalogue } from './jsonPlantCatalogue.js';

type Row = [id: string, sun: string, matureSpread: number, tags: string[]];

const SNAPSHOT: Row[] = [
  ['basil', 'full', 0.4, ['fragrant', 'edible', 'strong_scent', 'style_mediterranean_herb']],
  ['rosemary', 'full', 1, ['fragrant', 'edible', 'bee_friendly', 'strong_scent', 'low_maintenance', 'style_mediterranean_herb']],
  ['lemongrass', 'full', 1, ['fragrant', 'edible', 'strong_scent', 'style_tropical_resort']],
  ['vietnamese_mint', 'part', 0.8, ['fragrant', 'edible']],
  ['chives', 'full', 0.3, ['edible', 'flowering', 'bee_friendly', 'style_cottage']],
  ['oregano', 'full', 0.5, ['fragrant', 'edible', 'bee_friendly', 'strong_scent', 'low_maintenance', 'style_mediterranean_herb']],
  ['cherry_tomato', 'full', 0.6, ['fruiting', 'edible']],
  ['chilli', 'full', 0.6, ['fruiting', 'edible']],
  ['eggplant', 'full', 0.7, ['fruiting', 'edible']],
  ['sweet_potato', 'full', 1.5, ['edible']],
  ['silverbeet', 'part', 0.4, ['edible']],
  ['meyer_lemon', 'full', 2, ['fragrant', 'fruiting', 'flowering', 'edible', 'bee_friendly', 'style_mediterranean_herb']],
  ['passionfruit', 'full', 3, ['fruiting', 'flowering', 'edible', 'bee_friendly']],
  ['pawpaw', 'full', 2.5, ['fruiting', 'edible', 'style_tropical_resort']],
  ['pineapple', 'full', 1, ['fruiting', 'edible', 'low_maintenance', 'style_tropical_resort']],
  ['dwarf_banana', 'full', 2.5, ['fruiting', 'edible', 'style_tropical_resort']],
  ['frangipani', 'full', 3, ['fragrant', 'flowering', 'bee_friendly', 'low_maintenance', 'style_tropical_resort', 'style_coastal']],
  ['hibiscus', 'full', 1.8, ['flowering', 'bird_friendly', 'style_tropical_resort']],
  ['society_garlic', 'full', 0.4, ['flowering', 'bee_friendly', 'low_maintenance', 'strong_scent', 'style_coastal']],
  ['lavender', 'full', 1, ['fragrant', 'flowering', 'bee_friendly', 'strong_scent', 'style_mediterranean_herb', 'style_cottage']],
  ['lilly_pilly', 'full', 1.5, ['native', 'fruiting', 'edible', 'bird_friendly', 'flowering', 'style_modern_native']],
  ['grevillea', 'full', 2.5, ['native', 'flowering', 'bird_friendly', 'bee_friendly', 'low_maintenance', 'style_modern_native', 'style_coastal']],
  ['bottlebrush', 'full', 2, ['native', 'flowering', 'bird_friendly', 'bee_friendly', 'low_maintenance', 'style_modern_native', 'style_coastal']],
  ['kangaroo_paw', 'full', 0.8, ['native', 'flowering', 'bird_friendly', 'style_modern_native']],
  ['finger_lime', 'part', 2, ['native', 'fruiting', 'edible', 'fragrant']],
  ['gardenia', 'part', 1.5, ['fragrant', 'flowering', 'strong_scent', 'style_cottage', 'style_tropical_resort']],
  ['azalea', 'part', 1.2, ['flowering', 'bee_friendly', 'style_japanese_calm', 'style_cottage']],
  ['camellia', 'part', 1.8, ['flowering', 'low_maintenance', 'style_japanese_calm', 'style_cottage']],
  ['plumbago', 'full', 2, ['flowering', 'bee_friendly', 'low_maintenance', 'style_cottage', 'style_coastal']],
  ['dichondra', 'part', 1, ['native', 'low_maintenance', 'style_japanese_calm']],
  ['native_violet', 'shade', 0.6, ['native', 'flowering', 'style_japanese_calm']],
  ['pigface', 'full', 1.5, ['native', 'flowering', 'bird_friendly', 'low_maintenance', 'style_coastal']],
  ['scaevola', 'full', 1, ['native', 'flowering', 'bee_friendly', 'style_coastal']],
  ['birds_nest_fern', 'shade', 1.2, ['native', 'low_maintenance', 'style_tropical_resort', 'style_japanese_calm']],
  ['boston_fern', 'shade', 1, ['style_tropical_resort']],
  ['cast_iron_plant', 'shade', 0.8, ['low_maintenance', 'style_japanese_calm']],
  ['clivia', 'shade', 0.7, ['flowering', 'low_maintenance', 'style_japanese_calm']],
  ['thyme', 'full', 0.4, ['fragrant', 'edible', 'bee_friendly', 'strong_scent', 'style_mediterranean_herb']],
  ['sage', 'full', 0.6, ['fragrant', 'edible', 'bee_friendly', 'strong_scent', 'style_mediterranean_herb', 'style_cottage']],
  ['mint', 'part', 0.6, ['fragrant', 'edible', 'strong_scent']],
  ['murraya', 'full', 1.5, ['fragrant', 'flowering', 'bee_friendly', 'strong_scent', 'style_cottage']],
  ['star_jasmine', 'part', 1.5, ['fragrant', 'flowering', 'bee_friendly', 'strong_scent', 'low_maintenance', 'style_cottage']],
  ['lemon_myrtle', 'full', 3, ['native', 'fragrant', 'edible', 'flowering', 'bee_friendly', 'strong_scent', 'style_modern_native']],
  ['tahitian_lime', 'full', 2, ['fragrant', 'fruiting', 'flowering', 'edible', 'bee_friendly', 'style_mediterranean_herb']],
  ['cuban_oregano', 'part', 0.8, ['fragrant', 'edible', 'strong_scent', 'low_maintenance']],
  ['port_wine_magnolia', 'part', 2, ['fragrant', 'flowering', 'strong_scent', 'low_maintenance', 'style_japanese_calm']],
  ['brunfelsia', 'part', 1.5, ['fragrant', 'flowering', 'style_tropical_resort', 'style_cottage']],
  ['blushing_bromeliad', 'part', 0.5, ['low_maintenance', 'style_tropical_resort']],
  ['liriope', 'part', 0.4, ['flowering', 'low_maintenance', 'style_japanese_calm', 'style_modern_native']],
  ['lomandra', 'full', 0.8, ['native', 'low_maintenance', 'style_modern_native', 'style_coastal']],
  ['lilly_pilly_resistant', 'full', 1.5, ['native', 'edible', 'fruiting', 'flowering', 'bird_friendly', 'low_maintenance', 'style_modern_native']],
];

const GAINS_BRIGHT = new Set(['hibiscus', 'grevillea', 'bottlebrush', 'kangaroo_paw', 'pigface', 'clivia']);

const catalogue = loadCatalogue();

describe('existing catalogue plants are unchanged', () => {
  it('the snapshot lists 51 distinct plants', () => {
    expect(SNAPSHOT).toHaveLength(51);
    expect(new Set(SNAPSHOT.map((r) => r[0])).size).toBe(51);
  });

  it.each(SNAPSHOT)('%s keeps its sun, matureSpread and tags', (id, sun, matureSpread, tags) => {
    const p = catalogue.getPlant(id);
    expect(p, `${id} is missing`).toBeDefined();
    expect(p!.id).toBe(id);
    expect(p!.sun).toBe(sun);
    expect(p!.matureSpread).toBe(matureSpread);
    const actual = GAINS_BRIGHT.has(id) ? (p!.tags as string[]).filter((t) => t !== 'bright_flowers') : p!.tags;
    expect(actual).toEqual(tags);
  });
});
