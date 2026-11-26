import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { FakeClaudeClient, FakeMcpClient } from './helpers/fakes.js';

beforeEach(() => {
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /api/designs properties', () => {
  // Feature: groundskeeper-backend, Property 23: Valid create requests build the rectangular lot boundary
  // **Validates: Requirements 7.14, 11.8**
  it('Property 23: valid create requests build the rectangular lot boundary', async () => {
    const positive = fc.double({ min: 1e-3, max: 1e6, noNaN: true });
    const name = fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim() !== '');
    const postcode = fc
      .array(fc.constantFrom(...'0123456789'.split('')), { minLength: 4, maxLength: 4 })
      .map((d) => d.join(''));
    // `+ 0` normalises -0 so JSON round-tripping compares equal.
    const angle = fc.option(
      fc.double({ min: 0, max: 359, noNaN: true }).map((n) => n + 0),
      { nil: undefined },
    );

    await fc.assert(
      fc.asyncProperty(name, postcode, positive, positive, angle, async (n, pc, w, d, a) => {
        const design = { id: 'x', name: n };
        const mcp = new FakeMcpClient(() => ({ content: [{ type: 'text', text: JSON.stringify(design) }] }));
        const claude = new FakeClaudeClient();
        const app = buildApp({ mcp, claude, tools: [] });
        const body: Record<string, unknown> = { name: n, postcode: pc, lotWidth: w, lotDepth: d };
        if (a !== undefined) body.northAngle = a;

        const res = await app.request('/api/designs', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });

        expect(res.status).toBe(201);
        expect(await res.json()).toEqual(design);
        expect(mcp.calls).toHaveLength(1);
        expect(mcp.calls[0]).toEqual({
          name: 'create_design',
          args: {
            name: n,
            postcode: pc,
            lot_boundary: [
              [0, 0],
              [w, 0],
              [w, d],
              [0, d],
            ],
            northAngle: a ?? 0,
          },
        });
        expect(claude.calls).toEqual([]);
      }),
      { numRuns: 100 },
    );
  });
});
