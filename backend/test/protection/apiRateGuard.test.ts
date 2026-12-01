import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../../src/config.js';
import { mcpToolsToClaudeTools } from '../../src/mcp/toolConversion.js';
import type { McpToolDef } from '../../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock } from '../helpers/fakes.js';
import { loadProtectionConfig } from '../../src/protection/config.js';
import { ChatLimiter } from '../../src/protection/chatLimiter.js';

// apiRateGuard.ts is written in task 6.2, so it is loaded lazily. The file then compiles
// and typechecks now, and the tests fail until the module exists.
const MODULE_PATH = '../../src/protection/apiRateGuard.js';
async function loadModule() {
  return (await import(/* @vite-ignore */ MODULE_PATH)) as {
    WindowLimiter: new (limit: number, windowMs: number, now?: () => number) => {
      tryAcquire(key: string): { ok: true } | { ok: false; retryAfterSeconds: number };
    };
  };
}

const CODE = 'real-code-123';
const ID = '11111111-1111-4111-8111-111111111111';
const HEADER = 'X-Access-Code';
const SOCKET = '10.0.0.5';
const nodeEnv = { incoming: { socket: { remoteAddress: SOCKET } } };

describe('WindowLimiter', () => {
  function make(limit = 3, windowMs = 60_000) {
    let t = 1_000_000;
    const clock = { now: () => t, advance: (ms: number) => (t += ms) };
    return loadModule().then(({ WindowLimiter }) => ({
      limiter: new WindowLimiter(limit, windowMs, clock.now),
      clock,
    }));
  }

  it('allows 3 calls and rejects the 4th with a rounded-up retryAfterSeconds', async () => {
    const { limiter, clock } = await make();
    expect(limiter.tryAcquire('k')).toEqual({ ok: true });
    clock.advance(1_000);
    expect(limiter.tryAcquire('k')).toEqual({ ok: true });
    clock.advance(1_000);
    expect(limiter.tryAcquire('k')).toEqual({ ok: true });
    clock.advance(500);
    // Oldest call is 2.5 s old, so 57.5 s remain, rounded up to 58.
    expect(limiter.tryAcquire('k')).toEqual({ ok: false, retryAfterSeconds: 58 });
  });

  it('never reports less than 1 second', async () => {
    const { limiter, clock } = await make(1);
    limiter.tryAcquire('k');
    clock.advance(59_999);
    expect(limiter.tryAcquire('k')).toEqual({ ok: false, retryAfterSeconds: 1 });
  });

  it('allows a call again once the oldest call is a minute old', async () => {
    const { limiter, clock } = await make();
    for (let i = 0; i < 3; i++) limiter.tryAcquire('k');
    expect(limiter.tryAcquire('k').ok).toBe(false);
    clock.advance(59_999);
    expect(limiter.tryAcquire('k').ok).toBe(false);
    clock.advance(1);
    expect(limiter.tryAcquire('k')).toEqual({ ok: true });
  });

  it('does not use a slot for a rejected call', async () => {
    const { limiter, clock } = await make();
    for (let i = 0; i < 3; i++) limiter.tryAcquire('k');
    const first = limiter.tryAcquire('k');
    for (let i = 0; i < 10; i++) limiter.tryAcquire('k');
    expect(limiter.tryAcquire('k')).toEqual(first);
    // After the window passes, all 3 slots are free again (rejections took none).
    clock.advance(60_000);
    for (let i = 0; i < 3; i++) expect(limiter.tryAcquire('k')).toEqual({ ok: true });
    expect(limiter.tryAcquire('k').ok).toBe(false);
  });

  it('keeps separate keys separate', async () => {
    const { limiter } = await make();
    for (let i = 0; i < 3; i++) limiter.tryAcquire('a');
    expect(limiter.tryAcquire('a').ok).toBe(false);
    expect(limiter.tryAcquire('b')).toEqual({ ok: true });
  });
});

describe('apiRateGuard on routes', () => {
  const schema = { type: 'object', properties: {} };
  const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design'].map((name) => ({
    name,
    description: name,
    inputSchema: schema,
  }));
  const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);
  const designReply = () => okResult(JSON.stringify({ id: ID, name: 'Plot', beds: [] }));

  const tmpDirs: string[] = [];
  afterEach(() => {
    for (const d of tmpDirs.splice(0)) {
      rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  async function setup(
    env: Record<string, string> = { DEMO_ACCESS_CODE: CODE },
    limit = 2,
    extra: Record<string, unknown> = {},
  ) {
    const { WindowLimiter } = await loadModule();
    const mcp = new FakeMcpClient(designReply, mcpToolDefs);
    const claude = new FakeClaudeClient([response(textBlock('Hi'))], true);
    const protection = {
      config: loadProtectionConfig(env),
      limiter: new ChatLimiter({ perHour: 1000, dailyCap: 1000 }),
      apiLimiter: new WindowLimiter(limit, 60_000),
      seeded: { has: () => false, size: 0 },
    };
    const app = buildApp({ mcp, claude, tools, protection, ...extra } as never);
    const call = (method: string, path: string, headers: Record<string, string> = {}) =>
      app.request(
        path,
        { method, headers: { 'content-type': 'application/json', ...headers }, body: method === 'GET' ? undefined : '{}' },
        nodeEnv,
      );
    return { app, mcp, claude, call };
  }

  it('GET /api/designs: the 3rd request is 429 with Retry-After and a plain message; MCP is not called for it', async () => {
    const { call, mcp } = await setup();
    expect((await call('GET', '/api/designs')).status).not.toBe(429);
    expect((await call('GET', '/api/designs')).status).not.toBe(429);
    const before = mcp.calls.length;
    const res = await call('GET', '/api/designs');
    expect(res.status).toBe(429);
    const retry = Number(res.headers.get('retry-after'));
    expect(Number.isInteger(retry)).toBe(true);
    expect(retry).toBeGreaterThanOrEqual(1);
    expect(retry).toBeLessThanOrEqual(60);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/too quickly/i);
    expect(body.error).toMatch(/\d+ seconds?/);
    expect(mcp.calls.length).toBe(before);
  });

  it('a write route with the right code: the 3rd request is 429 and the handler does not run', async () => {
    const { call, mcp } = await setup();
    const path = `/api/designs/${ID}/clear-plants`;
    const auth = { [HEADER]: CODE };
    expect((await call('POST', path, auth)).status).not.toBe(429);
    expect((await call('POST', path, auth)).status).not.toBe(429);
    const before = mcp.calls.length;
    const res = await call('POST', path, auth);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBeTruthy();
    expect(mcp.calls.length).toBe(before);
  });

  it('a request without the code gets 401 and uses no allowance', async () => {
    const { call } = await setup();
    const path = `/api/designs/${ID}/clear-plants`;
    for (let i = 0; i < 5; i++) expect((await call('POST', path)).status).toBe(401);
    const auth = { [HEADER]: CODE };
    expect((await call('POST', path, auth)).status).not.toBe(429);
    expect((await call('POST', path, auth)).status).not.toBe(429);
    expect((await call('POST', path, auth)).status).toBe(429);
  });

  it('different Visitor_Keys have separate counts', async () => {
    const { call } = await setup({ DEMO_ACCESS_CODE: CODE, TRUST_PROXY: 'true' });
    const as = (client: string) => ({ 'x-forwarded-for': `9.9.9.9, ${client}` });
    expect((await call('GET', '/api/designs', as('client-a'))).status).not.toBe(429);
    expect((await call('GET', '/api/designs', as('client-a'))).status).not.toBe(429);
    expect((await call('GET', '/api/designs', as('client-a'))).status).toBe(429);
    expect((await call('GET', '/api/designs', as('client-b'))).status).not.toBe(429);
    expect((await call('GET', '/api/designs', as('client-b'))).status).not.toBe(429);
    expect((await call('GET', '/api/designs', as('client-b'))).status).toBe(429);
  });

  it('a path outside /api/ is not limited', async () => {
    const { call } = await setup(undefined, 1);
    for (let i = 0; i < 5; i++) expect((await call('GET', '/not-api/page')).status).not.toBe(429);
  });

  it('static files and the SPA page are not limited in production mode', async () => {
    const distDir = mkdtempSync(join(tmpdir(), 'hg-api-rate-'));
    tmpDirs.push(distDir);
    writeFileSync(join(distDir, 'index.html'), '<!doctype html><title>x</title>');
    const { call } = await setup({}, 1, { production: true, distDir });
    for (let i = 0; i < 5; i++) {
      const res = await call('GET', '/');
      expect(res.status).toBe(200);
    }
    // The limit still applies to /api/ in the same app.
    expect((await call('GET', '/api/designs')).status).not.toBe(429);
    expect((await call('GET', '/api/designs')).status).toBe(429);
  });
});
