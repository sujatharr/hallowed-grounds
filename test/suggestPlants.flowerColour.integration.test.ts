import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// designer-fit task 3.10: suggest_plants through the real built server over stdio gives the
// hibiscus entry its flower colour. Needs `npm run build` first, like test/stdio.integration.test.ts.
// The client spawns and closes the server child inside the test; no other process is started.
// Validates: Requirements 2.9

const ENTRY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js');
const rect = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

let cwd: string;

beforeEach(async () => {
  expect(existsSync(ENTRY), `missing ${ENTRY}; run "npm run build" first`).toBe(true);
  cwd = await mkdtemp(path.join(os.tmpdir(), 'hg-flower-'));
});

afterEach(async () => {
  await rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('suggest_plants over stdio (built server)', () => {
  it(
    'returns the hibiscus entry with its flowerColour',
    async () => {
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [ENTRY],
        cwd,
        env: { ...getDefaultEnvironment(), DATA_DIR: path.join(cwd, 'data') },
        stderr: 'ignore',
      });
      const client = new Client({ name: 'it', version: '0.0.0' });
      await client.connect(transport);
      try {
        const created = await client.callTool({
          name: 'create_design',
          arguments: { name: 'Open yard', postcode: '4000', lot_boundary: rect(0, 0, 20, 20) },
        });
        expect(created.isError).toBeFalsy();
        const designId = (created.structuredContent as { id: string }).id;

        const r = await client.callTool({
          name: 'suggest_plants',
          arguments: { design_id: designId, polygon: rect(2, 2, 8, 8), tags: ['bright_flowers'], limit: 50 },
        });
        expect(r.isError, JSON.stringify(r.content)).toBeFalsy();
        const out = r.structuredContent as { suggestions: Array<{ id: string; flowerColour?: string; fits: boolean }> };
        const hibiscus = out.suggestions.find((s) => s.id === 'hibiscus');
        expect(hibiscus, `hibiscus missing from ${out.suggestions.map((s) => s.id).join(', ')}`).toBeDefined();
        expect(hibiscus!.flowerColour).toBe('red, pink, orange or yellow');
        expect(hibiscus!.fits).toBe(true);
      } finally {
        await client.close();
      }
    },
    30_000,
  );
});
