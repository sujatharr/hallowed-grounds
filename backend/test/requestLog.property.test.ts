import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { McpClientPort } from '../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, okResult } from './helpers/fakes.js';

// Feature: groundskeeper-backend, Property 18: Every completed request produces exactly one log line naming its method, path without query, and final status
// **Validates: Requirements 10.3, 10.4**

const PREFIX = '[groundskeeper-backend] ';

const segment = fc.stringMatching(/^[a-z0-9_-]{1,8}$/);
const method = fc.constantFrom('GET', 'POST', 'PUT', 'DELETE', 'PATCH');
const path = fc.oneof(
  fc.constant('/api/designs'),
  fc.constant('/api/chat'),
  segment.map((s) => `/api/designs/${s}`),
  fc.array(segment, { minLength: 1, maxLength: 3 }).map((p) => `/${p.join('/')}`),
);
const query = fc.option(fc.stringMatching(/^[a-z0-9=&_-]{1,12}$/), { nil: undefined });
// 'normal' returns a response from the route; 'throws' makes the handler throw before any response exists.
const outcome = fc.constantFrom<'normal' | 'throws'>('normal', 'throws');

function makeMcp(kind: 'normal' | 'throws'): McpClientPort {
  const base = new FakeMcpClient(() => okResult('[]'));
  if (kind === 'normal') return base;
  return {
    listTools: () => base.listTools(),
    callTool: (n, a) => base.callTool(n, a),
    get available(): boolean {
      throw new Error('boom');
    },
  } as McpClientPort;
}

describe('Property 18: request logging', () => {
  afterEach(() => vi.restoreAllMocks());

  it('writes exactly one status line per request with method, path without query, and returned status', async () => {
    await fc.assert(
      fc.asyncProperty(method, path, query, outcome, async (m, p, q, kind) => {
        const lines: string[] = [];
        const spy = vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
          lines.push(String(chunk));
          return true;
        }) as typeof process.stderr.write);
        try {
          const app = buildApp({ mcp: makeMcp(kind), claude: new FakeClaudeClient(), tools: [] });
          const init: RequestInit = { method: m };
          if (m !== 'GET') init.body = '{}';
          const res = await app.request(q === undefined ? p : `${p}?${q}`, init);

          const statusLines = lines
            .map((l) => l.replace(/\n$/, ''))
            .filter((l) => l.startsWith(PREFIX) && /^[A-Z]+ \/\S* \d{3}$/.test(l.slice(PREFIX.length)));
          expect(statusLines).toEqual([`${PREFIX}${m} ${p} ${res.status}`]);
          expect(statusLines[0]).not.toContain('?');
          if (kind === 'throws' && m === 'GET' && p.startsWith('/api/designs')) {
            expect(res.status).toBe(502);
          }
        } finally {
          spy.mockRestore();
        }
      }),
      { numRuns: 100 },
    );
  });
});
