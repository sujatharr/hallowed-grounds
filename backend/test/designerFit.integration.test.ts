import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { runAgentLoop } from '../src/agent/loop.js';
import type { ClaudeToolDef } from '../src/claude/types.js';
import { GroundskeeperMcpClient } from '../src/mcp/client.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock, toolUse } from './helpers/fakes.js';
import type { ClaudeCall } from './helpers/fakes.js';

/**
 * designer-fit task 3.10: integration tests.
 *
 * 1 and 2 run the real agent loop against the built MCP server (root `npm run build` first) with a
 * scripted model. The server child is started and closed inside this file, as in
 * mcp.realServer.integration.test.ts.
 * 3 runs the loop with a scripted tool that fails once.
 *
 * LIMITATION (see KIRO_NOTES.md): the 4.6 h winter / 14.0 h summer bed from the bug report cannot be
 * set up by hand through the server, because hours come from the sun engine. The scenario uses a
 * bed north-shaded by a tall house instead; the test reads the hours the server reports and checks
 * the note against those.
 *
 * Feature: designer-fit
 * **Validates: Requirements 2.1, 2.2, 2.4, 2.5, 2.6**
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = path.resolve(here, '../../dist/index.js');
const TIMEOUT_MS = 60_000;

const rect = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const toolNames = ['suggest_plants', 'find_spot', 'create_draft', 'apply_layout', 'add_bed'];
const tools: ClaudeToolDef[] = toolNames.map((name) => ({ name, description: name, input_schema: { type: 'object' } }));

/** Lot 20 x 30 with north at the top. A 12 m house along the north edge shades the land below it. */
const SHADED = rect(6, 18, 12, 21.5);

/** The JSON of the first tool result in the last user message of a scripted-model call. */
function lastResult(call: ClaudeCall): Record<string, any> {
  const content = call.messages.at(-1)!.content as Array<{ type: string; content: string }>;
  return JSON.parse(content[0]!.content) as Record<string, any>;
}

describe('designer fit through the real MCP server', () => {
  let dir: string;
  let designId: string;
  const mcp = new GroundskeeperMcpClient();

  beforeAll(async () => {
    if (!existsSync(SERVER_PATH)) {
      throw new Error(`Root dist/index.js is missing at ${SERVER_PATH}. Run "npm run build" in the repo root first.`);
    }
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-designer-fit-'));
    await mcp.connect(SERVER_PATH, 20_000, { dataDir: dir });
    const created = await mcp.callTool('create_design', {
      name: 'Shaded yard',
      postcode: '4000',
      lot_boundary: rect(0, 0, 20, 30),
    });
    expect(created.isError, JSON.stringify(created.content)).toBeFalsy();
    designId = (created.structuredContent as { id: string }).id;
    const house = await mcp.callTool('add_structure', {
      design_id: designId,
      name: 'Tall house',
      type: 'house',
      polygon: rect(0, 22, 20, 30),
      height: 12,
    });
    expect(house.isError, JSON.stringify(house.content)).toBeFalsy();
  }, TIMEOUT_MS);

  afterAll(async () => {
    await mcp.close();
    if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }, TIMEOUT_MS);

  it(
    'a shaded bed gives fitCount 0 and the note, find_spot moves it, then apply_layout accepts fits:true plants',
    async () => {
      const seen: Record<string, Record<string, any>> = {};
      let spot: { x: number; y: number; width: number; depth: number } | undefined;
      let chosen: string[] = [];

      const claude = new FakeClaudeClient([
        response(toolUse('s1', 'suggest_plants', { design_id: designId, polygon: SHADED, limit: 50 })),
        (call) => {
          seen.shaded = lastResult(call);
          return response(
            toolUse('s2', 'find_spot', { design_id: designId, width: 6, depth: 3, min_winter_hours: 6, limit: 1 }),
          );
        },
        (call) => {
          seen.spot = lastResult(call);
          const c = (seen.spot.candidates as Array<{ x: number; y: number; width: number; depth: number }>)[0]!;
          spot = c;
          return response(
            toolUse('s3', 'suggest_plants', {
              design_id: designId,
              polygon: rect(c.x, c.y, c.x + c.width, c.y + c.depth),
              limit: 50,
            }),
          );
        },
        (call) => {
          seen.moved = lastResult(call);
          return response(toolUse('s4', 'create_draft', { design_id: designId, name: 'Draft' }));
        },
        (call) => {
          const draftId = lastResult(call).id as string;
          const c = spot!;
          const fitting = (seen.moved.suggestions as Array<{ id: string; fits: boolean }>).filter((s) => s.fits);
          chosen = fitting.slice(0, 2).map((s) => s.id);
          return response(
            toolUse('s5', 'apply_layout', {
              design_id: draftId,
              layout: {
                beds: [
                  {
                    name: 'Moved bed',
                    polygon: rect(c.x, c.y, c.x + c.width, c.y + c.depth),
                    plants: chosen.map((plantId) => ({ plantId, count: 1 })),
                  },
                ],
              },
            }),
          );
        },
        (call) => {
          seen.applied = lastResult(call);
          return response(textBlock('Here is a layout for your brief: done'));
        },
      ]);

      const result = await runAgentLoop({
        designId,
        systemPrompt: 'sys',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Put a bed against the house wall' }] }],
        claude,
        mcp,
        tools,
      });

      expect(result.toolCalls.map((c) => c.name)).toEqual([
        'suggest_plants',
        'find_spot',
        'suggest_plants',
        'create_draft',
        'apply_layout',
      ]);
      expect(result.toolCalls.map((c) => c.status), JSON.stringify(result.toolCalls)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);

      // Step 1: nothing fits the shaded bed, and the note names the hours the server reports.
      const { summerHours, winterHours } = seen.shaded!.footprint as { summerHours: number; winterHours: number };
      expect(seen.shaded!.fitCount).toBe(0);
      expect(seen.shaded!.fitNote).toContain(winterHours.toFixed(1));
      expect(seen.shaded!.fitNote).toContain(summerHours.toFixed(1));
      expect(seen.shaded!.fitNote).toContain('find_spot');

      // Step 2 and 3: find_spot returns a sunnier spot where plants fit.
      expect(spot).toBeDefined();
      expect(seen.moved!.fitCount).toBeGreaterThan(0);
      expect(seen.moved!.fitNote).toBeUndefined();
      expect(chosen.length).toBeGreaterThan(0);

      // Step 5: the layout was accepted and holds only the chosen fits:true plants.
      const placed = (seen.applied!.plantPlacements as Array<{ plantId: string }>).map((p) => p.plantId);
      expect(placed.length).toBeGreaterThan(0);
      for (const id of placed) expect(chosen).toContain(id);
      const kinds = (seen.applied!.check.warnings as Array<{ kind: string }>).map((w) => w.kind);
      expect(kinds).not.toContain('scorch');
      expect(kinds).not.toContain('sulk');
    },
    TIMEOUT_MS,
  );

  it(
    'a batch suggest_plants call with two footprints gives fitCount for each',
    async () => {
      const claude = new FakeClaudeClient([
        response(
          toolUse('b1', 'suggest_plants', {
            design_id: designId,
            footprints: [
              { label: 'Shaded', polygon: SHADED },
              { label: 'Sunny', polygon: rect(6, 1, 12, 4.5) },
            ],
            limit: 50,
          }),
        ),
        response(textBlock('done')),
      ]);
      let out: Record<string, any> | undefined;
      const spyMcp = {
        get available() {
          return mcp.available;
        },
        listTools: () => mcp.listTools(),
        callTool: async (name: string, args: Record<string, unknown>) => {
          const r = await mcp.callTool(name, args);
          out = r.structuredContent as Record<string, any>;
          return r;
        },
      };
      const result = await runAgentLoop({
        designId,
        systemPrompt: 'sys',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Suggest plants for two beds' }] }],
        claude,
        mcp: spyMcp,
        tools,
      });
      expect(result.toolCalls.map((c) => c.status)).toEqual(['ok']);

      const results = out!.results as Array<Record<string, any>>;
      expect(results.map((r) => r.label)).toEqual(['Shaded', 'Sunny']);
      for (const r of results) expect(typeof r.fitCount).toBe('number');
      const [shaded, sunny] = results as [Record<string, any>, Record<string, any>];
      expect(shaded.fitCount).toBe(0);
      expect(shaded.fitNote).toContain(shaded.footprint.winterHours.toFixed(1));
      expect(shaded.fitNote).toContain(shaded.footprint.summerHours.toFixed(1));
      expect(sunny.fitCount).toBeGreaterThan(0);
      expect(sunny.fitNote).toBeUndefined();
      expect(sunny.fitCount).toBe((sunny.suggestions as Array<{ fits: boolean }>).filter((s) => s.fits).length);
    },
    TIMEOUT_MS,
  );
});

describe('a scripted run with one failing tool call', () => {
  const USER_MARKER = 'USERMSG-MARKER-int-3';
  let lines: string[];

  beforeEach(() => {
    lines = [];
    vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
      lines.push(String(chunk));
      return true;
    }) as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes one WARN line and the step list carries the failed step with its reason', async () => {
    const claude = new FakeClaudeClient([
      response(toolUse('a1', 'find_spot', { design_id: 'd1', width: 2, depth: 2 })),
      response(toolUse('a2', 'add_bed', { design_id: 'd1', name: 'Bed' })),
      response(toolUse('a3', 'find_spot', { design_id: 'd1', width: 1, depth: 1 })),
      response(textBlock('Here is a layout for your brief:')),
    ]);
    const mcp = new FakeMcpClient((name) =>
      name === 'add_bed'
        ? { isError: true, content: [{ type: 'text', text: 'Bed overlaps the house\nMove it 1 m south.' }] }
        : okResult('{}'),
    );
    const result = await runAgentLoop({
      designId: 'd1',
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: [{ type: 'text', text: USER_MARKER }] }],
      claude,
      mcp,
      tools,
    });

    const warns = lines.filter((l) => l.includes('WARN '));
    expect(warns).toHaveLength(1);
    expect(warns[0]).toContain('WARN tool_failed');
    expect(warns[0]).toContain('tool=add_bed');
    expect(warns[0]).toContain('round=2');
    expect(warns[0]).toContain('design_id=d1');
    expect(lines.join('')).not.toContain(USER_MARKER);

    expect(result.toolCalls.map((c) => [c.name, c.status])).toEqual([
      ['find_spot', 'ok'],
      ['add_bed', 'error'],
      ['find_spot', 'ok'],
    ]);
    expect(result.toolCalls[1]).toMatchObject({ reason: 'Bed overlaps the house' });
    expect('reason' in result.toolCalls[0]!).toBe(false);
    expect('reason' in result.toolCalls[2]!).toBe(false);
  });
});
