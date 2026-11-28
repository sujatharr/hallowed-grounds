import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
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
import { isValidDesignId } from './ids.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

const LOT = [
  [0, 0],
  [20, 0],
  [20, 15],
  [0, 15],
];
const NON_V4 = '123e4567-e89b-12d3-a456-426614174000'; // version 1
const OTHER_ID = '123e4567-e89b-42d3-a456-426614174001';

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;

function allFsFns() {
  return [fsp.mkdir, fsp.readdir, fsp.readFile, fsp.rename, fsp.writeFile, fsp.unlink];
}

async function createDesignVia(name: string, postcode = '2000') {
  const res = await client.callTool({
    name: 'create_design',
    arguments: { name, postcode, lot_boundary: LOT },
  });
  expect(res.isError).toBeFalsy();
  return res.structuredContent as { id: string; name: string; postcode: string };
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-list-'));
  const store = new DesignStore(dir);
  await store.init();
  const server = createServer(store, loadCatalogue());
  client = new Client({ name: 'test', version: '0.0.0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  closeAll = async () => {
    await client.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  };
});

afterEach(async () => {
  await closeAll();
  vi.clearAllMocks();
  await rm(dir, { recursive: true, force: true });
});

describe('list_designs', () => {
  it('returns an empty list when nothing is saved', async () => {
    const res = await client.callTool({ name: 'list_designs', arguments: {} });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toEqual({ designs: [] });
  });

  it('returns id, name and postcode for several designs', async () => {
    const a = await createDesignVia('Front yard', '0800');
    const b = await createDesignVia('Back yard', '3000');
    const c = await createDesignVia('Side strip', '4000');

    const res = await client.callTool({ name: 'list_designs', arguments: {} });
    expect(res.isError).toBeFalsy();
    const designs = (res.structuredContent as { designs: unknown[] }).designs;
    expect(designs).toHaveLength(3);
    expect(designs).toEqual(
      expect.arrayContaining([
        { id: a.id, name: 'Front yard', postcode: '0800' },
        { id: b.id, name: 'Back yard', postcode: '3000' },
        { id: c.id, name: 'Side strip', postcode: '4000' },
      ]),
    );
    const content = res.content as { type: string; text: string }[];
    expect(JSON.parse(content[0].text)).toEqual(res.structuredContent);
  });

  it('skips corrupt and schema-invalid files', async () => {
    const good = await createDesignVia('Good');
    await writeFile(path.join(dir, `${OTHER_ID}.json`), '{not json', 'utf8');
    const invalidId = '123e4567-e89b-42d3-a456-426614174002';
    await writeFile(
      path.join(dir, `${invalidId}.json`),
      JSON.stringify({ id: invalidId, name: 'Bad', postcode: 'abcd' }),
      'utf8',
    );
    // Files with names that are not valid design IDs are ignored too.
    await writeFile(path.join(dir, 'notes.json'), '{}', 'utf8');

    const res = await client.callTool({ name: 'list_designs', arguments: {} });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toEqual({
      designs: [{ id: good.id, name: 'Good', postcode: '2000' }],
    });
  });

  it('advertises readOnlyHint and idempotentHint annotations', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'list_designs');
    expect(tool?.annotations?.readOnlyHint).toBe(true);
    expect(tool?.annotations?.idempotentHint).toBe(true);
  });

  it('makes no write calls and leaves files unchanged', async () => {
    const a = await createDesignVia('One');
    await writeFile(path.join(dir, `${OTHER_ID}.json`), '{corrupt', 'utf8');
    const before = await readFile(path.join(dir, `${a.id}.json`), 'utf8');
    vi.clearAllMocks();

    await client.callTool({ name: 'list_designs', arguments: {} });

    for (const fn of [fsp.mkdir, fsp.rename, fsp.writeFile, fsp.unlink]) {
      expect(fn).not.toHaveBeenCalled();
    }
    expect(await readFile(path.join(dir, `${a.id}.json`), 'utf8')).toBe(before);
    expect(await readFile(path.join(dir, `${OTHER_ID}.json`), 'utf8')).toBe('{corrupt');
  });

  it('ignores any supplied arguments', async () => {
    const a = await createDesignVia('One');
    const plain = await client.callTool({ name: 'list_designs', arguments: {} });
    const withArgs = await client.callTool({
      name: 'list_designs',
      arguments: { design_id: '../x', name: 'zzz', extra: 42 },
    });
    expect(withArgs.isError).toBeFalsy();
    expect(withArgs.structuredContent).toEqual(plain.structuredContent);
    expect((withArgs.structuredContent as { designs: { id: string }[] }).designs[0].id).toBe(a.id);
  });
});

describe('design ID safety', () => {
  const badIds = ['../x', NON_V4];

  it.each(badIds)('rejects %s for get_design, add_bed and remove_item with no fs calls', async (bad) => {
    vi.clearAllMocks();

    const calls = [
      { name: 'get_design', arguments: { design_id: bad } },
      {
        name: 'add_bed',
        arguments: {
          design_id: bad,
          name: 'Bed',
          polygon: [
            [1, 1],
            [2, 1],
            [2, 2],
          ],
          surface: 'mulch',
        },
      },
      { name: 'remove_item', arguments: { design_id: bad, item_id: OTHER_ID } },
    ];
    for (const call of calls) {
      const res = await client.callTool(call);
      expect(res.isError).toBe(true);
      const content = res.content as { type: string; text: string }[];
      expect(content).toHaveLength(1);
      expect(content[0].text).toContain('design_id');
    }

    for (const fn of allFsFns()) expect(fn).not.toHaveBeenCalled();
  });

  it('rejects design://../x with zero fs calls', async () => {
    vi.clearAllMocks();
    await expect(client.readResource({ uri: 'design://../x' })).rejects.toThrow();
    for (const fn of allFsFns()) expect(fn).not.toHaveBeenCalled();
  });

  it('rejects a non-v4 UUID resource URI with zero fs calls', async () => {
    vi.clearAllMocks();
    await expect(client.readResource({ uri: `design://${NON_V4}` })).rejects.toThrow();
    for (const fn of allFsFns()) expect(fn).not.toHaveBeenCalled();
  });

  it('create_design ignores a supplied id and generates a valid v4 id', async () => {
    const res = await client.callTool({
      name: 'create_design',
      arguments: {
        id: OTHER_ID,
        design_id: '../x',
        name: 'Mine',
        postcode: '2000',
        lot_boundary: LOT,
      },
    });
    expect(res.isError).toBeFalsy();
    const design = res.structuredContent as { id: string };
    expect(design.id).not.toBe(OTHER_ID);
    expect(isValidDesignId(design.id)).toBe(true);
    expect((await client.callTool({ name: 'get_design', arguments: { design_id: OTHER_ID } })).isError).toBe(
      true,
    );
  });
});
