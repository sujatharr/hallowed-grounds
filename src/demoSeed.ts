/**
 * Demo seed: restores My yard from its fixture and deletes stale visitor drafts.
 * Requirements 3.1 to 3.10, 3.15, 3.17.
 */
import { buildMyYard } from './fixtures/myYard.js';
import { log } from './log.js';
import type { DesignStore } from './store.js';
import type { Design } from './types.js';

export interface SeedEntry {
  id: string;
  build: () => Design;
}

export interface SeedReport {
  restored: string[];
  deleted: string[];
}

const MY_YARD_ID = '00000000-0000-4000-8000-000000000000';

/** Only My yard is seeded. Home is a normal design. */
export const SEED_ENTRIES: SeedEntry[] = [{ id: MY_YARD_ID, build: buildMyYard }];

export function seededIds(): string[] {
  return SEED_ENTRIES.map((e) => e.id);
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonical((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

const canonicalJson = (d: unknown): string => JSON.stringify(canonical(d));

async function restore(store: DesignStore, entry: SeedEntry): Promise<boolean> {
  const fixture = entry.build();
  const loaded = await store.load(entry.id);
  if (loaded.status === 'ok' && canonicalJson(loaded.design) === canonicalJson(fixture)) {
    return false;
  }
  const saved = await store.save(fixture);
  if (saved.status !== 'ok') {
    throw new Error(`Demo seed failed to restore design ${entry.id}`);
  }
  log('seed restored', entry.id);
  return true;
}

export async function runDemoSeed(
  store: DesignStore,
  opts: { entries: SeedEntry[]; draftMaxAgeHours: number; now?: () => number },
): Promise<SeedReport> {
  const now = opts.now ?? Date.now;
  const report: SeedReport = { restored: [], deleted: [] };

  for (const entry of opts.entries) {
    if (await restore(store, entry)) report.restored.push(entry.id);
  }

  const seeded = new Set(opts.entries.map((e) => e.id));
  const maxAgeMs = opts.draftMaxAgeHours * 3_600_000;
  for (const id of await store.listIds()) {
    if (seeded.has(id)) continue;
    const loaded = await store.load(id);
    if (loaded.status !== 'ok' || typeof loaded.design.draftOf !== 'string') continue;
    const modified = await store.modifiedAt(id);
    if (modified === undefined || now() - modified <= maxAgeMs) continue;
    if (await store.delete(id)) {
      log('seed deleted draft', id);
      report.deleted.push(id);
    }
  }
  return report;
}
