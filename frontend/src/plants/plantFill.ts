import type { WarningKind } from '../api/types';
import { warningToEffect } from './warningToEffect';

export type PlantFill = 'brown' | 'ghost' | 'normal';

/** The single fill of a plant. A scorch (wilt) warning wins over a sulk (ghost) warning. */
export function plantFillFor(kinds: readonly WarningKind[]): PlantFill {
  const effects = kinds.map(warningToEffect);
  if (effects.includes('wilt')) return 'brown';
  if (effects.includes('ghost')) return 'ghost';
  return 'normal';
}
