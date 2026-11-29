import type { Warning } from '../api/types';
import { warningToEffect, type Effect } from '../plants/warningToEffect';

export interface EffectLegendEntry {
  effect: Effect;
  text: string;
}

/** Fixed display order of Effects in the Legend. */
const EFFECT_ORDER: readonly Effect[] = ['skull', 'bang', 'wilt', 'ghost', 'eyes'];

/** Fixed legend text for each Effect. The eyes text says "enclosure" (Requirement 7.8). */
const LEGEND_TEXT: Record<Effect, string> = {
  skull: 'Toxic to a pet',
  bang: 'Warning: check the details',
  wilt: 'Wilting: too much sun',
  ghost: 'Ghostly: too little sun',
  eyes: 'Possum eyes: no enclosure protects this plant',
};

/** Effects present in the warnings, each with its fixed legend text, in a stable order, without duplicates. */
export function legendEntriesFor(warnings: readonly Pick<Warning, 'kind'>[]): EffectLegendEntry[] {
  const present = new Set<Effect>(warnings.map((w) => warningToEffect(w.kind)));
  return EFFECT_ORDER.filter((e) => present.has(e)).map((effect) => ({
    effect,
    text: LEGEND_TEXT[effect],
  }));
}
