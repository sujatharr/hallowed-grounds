import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { relative, resolve, sep } from 'node:path';
import { loadCatalogue } from './jsonPlantCatalogue.js';
import { validatePlant, isAspcaUrl } from './validatePlant.js';
import type { Category, Tag } from './types.js';

const catalogueUrl = new URL('./catalogue.json', import.meta.url);
const catalogue = loadCatalogue();
const plants = catalogue.searchPlants({});

const CATEGORY_MINIMUMS: Record<Category, number> = {
  herb: 4,
  vegetable: 4,
  native: 4,
  shrub: 4,
  groundcover: 4,
  fruit: 3,
  flowering: 3,
  shade: 3,
};

const TAG_MINIMUMS: Partial<Record<Tag, number>> = {
  fragrant: 4,
  fruiting: 4,
  flowering: 4,
};

describe('catalogue.json (Requirement 1)', () => {
  it('loads through loadCatalogue without throwing', () => {
    expect(() => loadCatalogue()).not.toThrow();
  });

  it('has between 36 and 51 plants (1.1)', () => {
    expect(plants.length).toBeGreaterThanOrEqual(36);
    expect(plants.length).toBeLessThanOrEqual(51);
  });

  it.each(Object.entries(CATEGORY_MINIMUMS))('has at least the minimum plants in category %s (1.2)', (category, min) => {
    expect(plants.filter((p) => p.category === category).length).toBeGreaterThanOrEqual(min);
  });

  it.each(Object.entries(TAG_MINIMUMS))('has at least the minimum plants tagged %s (1.3)', (tag, min) => {
    expect(plants.filter((p) => p.tags.includes(tag as Tag)).length).toBeGreaterThanOrEqual(min);
  });

  it('has unique ids (1.4)', () => {
    const ids = plants.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has only valid entries (1.5 to 1.15)', () => {
    for (const plant of plants) {
      const result = validatePlant(plant);
      expect(result, `plant ${plant.id}`).toEqual({ ok: true });
    }
  });

  it('has verified true on every entry (1.13)', () => {
    for (const plant of plants) {
      expect(plant.verified, `plant ${plant.id}`).toBe(true);
    }
  });

  it('has exactly 51 plants (1.2)', () => {
    expect(plants.length).toBe(51);
  });

  it('has 13 non_toxic, 14 toxic and 24 not_listed plants (1.4)', () => {
    const count = (s: string) => plants.filter((p) => p.toxicToPets.status === s).length;
    expect(count('non_toxic')).toBe(13);
    expect(count('toxic')).toBe(14);
    expect(count('not_listed')).toBe(24);
  });

  it('gives every toxic or non_toxic plant an aspca.org source (1.13)', () => {
    for (const plant of plants) {
      if (plant.toxicToPets.status === 'not_listed') continue;
      expect(plant.sources.some(isAspcaUrl), `plant ${plant.id}`).toBe(true);
    }
  });

  it('is not stored under data/ (17.9)', () => {
    const file = fileURLToPath(catalogueUrl);
    const rel = relative(resolve(fileURLToPath(new URL('../..', import.meta.url))), file);
    expect(rel.split(sep)[0]).not.toBe('data');
    expect(rel.split(sep).slice(0, 2)).toEqual(['src', 'plants']);
  });
});
