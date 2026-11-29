import type { Design } from '../api/types';

/** Number of plant placements in the given bed (0 when none or the bed is unknown). */
export function plantsInBed(design: Design, bedId: string): number {
  return design.plantPlacements.filter((p) => p.bedId === bedId).length;
}

/** Number of beds protected by the given enclosure (0 when none or the enclosure is unknown). */
export function bedsProtectedBy(design: Design, enclosureId: string): number {
  return design.beds.filter((b) => b.enclosureId === enclosureId).length;
}
