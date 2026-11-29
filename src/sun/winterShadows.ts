import { resolveHeight } from '../structureHeight.js';
import { isEnclosureType } from '../types.js';
import type { Design, Point } from '../types.js';
import { locationForPostcode } from './location.js';
import { shadowPolygon } from './shadow.js';
import { defaultAnalysisDates, sampleSunDay } from './sunPosition.js';
import type { SunSample } from './sunPosition.js';

export interface StructureShadow {
  structureId: string;
  /** One shadow polygon in page coordinates (metres, x right, y up); empty when there is no shadow. */
  polygon: Point[];
}

/**
 * Shadows of every non-enclosure structure at the 21 June sample with the highest sun
 * altitude. Empty polygon when no sample is sun-up or the effective height is 0.
 */
export function winterShadowsFor(design: Design, year: number = new Date().getFullYear()): StructureShadow[] {
  const winterDate = defaultAnalysisDates(year)[2]!;
  const samples = sampleSunDay(locationForPostcode(design.postcode), winterDate);

  let best: SunSample | undefined;
  for (const s of samples) {
    if (s.sunUp && (best === undefined || s.altitudeDeg > best.altitudeDeg)) best = s;
  }

  return design.structures
    .filter((s) => !isEnclosureType(s.type))
    .map((s) => ({
      structureId: s.id,
      polygon: best ? shadowPolygon(s.polygon, resolveHeight(s), best, design.northAngle) : [],
    }));
}
