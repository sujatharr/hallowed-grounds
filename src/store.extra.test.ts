import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs/promises', async () => {
  const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  return {
    ...actual,
    mkdir: vi.fn(actual.mkdir),
    readdir: vi.fn(actual.readdir),
    readFile: vi.fn(actual.readFile),
    rename: vi.fn(actual.rename),
    writeFile: vi.fn(actual.writeFile),
    unlink: vi.fn(actual.unlink),
  };
});

import * as fsp from 'node:fs/promises';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const ID = '123e4567-e89b-42d3-a456-426614174000';
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-extra-'));
});

afterEach(async () => {
  vi.clearAllMocks();
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('DesignStore extras', () => {
  it('init creates the data folder', async () => {
    const data = path.join(dir, 'nested', 'data');
    await new DesignStore(data).init();
    expect((await stat(data)).isDirectory()).toBe(true);
  });

  it('saves to {data}/{id}.json', async () => {
    const store = new DesignStore(dir);
    await store.init();
    const design = { id: ID, name: 'x' } as unknown as Design;
    expect(await store.save(design)).toEqual({ status: 'ok' });
    const onDisk = JSON.parse(await readFile(path.join(dir, `${ID}.json`), 'utf8'));
    expect(onDisk.id).toBe(ID);
  });

  it('leaves the existing file intact when rename fails', async () => {
    const store = new DesignStore(dir);
    await store.init();
    const file = path.join(dir, `${ID}.json`);
    await writeFile(file, 'ORIGINAL', 'utf8');
    vi.mocked(fsp.rename).mockRejectedValueOnce(new Error('disk full'));

    const result = await store.save({ id: ID, name: 'new' } as unknown as Design);

    expect(result.status).toBe('write_error');
    expect(await readFile(file, 'utf8')).toBe('ORIGINAL');
  });

  it('makes no fs calls for load with a traversal id or save with an invalid id', async () => {
    const store = new DesignStore(dir);
    vi.clearAllMocks();

    expect(await store.load('../x')).toEqual({ status: 'not_found' });
    const saved = await store.save({ id: '../x', name: 'x' } as unknown as Design);
    expect(saved.status).toBe('write_error');

    for (const fn of [fsp.mkdir, fsp.readdir, fsp.readFile, fsp.rename, fsp.writeFile, fsp.unlink]) {
      expect(fn).not.toHaveBeenCalled();
    }
  });
});
