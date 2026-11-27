import { containedIn } from './geometry.js';
import { isEnclosureType } from './types.js';
import type { Design } from './types.js';

/**
 * Pure. Ignores any `enclosureId` already on `design.beds`. For each Bed, in
 * `design.structures` order, finds the first Enclosure that fully contains the
 * Bed's polygon and sets its `id` as the Bed's `enclosureId`. Beds with no such
 * Enclosure have the key omitted.
 */
export function withDerivedEnclosureIds(design: Design): Design {
  const enclosures = design.structures.filter((s) => isEnclosureType(s.type));
  const beds = design.beds.map((bed) => {
    const { enclosureId: _ignored, ...rest } = bed;
    const match = enclosures.find((e) => containedIn(bed.polygon, e.polygon));
    return match ? { ...rest, enclosureId: match.id } : rest;
  });
  return { ...design, beds };
}
