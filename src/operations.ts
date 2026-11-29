import { circleOvershoot, containedIn, maxOvershoot, sharesInterior } from './geometry.js';
import { inscribedCircleDiameter, overlapFraction } from './plants/overlap.js';
import type { PlantCatalogue } from './plants/types.js';
import { withDerivedEnclosureIds } from './deriveEnclosures.js';
import {
  bedOverlapWarning,
  bedPartialCoverByEnclosureWarning,
  duplicateBedNameMessage,
  duplicateStructureNameMessage,
  enclosureEnclosureOverlapWarning,
  enclosureObstacleOverlapWarning,
  enclosurePartialCoverWarning,
  outsideLotStructureWarning,
  outsideLotWarning,
  placePlantBedNotFoundMessage,
  placePlantNotFoundMessage,
  plantOutsideBedMessage,
  plantOverlapMessage,
  plantTooLargeForBedMessage,
  structureBedOverlapWarning,
  structureEnclosureOverlapWarning,
  structureObstacleOverlapWarning,
  structureOverlapWarning,
} from './messages.js';
import { defaultHeightFor } from './structureHeight.js';
import { isEnclosureType } from './types.js';
import type { Bed, Design, PlantPlacement, Point, Structure, StructureType, Surface } from './types.js';

export type AddStructureFailure = {
  ok: false;
  kind: 'duplicate_name' | 'outside_lot' | 'bed_overlap' | 'structure_overlap' | 'bed_partial_cover';
  message: string;
};

export type AddBedFailure = {
  ok: false;
  kind: 'duplicate_name' | 'outside_lot' | 'structure_overlap' | 'bed_overlap';
  message: string;
};
export type PlacePlantFailure = {
  ok: false;
  kind: 'bed_not_found' | 'plant_not_found' | 'outside_bed' | 'too_large_for_bed' | 'overlap';
  message: string;
};
export type RemoveItemFailure = { ok: false; kind: 'item_not_found'; message: string };

export function createDesign(
  input: {
    name: string;
    postcode: string;
    lotBoundary: Point[];
    northAngle?: number;
    hasPets?: boolean;
  },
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
    hasPets: input.hasPets ?? false,
  };
}

/** Returns a copy of the design with only `hasPets` changed. */
export function setPets(design: Design, hasPets: boolean): { ok: true; design: Design } {
  return { ok: true, design: { ...design, hasPets } };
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
    if (!sharesInterior(input.polygon, s.polygon)) continue;
    if (!isEnclosureType(s.type)) {
      return {
        ok: false,
        kind: 'structure_overlap',
        message: structureOverlapWarning(s.name),
      };
    }
    // Enclosure: the bed must sit fully inside it (fully outside never reaches here).
    if (!containedIn(input.polygon, s.polygon)) {
      return {
        ok: false,
        kind: 'structure_overlap',
        message: bedPartialCoverByEnclosureWarning(s.name),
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
  return {
    ok: true,
    design: withDerivedEnclosureIds({ ...design, beds: [...design.beds, bed] }),
  };
}

export function placePlant(
  design: Design,
  input: { bedId: string; plantId: string; position: Point },
  catalogue: PlantCatalogue,
  newId: string,
): { ok: true; design: Design } | PlacePlantFailure {
  const bed = design.beds.find((b) => b.id === input.bedId);
  if (!bed) {
    return {
      ok: false,
      kind: 'bed_not_found',
      message: placePlantBedNotFoundMessage(
        input.bedId,
        design.beds.map((b) => b.id),
      ),
    };
  }

  const plant = catalogue.getPlant(input.plantId);
  if (!plant) {
    return { ok: false, kind: 'plant_not_found', message: placePlantNotFoundMessage(input.plantId) };
  }

  const spread = plant.matureSpread;
  const position: Point = [input.position[0], input.position[1]];
  const overshoot = circleOvershoot(position, spread / 2, bed.polygon);
  if (overshoot > 0) {
    const inscribed = inscribedCircleDiameter(bed.polygon);
    if (spread > inscribed) {
      return {
        ok: false,
        kind: 'too_large_for_bed',
        message: plantTooLargeForBedMessage(bed.name, spread, inscribed),
      };
    }
    return { ok: false, kind: 'outside_bed', message: plantOutsideBedMessage(bed.name, overshoot) };
  }

  const candidate = { center: position, diameter: spread };
  for (const other of design.plantPlacements) {
    const fraction = overlapFraction(candidate, { center: other.position, diameter: other.spread });
    if (fraction > 0.2) {
      const name = catalogue.getPlant(other.plantId)?.commonName ?? other.plantId;
      return { ok: false, kind: 'overlap', message: plantOverlapMessage(name, fraction) };
    }
  }

  const placement: PlantPlacement = {
    id: newId,
    plantId: plant.id,
    bedId: bed.id,
    position,
    spread,
  };
  return { ok: true, design: { ...design, plantPlacements: [...design.plantPlacements, placement] } };
}

export function addStructure(
  design: Design,
  input: { name: string; type: StructureType; polygon: Point[]; height?: number },
  newId: string,
): { ok: true; design: Design } | AddStructureFailure {
  const newIsEnclosure = isEnclosureType(input.type);

  if (!containedIn(input.polygon, design.lotBoundary)) {
    const { edgeIndex, distance } = maxOvershoot(input.polygon, design.lotBoundary);
    return {
      ok: false,
      kind: 'outside_lot',
      message: outsideLotStructureWarning(edgeIndex, distance),
    };
  }

  if (design.structures.some((s) => s.name === input.name)) {
    return {
      ok: false,
      kind: 'duplicate_name',
      message: duplicateStructureNameMessage(input.name),
    };
  }

  for (const b of design.beds) {
    if (!sharesInterior(input.polygon, b.polygon)) continue;
    // Paths may touch or overlap beds.
    if (input.type === 'path') continue;
    if (!newIsEnclosure) {
      return { ok: false, kind: 'bed_overlap', message: structureBedOverlapWarning(b.name) };
    }
    if (!containedIn(b.polygon, input.polygon)) {
      return {
        ok: false,
        kind: 'bed_partial_cover',
        message: enclosurePartialCoverWarning(b.name),
      };
    }
  }

  for (const s of design.structures) {
    if (!sharesInterior(input.polygon, s.polygon)) continue;
    const existingIsEnclosure = isEnclosureType(s.type);
    let message: string | undefined;
    if (newIsEnclosure) {
      if (existingIsEnclosure) message = enclosureEnclosureOverlapWarning(s.name);
      else if (s.type !== 'path') message = enclosureObstacleOverlapWarning(s.name);
    } else if (existingIsEnclosure) {
      if (input.type !== 'path') message = structureEnclosureOverlapWarning(s.name);
    } else if (input.type !== 'path') {
      // Paths may touch or overlap the house and other obstacles.
      message = structureObstacleOverlapWarning(s.name);
    }
    if (message !== undefined) return { ok: false, kind: 'structure_overlap', message };
  }

  const structure: Structure = {
    id: newId,
    name: input.name,
    type: input.type,
    polygon: input.polygon.map((p) => [p[0], p[1]] as Point),
    height: input.height ?? defaultHeightFor(input.type),
  };
  return {
    ok: true,
    design: withDerivedEnclosureIds({ ...design, structures: [...design.structures, structure] }),
  };
}

/** Removes every plant placement; beds and structures are unchanged. */
export function clearPlacements(design: Design): { ok: true; design: Design } {
  return { ok: true, design: { ...design, plantPlacements: [] } };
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
  if (design.structures.some((s) => s.id === itemId)) {
    return {
      ok: true,
      design: withDerivedEnclosureIds({
        ...design,
        structures: design.structures.filter((s) => s.id !== itemId),
      }),
    };
  }
  return {
    ok: false,
    kind: 'item_not_found',
    message: 'No bed, structure or plant placement with the given item_id exists in the Design.',
  };
}
