import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Smoke test: runs the compiled server from dist so that ESM/CommonJS interop problems
// (for example a named import from suncalc) surface, which vitest's TS transpile hides.
// Run `npm run build` first (npm test and npm run test:smoke do this).

const ENTRY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js');
const square = (x: number, y: number, s: number) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];
const BAD_STDERR = [/SyntaxError/, /does not provide an export named/, /is not a function/];

let cwd: string;

beforeEach(async () => {
  expect(existsSync(ENTRY), `missing ${ENTRY}; run "npm run build" first`).toBe(true);
  cwd = await mkdtemp(path.join(os.tmpdir(), 'hg-smoke-'));
});

afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

describe('built server smoke test (sun and plant paths)', () => {
  it('creates, checks and suggests plants against dist/index.js', async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [ENTRY],
      cwd,
      env: { ...getDefaultEnvironment(), DATA_DIR: path.join(cwd, 'data') },
      stderr: 'pipe',
    });
    let stderr = '';
    const errStream = transport.stderr as unknown as NodeJS.ReadableStream | null;
    errStream?.setEncoding('utf8');
    errStream?.on('data', (c: string) => {
      stderr += c;
    });
    const client = new Client({ name: 'smoke', version: '0.0.0' });
    const call = async (name: string, args: Record<string, unknown>) => {
      const res: any = await client.callTool({ name, arguments: args });
      expect(res.isError, `${name} failed: ${JSON.stringify(res.content)}\nstderr: ${stderr}`).toBeFalsy();
      return res.structuredContent as any;
    };

    try {
      try {
        await client.connect(transport);
      } catch (e) {
        throw new Error(`built server failed to start: ${(e as Error).message}\nstderr:\n${stderr}`);
      }

      const created = await call('create_design', { name: 'Smoke', postcode: '4000', lot_boundary: square(0, 0, 20), has_pets: true });
      const id: string = created.id;
      await call('add_structure', { design_id: id, name: 'House', type: 'house', polygon: square(10, 10, 6) });
      const withBed = await call('add_bed', { design_id: id, name: 'Bed', polygon: square(2, 2, 4), surface: 'mulch' });
      const bedId: string = withBed.beds[0].id;
      const placed = await call('place_plant', { design_id: id, bed_id: bedId, plant_id: 'basil', position: [4, 4] });
      expect(placed.plantPlacements).toHaveLength(1);
      expect(Array.isArray(placed.warnings)).toBe(true);

      const checked = await call('check_design', { design_id: id });
      expect(checked.beds.length).toBeGreaterThan(0);
      for (const b of checked.beds) {
        for (const h of [b.summerHours, b.winterHours]) {
          expect(Number.isFinite(h)).toBe(true);
          expect(h).toBeGreaterThanOrEqual(0);
          expect(h).toBeLessThanOrEqual(24);
        }
      }
      expect(checked.location).toBeDefined();
      expect(Array.isArray(checked.warnings)).toBe(true);

      const suggested = await call('suggest_plants', { design_id: id, bed_id: bedId, pet_safe: true });
      expect(Array.isArray(suggested.suggestions)).toBe(true);
      for (const s of suggested.suggestions) expect(s.toxicToPets.status).toBe('non_toxic');
      expect(Number.isFinite(suggested.bed.summerHours)).toBe(true);
      expect(Number.isFinite(suggested.bed.winterHours)).toBe(true);
    } finally {
      await client.close().catch(() => undefined);
    }

    for (const re of BAD_STDERR) expect(stderr, `server stderr matched ${re}`).not.toMatch(re);
  }, 30000);
});
