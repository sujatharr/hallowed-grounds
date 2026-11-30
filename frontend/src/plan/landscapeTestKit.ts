// Shared fixtures for the landscape-elements Plan_View tests (task 13.1).
// The panel is 800 x 600 and the lot is 20 x 10 m with the fallback 24 px margin, so the scale is
// 37.6 px per metre, the lot's left edge is at x = 24 and its bottom edge is at y = 488
// (the same numbers PlanView.rulers.test.tsx uses).
//
// Hook contract the tests expect from PlanView.tsx (tasks 13.3 and 13.4):
//   structure group  data-testid="structure", aria-label = structure name (as today)
//     pool           pool-water, pool-coping, pool-ripples
//     pool_fence     fence-railing (data-dashed="true"), gate (only when the Structure has a gate)
//     garage         structure-texture with fill url(#texture-roof), base class plan-view__structure--garage
//     patio          structure-texture with fill url(#texture-paving)
//     deck           structure-texture with fill url(#texture-timber)
//     gazebo         gazebo-post (one per polygon point)
//     louvred_roof   louvre-slats only while louvreState is 'closed'
//     path           pavers/none: structure-texture url(#texture-paving); gravel: url(#texture-gravel);
//                    stepping_stones: path-stone (several); concrete: path-joints
//     lawn           structure-texture with fill url(#texture-lawn)
//   ground texture   data-testid="texture-lawn" (as today), absent when a lawn Structure exists
//   bed group        bed-edging (data-edging = material) only when edging is not 'none' or absent
//   tree             data-testid="tree", aria-label = name, data-tree-kind, data-spread-m;
//                    children tree-shadow, tree-outline, tree-canopy, tree-sunlit, tree-branches,
//                    tree-highlights; palm: tree-fronds; conifer: tree-layers
//   keep marker      data-testid="keep-marker", role="img", aria-label="keep"
//   area             data-testid="area", aria-label = name; its name text is data-testid="area-label"
//   window           data-testid="window", aria-label = name, <title> with name and facing
//   legend           legend-keep, legend-edging-<material>, legend-tree-<kind>
import type {
  Area,
  Bed,
  Design,
  PlantPlacement,
  Structure,
  Tree,
  Window as DesignWindow,
} from '../api/types';

export const SCALE = 37.6;
export const LOT_LEFT = 24;
export const LOT_BOTTOM = 488;

/** Screen x of a plan x in metres. */
export const sx = (x: number): number => LOT_LEFT + x * SCALE;
/** Screen y of a plan y in metres (y flips). */
export const sy = (y: number): number => LOT_BOTTOM - y * SCALE;

export function rect(x: number, y: number, w: number, h: number): [number, number][] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

export function makeDesign(
  parts: {
    structures?: Structure[];
    beds?: Bed[];
    plantPlacements?: PlantPlacement[];
    trees?: Tree[];
    areas?: Area[];
    windows?: DesignWindow[];
  } = {},
): Design {
  return {
    id: 'd1',
    name: 'Yard',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 20, 10),
    structures: parts.structures ?? [],
    beds: parts.beds ?? [],
    plantPlacements: parts.plantPlacements ?? [],
    ...(parts.trees ? { trees: parts.trees } : {}),
    ...(parts.areas ? { areas: parts.areas } : {}),
    ...(parts.windows ? { windows: parts.windows } : {}),
  };
}

export function structure(
  id: string,
  name: string,
  type: Structure['type'],
  polygon: [number, number][],
  extra: Partial<Structure> = {},
): Structure {
  return { id, name, type, polygon, ...extra };
}

export function bed(id: string, name: string, polygon: [number, number][], extra: Partial<Bed> = {}): Bed {
  return { id, name, surface: 'mulch', polygon, ...extra };
}

export function tree(id: string, name: string, kind: Tree['kind'], extra: Partial<Tree> = {}): Tree {
  return {
    id,
    name,
    position: [15, 7],
    height: 8,
    spread: 6,
    kind,
    castsShade: true,
    ...extra,
  };
}
