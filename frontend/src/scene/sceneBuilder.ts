// Pure scene builder: Design + CheckResult + Season + ColourMap -> SceneSpec.
// No three and no React imports, and no colour literals: every colour comes from `colours`.
//
// ColourMap key convention: the Theme_File token name without the leading `--`
// (for example `color-structure-house`, `surface-mulch`).
import type { Bed, CheckResult, Design, PlantPlacement, Season, Structure, Tree, Window } from '../api/types';
import { castsShade } from '../plan/castsShade';
import { resolveHeight } from '../plan/structureHeight';
import { plantFillFor } from '../plants/plantFill';
import { formFor } from '../plants/symbolFor';
import type { SymbolForm } from '../plants/symbolFor';
import { warningToEffect } from '../plants/warningToEffect';
import type { Effect } from '../plants/warningToEffect';
import { boundingBoxCentre, heightToSceneY, pageAngleToSceneDirection, planToScene } from './sceneMapping';
import type { SceneMappingOrigin } from './sceneMapping';
import { areaDisplayName } from '../plan/areaDisplayName';
import { hashSeed, plantParts } from './plantParts';
import type { ColourMap, SceneLabel, SceneObject, SceneShape, SceneSkull, SceneSpec } from './sceneTypes';
import { SURFACE_LIFTS } from './surfaceLifts';

/** Raised height of a bed, metres (Requirement 6.2). */
const BED_HEIGHT_M = 0.2;
/** Edging rise above the bed's raised surface, metres (Requirement 6.16). */
const EDGING_RISE_M = 0.05;
/** Opacity of translucent glass/shade enclosures and pool water (strictly between 0 and 1). */
const ENCLOSURE_OPACITY = 0.45;
const WATER_OPACITY = 0.7;

/** Plant height when the catalogue has no entry for the plant id (Requirement 5.11), metres. */
const NEUTRAL_PLANT_HEIGHT_M = 0.5;
/** Opacity of a ghost plant (strictly between 0 and 1). */
const GHOST_OPACITY = 0.35;
const EFFECT_SIZE_M = 0.3;
const EFFECT_LIFT_M = 0.3;
/** Window panel size and centre height, metres (Requirement 6.20). */
const WINDOW_WIDTH_M = 1.0;
const WINDOW_HEIGHT_M = 1.2;
const WINDOW_CENTRE_Y_M = 1.5;
const WINDOW_DEPTH_M = 0.05;
/** Fog distances as multiples of the lot diagonal, so the whole lot stays clear from the Hero_View (Requirement 9.3). */
const FOG_NEAR_FACTOR = 3;
const FOG_FAR_FACTOR = 8;

type Material = NonNullable<SceneObject['material']>;
type Pt = { x: number; z: number };

/** Server height first, then the frontend resolveHeight fallback. The only place resolveHeight is called. */
function resolvedHeightFor(structure: Structure, checkResult: CheckResult | null): number {
  const fromServer = checkResult?.structureHeights?.[structure.id];
  return fromServer !== undefined ? fromServer : resolveHeight(structure);
}

/** The first key that has a colour. An empty value (a token the theme does not define) counts as missing. */
function colourFor(colours: ColourMap, ...keys: string[]): string {
  for (const k of keys) {
    const c = colours[k];
    if (c !== undefined && c !== '') return c;
  }
  return '';
}

function boxOf(footprint: Pt[]): { cx: number; cz: number; width: number; depth: number } {
  if (footprint.length === 0) return { cx: 0, cz: 0, width: 0, depth: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of footprint) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, width: maxX - minX, depth: maxZ - minZ };
}

function footprintOf(polygon: Design['lotBoundary'], origin: SceneMappingOrigin): Pt[] {
  return polygon.map((p) => planToScene(p, origin));
}

function structureColour(colours: ColourMap, type: string): string {
  switch (type) {
    case 'netted_enclosure':
    case 'shade_house':
    case 'glasshouse':
      return colourFor(colours, 'color-enclosure-mesh', 'color-structure-fallback');
    case 'pool':
      return colourFor(colours, 'color-scene-pool-water', 'color-pool-water', 'color-structure-fallback');
    case 'pool_fence':
      return colourFor(colours, 'color-pool-railing', 'color-structure-fallback');
    case 'lawn':
      return colourFor(colours, 'color-scene-lawn', 'color-structure-lawn', 'color-structure-fallback');
    default: {
      const name = type.replace(/_/g, '-');
      // The 3D-only token comes first, so Day and Night can tune the 3D look without touching the 2D plan.
      return colourFor(colours, `color-scene-structure-${name}`, `color-structure-${name}`, 'color-structure-fallback');
    }
  }
}

function buildGround(design: Design, origin: SceneMappingOrigin, colours: ColourMap): SceneObject {
  const footprint = footprintOf(design.lotBoundary, origin);
  const box = boxOf(footprint);
  const hasLawn = design.structures.some((s) => s.type === 'lawn');
  return {
    id: 'ground',
    kind: 'ground',
    shape: 'polygon_flat',
    position: { x: box.cx, y: heightToSceneY(SURFACE_LIFTS.ground), z: box.cz },
    footprint,
    dimensions: { width: box.width, depth: box.depth, height: 0 },
    colour: hasLawn
      ? colourFor(colours, 'color-scene-ground-bare', 'color-bg')
      : colourFor(colours, 'color-scene-ground', 'color-lawn'),
    material: hasLawn ? 'none' : 'grass',
    castsShadow: false,
    receivesShadow: true,
    effects: [],
    sourceId: 'ground',
    label: { name: 'Ground' },
  };
}

function buildBed(bed: Bed, origin: SceneMappingOrigin, colours: ColourMap): SceneObject {
  const footprint = footprintOf(bed.polygon, origin);
  const box = boxOf(footprint);
  const edgingKey = bed.edging !== undefined && bed.edging !== 'none' ? `color-edging-${bed.edging}` : undefined;
  const obj: SceneObject = {
    id: bed.id,
    kind: 'bed',
    shape: 'polygon_extrusion',
    position: { x: box.cx, y: 0, z: box.cz },
    footprint,
    dimensions: { width: box.width, depth: box.depth, height: BED_HEIGHT_M },
    colour: colourFor(colours, `color-scene-surface-${bed.surface}`, `surface-${bed.surface}`),
    material: 'mulch',
    edging: edgingKey ? { colour: colourFor(colours, edgingKey), riseM: EDGING_RISE_M } : undefined,
    castsShadow: false,
    receivesShadow: true,
    effects: [],
    sourceId: bed.id,
    label: { name: bed.name },
  };
  if (bed.polygon.length < 3) obj.zeroArea = true;
  if (bed.keep) obj.keep = true;
  return obj;
}

function buildStructure(
  s: Structure,
  origin: SceneMappingOrigin,
  checkResult: CheckResult | null,
  colours: ColourMap,
): SceneObject {
  const footprint = footprintOf(s.polygon, origin);
  const box = boxOf(footprint);
  const height = resolvedHeightFor(s, checkResult);
  const obj: SceneObject = {
    id: s.id,
    kind: 'structure',
    shape: 'polygon_extrusion',
    position: { x: box.cx, y: 0, z: box.cz },
    footprint,
    dimensions: { width: box.width, depth: box.depth, height },
    colour: structureColour(colours, s.type),
    castsShadow: castsShade(s),
    receivesShadow: true,
    effects: [],
    sourceId: s.id,
    label: { name: s.name },
    structureType: s.type.replace(/_/g, ' '),
  };
  const flat = (shape: SceneShape, lift: number, material: Material): void => {
    obj.shape = shape;
    obj.position.y = heightToSceneY(lift);
    obj.material = material;
  };

  switch (s.type) {
    case 'house':
    case 'garage': {
      obj.material = 'roofHatch';
      // The roof has its own colour when the theme defines one; without it the building keeps one colour.
      const roof = colourFor(colours, `color-scene-roof-${s.type}`);
      if (roof !== '') obj.roofColour = roof;
      break;
    }
    case 'netted_enclosure':
      obj.wireframe = true;
      break;
    case 'glasshouse':
    case 'shade_house':
      obj.opacity = ENCLOSURE_OPACITY;
      break;
    case 'pool':
      flat('polygon_flat', SURFACE_LIFTS.poolWater, 'water');
      obj.opacity = WATER_OPACITY;
      break;
    case 'pool_fence':
      obj.shape = 'railing';
      if (s.gate) obj.gate = planToScene(s.gate, origin);
      break;
    case 'deck':
      obj.material = 'timber';
      break;
    case 'louvred_roof': {
      obj.shape = 'roof_slab';
      // Solidity and shadow are two separate computations on purpose (design: Louvred roof and gazebo).
      obj.solid = s.louvreState === 'closed';
      break;
    }
    case 'gazebo':
      obj.shape = 'roof_slab';
      obj.solid = true;
      break;
    case 'lawn':
      flat('polygon_flat', SURFACE_LIFTS.lawn, 'grass');
      break;
    case 'patio':
    case 'path':
      obj.material = 'paving';
      if (height === 0) flat('polygon_flat', SURFACE_LIFTS.flatPatioOrPath, 'paving');
      break;
    default:
      break;
  }
  if (s.keep) obj.keep = true;
  return obj;
}

const FORM_SHAPE: Record<SymbolForm, SceneShape> = {
  canopy: 'canopy_on_trunk',
  flowering: 'canopy_on_trunk',
  herb: 'mound',
  strappy: 'blade_fan',
  groundcover: 'disc',
  fern: 'frond_set',
};
const TREE_SHAPE: Record<Tree['kind'], SceneShape> = {
  palm: 'frond_set',
  broadleaf: 'canopy_on_trunk',
  conifer: 'cone_layers',
};

function buildPlantObjects(
  p: PlantPlacement,
  origin: SceneMappingOrigin,
  design: Design,
  checkResult: CheckResult | null,
  colours: ColourMap,
): SceneObject[] {
  const entry = checkResult?.plants?.[p.plantId];
  const form = formFor(entry?.form, undefined);
  const warnings = (checkResult?.warnings ?? []).filter((w) => w.placementId === p.id);
  const kinds = warnings.map((w) => w.kind);
  const fill = plantFillFor(kinds);
  const effects: Effect[] = [...new Set(kinds.map(warningToEffect))];
  const height = entry?.matureHeight ?? NEUTRAL_PLANT_HEIGHT_M;
  const baseY = design.beds.some((b) => b.id === p.bedId) ? BED_HEIGHT_M : 0;
  const xz = planToScene(p.position, origin);

  const colour =
    fill === 'brown'
      ? colourFor(colours, 'color-plant-wilt-fill')
      : fill === 'ghost'
        ? colourFor(colours, 'color-plant-ghost-fill')
        : colourFor(colours, `color-plant-${form}-canopy`);
  const extra = [`${form}`, `height ${height} m`, `spread ${p.spread} m`, ...warnings.map((w) => w.message)];
  if (p.keep) extra.push('keep');
  const plant: SceneObject = {
    id: p.id,
    kind: 'plant',
    shape: FORM_SHAPE[form],
    position: { x: xz.x, y: heightToSceneY(baseY), z: xz.z },
    dimensions: { diameter: p.spread, height },
    colour,
    castsShadow: true,
    receivesShadow: false,
    effects,
    fill,
    sourceId: p.id,
    label: { name: entry?.commonName ?? p.plantId, extra: entry ? [entry.botanicalName, ...extra] : extra },
  };
  plant.warningNotes = warnings.flatMap((w) =>
    w.kind === 'pet_unlisted' && w.detail ? [w.message, w.detail] : [w.message],
  );
  // The parts come from the placement's own spread (the value the 2D plan draws) and the mature height.
  // Flower dots are coloured with the flower token only in the normal fill; a wilt or ghost fill colours them all alike.
  const dotColour = fill === 'normal' ? colourFor(colours, 'color-plant-flower') : '';
  plant.parts = plantParts(form, p.spread, height, hashSeed(p.id)).map((part) =>
    part.kind === 'dot' && dotColour !== '' ? { ...part, colour: dotColour } : part,
  );
  if (fill === 'brown') plant.drooping = true;
  if (fill === 'ghost') plant.opacity = GHOST_OPACITY;
  if (p.keep) plant.keep = true;

  const out: SceneObject[] = [plant];
  const glyph = (effect: 'skull' | 'bang' | 'eyes', y: number, token: string): SceneObject => ({
    id: `${p.id}:${effect}`,
    kind: 'effect',
    shape: effect,
    position: { x: xz.x, y, z: xz.z },
    dimensions: { width: EFFECT_SIZE_M, height: EFFECT_SIZE_M, depth: EFFECT_SIZE_M },
    colour: colourFor(colours, token),
    castsShadow: false,
    receivesShadow: false,
    effects: [],
    sourceId: p.id,
    label: { name: effect },
  });
  const above = baseY + height + EFFECT_LIFT_M;
  if (effects.includes('skull')) out.push(glyph('skull', above, 'color-skull-fill'));
  if (effects.includes('bang')) out.push(glyph('bang', above, 'color-effect-glyph'));
  if (effects.includes('eyes')) out.push(glyph('eyes', baseY + height / 2, 'color-effect-eyes'));
  return out;
}

function buildTree(t: Tree, origin: SceneMappingOrigin, colours: ColourMap): SceneObject {
  const xz = planToScene(t.position, origin);
  const obj: SceneObject = {
    id: t.id,
    kind: 'tree',
    shape: TREE_SHAPE[t.kind] ?? 'canopy_on_trunk',
    position: { x: xz.x, y: heightToSceneY(0), z: xz.z },
    dimensions: { diameter: t.spread, height: t.height },
    colour: colourFor(colours, 'color-tree-canopy'),
    castsShadow: true,
    receivesShadow: false,
    effects: [],
    sourceId: t.id,
    treeKind: t.kind,
    label: {
      name: t.name,
      extra: [t.kind, `height ${t.height} m`, `spread ${t.spread} m`, ...(t.keep ? ['keep'] : [])],
    },
  };
  if (t.keep) obj.keep = true;
  return obj;
}

function buildWindow(
  w: Window,
  origin: SceneMappingOrigin,
  design: Design,
  checkResult: CheckResult | null,
  colours: ColourMap,
): SceneObject {
  const house = design.structures.find((s) => s.id === w.structureId);
  // Panel 1.0 x 1.2 m centred at 1.5 m, lowered so its top stays within the house wall.
  let panelH = WINDOW_HEIGHT_M;
  let centreY = WINDOW_CENTRE_Y_M;
  if (house) {
    const wall = resolvedHeightFor(house, checkResult);
    panelH = Math.min(WINDOW_HEIGHT_M, wall);
    centreY = Math.min(WINDOW_CENTRE_Y_M, wall - panelH / 2);
  }
  const xz = planToScene(w.position, origin);
  const obj: SceneObject = {
    id: w.id,
    kind: 'window',
    shape: 'panel',
    position: { x: xz.x, y: heightToSceneY(centreY), z: xz.z },
    dimensions: { width: WINDOW_WIDTH_M, height: panelH, depth: WINDOW_DEPTH_M },
    colour: colourFor(colours, 'color-window-mark'),
    castsShadow: false,
    receivesShadow: false,
    effects: [],
    sourceId: w.id,
    facingWords: w.facing.replace(/_/g, ' '),
    label: { name: w.name, extra: [`facing ${w.facing.replace(/_/g, ' ')}`] },
  };
  const view = checkResult?.windowViews?.[w.id];
  if (view !== undefined) obj.facingPageAngleDeg = view;
  if (!house) obj.unattached = true;
  return obj;
}

function buildSun(checkResult: CheckResult | null, season: Season): SceneSpec['sun'] {
  const entry = checkResult?.sceneSun?.[season];
  if (!entry) return { available: false, sunUp: false };
  const h = pageAngleToSceneDirection(entry.pageAngleDeg);
  const alt = (entry.altitudeDeg * Math.PI) / 180;
  const c = Math.cos(alt);
  return {
    available: true,
    sunUp: entry.sunUp,
    direction: { x: h.x * c, y: Math.sin(alt), z: h.z * c },
    altitudeDeg: entry.altitudeDeg,
  };
}

/** How far a label floats above the top of its object, metres. */
const LABEL_LIFT_M = 0.4;
/** How far inside the top edge of an Area its label sits, metres. */
const AREA_LABEL_INSET_M = 0.3;

/** One label per bed, structure and Area, as plain data (no Three.js). Areas make labels but no Scene_Object. */
function buildLabels(design: Design, objects: SceneObject[], origin: SceneMappingOrigin): SceneLabel[] {
  const labels: SceneLabel[] = [];
  const byId = new Map(objects.filter((o) => o.kind === 'bed' || o.kind === 'structure').map((o) => [`${o.kind}:${o.sourceId}`, o]));

  for (const bed of design.beds) {
    const o = byId.get(`bed:${bed.id}`);
    if (!o) continue;
    const top = o.position.y + (o.dimensions.height ?? 0) + (o.edging ? o.edging.riseM : 0);
    labels.push({
      id: `bed:${bed.id}`,
      kind: 'bed',
      text: bed.name,
      anchor: { x: o.position.x, y: top + LABEL_LIFT_M, z: o.position.z },
      footprint: o.footprint ?? [],
    });
  }

  for (const s of design.structures) {
    const o = byId.get(`structure:${s.id}`);
    if (!o) continue;
    const top = o.position.y + (o.dimensions.height ?? 0);
    const footprint = o.footprint ?? [];
    // A pool fence is a ring around the pool, so its label sits at the page-top of the ring and not over the pool's own label.
    const zTop = footprint.length > 0 ? Math.min(...footprint.map((p) => p.z)) : o.position.z;
    labels.push({
      id: `structure:${s.id}`,
      kind: 'structure',
      text: s.name,
      anchor: { x: o.position.x, y: top + LABEL_LIFT_M, z: s.type === 'pool_fence' ? zTop : o.position.z },
      footprint,
    });
  }

  for (const a of design.areas ?? []) {
    if (!(a.width > 0 && a.depth > 0)) continue;
    const corners: Array<[number, number]> = [
      [a.x, a.y],
      [a.x + a.width, a.y],
      [a.x + a.width, a.y + a.depth],
      [a.x, a.y + a.depth],
    ];
    const top = planToScene([a.x + a.width / 2, a.y + a.depth - Math.min(AREA_LABEL_INSET_M, a.depth / 2)], origin);
    labels.push({
      id: `area:${a.id}`,
      kind: 'area',
      text: areaDisplayName(a.name),
      anchor: { x: top.x, y: LABEL_LIFT_M, z: top.z },
      footprint: corners.map((c) => planToScene(c, origin)),
    });
  }
  return labels;
}

/**
 * One skull per pet-toxic plant, only when Pets is on. The skull effect object marks the plant and sits above it;
 * its position is where the 3D layer anchors the skull icon. The icon is a DOM element, not scene geometry.
 */
function buildSkulls(design: Design, objects: SceneObject[]): SceneSkull[] {
  if (design.hasPets !== true) return [];
  return objects
    .filter((o) => o.kind === 'effect' && o.shape === 'skull')
    .map((o) => ({ id: `skull:${o.sourceId}`, anchor: { x: o.position.x, y: o.position.y, z: o.position.z } }));
}

export function buildScene(
  design: Design,
  checkResult: CheckResult | null,
  season: Season,
  colours: ColourMap,
): SceneSpec {
  const origin = boundingBoxCentre(design.lotBoundary);
  const objects: SceneObject[] = [buildGround(design, origin, colours)];
  for (const bed of design.beds) objects.push(buildBed(bed, origin, colours));
  for (const s of design.structures) objects.push(buildStructure(s, origin, checkResult, colours));
  // Design.areas is ignored on purpose: an Area is a plan zone with no 3D form (Requirement 5.15).

  for (const p of design.plantPlacements) objects.push(...buildPlantObjects(p, origin, design, checkResult, colours));
  for (const t of design.trees ?? []) objects.push(buildTree(t, origin, colours));
  for (const w of design.windows ?? []) objects.push(buildWindow(w, origin, design, checkResult, colours));

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of design.lotBoundary) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (design.lotBoundary.length === 0) minX = minY = maxX = maxY = 0;
  const diagonal = Math.hypot(maxX - minX, maxY - minY);

  return {
    objects,
    labels: buildLabels(design, objects, origin),
    skulls: buildSkulls(design, objects),
    sun: buildSun(checkResult, season),
    fog: { near: Math.max(diagonal, 1) * FOG_NEAR_FACTOR, far: Math.max(diagonal, 1) * FOG_FAR_FACTOR },
    lotBoundingBox: { minX, minY, maxX, maxY },
    northPageAngleDeg: design.northAngle,
    warnings: checkResult?.warnings ?? [],
  };
}
