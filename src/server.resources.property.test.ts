import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

// Feature: hallowed-grounds-mcp-server, Property 15: Resource list matches stored designs
// **Validates: Requirements 7.1, 7.2, 7.4, 7.5**

const designInput = fc.record({
  name: fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim().length > 0),
  postcode: fc.stringMatching(/^[0-9]{4}$/),
  w: fc.integer({ min: 1, max: 100 }),
  h: fc.integer({ min: 1, max: 100 }),
});

describe('Feature: hallowed-grounds-mcp-server, Property 15: Resource list matches stored designs', () => {
  it('lists exactly design://{id} for each created design and reads back equal JSON', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(designInput, { minLength: 0, maxLength: 4 }), async (inputs) => {
        const dir = await mkdtemp(path.join(os.tmpdir(), 'hg-res-'));
        const store = new DesignStore(dir);
        await store.init();
        const server = createServer(store, loadCatalogue());
        const client = new Client({ name: 'test', version: '0.0.0' });
        const [ct, st] = InMemoryTransport.createLinkedPair();
        try {
          await Promise.all([server.connect(st), client.connect(ct)]);

          // Resource list is empty / consistent before and after each creation (7.5).
          const created: Record<string, unknown> = {};
          for (const input of inputs) {
            const res = await client.callTool({
              name: 'create_design',
              arguments: {
                name: input.name,
                postcode: input.postcode,
                lot_boundary: [
                  [0, 0],
                  [input.w, 0],
                  [input.w, input.h],
                  [0, input.h],
                ],
              },
            });
            const design = res.structuredContent as { id: string };
            created[design.id] = design;

            const listed = await client.listResources();
            const uris = listed.resources.map((r) => r.uri).sort();
            const expected = Object.keys(created)
              .map((id) => `design://${id}`)
              .sort();
            if (JSON.stringify(uris) !== JSON.stringify(expected)) {
              throw new Error(`list mismatch: ${JSON.stringify(uris)} vs ${JSON.stringify(expected)}`);
            }
          }

          const listed = await client.listResources();
          const uris = listed.resources.map((r) => r.uri).sort();
          const expected = Object.keys(created)
            .map((id) => `design://${id}`)
            .sort();
          if (JSON.stringify(uris) !== JSON.stringify(expected)) {
            throw new Error('final list mismatch');
          }

          for (const [id, design] of Object.entries(created)) {
            const read = await client.readResource({ uri: `design://${id}` });
            if (read.contents.length !== 1) throw new Error('expected one content block');
            const content = read.contents[0] as { mimeType?: string; text?: string };
            if (content.mimeType !== 'application/json') throw new Error('wrong mime type');
            const parsed: unknown = JSON.parse(content.text ?? '');
            if (JSON.stringify(parsed) !== JSON.stringify(design)) {
              throw new Error(`design ${id} read back differently`);
            }
          }
        } finally {
          await client.close().catch(() => undefined);
          await server.close().catch(() => undefined);
          await rm(dir, { recursive: true, force: true });
        }
      }),
      { numRuns: 100 },
    );
  }, 120_000);
});
