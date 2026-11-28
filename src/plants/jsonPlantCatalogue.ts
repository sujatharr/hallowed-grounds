import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plant, PlantCatalogue, PlantSearchQuery } from './types.js';
import { validatePlant } from './validatePlant.js';

function compareIds(a: Plant, b: Plant): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * In-memory catalogue. The constructor validates every Plant and throws on the first invalid one,
 * naming its `id` and the offending field (Requirement 1.16).
 */
export class JsonPlantCatalogue implements PlantCatalogue {
  private readonly byId = new Map<string, Plant>();
  private readonly ordered: Plant[];

  constructor(plants: readonly Plant[]) {
    for (const candidate of plants) {
      const result = validatePlant(candidate);
      if (!result.ok) {
        const id =
          typeof candidate === 'object' && candidate !== null && typeof (candidate as Plant).id === 'string'
            ? (candidate as Plant).id
            : '(unknown id)';
        throw new Error(`Invalid plant "${id}": field "${result.field}" ${result.message}`);
      }
      if (this.byId.has(candidate.id)) {
        throw new Error(`Invalid plant "${candidate.id}": field "id" is a duplicate`);
      }
      this.byId.set(candidate.id, candidate);
    }
    this.ordered = [...this.byId.values()].sort(compareIds);
  }

  getPlant(id: string): Plant | undefined {
    return this.byId.get(id);
  }

  /** Returns Plants matching every given field, in `id` order. Boolean filters apply only when true. */
  searchPlants(query: PlantSearchQuery): Plant[] {
    return this.ordered.filter((p) => {
      if (query.sun !== undefined && p.sun !== query.sun) return false;
      if (query.category !== undefined && p.category !== query.category) return false;
      if (query.tags !== undefined && !query.tags.every((t) => p.tags.includes(t))) return false;
      if (query.petSafe === true && p.toxicToPets.status !== 'non_toxic') return false;
      if (query.edible === true && !p.edible) return false;
      if (query.native === true && !p.tags.includes('native')) return false;
      if (query.lowWater === true && p.water !== 'low') return false;
      if (query.maxSpread !== undefined && p.matureSpread > query.maxSpread) return false;
      return true;
    });
  }
}

/** The only reader of `catalogue.json`. */
export function loadCatalogue(path?: string): JsonPlantCatalogue {
  const file = path ?? fileURLToPath(new URL('./catalogue.json', import.meta.url));
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed)) {
    throw new Error(`Invalid catalogue file "${file}": expected a JSON array of plants`);
  }
  return new JsonPlantCatalogue(parsed as Plant[]);
}
