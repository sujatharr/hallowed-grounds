import type { Effect } from './warningToEffect';

/** Short name shown beside the glyph, so no Effect depends on colour alone. */
export const EFFECT_NAME: Record<Effect, string> = {
  skull: 'skull',
  bang: 'bang',
  wilt: 'wilt',
  ghost: 'ghost',
  eyes: 'eyes',
};

/** A text glyph for each Effect. Each one differs from every other. */
export const EFFECT_GLYPH: Record<Effect, string> = {
  skull: '\u2620',
  bang: '!',
  wilt: '\u2198',
  ghost: '\u25CC',
  eyes: '\u25C9\u25C9',
};

/** Accessible text equivalent of an Effect on a placement. */
export const EFFECT_ALT_TEXT: Record<Effect, string> = {
  skull: 'toxic to pets',
  bang: 'warning',
  wilt: 'wilting: too much sun',
  ghost: 'ghostly: too little sun',
  eyes: 'possum eyes: no enclosure',
};
