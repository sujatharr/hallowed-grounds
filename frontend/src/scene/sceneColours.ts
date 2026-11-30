// Reads the 3D scene colours from the Theme_File (CSS custom properties on the document element).
// Touches `document` but imports no React and no Three.js.
// ColourMap keys are token names without the leading `--`.
import type { ColourMap } from './sceneTypes';

const FORMS = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'] as const;

/** Every token the Scene_Builder looks up, plus the material tokens the Three_Layer textures use. */
export const SCENE_COLOUR_KEYS: readonly string[] = [
  // ground, lawn, beds
  'color-bg',
  'color-lawn',
  'surface-mulch',
  'surface-gravel',
  // bed edging
  'color-edging-steel',
  'color-edging-brick',
  'color-edging-timber',
  'color-edging-stone',
  // structures
  'color-structure-house',
  'color-structure-shed',
  'color-structure-fence',
  'color-structure-water-tank',
  'color-structure-compost-bin',
  'color-structure-patio',
  'color-structure-path',
  'color-structure-seating',
  'color-structure-garage',
  'color-structure-deck',
  'color-structure-gazebo',
  'color-structure-louvred-roof',
  'color-structure-lawn',
  'color-structure-fallback',
  'color-enclosure-mesh',
  'color-pool-water',
  'color-pool-railing',
  'color-pool-coping',
  'color-pool-ripple',
  // surface textures: grass, mulch, paving, roof, timber
  'texture-lawn-color',
  'texture-bed-color',
  'texture-paving-color',
  'texture-roof-color',
  'texture-timber-color',
  // plants, trees, windows
  ...FORMS.map((f) => `color-plant-${f}-canopy`),
  'color-plant-wilt-fill',
  'color-plant-ghost-fill',
  'color-tree-canopy',
  'color-window-mark',
  // effects
  'color-skull-fill',
  'color-effect-glyph',
  'color-effect-eyes',
];

/** Renderer-level values: background, fog, ambient and sun light. */
export interface RendererPalette {
  background: string;
  fogColour: string;
  /** Multiples of the lot diagonal; Day is lighter (starts and ends further out). */
  fogNearFactor: number;
  fogFarFactor: number;
  ambientColour: string;
  sunColour: string;
}

function readStyle(): CSSStyleDeclaration {
  return getComputedStyle(document.documentElement);
}

function token(style: CSSStyleDeclaration, name: string): string {
  return style.getPropertyValue(`--${name}`).trim();
}

/** Reads every SCENE_COLOUR_KEYS token for the current `data-theme`. */
export function readColourMap(): ColourMap {
  const style = readStyle();
  const out: Record<string, string> = {};
  for (const key of SCENE_COLOUR_KEYS) out[key] = token(style, key);
  return out;
}

function numberToken(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const n = Number.parseFloat(token(style, name));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Reads the renderer-level palette for the current `data-theme`. */
export function readRendererPalette(): RendererPalette {
  const style = readStyle();
  return {
    background: token(style, 'color-scene-background'),
    fogColour: token(style, 'color-scene-fog'),
    fogNearFactor: numberToken(style, 'fog-near-factor', 3),
    fogFarFactor: numberToken(style, 'fog-far-factor', 8),
    ambientColour: token(style, 'color-scene-ambient'),
    sunColour: token(style, 'color-scene-sun'),
  };
}
