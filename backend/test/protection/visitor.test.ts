import { Hono } from 'hono';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../../src/config.js';
import { mcpToolsToClaudeTools } from '../../src/mcp/toolConversion.js';
import type { McpToolDef } from '../../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock } from '../helpers/fakes.js';
import { WindowLimiter } from '../../src/protection/apiRateGuard.js';
import { ChatLimiter } from '../../src/protection/chatLimiter.js';
import { loadProtectionConfig } from '../../src/protection/config.js';
import { SeededRegistry } from '../../src/protection/seeded.js';
import { hashVisitor, visitorKey } from '../../src/protection/visitor.js';

const SOCKET = '10.0.0.5';

/** Runs visitorKey inside a real Hono request, with the socket address passed as the env. */
async function keyFor(env: Record<string, string>, xff?: string, socket: string | null = SOCKET) {
  const cfg = loadProtectionConfig(env);
  const app = new Hono();
  app.get('/k', (c) => c.text(visitorKey(c, cfg)));
  const headers: Record<string, string> = {};
  if (xff !== undefined) headers['x-forwarded-for'] = xff;
  const nodeEnv = socket === null ? {} : { incoming: { socket: { remoteAddress: socket } } };
  const res = await app.request('/k', { headers }, nodeEnv);
  return res.text();
}

describe('visitorKey', () => {
  it('uses the socket address and ignores X-Forwarded-For when trustProxy is false', async () => {
    expect(await keyFor({}, 'a, b, c')).toBe(SOCKET);
    expect(await keyFor({ TRUST_PROXY: 'false' }, '1.2.3.4')).toBe(SOCKET);
    expect(await keyFor({ TRUST_PROXY: 'yes' }, '1.2.3.4')).toBe(SOCKET);
  });

  it('uses the last entry with 1 hop', async () => {
    expect(await keyFor({ TRUST_PROXY: 'true' }, 'a, b, c')).toBe('c');
  });

  it('trims entries and drops empty ones', async () => {
    expect(await keyFor({ TRUST_PROXY: 'true' }, ' a ,, b ,  c  , ')).toBe('c');
    expect(await keyFor({ TRUST_PROXY: 'true', TRUST_PROXY_HOPS: '2' }, 'a,, b , ,c')).toBe('b');
  });

  it('uses the second entry from the end with 2 hops', async () => {
    expect(await keyFor({ TRUST_PROXY: 'true', TRUST_PROXY_HOPS: '2' }, 'a, b, c')).toBe('b');
  });

  it('treats a bad TRUST_PROXY_HOPS as 1', async () => {
    expect(await keyFor({ TRUST_PROXY: 'true', TRUST_PROXY_HOPS: '0' }, 'a, b, c')).toBe('c');
    expect(await keyFor({ TRUST_PROXY: 'true', TRUST_PROXY_HOPS: 'x' }, 'a, b, c')).toBe('c');
  });

  it('falls back to the socket address when there are fewer entries than hops', async () => {
    expect(await keyFor({ TRUST_PROXY: 'true', TRUST_PROXY_HOPS: '2' }, 'only-one')).toBe(SOCKET);
    expect(await keyFor({ TRUST_PROXY: 'true', TRUST_PROXY_HOPS: '3' }, 'a, b')).toBe(SOCKET);
  });

  it('falls back to the socket address when the header is missing or empty', async () => {
    expect(await keyFor({ TRUST_PROXY: 'true' })).toBe(SOCKET);
    expect(await keyFor({ TRUST_PROXY: 'true' }, ' , ')).toBe(SOCKET);
  });

  it('uses "unknown" when there is no socket address', async () => {
    expect(await keyFor({}, undefined, null)).toBe('unknown');
  });

  it('a spoofed first entry gives the same key (1 hop)', async () => {
    const env = { TRUST_PROXY: 'true' };
    const honest = await keyFor(env, '1.1.1.1, real');
    const spoofed = await keyFor(env, '9.9.9.9, 8.8.8.8, real');
    expect(honest).toBe('real');
    expect(spoofed).toBe(honest);
  });

  // Property 7 and 8
  it('Property 7: any prefix of extra entries leaves the key unchanged', () => {
    const entry = fc.stringMatching(/^[a-z0-9.:]{1,12}$/);
    return fc.assert(
      fc.asyncProperty(
        fc.array(entry, { maxLength: 6 }),
        fc.array(entry, { minLength: 1, maxLength: 4 }),
        async (prefix, trusted) => {
          const env = { TRUST_PROXY: 'true', TRUST_PROXY_HOPS: String(trusted.length) };
          const base = await keyFor(env, trusted.join(', '));
          const withPrefix = await keyFor(env, [...prefix, ...trusted].join(', '));
          expect(withPrefix).toBe(base);
        },
      ),
      { numRuns: 20 },
    );
  });

  it('Property 8: for n >= hops entries the key is entry n - hops, else the socket address', () => {
    const entry = fc.stringMatching(/^[a-z0-9.:]{1,12}$/);
    return fc.assert(
      fc.asyncProperty(fc.array(entry, { maxLength: 6 }), fc.integer({ min: 1, max: 4 }), async (entries, hops) => {
        const env = { TRUST_PROXY: 'true', TRUST_PROXY_HOPS: String(hops) };
        const got = await keyFor(env, entries.join(', '));
        expect(got).toBe(entries.length >= hops ? entries[entries.length - hops] : SOCKET);
      }),
      { numRuns: 20 },
    );
  });
});

describe('hashVisitor', () => {
  it('gives 12 hex characters, stable for the same input', () => {
    const h = hashVisitor('203.0.113.7');
    expect(h).toMatch(/^[0-9a-f]{12}$/);
    expect(hashVisitor('203.0.113.7')).toBe(h);
  });

  it('differs for different inputs', () => {
    expect(hashVisitor('203.0.113.7')).not.toBe(hashVisitor('203.0.113.8'));
  });

  it('does not contain the input', () => {
    const key = 'abcdef123456';
    expect(hashVisitor(key)).not.toContain(key);
    expect(hashVisitor('203.0.113.7')).not.toContain('203');
  });
});

// Route-level spoof tests, through the real app with the real limiters.

const ID = '11111111-1111-4111-8111-111111111111';
const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design'].map((name) => ({
  name,
  description: name,
  inputSchema: schema,
}));
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);
const designReply = () => okResult(JSON.stringify({ id: ID, name: 'Plot', beds: [] }));

async function routeSetup(env: Record<string, string>, limits: { perHour: number; api: number }) {
  const config = loadProtectionConfig(env);
  const mcp = new FakeMcpClient(designReply, mcpToolDefs);
  const claude = new FakeClaudeClient([response(textBlock('Hi'))], true);
  const protection = {
    config,
    limiter: new ChatLimiter({ perHour: limits.perHour, dailyCap: 1000 }),
    apiLimiter: new WindowLimiter(limits.api, 60_000),
    seeded: new SeededRegistry([]),
  };
  const app = buildApp({ mcp, claude, tools, protection });
  return { app, mcp, claude };
}

const nodeEnv = { incoming: { socket: { remoteAddress: SOCKET } } };
const CHAT_BODY = JSON.stringify({ designId: ID, messages: [{ role: 'user', content: 'hello' }] });

describe('spoofed X-Forwarded-For first entry (route level)', () => {
  it('chat hourly limit: the 3rd request is 429 whatever the spoofed first entry, and Claude is not called for it', async () => {
    const { app, claude } = await routeSetup({ TRUST_PROXY: 'true' }, { perHour: 2, api: 1000 });
    const post = (spoof: string) =>
      app.request(
        '/api/chat',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': `${spoof}, real-client` },
          body: CHAT_BODY,
        },
        nodeEnv,
      );
    expect((await post('1.1.1.1')).status).not.toBe(429);
    expect((await post('2.2.2.2')).status).not.toBe(429);
    const callsBefore = claude.calls.length;
    const third = await post('3.3.3.3');
    expect(third.status).toBe(429);
    expect(third.headers.get('retry-after')).toBeTruthy();
    expect(claude.calls.length).toBe(callsBefore);
    // A different real client (different last entry) is not limited.
    const other = await app.request(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '1.1.1.1, other-client' },
        body: CHAT_BODY,
      },
      nodeEnv,
    );
    expect(other.status).not.toBe(429);
  });

  it('API limit: the 3rd request is 429 whatever the spoofed first entry', async () => {
    const { app, mcp } = await routeSetup({ TRUST_PROXY: 'true' }, { perHour: 1000, api: 2 });
    const get = (spoof: string) =>
      app.request('/api/designs', { headers: { 'x-forwarded-for': `${spoof}, real-client` } }, nodeEnv);
    expect((await get('1.1.1.1')).status).not.toBe(429);
    expect((await get('2.2.2.2')).status).not.toBe(429);
    const callsBefore = mcp.calls.length;
    const third = await get('3.3.3.3');
    expect(third.status).toBe(429);
    expect(third.headers.get('retry-after')).toBeTruthy();
    expect(mcp.calls.length).toBe(callsBefore);
  });

  it('with trustProxy off, X-Forwarded-For is ignored and the socket address is the key', async () => {
    const { app } = await routeSetup({}, { perHour: 1000, api: 2 });
    const get = (spoof: string) =>
      app.request('/api/designs', { headers: { 'x-forwarded-for': spoof } }, nodeEnv);
    expect((await get('1.1.1.1')).status).not.toBe(429);
    expect((await get('2.2.2.2')).status).not.toBe(429);
    expect((await get('3.3.3.3')).status).toBe(429);
  });
});
