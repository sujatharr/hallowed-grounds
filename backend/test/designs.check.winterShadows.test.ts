import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { McpCallResult } from '../src/mcp/types.js';
import { handleCheckDesign } from '../src/routes/designs.js';
import { FakeMcpClient } from './helpers/fakes.js';

// Requirement 8.8: handleCheckDesign forwards winterShadows unchanged.

const ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';

const checkResult = {
  beds: [{ id: 'b1', name: 'Bed', summerHours: 6, winterHours: 4 }],
  warnings: [],
  unknownPlantIds: [],
  plants: {},
  location: { lat: -27.5, lon: 153, fallback: false },
  winterShadows: [
    { structureId: 's1', polygon: [[0, 0], [3.5, 0.25], [3.5, 2], [0, 2]] },
    { structureId: 's2', polygon: [] },
  ],
};

function makeApp(result: McpCallResult): Hono {
  const mcp = new FakeMcpClient(() => result);
  const app = new Hono();
  app.get('/api/designs/:id/check', (c) => handleCheckDesign(c, { mcp }));
  return app;
}

describe('GET /api/designs/:id/check winterShadows passthrough', () => {
  it('forwards winterShadows from text content unchanged', async () => {
    const res = await makeApp({ content: [{ type: 'text', text: JSON.stringify(checkResult) }] }).request(
      `/api/designs/${ID}/check`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as typeof checkResult;
    expect(body.winterShadows).toEqual(checkResult.winterShadows);
    expect(body).toEqual(checkResult);
  });

  it('forwards winterShadows from structuredContent unchanged', async () => {
    const res = await makeApp({ content: [], structuredContent: checkResult }).request(`/api/designs/${ID}/check`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as typeof checkResult).winterShadows).toEqual(checkResult.winterShadows);
  });

  it('does not add winterShadows when the MCP result lacks it', async () => {
    const { winterShadows: _omit, ...without } = checkResult;
    const res = await makeApp({ content: [], structuredContent: without }).request(`/api/designs/${ID}/check`);
    expect(await res.json()).not.toHaveProperty('winterShadows');
  });
});
