import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { McpCallResult, McpClientPort } from '../src/mcp/types.js';
import { handleCheckDesign } from '../src/routes/designs.js';
import { FakeMcpClient } from './helpers/fakes.js';

const ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';

function makeApp(mcp: McpClientPort): Hono {
  const app = new Hono();
  app.get('/api/designs/:id/check', (c) => handleCheckDesign(c, { mcp }));
  return app;
}

const json = (v: unknown): McpCallResult => ({
  content: [{ type: 'text', text: JSON.stringify(v) }],
});

const base = { warnings: [], unknownPlantIds: [], plants: {}, location: { name: 'Brisbane', fallback: false } };

describe('GET /api/designs/:id/check enclosure pass-through', () => {
  it('returns the open-sky and enclosure fields unchanged', async () => {
    const payload = {
      ...base,
      beds: [
        {
          bedId: 'b1',
          summerHours: 12.6,
          winterHours: 6.5,
          openSkySummerHours: 14,
          openSkyWinterHours: 7.3,
          enclosureType: 'netting',
          transmission: 0.9,
        },
      ],
    };
    const mcp = new FakeMcpClient(() => json(payload));
    const res = await makeApp(mcp).request(`/api/designs/${ID}/check`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(payload);
    expect(mcp.calls).toEqual([{ name: 'check_design', args: { design_id: ID } }]);
  });

  it('returns a payload without the enclosure fields unchanged', async () => {
    const payload = { ...base, beds: [{ bedId: 'b1', summerHours: 6, winterHours: 4 }] };
    const mcp = new FakeMcpClient(() => json(payload));
    const res = await makeApp(mcp).request(`/api/designs/${ID}/check`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as typeof payload;
    expect(body).toEqual(payload);
    expect(Object.keys(body.beds[0] as object).sort()).toEqual(['bedId', 'summerHours', 'winterHours']);
  });
});
