import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const designArb = (id: string): fc.Arbitrary<Design> =>
  fc.record({
    id: fc.constant(id),
    name: fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,30}$/),
    postcode: fc.stringMatching(/^[0-9]{4}$/),
    northAngle: fc.integer({ min: 0, max: 359 }),
    lotBoundary: fc.constant([
      [0, 0],
      [20, 0],
      [20, 15],
    ] as [number, number][]),
    structures: fc.constant([]),
    beds: fc.constant([]),
    plantPlacements: fc.constant([]),
  });

type Corrupt = { kind: 'text'; content: string } | { kind: 'invalid-field'; design: Design };

const corruptContent = fc.oneof(
  fc.constantFrom('', '{', 'not json', '[1,2,3]', '{}', 'null', '{"id": 5}', '{"name":"x"}'),
  fc.string({ maxLength: 40 }).filter((s) => {
    try {
      JSON.parse(s);
      return false;
    } catch {
      return true;
    }
  }),
);

const scenario = fc
  .uniqueArray(fc.uuid({ version: 4 }), { minLength: 0, maxLength: 12 })
  .chain((ids) =>
    fc.integer({ min: 0, max: ids.length }).chain((split) => {
      const validIds = ids.slice(0, split);
      const corruptIds = ids.slice(split);
      return fc.record({
        valid: fc.tuple(...validIds.map((id) => designArb(id))) as fc.Arbitrary<Design[]>,
        corrupt: fc.tuple(
          ...corruptIds.map((id) =>
            fc.tuple(
              fc.constant(id),
              fc.oneof(
                corruptContent.map((content): Corrupt => ({ kind: 'text', content })),
                designArb(id).map((design): Corrupt => ({ kind: 'invalid-field', design })),
              ),
            ),
          ),
        ) as fc.Arbitrary<[string, Corrupt][]>,
        args: fc.dictionary(
          fc.stringMatching(/^[a-z][a-z0-9_]{0,10}$/),
          fc.oneof(fc.string({ maxLength: 20 }), fc.integer(), fc.boolean()),
          { maxKeys: 4 },
        ),
        stray: fc.boolean(),
      });
    }),
  );

async function snapshot(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const name of (await readdir(dir)).sort()) {
    out[name] = (await readFile(path.join(dir, name))).toString('base64');
  }
  return out;
}

describe('list_designs property tests', () => {
  it(
    'Feature: hallowed-grounds-mcp-server, Property 19: list_designs returns exactly the valid saved designs and changes nothing',
    async () => {
      await fc.assert(
        fc.asyncProperty(scenario, async ({ valid, corrupt, args, stray }) => {
          const dir = await mkdtemp(path.join(os.tmpdir(), 'hg-list-'));
          let client: Client | undefined;
          let server: ReturnType<typeof createServer> | undefined;
          try {
            const store = new DesignStore(dir);
            await store.init();
            for (const d of valid) {
              expect((await store.save(d)).status).toBe('ok');
            }
            for (const [id, c] of corrupt) {
              const content =
                c.kind === 'text'
                  ? c.content
                  : JSON.stringify({ ...c.design, postcode: 'not-a-postcode' });
              await writeFile(path.join(dir, `${id}.json`), content, 'utf8');
            }
            if (stray) {
              await writeFile(path.join(dir, 'notes.txt'), 'stray', 'utf8');
              await writeFile(path.join(dir, 'not-a-design.json'), '{}', 'utf8');
            }
            const before = await snapshot(dir);

            server = createServer(store, loadCatalogue());
            const [ct, st] = InMemoryTransport.createLinkedPair();
            client = new Client({ name: 'test-client', version: '0.0.0' });
            await Promise.all([server.connect(st), client.connect(ct)]);

            const first = await client.callTool({ name: 'list_designs', arguments: args });
            const second = await client.callTool({ name: 'list_designs', arguments: args });

            expect(first.isError).not.toBe(true);
            const structured = first.structuredContent as {
              designs: { id: string; name: string; postcode: string }[];
            };
            const expected = valid.map((d) => ({ id: d.id, name: d.name, postcode: d.postcode }));
            const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
            expect([...structured.designs].sort(byId)).toEqual([...expected].sort(byId));

            const content = first.content as { type: string; text: string }[];
            expect(content).toHaveLength(1);
            expect(content[0].type).toBe('text');
            expect(JSON.parse(content[0].text)).toEqual(structured);

            expect(second.isError).not.toBe(true);
            expect(second.structuredContent).toEqual(first.structuredContent);

            expect(await snapshot(dir)).toEqual(before);
          } finally {
            await client?.close();
            await server?.close();
            await rm(dir, { recursive: true, force: true });
          }
        }),
        { numRuns: 100 },
      );
    },
    300_000,
  );
});
