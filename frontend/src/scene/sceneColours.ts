// Reads the 3D scene colours from the Theme_File (CSS custom properties on the document element).
// Touches `document` but imports no React and no Three.js.
// ColourMap keys are token names without the leading `--`.
import type { ColourMap } from './sceneTypes';

const FORMS = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'] as const;
/** Structure types that have a `color-scene-structure-<type>` token in the Theme_File. */
const STRUCTURE_TYPES_3D = [
  'house', 'garage', 'shed', 'patio', 'path', 'deck', 'gazebo', 'louvred-roof', 'seating', 'fence', 'water-tank', 'compost-bin',
] as const;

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
  'color-plant-flower',
  // 3D-only materials; the Scene_Builder prefers these and falls back to the 2D tokens above
  'color-scene-ground',
  'color-scene-ground-bare',
  'color-scene-lawn',
  'color-scene-pool-water',
  'color-scene-surface-mulch',
  'color-scene-surface-gravel',
  ...STRUCTURE_TYPES_3D.map((t) => `color-scene-structure-${t}`),
  // roofs of the house and the garage (the top face), so a roof can differ from its walls
  'color-scene-roof-house',
  'color-scene-roof-garage',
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
  /** Intensity of the ambient and hemisphere lights, from the Theme_File. Day is brighter than Night. */
  ambientIntensity?: number;
  hemisphereIntensity?: number;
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
    ambientIntensity: numberToken(style, 'color-scene-ambient-intensity', 0.6),
    hemisphereIntensity: numberToken(style, 'color-scene-hemisphere-intensity', 0.25),
  };
}
