import { alongBedRect } from './alongBed.js';
import { arrangeBed } from './arrangeBed.js';
import { assertIsDraft } from './drafts.js';
import { MAX_MESSAGE_LENGTH, plantSunMismatchMessage } from './messages.js';
import type { SunMismatch } from './messages.js';
import { addBed, addStructure, addTree, removeItem } from './operations.js';
import { sunVerdicts } from './plants/sunVerdict.js';
import type { PlantCatalogue } from './plants/types.js';
import { bedSunDetail } from './sun/sunHours.js';
import { compassToPage } from './sun/pageDirection.js';
import { defaultAnalysisDates } from './sun/sunPosition.js';
import type { BedEdging, Design, Facing, PlantPlacement, Point, TreeKind, StructureType } from './types.js';
import { validateAddBed, validateAddStructure, validateAddTree } from './validator.js';

/** Any valid design id: the single-item validators check one, but the id plays no part in a layout. */
const VALIDATOR_ID = '00000000-0000-4000-8000-000000000000';
const BED_EDGINGS: readonly BedEdging[] = ['none', 'steel', 'brick', 'timber', 'stone'];
const MAX_PLANT_COUNT = 500;
const NAME_IN_LIST = 30;

export interface LayoutBedInput {
  name: string;
  polygon?: Point[];
  rect?: { width: number; depth: number; along: Facing | 'north' | 'south' | 'east' | 'west'; position?: 'centre' | 'start' | 'end' };
  surface?: 'mulch' | 'gravel';
  edging?: BedEdging;
  /** `userRequested: true` lets a plant through the sun guard when the user asked for it by name. */
  plants?: { plantId: string; count: number; userRequested?: boolean }[];
}

export interface LayoutInput {
  structures?: { name: string; type: StructureType; polygon: Point[]; height?: number; material?: string; gate?: Point; keep?: boolean }[];
  lawns?: { polygon: Point[] }[];
  trees?: { name: string; position: Point; height: number; spread: number; kind: TreeKind; keep?: boolean }[];
  beds?: LayoutBedInput[];
  remove?: string[];
}

export type ApplyLayoutResult =
  | { ok: true; design: Design }
  | { ok: false; kind: string; message: string };

interface Failure {
  name: string;
  kind: string;
  message: string;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function cap(text: string): string {
  return text.length <= MAX_MESSAGE_LENGTH ? text : text.slice(0, MAX_MESSAGE_LENGTH - 1) + '\u2026';
}

function shorten(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '\u2026';
}

function failureMessage(failures: Failure[]): string {
  if (failures.length === 1) {
    const f = failures[0]!;
    // These two messages already name the item and are worded for the reader.
    if (f.kind === 'does_not_fit' || f.kind === 'item_kept') return cap(f.message);
    return cap(`"${shorten(f.name, 60)}": ${f.message}`);
  }
  const parts = failures.map((f) => `"${shorten(f.name, NAME_IN_LIST)}" (${f.kind})`);
  return cap(`Layout not applied: ${parts.join('; ')}`);
}

interface PlantedEntry {
  bedId: string;
  bedName: string;
  plantId: string;
  userRequested: boolean;
}

/**
 * Plants of this layout that would scorch or sulk in their bed. Uses the bed's sun hours on the
 * finished design (the same bedSunDetail call as check_design) and the shared sunVerdicts rule.
 * A plant the user asked for by name (userRequested true) is not listed. One entry per plant and bed.
 */
function sunMismatches(
  design: Design,
  planted: PlantedEntry[],
  catalogue: PlantCatalogue,
  year: number,
): SunMismatch[] {
  if (planted.length === 0) return [];
  const [summerDate, , winterDate] = defaultAnalysisDates(year);
  const hours = new Map<string, { summer: number; winter: number }>();
  const out: SunMismatch[] = [];
  const seen = new Set<string>();
  for (const entry of planted) {
    if (entry.userRequested) continue;
    const key = `${entry.bedId}|${entry.plantId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const plant = catalogue.getPlant(entry.plantId);
    const bed = design.beds.find((b) => b.id === entry.bedId);
    if (!plant || !bed) continue;
    let h = hours.get(bed.id);
    if (!h) {
      h = {
        summer: bedSunDetail(bed.polygon, bed.enclosureId, design, summerDate!).hours,
        winter: bedSunDetail(bed.polygon, bed.enclosureId, design, winterDate!).hours,
      };
      hours.set(bed.id, h);
    }
    for (const verdict of sunVerdicts(plant.sun, h.summer, h.winter)) {
      out.push({ plantName: plant.commonName, bedName: entry.bedName, verdict });
    }
  }
  return out;
}

function itemName(design: Design, id: string): string {
  return (
    design.structures.find((s) => s.id === id)?.name ??
    design.beds.find((b) => b.id === id)?.name ??
    design.trees?.find((t) => t.id === id)?.name ??
    id
  );
}

function centroid(polygon: Point[]): Point {
  const n = polygon.length || 1;
  return [polygon.reduce((s, p) => s + p[0], 0) / n, polygon.reduce((s, p) => s + p[1], 0) / n];
}

/**
 * Applies a whole layout to a Draft. Pure: the input design is never changed. Either every item is
 * accepted and a new Design is returned, or nothing is and one message names every failing item.
 */
export function applyLayout(
  design: Design,
  layout: LayoutInput,
  catalogue: PlantCatalogue,
  idFactory: () => string,
  year: number = new Date().getFullYear(),
): ApplyLayoutResult {
  const draft = assertIsDraft(design);
  if (!draft.ok) return draft;
  const planted: PlantedEntry[] = [];

  if (!isObject(layout)) {
    return { ok: false, kind: 'invalid_layout', message: 'Invalid layout: must be an object.' };
  }
  const lists: Record<string, unknown[]> = {};
  for (const key of ['remove', 'structures', 'lawns', 'trees', 'beds'] as const) {
    const value = layout[key];
    if (value === undefined) {
      lists[key] = [];
    } else if (!Array.isArray(value)) {
      return { ok: false, kind: 'invalid_layout', message: `Invalid layout: ${key} must be a list.` };
    } else {
      lists[key] = value;
    }
  }

  const failures: Failure[] = [];
  let work: Design = design;
  const fail = (name: string, kind: string, message: string): void => {
    failures.push({ name, kind, message });
  };
  const itemLabel = (key: string, i: number, item: unknown): string =>
    isObject(item) && typeof item.name === 'string' && item.name.length > 0 ? item.name : `${key}[${i}]`;

  // 1. Removals, applied to the working copy first so new items may reuse the space.
  for (const id of lists.remove!) {
    if (typeof id !== 'string') {
      fail('remove', 'invalid_layout', 'Each remove entry must be an item id string.');
      continue;
    }
    const r = removeItem(work, id);
    if (r.ok) work = r.design;
    else fail(itemName(work, id), r.kind, r.message);
  }

  // 2. Structures.
  lists.structures!.forEach((item, i) => {
    const label = itemLabel('structures', i, item);
    if (!isObject(item)) return fail(label, 'invalid_layout', 'A structure must be an object.');
    const v = validateAddStructure({ ...item, design_id: VALIDATOR_ID });
    if (!v.ok) return fail(label, 'invalid_layout', v.error.message);
    const { designId: _id, ...input } = v.value;
    const r = addStructure(work, input, idFactory());
    if (r.ok) work = r.design;
    else fail(label, r.kind, r.message);
  });

  // 3. Lawns (structures of type lawn).
  let lawnCount = 0;
  lists.lawns!.forEach((item, i) => {
    const label = `lawns[${i}]`;
    if (!isObject(item)) return fail(label, 'invalid_layout', 'A lawn must be an object with a polygon.');
    let name: string;
    do {
      lawnCount += 1;
      name = `Lawn ${lawnCount}`;
    } while (work.structures.some((s) => s.name === name));
    const v = validateAddStructure({ name, type: 'lawn', polygon: item.polygon, design_id: VALIDATOR_ID });
    if (!v.ok) return fail(label, 'invalid_layout', v.error.message);
    const { designId: _id, ...input } = v.value;
    const r = addStructure(work, input, idFactory());
    if (r.ok) work = r.design;
    else fail(label, r.kind, r.message);
  });

  // 4. Trees.
  lists.trees!.forEach((item, i) => {
    const label = itemLabel('trees', i, item);
    if (!isObject(item)) return fail(label, 'invalid_layout', 'A tree must be an object.');
    const v = validateAddTree({ ...item, design_id: VALIDATOR_ID });
    if (!v.ok) return fail(label, 'invalid_layout', v.error.message);
    const { designId: _id, ...input } = v.value;
    const r = addTree(work, input, idFactory());
    if (r.ok) work = r.design;
    else fail(label, r.kind, r.message);
  });

  // 5. Beds, their edging and their plants.
  const rad = (compassToPage(180, design.northAngle) * Math.PI) / 180;
  const southVector: Point = [Math.sin(rad), Math.cos(rad)];

  lists.beds!.forEach((item, i) => {
    const label = itemLabel('beds', i, item);
    if (!isObject(item)) return fail(label, 'invalid_layout', 'A bed must be an object.');
    const surface = item.surface ?? 'mulch';
    const hasPolygon = item.polygon !== undefined;
    const hasRect = item.rect !== undefined;
    if (hasPolygon === hasRect) {
      return fail(label, 'invalid_layout', 'A bed needs exactly one of polygon or rect.');
    }
    let args: Record<string, unknown>;
    if (hasRect) {
      if (!isObject(item.rect)) return fail(label, 'invalid_layout', 'rect must be an object.');
      args = { design_id: VALIDATOR_ID, name: item.name, surface, ...item.rect };
    } else {
      args = { design_id: VALIDATOR_ID, name: item.name, surface, polygon: item.polygon };
    }
    const v = validateAddBed(args);
    if (!v.ok) return fail(label, 'invalid_layout', v.error.message);

    let polygon: Point[];
    if ('along' in v.value) {
      const rect = alongBedRect(work.lotBoundary, work.northAngle, v.value.along);
      if (!rect.ok) return fail(label, 'outside_lot', rect.message);
      polygon = rect.polygon;
    } else {
      polygon = v.value.polygon;
    }

    if (item.edging !== undefined && !BED_EDGINGS.includes(item.edging as BedEdging)) {
      return fail(label, 'invalid_layout', `Invalid edging: must be one of ${BED_EDGINGS.join(', ')}.`);
    }

    const wanted: { plantId: string; count: number; userRequested: boolean }[] = [];
    if (item.plants !== undefined) {
      if (!Array.isArray(item.plants)) return fail(label, 'invalid_layout', 'plants must be a list.');
      for (const p of item.plants as unknown[]) {
        if (
          !isObject(p) ||
          typeof p.plantId !== 'string' ||
          typeof p.count !== 'number' ||
          !Number.isInteger(p.count) ||
          p.count < 1 ||
          p.count > MAX_PLANT_COUNT
        ) {
          return fail(label, 'invalid_layout', `Each plant needs a plantId and a whole count from 1 to ${MAX_PLANT_COUNT}.`);
        }
        if (p.userRequested !== undefined && typeof p.userRequested !== 'boolean') {
          return fail(label, 'invalid_layout', 'userRequested must be true or false.');
        }
        if (!catalogue.getPlant(p.plantId)) {
          return fail(label, 'plant_not_found', `Plant "${p.plantId}" is not in the catalogue.`);
        }
        wanted.push({ plantId: p.plantId, count: p.count, userRequested: p.userRequested === true });
      }
    }

    const bedId = idFactory();
    const added = addBed(work, { name: v.value.name, polygon, surface: v.value.surface }, bedId);
    if (!added.ok) return fail(label, added.kind, added.message);
    const edging = item.edging as BedEdging | undefined;
    let next: Design = added.design;
    if (edging !== undefined) {
      next = { ...next, beds: next.beds.map((b) => (b.id === bedId ? { ...b, edging } : b)) };
    }
    work = next;
    if (wanted.length === 0) return;

    const at = centroid(polygon);
    const heights: Record<string, number> = {};
    const placements: PlantPlacement[] = [];
    const requested: Record<string, number> = {};
    for (const { plantId, count } of wanted) {
      const plant = catalogue.getPlant(plantId)!;
      heights[plantId] = plant.matureHeight;
      requested[plantId] = (requested[plantId] ?? 0) + count;
      for (let n = 0; n < count; n++) {
        placements.push({ id: idFactory(), plantId, bedId, position: [at[0], at[1]], spread: plant.matureSpread });
      }
    }
    const withPlants: Design = { ...work, plantPlacements: [...work.plantPlacements, ...placements] };
    const arranged = arrangeBed(withPlants, bedId, heights, southVector);
    if (arranged.ok) {
      work = arranged.design;
      for (const w of wanted) planted.push({ bedId, bedName: v.value.name, plantId: w.plantId, userRequested: w.userRequested });
    } else fail(label, arranged.kind, arranged.message);
  });

  if (failures.length > 0) {
    return { ok: false, kind: 'invalid_layout', message: failureMessage(failures) };
  }

  // 6. The sun guard. It runs after every item is applied, because a later structure can shade an
  // earlier bed. It uses the same rule and the same bed sun hours as check_design.
  const mismatches = sunMismatches(work, planted, catalogue, year);
  if (mismatches.length > 0) {
    return { ok: false, kind: 'plant_sun_mismatch', message: plantSunMismatchMessage(mismatches) };
  }
  return { ok: true, design: work };
}
