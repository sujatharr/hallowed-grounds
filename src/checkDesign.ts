import { MAX_MESSAGE_LENGTH } from './messages.js';
import { overlapFraction } from './plants/overlap.js';
import { SUN_BANDS } from './plants/sunBand.js';
import type { Category, Form, PlantCatalogue } from './plants/types.js';
import type { Location } from './sun/location.js';
import { locationForPostcode } from './sun/location.js';
import { bedSunDetail, TRANSMISSION } from './sun/sunHours.js';
import { defaultAnalysisDates } from './sun/sunPosition.js';
import { winterShadowsFor } from './sun/winterShadows.js';
import type { StructureShadow } from './sun/winterShadows.js';
import { isEnclosureType } from './types.js';
import type { Design, EnclosureType } from './types.js';

export interface BedCheck {
  id: string;
  name: string;
  summerHours: number;
  winterHours: number;
  enclosureId?: string;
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

export interface CheckResult {
  beds: BedCheck[];
  warnings: Warning[];
  unknownPlantIds: string[];
  plants: Record<string, { commonName: string; botanicalName: string; category: Category; form: Form }>;
  location: Location;
  /** Shadow of each non-enclosure structure at the highest-altitude 21 June sample. */
  winterShadows: StructureShadow[];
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
  };
}
