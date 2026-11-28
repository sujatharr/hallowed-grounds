import type { Bed } from './types.js';
import type { Category, PlantCatalogue, SunClass, Tag, ToxicToPets } from './plants/types.js';
import { sunFit } from './plants/sunBand.js';
import { inscribedCircleDiameter } from './plants/overlap.js';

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
    });
  }
  out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return out.slice(0, MAX_SUGGESTIONS);
}
