import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { AnthropicClaudeClient } from '../src/claude/client.js';
import { FakeClaudeClient, FakeMcpClient, okResult } from './helpers/fakes.js';

// Keys are long and distinctive so a substring match cannot be an accident of fixed log text.
const keyArb = fc.stringMatching(/^[A-Za-z0-9_-]{16,40}$/).map((s) => `sk-ant-${s}`);

type PathName =
  | 'claude-failure'
  | 'claude-failure-raw-fake'
  | 'design-lookup-failure'
  | 'design-lookup-error-result'
  | 'invalid-request'
  | 'get-design-failure'
  | 'list-designs-failure';

const pathArb = fc.constantFrom<PathName>(
  'claude-failure',
  'claude-failure-raw-fake',
  'design-lookup-failure',
  'design-lookup-error-result',
  'invalid-request',
  'get-design-failure',
  'list-designs-failure',
);

const validChat = JSON.stringify({ designId: 'd1', messages: [{ role: 'user', content: 'hi' }] });
const designOk = okResult(JSON.stringify({ id: 'd1', name: 'Garden', beds: [], items: [] }));

function post(body: string): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body };
}

describe('Property 19: The Anthropic API key never appears in logs or responses', () => {
  let captured: string[];
  let stdoutWrites: string[];

  beforeEach(() => {
    captured = [];
    stdoutWrites = [];
    const toStr = (chunk: unknown): string =>
      typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString();
    vi.spyOn(process.stderr, 'write').mockImplementation(((c: unknown) => (captured.push(toStr(c)), true)) as never);
    vi.spyOn(process.stdout, 'write').mockImplementation(((c: unknown) => (stdoutWrites.push(toStr(c)), true)) as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Feature: groundskeeper-backend, Property 19: The Anthropic API key never appears in logs or responses
  // **Validates: Requirements 10.2**
  it('never emits the key in any log line or response body on error paths', async () => {
    await fc.assert(
      fc.asyncProperty(keyArb, pathArb, async (key, path) => {
        captured.length = 0;
        stdoutWrites.length = 0;
        const leaky = Object.assign(new Error(`401 invalid x-api-key ${key}`), { status: 401 });
        const sdk = {
          messages: {
            create: async (): Promise<{ content: unknown[] }> => {
              throw leaky;
            },
          },
        };
        // The production client wraps SDK errors; the raw fake bypasses that wrapper.
        const realClaude = new AnthropicClaudeClient({ apiKey: key, model: 'm', sdk });
        const rawFake = new FakeClaudeClient([leaky]);

        let mcp = new FakeMcpClient(() => designOk);
        let claude: AnthropicClaudeClient | FakeClaudeClient = realClaude;
        let req: () => Request;
        const chat = (body: string) => () => new Request('http://x/api/chat', post(body));

        switch (path) {
          case 'claude-failure':
            req = chat(validChat);
            break;
          case 'claude-failure-raw-fake':
            claude = rawFake;
            req = chat(validChat);
            break;
          case 'design-lookup-failure':
            mcp = new FakeMcpClient(() => {
              throw new Error('lookup exploded');
            });
            req = chat(validChat);
            break;
          case 'design-lookup-error-result':
            mcp = new FakeMcpClient(() => ({ isError: true, content: [{ type: 'text', text: 'boom' }] }));
            req = chat(validChat);
            break;
          case 'invalid-request':
            req = chat('{"designId": 5, "messages": []}');
            break;
          case 'get-design-failure':
            mcp = new FakeMcpClient(() => {
              throw new Error('get failed');
            });
            req = () => new Request('http://x/api/designs/d1');
            break;
          case 'list-designs-failure':
            mcp = new FakeMcpClient(() => {
              throw new Error('list failed');
            });
            req = () => new Request('http://x/api/designs');
            break;
        }

        const app = buildApp({ mcp, claude, tools: [] });
        const res = await app.fetch(req());
        const bodyText = await res.text();

        expect(bodyText).not.toContain(key);
        expect(stdoutWrites).toEqual([]);
        for (const line of captured) expect(line).not.toContain(key);
        for (const [, v] of res.headers) expect(v).not.toContain(key);
      }),
      { numRuns: 100 },
    );
  });
});

