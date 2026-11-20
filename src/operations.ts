import { containedIn, maxOvershoot, sharesInterior } from './geometry.js';
import {
  bedOverlapWarning,
  duplicateBedNameMessage,
  outsideLotWarning,
  structureOverlapWarning,
} from './messages.js';
import type { Bed, Design, Point, Surface } from './types.js';

export type AddBedFailure = {
  ok: false;
  kind: 'duplicate_name' | 'outside_lot' | 'structure_overlap' | 'bed_overlap';
  message: string;
};
export type RemoveItemFailure = { ok: false; kind: 'item_not_found'; message: string };

export function createDesign(
  input: { name: string; postcode: string; lotBoundary: Point[]; northAngle?: number },
  newId: string,
): Design {
  return {
    id: newId,
    name: input.name,
    postcode: input.postcode,
    northAngle: input.northAngle ?? 0,
    lotBoundary: input.lotBoundary.map((p) => [p[0], p[1]] as Point),
    structures: [],
    beds: [],
    plantPlacements: [],
  };
}

export function addBed(
  design: Design,
  input: { name: string; polygon: Point[]; surface: Surface },
  newId: string,
): { ok: true; design: Design } | AddBedFailure {
  if (design.beds.some((b) => b.name === input.name)) {
    return { ok: false, kind: 'duplicate_name', message: duplicateBedNameMessage(input.name) };
  }

  if (!containedIn(input.polygon, design.lotBoundary)) {
    const { edgeIndex, distance } = maxOvershoot(input.polygon, design.lotBoundary);
    return { ok: false, kind: 'outside_lot', message: outsideLotWarning(edgeIndex, distance) };
  }

  for (const s of design.structures) {
    if (sharesInterior(input.polygon, s.polygon)) {
      return {
        ok: false,
        kind: 'structure_overlap',
        message: structureOverlapWarning(s.name),
      };
    }
  }

  for (const b of design.beds) {
    if (sharesInterior(input.polygon, b.polygon)) {
      return { ok: false, kind: 'bed_overlap', message: bedOverlapWarning(b.name) };
    }
  }

  const bed: Bed = {
    id: newId,
    name: input.name,
    polygon: input.polygon.map((p) => [p[0], p[1]] as Point),
    surface: input.surface,
  };
  return { ok: true, design: { ...design, beds: [...design.beds, bed] } };
}

export function removeItem(
  design: Design,
  itemId: string,
): { ok: true; design: Design } | RemoveItemFailure {
  if (design.beds.some((b) => b.id === itemId)) {
    return {
      ok: true,
      design: {
        ...design,
        beds: design.beds.filter((b) => b.id !== itemId),
        plantPlacements: design.plantPlacements.filter((p) => p.bedId !== itemId),
      },
    };
  }
  if (design.plantPlacements.some((p) => p.id === itemId)) {
    return {
      ok: true,
      design: {
        ...design,
        plantPlacements: design.plantPlacements.filter((p) => p.id !== itemId),
      },
    };
  }
  return {
    ok: false,
    kind: 'item_not_found',
    message: 'No bed or plant placement with the given item_id exists in the Design.',
  };
}
