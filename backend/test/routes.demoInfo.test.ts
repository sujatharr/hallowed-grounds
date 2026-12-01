// GET /api/demo-info exposes only public demo facts, and POST to it behaves like any unknown /api path.
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadProtectionConfig } from '../src/protection/config.js';
import { FakeClaudeClient, FakeMcpClient } from './helpers/fakes.js';

const ACCESS_CODE = 'super-secret-access-code-123';
const API_KEY = 'sk-ant-test-key-abcdef987654';

function plainApp() {
  return buildApp({ mcp: new FakeMcpClient(), claude: new FakeClaudeClient(), tools: [] });
}

function protectedApp() {
  const protection = {
    config: loadProtectionConfig({
      DEMO_ACCESS_CODE: ACCESS_CODE,
      ANTHROPIC_API_KEY: API_KEY,
      DEMO_SEED: 'true',
      DEMO_DRAFT_MAX_AGE_HOURS: '12',
    }),
    limiter: { tryAcquire: () => ({ ok: true }) },
    apiLimiter: { tryAcquire: () => ({ ok: true }) },
    seeded: { has: () => false, size: 0 },
  } as never;
  return buildApp({ mcp: new FakeMcpClient(), claude: new FakeClaudeClient(), tools: [], protection });
}

describe('/api/demo-info', () => {
  it('GET returns exactly demoSeed and draftMaxAgeHours', async () => {
    const res = await plainApp().request('/api/demo-info');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['demoSeed', 'draftMaxAgeHours']);
    expect(body).toEqual({ demoSeed: false, draftMaxAgeHours: 24 });
  });

  it('POST gives the same status and body shape as POST to an unknown /api path', async () => {
    const app = plainApp();
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };
    const demo = await app.request('/api/demo-info', init);
    const unknown = await app.request('/api/does-not-exist', init);
    expect(demo.status).toBe(unknown.status);
    expect(demo.headers.get('content-type')).toBe(unknown.headers.get('content-type'));
    expect(await demo.text()).toBe(await unknown.text());
  });

  it('GET never includes the access code or API key when both are configured', async () => {
    const res = await protectedApp().request('/api/demo-info');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(ACCESS_CODE);
    expect(text).not.toContain(API_KEY);
    expect(JSON.parse(text)).toEqual({ demoSeed: true, draftMaxAgeHours: 12 });
  });
});
