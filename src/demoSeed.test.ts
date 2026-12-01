/**
 * Demo seed: restore My yard, delete stale drafts, and the get_demo_info tool.
 * Requirements 3.1 to 3.10, 3.15, 3.17, 5.8, 5.9.
 *
 * These tests need `buildMyYard` from src/fixtures/myYard.ts (task 9.5) and
 * `runDemoSeed`, `SEED_ENTRIES`, `seededIds` from src/demoSeed.ts (task 9.5).
 */
import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDemoSeed, SEED_ENTRIES, seededIds } from './demoSeed.js';
import { buildMyYard } from './fixtures/myYard.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore, type SaveResult } from './store.js';
import type { Design } from './types.js';

const MY_YARD_ID = '00000000-0000-4000-8000-000000000000';
const HOME_ID = '123e4567-e89b-42d3-a456-426614174111';
const DRAFT_ID = '123e4567-e89b-42d3-a456-426614174222';
const PLAIN_ID = '123e4567-e89b-42d3-a456-426614174333';
const HOUR = 3_600_000;
const NOW = Date.parse('2025-06-10T12:00:00Z');

let dir: string;
let store: DesignStore;

const fileOf = (id: string): string => path.join(dir, `${id}.json`);

async function setAge(id: string, ageMs: number): Promise<void> {
  const when = new Date(NOW - ageMs);
  await utimes(fileOf(id), when, when);
}

async function snapshotDir(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const name of (await readdir(dir)).sort()) {
    out[name] = await readFile(path.join(dir, name), 'utf8');
  }
  return out;
}

function draftOfMyYard(id: string, name = 'Draft'): Design {
  return { ...buildMyYard(), id, name, draftOf: MY_YARD_ID };
}

function other(id: string, name: string): Design {
  return { ...buildMyYard(), id, name };
}

const seed = (draftMaxAgeHours = 24) =>
  runDemoSeed(store, { entries: SEED_ENTRIES, draftMaxAgeHours, now: () => NOW });

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-seed-'));
  store = new DesignStore(dir);
  await store.init();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('seeding My yard', () => {
  it('creates a missing My yard equal to the fixture, with its fixed id', async () => {
    await seed();
    const loaded = await store.load(MY_YARD_ID);
    expect(loaded.status).toBe('ok');
    expect(JSON.parse(await readFile(fileOf(MY_YARD_ID), 'utf8'))).toEqual(buildMyYard());
    expect(buildMyYard().id).toBe(MY_YARD_ID);
  });

  it('restores a changed My yard with the same id', async () => {
    const changed = buildMyYard();
    changed.name = 'Renamed';
    changed.structures = changed.structures.slice(1);
    await store.save(changed);
    await seed();
    const onDisk = JSON.parse(await readFile(fileOf(MY_YARD_ID), 'utf8')) as Design;
    expect(onDisk).toEqual(buildMyYard());
    expect(onDisk.id).toBe(MY_YARD_ID);
  });

  it('does not write an unchanged My yard', async () => {
    await store.save(buildMyYard());
    const spy = vi.spyOn(store, 'save');
    await seed();
    expect(spy).toHaveBeenCalledTimes(0);
  });

  it('replaces a corrupt file at the My yard id', async () => {
    await writeFile(fileOf(MY_YARD_ID), '{ not json', 'utf8');
    await seed();
    expect(JSON.parse(await readFile(fileOf(MY_YARD_ID), 'utf8'))).toEqual(buildMyYard());
  });

  it('seeds only My yard', () => {
    expect(SEED_ENTRIES.map((e) => e.id)).toEqual([MY_YARD_ID]);
    expect(seededIds()).toEqual([MY_YARD_ID]);
  });

  it('never restores, changes or deletes another design, even one named "Home"', async () => {
    const home = other(HOME_ID, 'Home');
    home.structures = [];
    await store.save(home);
    await setAge(HOME_ID, 1000 * HOUR);
    const before = await readFile(fileOf(HOME_ID), 'utf8');
    await seed();
    expect(await readFile(fileOf(HOME_ID), 'utf8')).toBe(before);
  });

  it('is idempotent: a second run leaves the same contents and writes nothing', async () => {
    await seed();
    const first = await snapshotDir();
    const spy = vi.spyOn(store, 'save');
    await seed();
    expect(spy).toHaveBeenCalledTimes(0);
    expect(await snapshotDir()).toEqual(first);
  });

  it('throws a clear error when the save fails', async () => {
    const failing: SaveResult = { status: 'write_error', message: 'Failed to write design' };
    vi.spyOn(store, 'save').mockResolvedValue(failing);
    await expect(seed()).rejects.toThrow(/seed/i);
  });
});

describe('draft cleanup', () => {
  it('deletes a draft older than the limit', async () => {
    await store.save(draftOfMyYard(DRAFT_ID));
    await setAge(DRAFT_ID, 24 * HOUR + 1000);
    await seed(24);
    expect(await store.load(DRAFT_ID)).toEqual({ status: 'not_found' });
  });

  it('keeps a draft younger than the limit', async () => {
    await store.save(draftOfMyYard(DRAFT_ID));
    await setAge(DRAFT_ID, 24 * HOUR - 1000);
    await seed(24);
    expect((await store.load(DRAFT_ID)).status).toBe('ok');
  });

  it('keeps a draft exactly at the limit', async () => {
    await store.save(draftOfMyYard(DRAFT_ID));
    await setAge(DRAFT_ID, 24 * HOUR);
    await seed(24);
    expect((await store.load(DRAFT_ID)).status).toBe('ok');
  });

  it('keeps an old design that is not a draft', async () => {
    await store.save(other(PLAIN_ID, 'Plain'));
    await setAge(PLAIN_ID, 1000 * HOUR);
    await seed(24);
    expect((await store.load(PLAIN_ID)).status).toBe('ok');
  });

  it('deletes an old draft of My yard and keeps My yard itself', async () => {
    await store.save(buildMyYard());
    await store.save(draftOfMyYard(DRAFT_ID));
    await setAge(MY_YARD_ID, 1000 * HOUR);
    await setAge(DRAFT_ID, 1000 * HOUR);
    await seed(24);
    expect(await store.load(DRAFT_ID)).toEqual({ status: 'not_found' });
    expect((await store.load(MY_YARD_ID)).status).toBe('ok');
  });

  it('uses a 30 minute limit when draftMaxAgeHours is 0.5', async () => {
    await store.save(draftOfMyYard(DRAFT_ID));
    await setAge(DRAFT_ID, 31 * 60_000);
    await seed(0.5);
    expect(await store.load(DRAFT_ID)).toEqual({ status: 'not_found' });

    await store.save(draftOfMyYard(DRAFT_ID));
    await setAge(DRAFT_ID, 29 * 60_000);
    await seed(0.5);
    expect((await store.load(DRAFT_ID)).status).toBe('ok');
  });
});

describe('seed logging', () => {
  it('logs design ids and no design content', async () => {
    const changed = buildMyYard();
    changed.name = 'Secret Renamed Yard';
    await store.save(changed);
    await store.save(draftOfMyYard(DRAFT_ID, 'Secret Draft Name'));
    await setAge(DRAFT_ID, 1000 * HOUR);

    const lines: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
      lines.push(String(chunk));
      return true;
    }) as typeof process.stderr.write);

    await seed(24);
    vi.restoreAllMocks();

    const out = lines.join('');
    expect(out).toContain(MY_YARD_ID);
    expect(out).toContain(DRAFT_ID);
    expect(out).not.toContain('Secret Renamed Yard');
    expect(out).not.toContain('Secret Draft Name');
    expect(out).not.toContain('Palm');
    expect(out).not.toContain('"structures"');
  });
});

describe('get_demo_info', () => {
  let client: Client;
  let savedFlag: string | undefined;

  beforeEach(() => {
    savedFlag = process.env.DEMO_SEED;
  });

  afterEach(() => {
    if (savedFlag === undefined) delete process.env.DEMO_SEED;
    else process.env.DEMO_SEED = savedFlag;
  });

  async function demoInfo(): Promise<unknown> {
    const server = createServer(store, loadCatalogue());
    const [ct, st] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(st), client.connect(ct)]);
    const r = (await client.callTool({ name: 'get_demo_info', arguments: {} })) as {
      structuredContent?: unknown;
    };
    await client.close();
    return r.structuredContent;
  }

  it('lists My yard when DEMO_SEED is true', async () => {
    process.env.DEMO_SEED = 'true';
    expect(await demoInfo()).toEqual({ seededIds: [MY_YARD_ID] });
  });

  it('lists nothing when DEMO_SEED is not true', async () => {
    delete process.env.DEMO_SEED;
    expect(await demoInfo()).toEqual({ seededIds: [] });
    process.env.DEMO_SEED = 'false';
    expect(await demoInfo()).toEqual({ seededIds: [] });
  });
});
