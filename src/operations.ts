import {
  circleOvershoot,
  containedIn,
  distanceToBoundary,
  maxOvershoot,
  pointInsideOrOn,
  sharesInterior,
} from './geometry.js';
import { inscribedCircleDiameter, overlapFraction } from './plants/overlap.js';
import type { PlantCatalogue } from './plants/types.js';
import { withDerivedEnclosureIds } from './deriveEnclosures.js';
import {
  areaOutsideLotMessage,
  bedHoldsKeptPlantMessage,
  bedNotFoundMessage,
  duplicateAreaNameMessage,
  duplicateTreeNameMessage,
  duplicateWindowNameMessage,
  itemKeptMessage,
  keepItemNotFoundMessage,
  notALouvredRoofMessage,
  treeInsideStructureMessage,
  treeOutsideLotMessage,
  windowNotOnHouseMessage,
  windowNotOnWallMessage,
  windowStructureNotFoundMessage,
  bedCrossesFenceWarning,
  bedOverlapWarning,
  bedPartialCoverByEnclosureWarning,
  fenceCrossesBedWarning,
  fenceCrossesStructureWarning,
  fenceMustContainPoolWarning,
  gateOffFenceLineMessage,
  poolObstacleOverlapWarning,
  structureCrossesFenceWarning,
  structurePoolOverlapWarning,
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
import type {
  Area,
  Bed,
  BedEdging,
  Design,
  Facing,
  LouvreState,
  PathMaterial,
  PlantPlacement,
  Point,
  Structure,
  StructureType,
  Surface,
  Tree,
  TreeKind,
  Window,
} from './types.js';

/** A pool fence gate may sit this far from the fence line (metres). */
const GATE_TOLERANCE_M = 0.05;

type StructureInput = {
  name: string;
  type: StructureType;
  polygon: Point[];
  height?: number;
  material?: PathMaterial;
  gate?: Point;
  keep?: boolean;
};

export type AddStructureFailure = {
  ok: false;
  kind:
    | 'duplicate_name'
    | 'outside_lot'
    | 'bed_overlap'
    | 'structure_overlap'
    | 'bed_partial_cover'
    | 'gate_off_fence';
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
export type RemoveItemFailure = {
  ok: false;
  kind: 'item_not_found' | 'item_kept';
  message: string;
};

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

/**
 * The shared bed-versus-structures check, used by `addBed` and by any later bed move or resize.
 * Lawns are ground, so they never block a bed. A pool fence is a partition: a bed fully inside
 * it is fine, a bed that straddles the fence line (or wraps the whole fence) is rejected.
 */
export function bedVsStructures(
  design: Design,
  polygon: Point[],
): { ok: false; kind: 'structure_overlap'; message: string } | null {
  for (const s of design.structures) {
    if (s.type === 'lawn') continue;
    if (!sharesInterior(polygon, s.polygon)) continue;
    if (s.type === 'pool_fence') {
      if (containedIn(polygon, s.polygon)) continue;
      return { ok: false, kind: 'structure_overlap', message: bedCrossesFenceWarning(s.name) };
    }
    if (!isEnclosureType(s.type)) {
      return { ok: false, kind: 'structure_overlap', message: structureOverlapWarning(s.name) };
    }
    // Enclosure: the bed must sit fully inside it (fully outside never reaches here).
    if (!containedIn(polygon, s.polygon)) {
      return { ok: false, kind: 'structure_overlap', message: bedPartialCoverByEnclosureWarning(s.name) };
    }
  }
  return null;
}

/** True when the item's interior lies both inside and outside the fence polygon. */
function crossesFenceLine(item: Point[], fence: Point[]): boolean {
  return sharesInterior(item, fence) && !containedIn(item, fence);
}

const ROOF_UNDER_TYPES: readonly StructureType[] = ['patio', 'deck', 'path'];
const isRoofed = (t: StructureType): boolean => t === 'gazebo' || t === 'louvred_roof';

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

  const structureFailure = bedVsStructures(design, input.polygon);
  if (structureFailure) return structureFailure;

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
  input: { bedId: string; plantId: string; position: Point; keep?: boolean },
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
  if (input.keep !== undefined) placement.keep = input.keep;
  return { ok: true, design: { ...design, plantPlacements: [...design.plantPlacements, placement] } };
}

export function addStructure(
  design: Design,
  input: StructureInput,
  newId: string,
): { ok: true; design: Design } | AddStructureFailure {
  const newIsEnclosure = isEnclosureType(input.type);
  const isLawn = input.type === 'lawn';
  const isFence = input.type === 'pool_fence';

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

  // Lawns are ground: lot containment and name are the only checks.
  if (isLawn) return finishStructure(design, input, newId);

  let gate: Point | undefined;
  if (isFence) {
    if (input.gate) {
      if (distanceToBoundary(input.gate, input.polygon) > GATE_TOLERANCE_M + 1e-9) {
        return { ok: false, kind: 'gate_off_fence', message: gateOffFenceLineMessage() };
      }
      gate = [input.gate[0], input.gate[1]];
    } else {
      const a = input.polygon[0];
      const b = input.polygon[1];
      gate = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    }
    for (const b of design.beds) {
      if (crossesFenceLine(b.polygon, input.polygon)) {
        return { ok: false, kind: 'bed_overlap', message: fenceCrossesBedWarning(b.name) };
      }
    }
    for (const s of design.structures) {
      if (s.type === 'lawn' || !sharesInterior(input.polygon, s.polygon)) continue;
      if (s.type === 'pool') {
        if (!containedIn(s.polygon, input.polygon)) {
          return { ok: false, kind: 'structure_overlap', message: fenceMustContainPoolWarning(s.name) };
        }
        continue;
      }
      if (crossesFenceLine(s.polygon, input.polygon)) {
        return { ok: false, kind: 'structure_overlap', message: fenceCrossesStructureWarning(s.name) };
      }
    }
    return finishStructure(design, input, newId, gate);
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
    if (s.type === 'lawn') continue;
    if (!sharesInterior(input.polygon, s.polygon)) continue;
    const existingIsEnclosure = isEnclosureType(s.type);
    let message: string | undefined;
    if (s.type === 'pool_fence') {
      // Fully inside the fence is fine; straddling or wrapping the fence is a crossing.
      if (containedIn(input.polygon, s.polygon)) continue;
      message = structureCrossesFenceWarning(s.name);
    } else if (input.type === 'pool') {
      message = poolObstacleOverlapWarning(s.name);
    } else if (s.type === 'pool') {
      message = structurePoolOverlapWarning(s.name);
    } else if (isRoofed(input.type)) {
      if (!ROOF_UNDER_TYPES.includes(s.type)) {
        message = existingIsEnclosure
          ? structureEnclosureOverlapWarning(s.name)
          : structureObstacleOverlapWarning(s.name);
      }
    } else if (isRoofed(s.type)) {
      if (!ROOF_UNDER_TYPES.includes(input.type)) {
        message = newIsEnclosure
          ? enclosureObstacleOverlapWarning(s.name)
          : structureObstacleOverlapWarning(s.name);
      }
    } else if (newIsEnclosure) {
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

  return finishStructure(design, input, newId);
}

/** Builds the Structure with its type defaults and appends it to the design. */
function finishStructure(
  design: Design,
  input: StructureInput,
  newId: string,
  gate?: Point,
): { ok: true; design: Design } {
  const structure: Structure = {
    id: newId,
    name: input.name,
    type: input.type,
    polygon: input.polygon.map((p) => [p[0], p[1]] as Point),
    height: input.height ?? defaultHeightFor(input.type),
  };
  if (input.type === 'path') structure.material = input.material ?? 'pavers';
  if (input.type === 'pool_fence' && gate) structure.gate = gate;
  if (input.type === 'louvred_roof') structure.louvreState = 'open';
  if (input.keep !== undefined) structure.keep = input.keep;
  return {
    ok: true,
    design: withDerivedEnclosureIds({ ...design, structures: [...design.structures, structure] }),
  };
}

/** Removes every plant placement; beds and structures are unchanged. */
export function clearPlacements(design: Design): { ok: true; design: Design } {
  return { ok: true, design: { ...design, plantPlacements: design.plantPlacements.filter((p) => p.keep === true) } };
}

export function removeItem(
  design: Design,
  itemId: string,
): { ok: true; design: Design } | RemoveItemFailure {
  // Keep guard first: a kept item, or a bed holding a kept plant, is never removed.
  const keptBed = design.beds.find((b) => b.id === itemId);
  if (keptBed) {
    if (keptBed.keep === true) {
      return { ok: false, kind: 'item_kept', message: itemKeptMessage(keptBed.name) };
    }
    const keptPlant = design.plantPlacements.find((p) => p.bedId === itemId && p.keep === true);
    if (keptPlant) {
      return { ok: false, kind: 'item_kept', message: bedHoldsKeptPlantMessage(keptBed.name, keptPlant.id) };
    }
  }
  const keptStructure = design.structures.find((s) => s.id === itemId);
  if (keptStructure?.keep === true) {
    return { ok: false, kind: 'item_kept', message: itemKeptMessage(keptStructure.name) };
  }
  const keptTree = design.trees?.find((t) => t.id === itemId);
  if (keptTree?.keep === true) {
    return { ok: false, kind: 'item_kept', message: itemKeptMessage(keptTree.name) };
  }
  const keptPlacement = design.plantPlacements.find((p) => p.id === itemId);
  if (keptPlacement?.keep === true) {
    return { ok: false, kind: 'item_kept', message: itemKeptMessage(`plant placement ${keptPlacement.id}`) };
  }

  if (design.trees?.some((t) => t.id === itemId)) {
    return { ok: true, design: { ...design, trees: design.trees.filter((t) => t.id !== itemId) } };
  }
  if (design.areas?.some((a) => a.id === itemId)) {
    return { ok: true, design: { ...design, areas: design.areas.filter((a) => a.id !== itemId) } };
  }
  if (design.windows?.some((w) => w.id === itemId)) {
    return { ok: true, design: { ...design, windows: design.windows.filter((w) => w.id !== itemId) } };
  }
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
    const next: Design = {
      ...design,
      structures: design.structures.filter((s) => s.id !== itemId),
    };
    // Removing a house removes the windows on it.
    if (design.windows) next.windows = design.windows.filter((w) => w.structureId !== itemId);
    return { ok: true, design: withDerivedEnclosureIds(next) };
  }
  return {
    ok: false,
    kind: 'item_not_found',
    message: 'No bed, structure or plant placement with the given item_id exists in the Design.',
  };
}

type OpFailure<K extends string> = { ok: false; kind: K; message: string };

export function addTree(
  design: Design,
  input: { name: string; position: Point; height: number; spread: number; kind: TreeKind; keep?: boolean },
  newId: string,
): { ok: true; design: Design } | OpFailure<'outside_lot' | 'structure_overlap' | 'duplicate_name'> {
  if (!pointInsideOrOn(input.position, design.lotBoundary)) {
    return { ok: false, kind: 'outside_lot', message: treeOutsideLotMessage() };
  }
  for (const s of design.structures) {
    if (GROUND_FOR_TREES.includes(s.type)) continue;
    if (pointInsideOrOn(input.position, s.polygon)) {
      return { ok: false, kind: 'structure_overlap', message: treeInsideStructureMessage(s.name) };
    }
  }
  if ((design.trees ?? []).some((t) => t.name === input.name)) {
    return { ok: false, kind: 'duplicate_name', message: duplicateTreeNameMessage(input.name) };
  }
  const tree: Tree = {
    id: newId,
    name: input.name,
    position: [input.position[0], input.position[1]],
    height: input.height,
    spread: input.spread,
    kind: input.kind,
    castsShade: true,
  };
  if (input.keep !== undefined) tree.keep = input.keep;
  return { ok: true, design: { ...design, trees: [...(design.trees ?? []), tree] } };
}

const GROUND_FOR_TREES: readonly StructureType[] = ['lawn', 'patio', 'deck', 'path', 'pool_fence'];

export function addArea(
  design: Design,
  input: { name: string; x: number; y: number; width: number; depth: number },
  newId: string,
): { ok: true; design: Design } | OpFailure<'outside_lot' | 'duplicate_name'> {
  const polygon: Point[] = [
    [input.x, input.y],
    [input.x + input.width, input.y],
    [input.x + input.width, input.y + input.depth],
    [input.x, input.y + input.depth],
  ];
  if (!containedIn(polygon, design.lotBoundary)) {
    return { ok: false, kind: 'outside_lot', message: areaOutsideLotMessage() };
  }
  if ((design.areas ?? []).some((a) => a.name === input.name)) {
    return { ok: false, kind: 'duplicate_name', message: duplicateAreaNameMessage(input.name) };
  }
  const area: Area = {
    id: newId,
    name: input.name,
    x: input.x,
    y: input.y,
    width: input.width,
    depth: input.depth,
  };
  return { ok: true, design: { ...design, areas: [...(design.areas ?? []), area] } };
}

export function addWindow(
  design: Design,
  input: { name: string; structureId: string; position: Point; facing: Facing },
  newId: string,
):
  | { ok: true; design: Design }
  | OpFailure<'item_not_found' | 'not_a_house' | 'not_on_wall' | 'duplicate_name'> {
  const house = design.structures.find((s) => s.id === input.structureId);
  if (!house) {
    return { ok: false, kind: 'item_not_found', message: windowStructureNotFoundMessage() };
  }
  if (house.type !== 'house') {
    return { ok: false, kind: 'not_a_house', message: windowNotOnHouseMessage(house.name) };
  }
  if (distanceToBoundary(input.position, house.polygon) > GATE_TOLERANCE_M + 1e-9) {
    return { ok: false, kind: 'not_on_wall', message: windowNotOnWallMessage(house.name) };
  }
  if ((design.windows ?? []).some((w) => w.name === input.name)) {
    return { ok: false, kind: 'duplicate_name', message: duplicateWindowNameMessage(input.name) };
  }
  const window: Window = {
    id: newId,
    name: input.name,
    structureId: input.structureId,
    position: [input.position[0], input.position[1]],
    facing: input.facing,
  };
  return { ok: true, design: { ...design, windows: [...(design.windows ?? []), window] } };
}

export function setLouvres(
  design: Design,
  structureId: string,
  state: LouvreState,
): { ok: true; design: Design } | OpFailure<'item_not_found' | 'not_a_louvred_roof'> {
  const s = design.structures.find((x) => x.id === structureId);
  if (!s) return { ok: false, kind: 'item_not_found', message: keepItemNotFoundMessage() };
  if (s.type !== 'louvred_roof') {
    return { ok: false, kind: 'not_a_louvred_roof', message: notALouvredRoofMessage(s.name) };
  }
  return {
    ok: true,
    design: {
      ...design,
      structures: design.structures.map((x) => (x.id === structureId ? { ...x, louvreState: state } : x)),
    },
  };
}

export function setBedEdging(
  design: Design,
  bedId: string,
  edging: BedEdging,
): { ok: true; design: Design } | OpFailure<'bed_not_found'> {
  if (!design.beds.some((b) => b.id === bedId)) {
    return { ok: false, kind: 'bed_not_found', message: bedNotFoundMessage() };
  }
  return {
    ok: true,
    design: { ...design, beds: design.beds.map((b) => (b.id === bedId ? { ...b, edging } : b)) },
  };
}

/** Sets or clears the keep flag. Clearing deletes the key; `keep: false` is never stored. */
function withKeep<T extends { id: string; keep?: boolean }>(items: T[], id: string, keep: boolean): T[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    if (keep) return { ...item, keep: true };
    const { keep: _drop, ...rest } = item;
    return rest as T;
  });
}

export function setKeep(
  design: Design,
  itemId: string,
  keep: boolean,
): { ok: true; design: Design } | OpFailure<'item_not_found'> {
  if (design.beds.some((b) => b.id === itemId)) {
    return { ok: true, design: { ...design, beds: withKeep(design.beds, itemId, keep) } };
  }
  if (design.structures.some((s) => s.id === itemId)) {
    return { ok: true, design: { ...design, structures: withKeep(design.structures, itemId, keep) } };
  }
  if (design.trees?.some((t) => t.id === itemId)) {
    return { ok: true, design: { ...design, trees: withKeep(design.trees, itemId, keep) } };
  }
  if (design.plantPlacements.some((p) => p.id === itemId)) {
    return {
      ok: true,
      design: { ...design, plantPlacements: withKeep(design.plantPlacements, itemId, keep) },
    };
  }
  return { ok: false, kind: 'item_not_found', message: keepItemNotFoundMessage() };
}
