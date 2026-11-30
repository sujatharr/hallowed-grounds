import { eachPointSunHours, isPointInPolygon } from './sun/sunHours.js';
import { defaultAnalysisDates } from './sun/sunPosition.js';
import type { Design, Point } from './types.js';

export interface SunMapCell {
  x: number;
  y: number;
  hours: number;
}

export interface AreaSunSummary {
  area: string;
  min: number;
  mean: number;
  max: number;
  sunniestCell: SunMapCell;
  shadiestCell: SunMapCell;
}

export interface SunMap {
  cellSize: number;
  cells: SunMapCell[];
  areas: AreaSunSummary[];
}

export const MIN_SUN_MAP_CELL = 0.5;
export const MAX_SUN_MAP_CELL = 2;

/** Structure types a person can stand on or that let sun through to the ground. */
const PERMEABLE_TYPES: ReadonlySet<string> = new Set([
  'lawn', 'path', 'patio', 'deck', 'gazebo', 'louvred_roof', 'pool_fence',
  'shade_house', 'netted_enclosure', 'glasshouse',
]);

/**
 * Sun hours on a grid of cells over the lot. A cell is kept when its centre is inside the lot and
 * outside every solid structure footprint. Hours use the same pipeline as bedSunHours.
 */
export function getSunMap(
  design: Design,
  season: 'winter' | 'summer',
  cellSize: number,
  year: number = new Date().getFullYear(),
): SunMap {
  const lot = design.lotBoundary;
  const solids = design.structures.filter((s) => !PERMEABLE_TYPES.has(s.type) && s.polygon.length >= 3);

  const xs = lot.map((p) => p[0]);
  const ys = lot.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const points: Point[] = [];
  for (let j = 0; minY + (j + 0.5) * cellSize <= maxY; j++) {
    const y = minY + (j + 0.5) * cellSize;
    for (let i = 0; minX + (i + 0.5) * cellSize <= maxX; i++) {
      const p: Point = [minX + (i + 0.5) * cellSize, y];
      if (!isPointInPolygon(p, lot)) continue;
      if (solids.some((s) => isPointInPolygon(p, s.polygon))) continue;
      points.push(p);
    }
  }

  const [summerDate, , winterDate] = defaultAnalysisDates(year);
  const hours = eachPointSunHours(points, design, season === 'summer' ? summerDate! : winterDate!);
  const cells: SunMapCell[] = points.map((p, i) => ({ x: p[0], y: p[1], hours: hours[i]! }));

  const areas: AreaSunSummary[] = [];
  for (const a of design.areas ?? []) {
    const inside = cells.filter(
      (c) => c.x >= a.x && c.x <= a.x + a.width && c.y >= a.y && c.y <= a.y + a.depth,
    );
    if (inside.length === 0) continue;
    let sunny = inside[0]!;
    let shady = inside[0]!;
    let total = 0;
    for (const c of inside) {
      total += c.hours;
      if (c.hours > sunny.hours) sunny = c;
      if (c.hours < shady.hours) shady = c;
    }
    areas.push({
      area: a.name,
      min: shady.hours,
      mean: total / inside.length,
      max: sunny.hours,
      sunniestCell: sunny,
      shadiestCell: shady,
    });
  }

  return { cellSize, cells, areas };
}
