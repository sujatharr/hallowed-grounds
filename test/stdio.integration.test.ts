import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Integration tests over real stdio against the built server (run `npm run build` first).
// Validates: Requirements 2.2, 9.1, 9.2, 9.3

const ENTRY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js');
const TOOLS = ['add_area', 'add_bed', 'add_structure', 'add_tree', 'add_window', 'apply_layout', 'arrange_bed', 'check_design', 'clear_plants', 'create_design', 'create_draft', 'find_spot', 'get_demo_info', 'get_design', 'get_sun_map', 'list_designs', 'list_styles', 'place_plant', 'remove_item', 'set_bed_edging', 'set_brief', 'set_keep', 'set_louvres', 'set_pets', 'suggest_plants'];
const square = (x: number, y: number, s: number) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

let cwd: string;

beforeEach(async () => {
  expect(existsSync(ENTRY), `missing ${ENTRY}; run "npm run build" first`).toBe(true);
  cwd = await mkdtemp(path.join(os.tmpdir(), 'hg-stdio-'));
});

afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

describe('built server over stdio (SDK client)', () => {
  it('creates DATA_DIR and advertises the tools and the design:// template', async () => {
    const transport = new StdioClientTransport({ command: process.execPath, args: [ENTRY], cwd, env: { ...getDefaultEnvironment(), DATA_DIR: path.join(cwd, 'data') }, stderr: 'ignore' });
    const client = new Client({ name: 'it', version: '0.0.0' });
    const parseErrors: Error[] = [];
    transport.onerror = (e) => parseErrors.push(e);
    await client.connect(transport);
    try {
      expect((await stat(path.join(cwd, 'data'))).isDirectory()).toBe(true);

      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual(TOOLS);

      const { resourceTemplates } = await client.listResourceTemplates();
      expect(resourceTemplates.map((t) => t.uriTemplate)).toEqual(['design://{id}']);
      expect(parseErrors).toEqual([]);
    } finally {
      await client.close();
    }
  });
});

describe('built server stdout purity (raw process)', () => {
  it('emits only JSON-RPC lines during a create/get/add/remove session', async () => {
    const child = spawn(process.execPath, [ENTRY], { cwd, env: { ...process.env, DATA_DIR: path.join(cwd, 'data') }, stdio: ['pipe', 'pipe', 'pipe'] });
    child.stderr.resume();
    let buffer = '';
    const lines: string[] = [];
    const waiters = new Map<number, (m: Record<string, any>) => void>();
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, i).replace(/\r$/, '');
        buffer = buffer.slice(i + 1);
        lines.push(line);
        try {
          const msg = JSON.parse(line);
          if (typeof msg?.id === 'number') waiters.get(msg.id)?.(msg);
        } catch {
          // recorded in `lines`; asserted below
        }
      }
    });

    let nextId = 1;
    const send = (obj: object) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\n');
    const request = (method: string, params?: object) =>
      new Promise<Record<string, any>>((resolve, reject) => {
        const id = nextId++;
        const timer = setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 15000);
        waiters.set(id, (m) => {
          clearTimeout(timer);
          resolve(m);
        });
        send({ id, method, params });
      });
    const callTool = async (name: string, args: object) => {
      const res = await request('tools/call', { name, arguments: args });
      expect(res.error).toBeUndefined();
      return res.result;
    };

    try {
      const init = await request('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'raw', version: '0.0.0' },
      });
      expect(init.result.serverInfo.name).toBe('hallowed-grounds');
      send({ method: 'notifications/initialized' });

      const created = await callTool('create_design', { name: 'Yard', postcode: '0800', lot_boundary: square(0, 0, 20) });
      expect(created.isError).toBeFalsy();
      const id: string = created.structuredContent.id;

      expect((await callTool('get_design', { design_id: id })).structuredContent.id).toBe(id);

      const added = await callTool('add_bed', { design_id: id, name: 'Bed', polygon: square(2, 2, 3), surface: 'mulch' });
      expect(added.isError).toBeFalsy();
      const bedId: string = added.structuredContent.beds[0].id;

      const removed = await callTool('remove_item', { design_id: id, item_id: bedId });
      expect(removed.isError).toBeFalsy();
      expect(removed.structuredContent.beds).toEqual([]);

      expect(await readdir(path.join(cwd, 'data'))).toContain(`${id}.json`);
    } finally {
      child.stdin.end();
      await new Promise((r) => {
        child.once('exit', r);
        setTimeout(() => {
          child.kill();
          r(undefined);
        }, 5000);
      });
    }

    expect(buffer).toBe('');
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      const msg = JSON.parse(line);
      expect(msg.jsonrpc).toBe('2.0');
    }
  }, 30000);
});
