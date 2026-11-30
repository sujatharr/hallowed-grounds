// Frontend copy of the shade predicate. Keep in sync by hand with castsShade in
// src/types.ts (repo root). Do not import from that file. A later 3D spec reuses this file.
// Pure logic: no React.

import type { LouvreState } from '../api/types';

/** Types that never cast a shadow: enclosures only filter light, and flat ground items have no height. */
const NEVER_SHADE: ReadonlySet<string> = new Set([
  'netted_enclosure',
  'shade_house',
  'glasshouse',
  'pool',
  'pool_fence',
  'deck',
  'lawn',
]);

/** Types that always cast shade. Unknown types are treated as shade-casting, as in the root predicate. */
export function castsShade(structure: { type: string; louvreState?: LouvreState }): boolean {
  if (structure.type === 'louvred_roof') return structure.louvreState === 'closed';
  return !NEVER_SHADE.has(structure.type);
}
