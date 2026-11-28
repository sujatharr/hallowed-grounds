import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isValidDesignId } from './ids.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-create-'));
  const store = new DesignStore(dir);
  await store.init();
  const server = createServer(store, loadCatalogue());
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  closeAll = async () => {
    await client.close();
    await server.close();
  };
});

afterAll(async () => {
  await closeAll();
  await rm(dir, { recursive: true, force: true });
});

// `x + 0` normalises -0 to 0 so JSON round trips compare equal.
const coord = fc
  .double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true })
  .map((x) => x + 0);
const point = fc.tuple(coord, coord);

const input = fc.record({
  name: fc.string({ minLength: 1, maxLength: 60 }),
  postcode: fc.stringMatching(/^[0-9]{4}$/),
  lot_boundary: fc.array(point, { minLength: 3, maxLength: 10 }),
});

const seenIds = new Set<string>();

describe('create_design property tests', () => {
  it(
    'Feature: hallowed-grounds-mcp-server, Property 6: create_design produces a fresh empty design',
    async () => {
      await fc.assert(
        fc.asyncProperty(input, async (args) => {
          const created = await client.callTool({ name: 'create_design', arguments: args });
          expect(created.isError).not.toBe(true);
          const design = created.structuredContent as Record<string, unknown>;

          expect(design.name).toBe(args.name);
          expect(design.postcode).toBe(args.postcode);
          expect(design.lotBoundary).toEqual(args.lot_boundary);
          expect(design.northAngle).toBe(0);
          expect(design.structures).toEqual([]);
          expect(design.beds).toEqual([]);
          expect(design.plantPlacements).toEqual([]);

          const id = design.id as string;
          expect(isValidDesignId(id)).toBe(true);
          expect(seenIds.has(id)).toBe(false);
          seenIds.add(id);

          const fetched = await client.callTool({
            name: 'get_design',
            arguments: { design_id: id },
          });
          expect(fetched.isError).not.toBe(true);
          expect(fetched.structuredContent).toEqual(design);
        }),
        { numRuns: 100 },
      );
    },
    120_000,
  );
});
