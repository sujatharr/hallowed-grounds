import { alongBedRect } from './alongBed.js';
import { arrangeBed } from './arrangeBed.js';
import { assertIsDraft } from './drafts.js';
import { sharesInterior } from './geometry.js';
import { MAX_MESSAGE_LENGTH, plantSunMismatchMessage } from './messages.js';
import type { SunMismatch } from './messages.js';
import { addBed, addStructure, addTree, removeItem } from './operations.js';
import { recommendedCount } from './plantFit.js';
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

export type FailureItemType = 'structure' | 'lawn' | 'tree' | 'bed' | 'plant' | 'remove' | 'layout';

/**
 * One problem of a rejected layout, written for the model: what failed, why, and what to try.
 * `kind` is a normalised name (overlap, outside_lot, kept_item, does_not_fit, plant_sun_mismatch, ...);
 * `code` keeps the original code when `kind` renames it.
 */
export interface FailureEntry {
  item: string;
  itemType: FailureItemType;
  kind: string;
  code?: string;
  message: string;
  suggestion?: string;
  details?: Record<string, unknown>;
}

export type ApplyLayoutResult =
  /** `notes` is present only when a bed is under-planted. It is not a failure. */
  | { ok: true; design: Design; notes?: string[] }
  /** `failures` lists EVERY failure, uncut; `message` is the short capped text. */
  | { ok: false; kind: string; message: string; failures?: FailureEntry[] };

interface Failure {
  name: string;
  kind: string;
  message: string;
  itemType: FailureItemType;
  suggestion?: string;
  details?: Record<string, unknown>;
}

/** Original codes that are renamed in a FailureEntry. */
const KIND_NAMES: Record<string, string> = {
  structure_overlap: 'overlap',
  bed_overlap: 'overlap',
  bed_partial_cover: 'overlap',
  item_kept: 'kept_item',
};

const DEFAULT_SUGGESTIONS: Record<string, string> = {
  outside_lot: 'Move it fully inside the lot, or make it smaller.',
  duplicate_name: 'Give it a name that is not used yet.',
  kept_item: 'Leave the kept item out of the layout, or ask the user before clearing its keep flag.',
  plant_not_found: 'Choose a plant id that suggest_plants returned.',
  does_not_fit: 'Use the counts that fit, take some plants out, or make the bed bigger.',
};

function toEntry(f: Failure): FailureEntry {
  const kind = KIND_NAMES[f.kind] ?? f.kind;
  const suggestion = f.suggestion ?? DEFAULT_SUGGESTIONS[kind];
  return {
    item: f.name,
    itemType: f.itemType,
    kind,
    ...(kind !== f.kind ? { code: f.kind } : {}),
    message: f.message,
    ...(suggestion !== undefined ? { suggestion } : {}),
    ...(f.details !== undefined ? { details: f.details } : {}),
  };
}

/** The name of the structure or bed that `polygon` collides with. Prefers the name the failure message gives. */
function conflictName(work: Design, polygon: Point[], message: string): string | undefined {
  const names = [...work.structures.filter((s) => s.type !== 'lawn').map((s) => s.name), ...work.beds.map((b) => b.name)];
  const quoted = /"([^"]+)"/.exec(message)?.[1];
  if (quoted !== undefined && names.includes(quoted)) return quoted;
  for (const s of work.structures) if (s.type !== 'lawn' && sharesInterior(polygon, s.polygon)) return s.name;
  for (const b of work.beds) if (sharesInterior(polygon, b.polygon)) return b.name;
  return undefined;
}

function itemTypeOf(design: Design, id: string): FailureItemType {
  if (design.structures.some((s) => s.id === id)) return 'structure';
  if (design.beds.some((b) => b.id === id)) return 'bed';
  if (design.trees?.some((t) => t.id === id)) return 'tree';
  if (design.plantPlacements.some((p) => p.id === id)) return 'plant';
  return 'remove';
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

/** A bed whose fullness (see `underPlantedNotes`) is below this share gets a note. */
export const UNDER_PLANTED_SHARE = 0.6;
/** Keeps a bed at exactly 60% from getting a note through floating-point rounding. */
const FULLNESS_EPSILON = 1e-9;

/** A bed of this layout with its plants, kept for the under-planted check. */
interface PlantedBed {
  name: string;
  polygon: Point[];
  /** Requested count per plant id, summed over the bed's plants entries. */
  counts: Record<string, number>;
}

/**
 * One note per bed whose fullness is below UNDER_PLANTED_SHARE. Fullness is the sum over the bed's plant
 * types of (count / recommendedCount for that plant in that bed), the same recommendedCount that
 * suggest_plants gives. A bed with two plant types at half of each recommended count is 100% full.
 */
function underPlantedNotes(beds: PlantedBed[], catalogue: PlantCatalogue, southVector: Point): string[] {
  const notes: string[] = [];
  for (const bed of beds) {
    let fullness = 0;
    for (const [plantId, count] of Object.entries(bed.counts)) {
      const plant = catalogue.getPlant(plantId);
      if (!plant) continue;
      fullness += count / recommendedCount(bed.polygon, plant.matureSpread, southVector);
    }
    if (fullness < UNDER_PLANTED_SHARE - FULLNESS_EPSILON) {
      notes.push(`"${bed.name}" is about ${Math.round(fullness * 100)}% planted; top it up to fill the bed.`);
    }
  }
  return notes;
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
interface SunMismatchDetail extends SunMismatch {
  bedId: string;
  plantId: string;
  summerHours: number;
  winterHours: number;
}

function sunMismatches(
  design: Design,
  planted: PlantedEntry[],
  catalogue: PlantCatalogue,
  year: number,
): SunMismatchDetail[] {
  if (planted.length === 0) return [];
  const [summerDate, , winterDate] = defaultAnalysisDates(year);
  const hours = new Map<string, { summer: number; winter: number }>();
  const out: SunMismatchDetail[] = [];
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
      out.push({
        plantName: plant.commonName,
        bedName: entry.bedName,
        verdict,
        bedId: bed.id,
        plantId: entry.plantId,
        summerHours: h.summer,
        winterHours: h.winter,
      });
    }
  }
  return out;
}

const SUGGESTED_PLANTS = 3;
const oneDecimal = (n: number): number => Math.round(n * 10) / 10;

/**
 * Up to 3 catalogue plants that suit the bed's sun (the same sun rule that rejected the plant) and
 * are not wider than the bed. A plain scan of the catalogue: no ranking, no counts, no arrangeBed,
 * so it costs microseconds per mismatch. `cache` shares the scan between mismatches in one bed.
 */
function plantsThatFit(
  design: Design,
  m: SunMismatchDetail,
  catalogue: PlantCatalogue,
  cache: Map<string, string[]>,
): string[] {
  const bed = design.beds.find((b) => b.id === m.bedId);
  if (!bed) return [];
  const key = `${m.bedId}|${m.plantId}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const xs = bed.polygon.map((p) => p[0]);
  const ys = bed.polygon.map((p) => p[1]);
  const minSide = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const ids: string[] = [];
  for (const p of catalogue.searchPlants({})) {
    if (p.id === m.plantId || p.matureSpread > minSide) continue;
    if (design.hasPets && p.toxicToPets.status === 'toxic') continue;
    if (sunVerdicts(p.sun, m.summerHours, m.winterHours).length > 0) continue;
    ids.push(p.id);
    if (ids.length === SUGGESTED_PLANTS) break;
  }
  cache.set(key, ids);
  return ids;
}

function sunEntry(
  design: Design,
  m: SunMismatchDetail,
  catalogue: PlantCatalogue,
  cache: Map<string, string[]>,
  provisional: boolean,
): FailureEntry {
  const ids = plantsThatFit(design, m, catalogue, cache);
  const recheck = provisional ? ' Recheck after fixing the other failures.' : '';
  const suggestion =
    ids.length > 0
      ? `Use plants that fit this bed: ${ids.join(', ')}.${recheck}`
      : `No catalogue plant suits this bed's sun; move the bed or change what grows there.${recheck}`;
  return {
    item: m.bedName,
    itemType: 'bed',
    kind: 'plant_sun_mismatch',
    message: plantSunMismatchMessage([m]),
    suggestion,
    details: {
      plantId: m.plantId,
      plantName: m.plantName,
      verdict: m.verdict,
      bedWinterHours: oneDecimal(m.winterHours),
      bedSummerHours: oneDecimal(m.summerHours),
      suggestedPlantIds: ids,
      ...(provisional ? { provisional: true } : {}),
    },
  };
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
  const plantedBeds: PlantedBed[] = [];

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
  /** The kind of item the current step handles; the default `itemType` of a failure. */
  let section: FailureItemType = 'layout';
  const fail = (
    name: string,
    kind: string,
    message: string,
    itemType: FailureItemType = section,
    extra: { suggestion?: string; details?: Record<string, unknown> } = {},
  ): void => {
    failures.push({ name, kind, message, itemType, ...extra });
  };
  /** A failure of an item whose polygon may collide with something: an overlap names what it collides with. */
  const failOverlap = (name: string, kind: string, message: string, itemType: FailureItemType, polygon: Point[]): void => {
    if (KIND_NAMES[kind] !== 'overlap') return fail(name, kind, message, itemType);
    const other = conflictName(work, polygon, message);
    if (other === undefined) return fail(name, kind, message, itemType);
    return fail(name, kind, message, itemType, {
      details: { conflictsWith: other },
      suggestion: `Move "${name}" clear of "${other}" (ask find_spot for a free spot), or make it smaller.`,
    });
  };
  const itemLabel = (key: string, i: number, item: unknown): string =>
    isObject(item) && typeof item.name === 'string' && item.name.length > 0 ? item.name : `${key}[${i}]`;

  // 1. Removals, applied to the working copy first so new items may reuse the space.
  for (const id of lists.remove!) {
    if (typeof id !== 'string') {
      fail('remove', 'invalid_layout', 'Each remove entry must be an item id string.', 'remove');
      continue;
    }
    const r = removeItem(work, id);
    if (r.ok) work = r.design;
    else fail(itemName(work, id), r.kind, r.message, itemTypeOf(work, id));
  }

  // 2. Structures.
  lists.structures!.forEach((item, i) => {
    const label = itemLabel('structures', i, item);
    if (!isObject(item)) return fail(label, 'invalid_layout', 'A structure must be an object.', 'structure');
    const v = validateAddStructure({ ...item, design_id: VALIDATOR_ID });
    if (!v.ok) return fail(label, 'invalid_layout', v.error.message, 'structure');
    const { designId: _id, ...input } = v.value;
    const r = addStructure(work, input, idFactory());
    if (r.ok) work = r.design;
    else failOverlap(label, r.kind, r.message, 'structure', input.polygon);
  });

  // 3. Lawns (structures of type lawn).
  let lawnCount = 0;
  lists.lawns!.forEach((item, i) => {
    const label = `lawns[${i}]`;
    if (!isObject(item)) return fail(label, 'invalid_layout', 'A lawn must be an object with a polygon.', 'lawn');
    let name: string;
    do {
      lawnCount += 1;
      name = `Lawn ${lawnCount}`;
    } while (work.structures.some((s) => s.name === name));
    const v = validateAddStructure({ name, type: 'lawn', polygon: item.polygon, design_id: VALIDATOR_ID });
    if (!v.ok) return fail(label, 'invalid_layout', v.error.message, 'lawn');
    const { designId: _id, ...input } = v.value;
    const r = addStructure(work, input, idFactory());
    if (r.ok) work = r.design;
    else failOverlap(label, r.kind, r.message, 'lawn', input.polygon);
  });

  // 4. Trees.
  lists.trees!.forEach((item, i) => {
    const label = itemLabel('trees', i, item);
    if (!isObject(item)) return fail(label, 'invalid_layout', 'A tree must be an object.', 'tree');
    const v = validateAddTree({ ...item, design_id: VALIDATOR_ID });
    if (!v.ok) return fail(label, 'invalid_layout', v.error.message, 'tree');
    const { designId: _id, ...input } = v.value;
    const r = addTree(work, input, idFactory());
    if (r.ok) work = r.design;
    else fail(label, r.kind, r.message, 'tree');
  });

  // 5. Beds, their edging and their plants.
  const rad = (compassToPage(180, design.northAngle) * Math.PI) / 180;
  const southVector: Point = [Math.sin(rad), Math.cos(rad)];

  section = 'bed';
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
    if (!added.ok) return failOverlap(label, added.kind, added.message, 'bed', polygon);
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
      plantedBeds.push({ name: v.value.name, polygon, counts: requested });
    } else {
      const fitCounts = Object.keys(arranged.requested ?? requested).map((plantId) => ({
        plantId,
        requested: (arranged.requested ?? requested)[plantId] ?? 0,
        fits: arranged.fits?.[plantId] ?? 0,
      }));
      fail(label, arranged.kind, arranged.message, 'bed', { details: { fitCounts } });
    }
  });

  // 6. The sun guard. It runs after every item is applied, because a later structure can shade an
  // earlier bed. It uses the same rule and the same bed sun hours as check_design. It also runs when
  // other items failed, so that `failures` is complete; those entries are provisional, because the
  // items that failed are missing from the design the hours were measured on.
  const mismatches = sunMismatches(work, planted, catalogue, year);
  const provisional = failures.length > 0;
  const fitCache = new Map<string, string[]>();
  const sunEntries = mismatches.map((m) => sunEntry(work, m, catalogue, fitCache, provisional));

  if (failures.length > 0) {
    return {
      ok: false,
      kind: 'invalid_layout',
      message: failureMessage(failures),
      failures: [...failures.map(toEntry), ...sunEntries],
    };
  }
  if (mismatches.length > 0) {
    return { ok: false, kind: 'plant_sun_mismatch', message: plantSunMismatchMessage(mismatches), failures: sunEntries };
  }
  // Success. The notes are worked out only here, so a rejected layout stays as cheap as before. With no
  // note the result has no `notes` key at all, so it is the same object as before this check existed.
  const notes = underPlantedNotes(plantedBeds, catalogue, southVector);
  return notes.length > 0 ? { ok: true, design: work, notes } : { ok: true, design: work };
}
