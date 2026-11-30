// Designer spec task 7.1: catalogue content tests. Expected to fail until tasks 7.2 to 7.4.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { TAGS } from './types.js';
import { validatePlant } from './validatePlant.js';

type Json = Record<string, unknown> & { id: string; tags: string[] };

function readJson(url: URL): Json[] {
  return JSON.parse(readFileSync(url, 'utf8')) as Json[];
}

const catalogue = readJson(new URL('./catalogue.json', import.meta.url));
const docsMain = readJson(new URL('../../docs/new-plants.json', import.meta.url));
const docsLow = readJson(new URL('../../docs/new-plants-low-maintenance.json', import.meta.url));

const STYLE_TAGS = [
  'style_tropical_resort',
  'style_coastal',
  'style_mediterranean_herb',
  'style_japanese_calm',
  'style_cottage',
  'style_modern_native',
];

describe('designer plant catalogue content', () => {
  it('TAGS contains the new scent, maintenance and Style tags (4.4)', () => {
    const tags = TAGS as readonly string[];
    for (const t of ['fragrant', 'low_maintenance', 'strong_scent', ...STYLE_TAGS]) {
      expect(tags, `missing tag ${t}`).toContain(t);
    }
  });

  it('has no rodent_deterring tag in TAGS or the catalogue (4.6)', () => {
    expect(TAGS as readonly string[]).not.toContain('rodent_deterring');
    for (const p of catalogue) expect(p.tags).not.toContain('rodent_deterring');
  });

  it('every catalogue entry passes validatePlant, with unique ids (9.5)', () => {
    const ids = new Set<string>();
    for (const p of catalogue) {
      const r = validatePlant(p);
      expect(r.ok, `${p.id}: ${r.ok ? '' : `${r.field} ${r.message}`}`).toBe(true);
      expect(ids.has(p.id), `duplicate id ${p.id}`).toBe(false);
      ids.add(p.id);
    }
  });

  it('the docs files hold 7 + 7 entries', () => {
    expect(docsMain).toHaveLength(7);
    expect(docsLow).toHaveLength(7);
  });

  it.each([...docsMain, ...docsLow].map((d) => [d.id, d] as const))(
    'merged entry %s is in the catalogue with the same toxicToPets and sources (4.1, 4.3)',
    (id, doc) => {
      const entry = catalogue.find((p) => p.id === id);
      expect(entry, `${id} missing from catalogue.json`).toBeDefined();
      expect(entry!.toxicToPets).toEqual(doc.toxicToPets);
      expect(entry!.sources).toEqual(doc.sources);
    },
  );

  it.each(STYLE_TAGS)('at least one plant carries %s (4.5, 9.6)', (tag) => {
    expect(catalogue.some((p) => p.tags.includes(tag))).toBe(true);
  });
});
