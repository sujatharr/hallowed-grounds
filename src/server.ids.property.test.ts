import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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
    stat: vi.fn(actual.stat),
    access: vi.fn(actual.access),
    open: vi.fn(actual.open),
    rm: vi.fn(actual.rm),
  };
});

import * as fsp from 'node:fs/promises';
import { isValidDesignId } from './ids.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

const spied = [
  fsp.mkdir,
  fsp.readdir,
  fsp.readFile,
  fsp.rename,
  fsp.writeFile,
  fsp.unlink,
  fsp.stat,
  fsp.access,
  fsp.open,
  fsp.rm,
];

let dir: string;
let client: Client;
let mcpServer: ReturnType<typeof createServer>;

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-ids-'));
  const store = new DesignStore(dir);
  await store.init();
  mcpServer = createServer(store, loadCatalogue());
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([mcpServer.connect(st), client.connect(ct)]);
});

afterAll(async () => {
  await client?.close();
  await mcpServer?.close();
  await rm(dir, { recursive: true, force: true });
});

function fsCallCount(): number {
  return spied.reduce((n, fn) => n + vi.mocked(fn).mock.calls.length, 0);
}

const VALID = '123e4567-e89b-42d3-a456-426614174000';
const invalidStringArb = fc.oneof(
  fc.string().filter((s) => !isValidDesignId(s)),
  fc.constantFrom(
    '',
    '   ',
    '../x',
    '..\\x',
    '/etc/passwd',
    '\\windows\\x',
    'C:\\x',
    'C:/x',
    'a/b',
    `${VALID}\0`,
    `${VALID}/../x`,
    `../${VALID}`,
    VALID.toUpperCase(),
    '123e4567-e89b-12d3-a456-426614174000', // not v4
    '123e4567-e89b-42d3-c456-426614174000', // bad variant
  ),
  fc.uuid({ version: 1 }),
  fc.uuid({ version: 4 }).map((u) => u.toUpperCase()),
  fc.uuid({ version: 4 }).map((u) => `${u}.json`),
);
const invalidIdArb = fc.oneof(
  invalidStringArb,
  fc.constantFrom<unknown>(undefined, null, 5, true, {}, []),
);

const bed = {
  name: 'Herb',
  polygon: [
    [1, 1],
    [3, 1],
    [3, 3],
  ],
  surface: 'mulch',
};

const callArb = invalidIdArb.chain((id) =>
  fc.constantFrom(
    { name: 'get_design', args: { design_id: id } },
    { name: 'add_bed', args: { design_id: id, ...bed } },
    { name: 'remove_item', args: { design_id: id, item_id: 'some-item' } },
  ),
);

describe('server invalid design IDs', () => {
  it(
    // Feature: hallowed-grounds-mcp-server, Property 18: Invalid design IDs never reach the filesystem
    // **Validates: Requirements 1.6, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 10.7, 10.8**
    'Feature: hallowed-grounds-mcp-server, Property 18: Invalid design IDs never reach the filesystem (tools)',
    async () => {
      await fc.assert(
        fc.asyncProperty(callArb, async ({ name, args }) => {
          vi.clearAllMocks();
          const res = (await client.callTool({
            name,
            arguments: args as Record<string, unknown>,
          })) as { isError?: boolean; content?: Array<{ type: string; text?: string }> };
          expect(res.isError).toBe(true);
          expect(res.content).toHaveLength(1);
          expect(fsCallCount()).toBe(0);
        }),
        { numRuns: 100 },
      );
    },
    120_000,
  );

  it(
    // Feature: hallowed-grounds-mcp-server, Property 18: Invalid design IDs never reach the filesystem
    // **Validates: Requirements 1.6, 12.4, 12.5, 12.6, 10.8**
    'Feature: hallowed-grounds-mcp-server, Property 18: Invalid design IDs never reach the filesystem (resource)',
    async () => {
      await fc.assert(
        fc.asyncProperty(invalidStringArb, async (id) => {
          vi.clearAllMocks();
          const uris = [`design://${id}`, `design://${encodeURIComponent(id)}`];
          for (const uri of uris) {
            // WHATWG URL parsing silently strips tab, LF, CR and trailing C0 control
            // characters (e.g. "<uuid>\0" -> "<uuid>"), so the server legitimately sees a
            // valid ID. Skip URIs whose parsed form is a valid design ID.
            let seen: string | undefined;
            try {
              seen = new URL(uri).host;
            } catch {
              seen = undefined;
            }
            if (seen !== undefined && isValidDesignId(seen) && seen === id.replace(/[\u0000-\u001f]/g, '')) {
              continue;
            }
            await expect(client.readResource({ uri })).rejects.toBeDefined();
          }
          expect(fsCallCount()).toBe(0);
        }),
        { numRuns: 100 },
      );
    },
    120_000,
  );
});
