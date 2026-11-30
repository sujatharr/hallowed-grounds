// Feature: designer-polish, Property 24: Theme contrast (object part). Reads theme.css as text.
// **Validates: Requirements 7.1, 7.2, 7.3**
import { describe, expect, it } from 'vitest';
import { contrastRatio, relativeLuminance } from './contrast';
import { dayTokens, nightTokens } from './themeTokens.testUtil';

/** The lowest contrast any object colour may have against the ground in the Night theme. */
const MIN_OBJECT_CONTRAST = 2.0;

const STRUCTURES = [
  'house', 'garage', 'shed', 'patio', 'path', 'deck', 'gazebo', 'louvred-roof', 'seating', 'fence', 'water-tank', 'compost-bin',
];
const SCENE_TOKENS = [
  'color-scene-ground',
  'color-scene-ground-bare',
  'color-scene-lawn',
  'color-scene-pool-water',
  'color-scene-surface-mulch',
  'color-scene-surface-gravel',
  ...STRUCTURES.map((s) => `color-scene-structure-${s}`),
];
/** Colours drawn on top of the ground. The plant and tree tokens are shared with the 2D plan. */
const OBJECT_TOKENS = [
  ...SCENE_TOKENS.filter((t) => t !== 'color-scene-ground' && t !== 'color-scene-ground-bare' && t !== 'color-scene-lawn'),
  'color-plant-canopy-canopy',
  'color-plant-flowering-canopy',
  'color-plant-herb-canopy',
  'color-plant-strappy-canopy',
  'color-plant-groundcover-canopy',
  'color-plant-fern-canopy',
  'color-tree-canopy',
];

const night = nightTokens();
const day = dayTokens();

describe('3D scene tokens exist in both themes', () => {
  for (const t of SCENE_TOKENS) {
    it(`${t} is a hex colour in Night and in Day`, () => {
      expect(night[t], `night ${t}`).toMatch(/^#[0-9a-f]{6}$/i);
      expect(day[t], `day ${t}`).toMatch(/^#[0-9a-f]{6}$/i);
    });
  }

  it('has the light intensities as numbers in both themes', () => {
    for (const t of ['color-scene-ambient-intensity', 'color-scene-hemisphere-intensity']) {
      expect(Number.parseFloat(night[t]!), `night ${t}`).toBeGreaterThan(0);
      expect(Number.parseFloat(day[t]!), `day ${t}`).toBeGreaterThan(0);
    }
  });
});

describe('Day is lighter than Night', () => {
  const lighter = (token: string) => relativeLuminance(day[token]!) > relativeLuminance(night[token]!);

  it('has lighter roof and wall colours', () => {
    for (const s of ['house', 'garage', 'shed', 'gazebo', 'louvred-roof']) {
      expect(lighter(`color-scene-structure-${s}`), s).toBe(true);
    }
  });

  it('has a lighter grass ground', () => {
    expect(lighter('color-scene-ground')).toBe(true);
    expect(lighter('color-scene-ground-bare')).toBe(true);
    expect(lighter('color-scene-lawn')).toBe(true);
  });

  it('has brighter ambient and hemisphere light', () => {
    expect(Number.parseFloat(day['color-scene-ambient-intensity']!)).toBeGreaterThan(Number.parseFloat(night['color-scene-ambient-intensity']!));
    expect(Number.parseFloat(day['color-scene-hemisphere-intensity']!)).toBeGreaterThan(
      Number.parseFloat(night['color-scene-hemisphere-intensity']!),
    );
  });
});

describe('3D label colours (Property 24, label part)', () => {
  for (const [name, tokens] of [['Night', night], ['Day', day]] as const) {
    it(`${name}: label text has at least 4.5:1 contrast against the label background`, () => {
      const text = tokens['color-scene-label-text'];
      const bg = tokens['color-scene-label-bg'];
      expect(text, 'text token').toMatch(/^#[0-9a-f]{6}$/i);
      expect(bg, 'background token').toMatch(/^#[0-9a-f]{6}$/i);
      expect(contrastRatio(text!, bg!)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('keeps the labels opaque, so the ratio holds over whatever is behind them', () => {
    expect(night['color-scene-label-bg']).toMatch(/^#[0-9a-f]{6}$/i);
    expect(day['color-scene-label-bg']).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe('Night keeps the haunted palette and objects stay readable', () => {
  it('keeps a dark ground for Night', () => {
    expect(relativeLuminance(night['color-scene-ground']!)).toBeLessThan(0.08);
    expect(relativeLuminance(night['color-scene-ground-bare']!)).toBeLessThan(0.08);
  });

  it(`every object colour has at least ${MIN_OBJECT_CONTRAST}:1 against the Night ground`, () => {
    const ground = night['color-scene-ground']!;
    const lowest = OBJECT_TOKENS.map((t) => ({ t, ratio: contrastRatio(night[t]!, ground) })).sort((a, b) => a.ratio - b.ratio);
    for (const { t, ratio } of lowest) expect(ratio, t).toBeGreaterThanOrEqual(MIN_OBJECT_CONTRAST);
    // Recorded for the design document: the weakest pairing.
    console.log(`SCENE_CONTRAST lowest=${lowest[0]!.t} ${lowest[0]!.ratio.toFixed(2)}:1`);
  });
});
