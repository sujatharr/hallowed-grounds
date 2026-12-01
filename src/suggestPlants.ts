import type { Bed, Brief, Point } from './types.js';
import type { Style } from './styles/schema.js';
import type { Category, PlantCatalogue, SunClass, Tag, ToxicToPets } from './plants/types.js';
import { sunFit } from './plants/sunBand.js';
import { sunVerdicts } from './plants/sunVerdict.js';
import { inscribedCircleDiameter } from './plants/overlap.js';
import { recommendedCount } from './plantFit.js';

export const SUN_FITS = ['good', 'marginal'] as const;

export interface PlantSuggestion {
  id: string;
  commonName: string;
  botanicalName: string;
  category: Category;
  sun: SunClass;
  matureSpread: number;
  toxicToPets: ToxicToPets;
  possumFavourite: boolean;
  verified: boolean;
  score: number;
  fit: { sunFit: (typeof SUN_FITS)[number]; sizeFit: 'fits' };
  /** True when apply_layout would accept this plant for these sun hours (no scorch or sulk verdict). */
  fits: boolean;
  /** Present on footprint calls when the catalogue has a flower colour for the plant. */
  flowerColour?: string;
  /** Present on footprint (polygon) and Brief/Style-aware calls; absent on plain bed-only calls. */
  reasons?: ReasonCode[];
  /** Present on footprint calls: how many of this plant fit the footprint at a natural fullness. */
  recommendedCount?: number;
  /** Present on footprint calls: the catalogue's Brisbane growing notes, as data for the designer to read. */
  brisbaneNotes?: string;
}

export interface SuggestFilters {
  petSafe?: boolean;
  edible?: boolean;
  native?: boolean;
  lowWater?: boolean;
  tags?: Tag[];
}

export const MAX_SUGGESTIONS = 10;
const SCORE_GOOD = 100;
const SCORE_MARGINAL = 50;

export function suggestPlants(
  bed: Bed,
  summerHours: number,
  winterHours: number,
  catalogue: PlantCatalogue,
  filters: SuggestFilters,
): PlantSuggestion[] {
  return scoreAll(bed, summerHours, winterHours, catalogue, filters).slice(0, MAX_SUGGESTIONS);
}

const cmpId = (a: PlantSuggestion, b: PlantSuggestion): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** Legacy bed-only order: score, then id. */
const compareScoreOnly = (a: PlantSuggestion, b: PlantSuggestion): number => b.score - a.score || cmpId(a, b);
/** Footprint and batch order: fitting plants first, then score, then id. */
const compareFitsFirst = (a: PlantSuggestion, b: PlantSuggestion): number =>
  Number(b.fits) - Number(a.fits) || compareScoreOnly(a, b);

/** Every plant that fits the footprint's sun and size, ranked, with no cap. */
function scoreAll(
  bed: Bed,
  summerHours: number,
  winterHours: number,
  catalogue: PlantCatalogue,
  filters: SuggestFilters,
  fitsFirst = false,
): PlantSuggestion[] {
  const diameter = inscribedCircleDiameter(bed.polygon);
  const query: Parameters<PlantCatalogue['searchPlants']>[0] = {};
  if (filters.petSafe) query.petSafe = true;
  if (filters.edible) query.edible = true;
  if (filters.native) query.native = true;
  if (filters.lowWater) query.lowWater = true;
  if (filters.tags && filters.tags.length > 0) query.tags = filters.tags;

  const out: PlantSuggestion[] = [];
  for (const p of catalogue.searchPlants(query)) {
    if (!(p.matureSpread <= diameter)) continue;
    const fit = sunFit(p.sun, summerHours, winterHours);
    if (fit === 'none') continue;
    out.push({
      id: p.id,
      commonName: p.commonName,
      botanicalName: p.botanicalName,
      category: p.category,
      sun: p.sun,
      matureSpread: p.matureSpread,
      toxicToPets: p.toxicToPets,
      possumFavourite: p.possumFavourite,
      verified: p.verified,
      score: fit === 'good' ? SCORE_GOOD : SCORE_MARGINAL,
      fit: { sunFit: fit, sizeFit: 'fits' },
      fits: sunVerdicts(p.sun, summerHours, winterHours).length === 0,
    });
  }
  out.sort(fitsFirst ? compareFitsFirst : compareScoreOnly);
  return out;
}

export const REASON_CODES = ['sun_fit', 'fragrant', 'low_maintenance', 'style_match', 'edible'] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

// Flat boosts. Each applies at most once per plant, so a plant with a preferred tag never
// scores below an otherwise equal plant that has none.
const BOOST_STYLE = 20;
const BOOST_LOW_MAINTENANCE = 10;
const BOOST_FRAGRANT = 10;
/** Raises edible plants when the Brief says the yard is for vegetables or herbs. */
export const BOOST_EDIBLE = 15;

/** True when the Brief's uses mention growing vegetables or herbs. */
function wantsEdibles(brief: Brief | undefined): boolean {
  return (brief?.uses ?? []).some((u) => {
    const use = u.trim().toLowerCase();
    return use === 'vegetables' || use === 'vegetable' || use === 'herbs' || use === 'herb';
  });
}

export interface SuggestPlantsFootprint {
  polygon: Point[];
  summerHours: number;
  winterHours: number;
}

export interface DesignerSuggestFilters extends SuggestFilters {
  brief?: Brief;
  style?: Pick<Style, 'preferredTags' | 'avoidTags'>;
  hasPets?: boolean;
  limit?: number;
  /** Unit vector pointing to the south side of the page, for the recommended counts. Default: down the page. */
  southVector?: Point;
}

/** Down the page, which is south when northAngle is 0. */
const DEFAULT_SOUTH: Point = [0, -1];

/**
 * Plant suggestions for any footprint. Wraps the existing scoring (sun fit, size fit) and adds
 * pet exclusion, Brief and Style boosts, and a `reasons` list on each suggestion.
 */
export function suggestPlantsForFootprint(
  footprint: SuggestPlantsFootprint,
  catalogue: PlantCatalogue,
  filters: DesignerSuggestFilters,
): PlantSuggestion[] {
  return suggestPlantsForFootprintResult(footprint, catalogue, filters).suggestions;
}

export interface FootprintSuggestResult {
  suggestions: PlantSuggestion[];
  /** Fitting plants after the filters and size check, counted before `limit`. */
  fitCount: number;
  /** Present only when fitCount is 0. */
  fitNote?: string;
}

/** Same as suggestPlantsForFootprint, plus fitCount and (when it is 0) fitNote. */
export function suggestPlantsForFootprintResult(
  footprint: SuggestPlantsFootprint,
  catalogue: PlantCatalogue,
  filters: DesignerSuggestFilters,
): FootprintSuggestResult {
  const { brief, style, hasPets, limit, southVector, ...base } = filters;
  const bed = { id: '', name: '', polygon: footprint.polygon, surface: 'mulch' } as Bed;
  // Score and size-filter with the existing function, with its own cap lifted.
  const all = scoreAll(bed, footprint.summerHours, footprint.winterHours, catalogue, base, true);
  let fitCount = 0;
  const preferred = new Set<Tag>(style?.preferredTags ?? []);
  const avoided = new Set<Tag>(style?.avoidTags ?? []);
  const edibleWanted = wantsEdibles(brief);
  const out: PlantSuggestion[] = [];
  for (const s of all) {
    if (hasPets && s.toxicToPets.status === 'toxic') continue;
    const plant = catalogue.getPlant(s.id);
    const tags = plant?.tags ?? [];
    const reasons: ReasonCode[] = ['sun_fit'];
    let score = s.score;
    if (tags.some((t) => preferred.has(t))) {
      score += BOOST_STYLE;
      reasons.push('style_match');
    }
    if (tags.some((t) => avoided.has(t))) score -= BOOST_STYLE;
    if (brief?.maintenance === 'low' && tags.includes('low_maintenance')) {
      score += BOOST_LOW_MAINTENANCE;
      reasons.push('low_maintenance');
    }
    if (brief?.fragrance && (tags.includes('fragrant') || tags.includes('strong_scent'))) {
      score += BOOST_FRAGRANT;
      reasons.push('fragrant');
    }
    if (edibleWanted && plant?.edible === true) {
      score += BOOST_EDIBLE;
      reasons.push('edible');
    }
    if (s.fits) fitCount++;
    const flowerColour = plant?.flowerColour;
    out.push({ ...s, score, reasons, ...(flowerColour !== undefined ? { flowerColour } : {}) });
  }
  out.sort(compareFitsFirst);
  const top = out.slice(0, limit ?? MAX_SUGGESTIONS);
  // Recommended counts use the real arrangeBed fit rule. Plants of equal spread share one answer.
  const south = southVector ?? DEFAULT_SOUTH;
  const counts = new Map<number, number>();
  for (const s of top) {
    let n = counts.get(s.matureSpread);
    if (n === undefined) {
      n = recommendedCount(footprint.polygon, s.matureSpread, south);
      counts.set(s.matureSpread, n);
    }
    s.recommendedCount = n;
    const notes = catalogue.getPlant(s.id)?.brisbaneNotes;
    if (notes !== undefined) s.brisbaneNotes = notes;
  }
  const result: FootprintSuggestResult = { suggestions: top, fitCount };
  if (fitCount === 0) {
    result.fitNote = `No plant fits this bed: it gets ${footprint.winterHours.toFixed(1)} h of winter sun and ${footprint.summerHours.toFixed(1)} h in summer. Move or resize it with find_spot.`;
  }
  return result;
}

