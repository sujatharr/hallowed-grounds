import { mkdtemp, rm, stat, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const ID = '123e4567-e89b-42d3-a456-426614174000';
const MISSING_ID = '123e4567-e89b-42d3-a456-426614174999';
let dir: string;
let store: DesignStore;

async function exists(file: string): Promise<boolean> {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-demo-'));
  store = new DesignStore(dir);
  await store.init();
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('DesignStore.modifiedAt', () => {
  it('returns the file modification time in ms', async () => {
    await store.save({ id: ID, name: 'x' } as unknown as Design);
    const when = new Date('2024-03-01T10:00:00Z');
    await utimes(path.join(dir, `${ID}.json`), when, when);
    expect(await store.modifiedAt(ID)).toBe(when.getTime());
  });

  it('returns undefined for a missing id', async () => {
    expect(await store.modifiedAt(MISSING_ID)).toBeUndefined();
  });

  it('returns undefined for an invalid id', async () => {
    expect(await store.modifiedAt('../etc/passwd')).toBeUndefined();
    expect(await store.modifiedAt('not-an-id')).toBeUndefined();
  });
});

describe('DesignStore.delete', () => {
  it('removes the file and returns true', async () => {
    await store.save({ id: ID, name: 'x' } as unknown as Design);
    expect(await exists(path.join(dir, `${ID}.json`))).toBe(true);
    expect(await store.delete(ID)).toBe(true);
    expect(await exists(path.join(dir, `${ID}.json`))).toBe(false);
  });

  it('returns false for a missing id', async () => {
    expect(await store.delete(MISSING_ID)).toBe(false);
  });

  it('never touches the disk for an invalid id', async () => {
    const outside = path.join(path.dirname(dir), `${path.basename(dir)}-outside.json`);
    await writeFile(outside, '{}', 'utf8');
    try {
      expect(await store.delete(`../${path.basename(dir)}-outside`)).toBe(false);
      expect(await exists(outside)).toBe(true);
    } finally {
      await rm(outside, { force: true });
    }
  });
});
