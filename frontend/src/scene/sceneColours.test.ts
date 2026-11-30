// Requirements 6.8, 9.1, 9.2, 9.4, 9.6, 9.7, 9.8, 15.4
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { SCENE_COLOUR_KEYS, readColourMap, readRendererPalette } from './sceneColours';

const here = dirname(fileURLToPath(import.meta.url));

beforeAll(() => {
  const style = document.createElement('style');
  style.textContent = readFileSync(join(here, '..', 'styles', 'theme.css'), 'utf8');
  document.head.appendChild(style);
});

afterEach(() => {
  document.documentElement.removeAttribute('data-theme');
});

function setTheme(theme: 'night' | 'day'): void {
  if (theme === 'day') document.documentElement.setAttribute('data-theme', 'day');
  else document.documentElement.removeAttribute('data-theme');
}

describe('sceneColours', () => {
  for (const theme of ['night', 'day'] as const) {
    it(`reads a non-empty colour for every scene key (${theme})`, () => {
      setTheme(theme);
      const map = readColourMap();
      for (const key of SCENE_COLOUR_KEYS) {
        expect(map[key], key).toBeTruthy();
      }
    });

    it(`reads a complete renderer palette (${theme})`, () => {
      setTheme(theme);
      const p = readRendererPalette();
      expect(p.background).toMatch(/^#/);
      expect(p.fogColour).toMatch(/^#/);
      expect(p.ambientColour).toMatch(/^#/);
      expect(p.sunColour).toMatch(/^#/);
      expect(p.fogNearFactor).toBeGreaterThan(0);
      expect(p.fogFarFactor).toBeGreaterThan(p.fogNearFactor);
    });
  }

  it('Day differs from Night and has lighter fog', () => {
    setTheme('night');
    const night = readRendererPalette();
    setTheme('day');
    const day = readRendererPalette();
    expect(day.background).not.toBe(night.background);
    expect(day.fogColour).not.toBe(night.fogColour);
    expect(day.fogFarFactor).toBeGreaterThan(night.fogFarFactor);
  });

  it('SCENE_COLOUR_KEYS covers every literal token key sceneBuilder.ts looks up', () => {
    const src = readFileSync(join(here, 'sceneBuilder.ts'), 'utf8');
    const literals = [...src.matchAll(/'((?:color|surface|texture)-[a-z-]+)'/g)].map((m) => m[1]);
    expect(literals.length).toBeGreaterThan(10);
    for (const k of literals) expect(SCENE_COLOUR_KEYS, k).toContain(k);
    // Template-built keys.
    for (const k of ['surface-mulch', 'surface-gravel', 'color-edging-steel', 'color-edging-brick',
      'color-edging-timber', 'color-edging-stone', 'color-plant-fern-canopy', 'color-plant-herb-canopy']) {
      expect(SCENE_COLOUR_KEYS).toContain(k);
    }
  });
});
