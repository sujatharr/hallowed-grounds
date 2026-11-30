import {
  containedIn,
  pointInClimbableZone,
  pointInsideOrOn,
  structureInClimbableZone,
  treeInClimbableZone,
} from './geometry.js';
import { MAX_MESSAGE_LENGTH } from './messages.js';
import { overlapFraction } from './plants/overlap.js';
import { SUN_BANDS } from './plants/sunBand.js';
import type { Category, Form, PlantCatalogue } from './plants/types.js';
import type { Location } from './sun/location.js';
import { locationForPostcode } from './sun/location.js';
import { resolveHeight } from './structureHeight.js';
import { bedSunDetail, centroid, pointsSunHours, samplePoints, TRANSMISSION } from './sun/sunHours.js';
import { compassToPage } from './sun/pageDirection.js';
import { defaultAnalysisDates, sampleSunDay } from './sun/sunPosition.js';
import type { AnalysisDate, SunSample } from './sun/sunPosition.js';
import { winterShadowsFor } from './sun/winterShadows.js';
import type { StructureShadow } from './sun/winterShadows.js';
import { isEnclosureType } from './types.js';
import type { Design, EnclosureType, Facing } from './types.js';

export interface BedCheck {
  id: string;
  name: string;
  summerHours: number;
  winterHours: number;
  enclosureId?: string;
  /** Name of the first Area (in Design.areas order) containing the bed centroid. */
  area?: string;
  /** Open_Sky_Fields: set only when enclosureId refers to an enclosure in the design. */
  openSkySummerHours?: number;
  openSkyWinterHours?: number;
  enclosureType?: EnclosureType;
  /** 0..1, from TRANSMISSION. */
  transmission?: number;
}

export const WARNING_KINDS = ['scorch', 'sulk', 'crowding', 'pet_toxic', 'pet_unlisted', 'possum'] as const;
export type WarningKind = (typeof WARNING_KINDS)[number];

export interface Warning {
  plantId: string;
  kind: WarningKind;
  message: string;
  placementId: string;
  bedId: string;
  /** Only set on pet_unlisted: the Plant's full toxicToPets.note. */
  detail?: string;
}

export const SITE_WARNING_KINDS = ['pool_barrier', 'climbable_zone', 'lawn_shade'] as const;
export type SiteWarningKind = (typeof SITE_WARNING_KINDS)[number];

export interface SiteWarning {
  kind: SiteWarningKind;
  message: string;
  itemId: string;
  itemType: 'structure' | 'plant' | 'tree';
  effect?: 'wilt';
}

export interface KeptItem {
  id: string;
  name: string;
  kind: 'plant' | 'tree' | 'structure' | 'bed';
}

export interface SceneSunEntry {
  altitudeDeg: number;
  pageAngleDeg: number;
  sunUp: boolean;
}

const FACING_BEARING: Record<Facing, number> = {
  north: 0,
  north_east: 45,
  east: 90,
  south_east: 135,
  south: 180,
  south_west: 225,
  west: 270,
  north_west: 315,
};

/** Highest-altitude sample of the date (sun up or not), as a page angle. */
function sceneSunFor(design: Design, date: AnalysisDate, location: Location): SceneSunEntry {
  let best: SunSample | undefined;
  for (const s of sampleSunDay(location, date)) {
    if (best === undefined || s.altitudeDeg > best.altitudeDeg) best = s;
  }
  const altitudeDeg = best!.altitudeDeg;
  return {
    altitudeDeg,
    pageAngleDeg: compassToPage(best!.azimuthDeg, design.northAngle),
    sunUp: altitudeDeg > 0,
  };
}

export interface CheckResult {
  beds: BedCheck[];
  warnings: Warning[];
  unknownPlantIds: string[];
  plants: Record<
    string,
    {
      commonName: string;
      botanicalName: string;
      category: Category;
      form: Form;
      matureSpread?: number;
      matureHeight?: number;
    }
  >;
  location: Location;
  /** Structure id -> resolved height in metres. */
  structureHeights?: Record<string, number>;
  /** Sun at the highest-altitude sample of each season's date. */
  sceneSun?: { summer: SceneSunEntry; winter: SceneSunEntry };
  /** Window id -> page angle (degrees clockwise from the top of the page) of its facing. */
  windowViews?: Record<string, number>;
  /** Shadow of each non-enclosure structure at the highest-altitude 21 June sample. */
  winterShadows: StructureShadow[];
  siteWarnings: SiteWarning[];
  keptItems: KeptItem[];
}

const KIND_ORDER: Record<WarningKind, number> = {
  scorch: 0,
  sulk: 1,
  crowding: 2,
  pet_toxic: 3,
  pet_unlisted: 4,
  possum: 5,
};

const PET_UNLISTED_MESSAGE = 'No ASPCA data \u2014 check with your vet';
const CROWDING_LIMIT = 0.2;
const HOURS_TOLERANCE = 1;

function truncate(text: string, max: number): string {
  if (max <= 0) return '';
  if (text.length <= max) return text;
  if (max === 1) return '\u2026';
  return text.slice(0, max - 1) + '\u2026';
}

/** Builds prefix + name + suffix, truncating only the name so the total stays within the cap. */
function withName(prefix: string, name: string, suffix: string): string {
  const room = MAX_MESSAGE_LENGTH - prefix.length - suffix.length;
  return truncate(prefix + truncate(name, room) + suffix, MAX_MESSAGE_LENGTH);
}

function round1(n: number): string {
  return n.toFixed(1);
}

/** Pure function of the design, catalogue and year (Requirements 9.5-9.13, 9.15, 9.16, 9.18-9.20). */
export function checkDesign(design: Design, catalogue: PlantCatalogue, year: number): CheckResult {
  const [summerDate, , winterDate] = defaultAnalysisDates(year);

  const beds: BedCheck[] = design.beds.map((bed) => {
    const summer = bedSunDetail(bed.polygon, bed.enclosureId, design, summerDate!);
    const winter = bedSunDetail(bed.polygon, bed.enclosureId, design, winterDate!);
    const check: BedCheck = {
      id: bed.id,
      name: bed.name,
      summerHours: summer.hours,
      winterHours: winter.hours,
    };
    if (bed.enclosureId !== undefined) check.enclosureId = bed.enclosureId;
    if (design.areas && design.areas.length > 0 && bed.polygon.length > 0) {
      const [cx, cy] = centroid(bed.polygon);
      const hit = design.areas.find((a) => cx >= a.x && cx <= a.x + a.width && cy >= a.y && cy <= a.y + a.depth);
      if (hit) check.area = hit.name;
    }
    const enclosure =
      bed.enclosureId === undefined
        ? undefined
        : design.structures.find((s) => s.id === bed.enclosureId && isEnclosureType(s.type));
    if (enclosure && isEnclosureType(enclosure.type)) {
      check.openSkySummerHours = summer.openSkyHours;
      check.openSkyWinterHours = winter.openSkyHours;
      check.enclosureType = enclosure.type;
      check.transmission = TRANSMISSION[enclosure.type];
    }
    return check;
  });
  const bedById = new Map(beds.map((b, i) => [b.id, { check: b, bed: design.beds[i]! }]));

  const warnings: Warning[] = [];
  const unknown = new Set<string>();
  const plants: CheckResult['plants'] = {};

  const nameOf = (plantId: string): string => catalogue.getPlant(plantId)?.commonName ?? plantId;

  for (const placement of design.plantPlacements) {
    const plant = catalogue.getPlant(placement.plantId);
    if (!plant) {
      unknown.add(placement.plantId);
      continue;
    }
    plants[plant.id] = {
      commonName: plant.commonName,
      botanicalName: plant.botanicalName,
      category: plant.category,
      form: plant.form,
      matureSpread: plant.matureSpread,
      matureHeight: plant.matureHeight,
    };

    const entry = bedById.get(placement.bedId);
    if (!entry) continue;
    const { check, bed } = entry;
    const base = { plantId: plant.id, placementId: placement.id, bedId: placement.bedId };
    const band = SUN_BANDS[plant.sun];

    if (check.summerHours > band.max + HOURS_TOLERANCE) {
      warnings.push({
        ...base,
        kind: 'scorch',
        message: withName(
          '',
          plant.commonName,
          ` will scorch: ${round1(check.summerHours)} h of summer sun in ${bed.name} exceeds its ${band.max} h limit.`,
        ),
      });
    }
    if (Math.min(check.summerHours, check.winterHours) < band.min - HOURS_TOLERANCE) {
      warnings.push({
        ...base,
        kind: 'sulk',
        message: withName(
          '',
          plant.commonName,
          ` will sulk: only ${round1(Math.min(check.summerHours, check.winterHours))} h of sun in ${bed.name}, it needs ${band.min} h.`,
        ),
      });
    }
    if (plant.toxicToPets.status === 'toxic') {
      warnings.push({
        ...base,
        kind: 'pet_toxic',
        message: withName(`${plant.commonName} is toxic to pets: `, plant.toxicToPets.note, ''),
      });
    }
    if (plant.toxicToPets.status === 'not_listed' && design.hasPets === true) {
      warnings.push({
        ...base,
        kind: 'pet_unlisted',
        message: PET_UNLISTED_MESSAGE,
        detail: plant.toxicToPets.note,
      });
    }
    if (plant.possumFavourite && bed.enclosureId === undefined) {
      warnings.push({
        ...base,
        kind: 'possum',
        message: withName('', plant.commonName, ' is a possum favourite and this bed has no enclosure.'),
      });
    }
  }

  const ps = design.plantPlacements;
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i]!;
      const b = ps[j]!;
      const f = overlapFraction(
        { center: a.position, diameter: a.spread },
        { center: b.position, diameter: b.spread },
      );
      if (f > CROWDING_LIMIT) {
        const pct = `${Math.round(f * 100)}%`;
        warnings.push({
          plantId: a.plantId,
          kind: 'crowding',
          placementId: a.id,
          bedId: a.bedId,
          message: withName('Crowded: overlaps ', nameOf(b.plantId), ` by ${pct}.`),
        });
        warnings.push({
          plantId: b.plantId,
          kind: 'crowding',
          placementId: b.id,
          bedId: b.bedId,
          message: withName('Crowded: overlaps ', nameOf(a.plantId), ` by ${pct}.`),
        });
      }
    }
  }

  warnings.sort((x, y) => {
    if (x.placementId !== y.placementId) return x.placementId < y.placementId ? -1 : 1;
    return KIND_ORDER[x.kind] - KIND_ORDER[y.kind];
  });

  return {
    beds,
    warnings,
    unknownPlantIds: [...unknown].sort(),
    plants,
    location: locationForPostcode(design.postcode),
    winterShadows: winterShadowsFor(design, year),
    siteWarnings: buildSiteWarnings(design, catalogue, winterDate!),
    keptItems: buildKeptItems(design, catalogue),
    structureHeights: Object.fromEntries(design.structures.map((s) => [s.id, resolveHeight(s)])),
    sceneSun: {
      summer: sceneSunFor(design, summerDate!, locationForPostcode(design.postcode)),
      winter: sceneSunFor(design, winterDate!, locationForPostcode(design.postcode)),
    },
    windowViews: Object.fromEntries(
      (design.windows ?? []).map((w) => [w.id, compassToPage(FACING_BEARING[w.facing], design.northAngle)]),
    ),
  };
}

const QBCC = ' - check with QBCC';
const PLANT_HEIGHT_THRESHOLD = 0.9;
const LAWN_WINTER_MIN_HOURS = 4;
const SITE_KIND_ORDER: Record<SiteWarningKind, number> = { pool_barrier: 0, climbable_zone: 1, lawn_shade: 2 };

function buildSiteWarnings(design: Design, catalogue: PlantCatalogue, winterDate: AnalysisDate): SiteWarning[] {
  const out: SiteWarning[] = [];
  const fences = design.structures.filter((s) => s.type === 'pool_fence');

  for (const pool of design.structures.filter((s) => s.type === 'pool')) {
    if (!fences.some((f) => containedIn(pool.polygon, f.polygon))) {
      out.push({
        kind: 'pool_barrier',
        itemId: pool.id,
        itemType: 'structure',
        message: withName('', pool.name, ' has no pool fence fully around it.'),
      });
    }
  }

  for (const fence of fences) {
    // Only the item name is truncated, so the "check with QBCC" ending always survives.
    const msg = (name: string, what: string) => withName('', name, ` ${what} the pool fence${QBCC}`);
    for (const p of design.plantPlacements) {
      const plant = catalogue.getPlant(p.plantId);
      if (!plant || plant.matureHeight < PLANT_HEIGHT_THRESHOLD) continue;
      if (pointInClimbableZone(p.position, fence.polygon)) {
        out.push({
          kind: 'climbable_zone',
          itemId: p.id,
          itemType: 'plant',
          message: msg(plant.commonName, 'is tall enough to climb and sits within reach of'),
        });
      }
    }
    for (const t of design.trees ?? []) {
      if (treeInClimbableZone(t.position, t.spread, fence.polygon)) {
        out.push({
          kind: 'climbable_zone',
          itemId: t.id,
          itemType: 'tree',
          message: msg(t.name, 'has a canopy within reach of'),
        });
      }
    }
    for (const s of design.structures) {
      if (s.type === 'pool_fence' || s.type === 'pool' || s.type === 'lawn') continue;
      if (resolveHeight(s) <= 0) continue;
      if (structureInClimbableZone(s.polygon, fence.polygon)) {
        out.push({
          kind: 'climbable_zone',
          itemId: s.id,
          itemType: 'structure',
          message: msg(s.name, 'is close enough to climb onto and over'),
        });
      }
    }
  }

  for (const lawn of design.structures.filter((s) => s.type === 'lawn')) {
    const footprints = design.structures.filter((s) => s.type !== 'lawn' && s.type !== 'pool_fence');
    const points = samplePoints(lawn.polygon).filter(
      (p) =>
        !design.beds.some((b) => pointInsideOrOn(p, b.polygon)) &&
        !footprints.some((s) => pointInsideOrOn(p, s.polygon)),
    );
    const hours = pointsSunHours(points, design, winterDate);
    if (hours !== undefined && hours < LAWN_WINTER_MIN_HOURS) {
      out.push({
        kind: 'lawn_shade',
        itemId: lawn.id,
        itemType: 'structure',
        effect: 'wilt',
        message: withName('', lawn.name, ` gets only ${round1(hours)} h of winter sun, under ${LAWN_WINTER_MIN_HOURS} h, so the grass will thin.`),
      });
    }
  }

  out.sort((a, b) => {
    if (a.kind !== b.kind) return SITE_KIND_ORDER[a.kind] - SITE_KIND_ORDER[b.kind];
    return a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0;
  });
  return out;
}

function buildKeptItems(design: Design, catalogue: PlantCatalogue): KeptItem[] {
  const out: KeptItem[] = [];
  for (const s of design.structures) if (s.keep === true) out.push({ id: s.id, name: s.name, kind: 'structure' });
  for (const b of design.beds) if (b.keep === true) out.push({ id: b.id, name: b.name, kind: 'bed' });
  for (const p of design.plantPlacements) {
    if (p.keep === true) out.push({ id: p.id, name: catalogue.getPlant(p.plantId)?.commonName ?? p.plantId, kind: 'plant' });
  }
  for (const t of design.trees ?? []) if (t.keep === true) out.push({ id: t.id, name: t.name, kind: 'tree' });
  return out;
}
