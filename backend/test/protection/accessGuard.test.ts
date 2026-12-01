import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../../src/config.js';
import { mcpToolsToClaudeTools } from '../../src/mcp/toolConversion.js';
import type { McpToolDef } from '../../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock } from '../helpers/fakes.js';
import { loadProtectionConfig } from '../../src/protection/config.js';
import { codesEqual, isProtectedRequest } from '../../src/protection/accessGuard.js';

const CODE = 'real-code-123';
const WRONG = 'wrong-value-xyz';
const ID = '11111111-1111-4111-8111-111111111111';
const HEADER = 'X-Access-Code';

const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design'].map((name) => ({
  name,
  description: name,
  inputSchema: schema,
}));
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);

/** A design-shaped JSON reply so route handlers that read the design do not crash. */
const designReply = () => okResult(JSON.stringify({ id: ID, name: 'Plot', beds: [] }));

// Stand-ins for the limiter and seeded registry (built in later tasks). They allow everything,
// so only the access guard decides the status in these tests.
const stubProtection = (accessCode: string | undefined) =>
  ({
    config: loadProtectionConfig(accessCode === undefined ? {} : { DEMO_ACCESS_CODE: accessCode }),
    limiter: { tryAcquire: () => ({ ok: true }) },
    apiLimiter: { tryAcquire: () => ({ ok: true }) },
    seeded: { has: () => false, size: 0 },
  }) as never;

function setup(...args: [accessCode?: string | undefined]) {
  // An explicit `undefined` means Dev_Mode; calling with no argument means the real code.
  const accessCode = args.length === 0 ? CODE : args[0];
  const mcp = new FakeMcpClient(designReply, mcpToolDefs);
  const claude = new FakeClaudeClient([response(textBlock('Hi'))], true);
  const app = buildApp({ mcp, claude, tools, protection: stubProtection(accessCode) } as never);
  const send = (method: string, path: string, code?: string) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (code !== undefined) headers[HEADER] = code;
    const hasBody = method !== 'GET' && method !== 'DELETE';
    return app.request(path, { method, headers, body: hasBody ? '{}' : undefined });
  };
  return { app, mcp, claude, send };
}

const CHAT_BODY = JSON.stringify({ designId: ID, messages: [{ role: 'user', content: 'hello' }] });

// Every non-GET route registered in backend/src/app.ts.
const PROTECTED: Array<[string, string]> = [
  ['POST', '/api/chat'],
  ['POST', '/api/designs'],
  ['PUT', `/api/designs/${ID}/pets`],
  ['PUT', `/api/designs/${ID}/structures/s1/louvres`],
  ['DELETE', `/api/designs/${ID}/items/i1`],
  ['PUT', `/api/designs/${ID}/items/i1/keep`],
  ['POST', `/api/designs/${ID}/clear-plants`],
  ['POST', `/api/designs/${ID}/beds/b1/arrange`],
];

// Unlisted routes: the guard must fail closed.
const UNLISTED: Array<[string, string]> = [
  ['PATCH', `/api/designs/${ID}`],
  ['POST', '/api/other'],
];

function request(
  app: ReturnType<typeof buildApp>,
  method: string,
  path: string,
  code?: string,
): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (code !== undefined) headers[HEADER] = code;
  const body = path === '/api/chat' ? CHAT_BODY : method === 'DELETE' ? undefined : '{}';
  return Promise.resolve(app.request(path, { method, headers, body }));
}

describe('access guard on protected routes (Protection_Mode)', () => {
  describe.each([...PROTECTED, ...UNLISTED])('%s %s', (method, path) => {
    it('gives 401 with no header and does not reach MCP or Claude', async () => {
      const { app, mcp, claude } = setup();
      const res = await request(app, method, path);
      expect(res.status).toBe(401);
      expect(mcp.calls).toHaveLength(0);
      expect(claude.calls).toHaveLength(0);
    });

    it('gives 401 with a wrong header and does not reach MCP or Claude', async () => {
      const { app, mcp, claude } = setup();
      const res = await request(app, method, path, WRONG);
      expect(res.status).toBe(401);
      expect(mcp.calls).toHaveLength(0);
      expect(claude.calls).toHaveLength(0);
    });

    it('does not give 401 with the right header', async () => {
      const { app } = setup();
      const res = await request(app, method, path, CODE);
      expect(res.status).not.toBe(401);
    });
  });
});

describe('open routes need no code in Protection_Mode', () => {
  it.each([
    '/api/designs',
    `/api/designs/${ID}`,
    `/api/designs/${ID}/check`,
    `/api/designs/${ID}/sun-map?season=summer`,
  ])('GET %s is not 401', async (path) => {
    const { send } = setup();
    const res = await send('GET', path);
    expect(res.status).not.toBe(401);
  });
});

describe('Dev_Mode (no access code)', () => {
  it.each([...PROTECTED, ...UNLISTED])('%s %s is not 401 without a header', async (method, path) => {
    const { app } = setup(undefined);
    const res = await request(app, method, path);
    expect(res.status).not.toBe(401);
  });
});

describe('401 does not echo codes', () => {
  it('body and headers contain neither the supplied value nor the real code', async () => {
    const { app } = setup();
    for (const supplied of [WRONG, undefined]) {
      const res = await request(app, 'POST', '/api/chat', supplied);
      expect(res.status).toBe(401);
      const text = await res.text();
      const headers = JSON.stringify([...res.headers.entries()]);
      for (const secret of [CODE, WRONG]) {
        expect(text).not.toContain(secret);
        expect(headers).not.toContain(secret);
      }
    }
  });
});

describe('codesEqual', () => {
  it('is true for equal strings', () => {
    expect(codesEqual('abc', 'abc')).toBe(true);
  });
  it('is false for different strings', () => {
    expect(codesEqual('abc', 'abd')).toBe(false);
  });
  it('is false for the empty string and for undefined', () => {
    expect(codesEqual('', 'abc')).toBe(false);
    expect(codesEqual(undefined, 'abc')).toBe(false);
  });
  it('is false for strings of different length, including a matching prefix', () => {
    expect(codesEqual('abc', 'abcd')).toBe(false);
    expect(codesEqual('abcd', 'abc')).toBe(false);
  });
});

describe('isProtectedRequest', () => {
  it.each(['GET', 'HEAD', 'OPTIONS'])('is false for %s under /api/', (method) => {
    expect(isProtectedRequest(method, '/api/designs')).toBe(false);
  });
  it.each(['POST', 'PUT', 'DELETE', 'PATCH'])('is true for %s under /api/', (method) => {
    expect(isProtectedRequest(method, '/api/designs')).toBe(true);
    expect(isProtectedRequest(method, '/api/anything/new')).toBe(true);
  });
  it('is false outside /api/', () => {
    expect(isProtectedRequest('POST', '/')).toBe(false);
    expect(isProtectedRequest('POST', '/assets/app.js')).toBe(false);
    expect(isProtectedRequest('DELETE', '/health')).toBe(false);
  });
});
