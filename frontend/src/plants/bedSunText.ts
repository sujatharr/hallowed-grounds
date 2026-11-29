// Text for a bed's sun hours in the Beds list. Pure: no React, no transmission table.
// The server supplies `transmission`; this file only maps the enclosure type to a word.
import type { BedCheck, EnclosureType } from '../api/types';

const WORDS: Record<EnclosureType, 'netting' | 'shade cloth' | 'glass'> = {
  netted_enclosure: 'netting',
  shade_house: 'shade cloth',
  glasshouse: 'glass',
};

export function enclosureWord(type: EnclosureType): 'netting' | 'shade cloth' | 'glass' {
  return WORDS[type];
}

function isEnclosureType(value: unknown): value is EnclosureType {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(WORDS, value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Text for a bed's hours. Plain "Summer X h, Winter Y h" unless all four open-sky
 * fields are present and valid.
 */
export function bedSunText(bed: BedCheck): string {
  const plain = `Summer ${bed.summerHours.toFixed(1)} h, Winter ${bed.winterHours.toFixed(1)} h`;
  const { openSkySummerHours, openSkyWinterHours, enclosureType, transmission } = bed;

  if (
    !isFiniteNumber(openSkySummerHours) ||
    !isFiniteNumber(openSkyWinterHours) ||
    !isFiniteNumber(transmission) ||
    transmission < 0 ||
    transmission > 1 ||
    !isEnclosureType(enclosureType)
  ) {
    return plain;
  }

  const reason = `${enclosureWord(enclosureType)} lets through ${Math.round(transmission * 100)}%`;
  return (
    `Summer ${bed.summerHours.toFixed(1)} h (${openSkySummerHours.toFixed(1)} h open sky; ${reason}), ` +
    `Winter ${bed.winterHours.toFixed(1)} h (${openSkyWinterHours.toFixed(1)} h open sky; ${reason})`
  );
}
