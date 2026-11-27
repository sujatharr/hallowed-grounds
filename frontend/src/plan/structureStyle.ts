// Style grouping and tooltip text for structures in the plan view.
// Pure logic: no React.

import type { Structure } from '../api/types';
import { resolveHeight } from './structureHeight';

export type StructureStyleGroup = 'house' | 'path' | 'fence' | 'labelled' | 'enclosure';

/** Maps a structure type to its style group, or 'unknown' for unrecognised types. */
export function styleGroupFor(type: string): StructureStyleGroup | 'unknown' {
  switch (type) {
    case 'house':
      return 'house';
    case 'path':
      return 'path';
    case 'fence':
      return 'fence';
    case 'water_tank':
    case 'compost_bin':
    case 'shed':
    case 'patio':
    case 'seating':
      return 'labelled';
    case 'netted_enclosure':
    case 'shade_house':
    case 'glasshouse':
      return 'enclosure';
    default:
      return 'unknown';
  }
}

export function structureTooltip(s: Structure): string {
  return `${s.name} (${s.type}), height ${resolveHeight(s)} m`;
}
