import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDemoSeed, SEED_ENTRIES } from '../../../src/demoSeed.js';
import { buildApp } from '../../src/app.js';
import { ClaudeClientError } from '../../src/claude/types.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../../src/config.js';
import { mcpToolsToClaudeTools } from '../../src/mcp/toolConversion.js';
import type { McpToolDef } from '../../src/mcp/types.js';
import { WindowLimiter } from '../../src/protection/apiRateGuard.js';
import { ChatLimiter } from '../../src/protection/chatLimiter.js';
import { loadProtectionConfig } from '../../src/protection/config.js';
import { SeededRegistry } from '../../src/protection/seeded.js';
import {
  FakeClaudeClient,
  FakeMcpClient,
  okResult,
  response,
  textBlock,
  toolUse,
  type ClaudeScriptStep,
  type McpCallHandler,
} from '../helpers/fakes.js';

// Recognisable strings. The API key lives only on the fake Claude side; no file is read.
const CODE = 'access-CODE-SECRET-4f9a';
const WRONG_CODE = 'wrong-CODE-SENT-77bd';
const API_KEY = 'sk-ant-API-KEY-SECRET-c13e';
const MESSAGE = 'message-TEXT-zz81-with-some-extra-words';
const RAW_IP = '203.0.113.77';
const DESIGN_ID = '11111111-1111-4111-8111-111111111111';
const SEEDED_ID = '00000000-0000-4000-8000-000000000000';

const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design'].map((name) => ({
  name,
  description: name,
  inputSchema: schema,
}));
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);

let written: string[];
let spies: Array<{ mockRestore: () => void }>;

beforeEach(() => {
  written = [];
  spies = [
    vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
      written.push(String(chunk));
      return true;
    }) as never),
  ];
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    spies.push(
      vi.spyOn(console, m).mockImplementation(((...args: unknown[]) => {
        written.push(args.map(String).join(' '));
      }) as never),
    );
  }
});

afterEach(() => {
  for (const s of spies) s.mockRestore();
});

const output = () => written.join('\n');

function expectNoSecrets(extra: string[] = []): void {
  const out = output();
  for (const secret of [CODE, WRONG_CODE, API_KEY, MESSAGE, RAW_IP, ...extra]) {
    expect(out, `log output leaked ${secret}`).not.toContain(secret);
  }
}

interface SetupOpts {
  env?: Record<string, string>;
  script?: ClaudeScriptStep[];
  mcpHandler?: McpCallHandler;
  seededIds?: string[];
  limiter?: { tryAcquire: (key: string) => unknown };
}

const defaultMcp: McpCallHandler = () => okResult(JSON.stringify({ id: DESIGN_ID, name: 'Plot', beds: [] }));

function setup(opts: SetupOpts = {}) {
  const mcp = new FakeMcpClient(opts.mcpHandler ?? defaultMcp, mcpToolDefs);
  const claude = new FakeClaudeClient(opts.script ?? [response(textBlock('Hi'))], true);
  const config = loadProtectionConfig({ DEMO_ACCESS_CODE: CODE, TRUST_PROXY: 'true', ...opts.env });
  const now = () => Date.UTC(2025, 5, 10, 2, 0, 0);
  const protection = {
    config,
    limiter: (opts.limiter ??
      new ChatLimiter({ perHour: config.chatRatePerHour, dailyCap: config.chatDailyCap }, now)) as ChatLimiter,
    apiLimiter: new WindowLimiter(config.apiRatePerMinute, 60_000, now),
    seeded: new SeededRegistry(opts.seededIds ?? []),
  };
  const app = buildApp({ mcp, claude, tools, protection });

  const send = (method: string, path: string, code: string | null, body?: unknown): Promise<Response> => {
    const headers: Record<string, string> = { 'content-type': 'application/json', 'x-forwarded-for': RAW_IP };
    if (code !== null) headers['X-Access-Code'] = code;
    return Promise.resolve(
      app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
    );
  };
  const chat = (code: string | null = CODE, text = MESSAGE) =>
    send('POST', '/api/chat', code, { designId: DESIGN_ID, messages: [{ role: 'user', content: text }] });
  return { send, chat };
}

describe('no secrets in logs', () => {
  it('a good chat', async () => {
    const { chat } = setup();
    expect((await chat()).status).toBe(200);
    expect(output()).toContain('INFO chat time=');
    expectNoSecrets();
  });

  it('a wrong code (401): logs and response hold neither code', async () => {
    const { chat } = setup();
    const res = await chat(WRONG_CODE);
    expect(res.status).toBe(401);
    const responseText = (await res.text()) + JSON.stringify([...res.headers.entries()]);
    expect(responseText).not.toContain(CODE);
    expect(responseText).not.toContain(WRONG_CODE);
    expectNoSecrets();
  });

  it('no code (401): logs and response hold no code', async () => {
    const { chat } = setup();
    const res = await chat(null);
    expect(res.status).toBe(401);
    const responseText = (await res.text()) + JSON.stringify([...res.headers.entries()]);
    expect(responseText).not.toContain(CODE);
    expectNoSecrets();
  });

  it('the hourly chat limit (429)', async () => {
    const { chat } = setup({ env: { CHAT_RATE_PER_HOUR: '1' } });
    expect((await chat()).status).toBe(200);
    expect((await chat()).status).toBe(429);
    expectNoSecrets();
  });

  it('the API limit (429)', async () => {
    const { chat } = setup({ env: { API_RATE_PER_MINUTE: '1' } });
    expect((await chat()).status).toBe(200);
    expect((await chat()).status).toBe(429);
    expectNoSecrets();
  });

  it('a message that is too long (400)', async () => {
    const { chat } = setup({ env: { CHAT_MAX_MESSAGE_CHARS: '20' } });
    expect((await chat()).status).toBe(400);
    expectNoSecrets();
  });

  describe('Claude failure (502)', () => {
    it('a plain Error whose message holds the API key', async () => {
      const { chat } = setup({ script: [new Error(`401 invalid x-api-key ${API_KEY} for ${MESSAGE}`)] });
      const res = await chat();
      expect(res.status).toBe(502);
      expect(await res.text()).not.toContain(API_KEY);
      expectNoSecrets();
    });

    it('a ClaudeClientError', async () => {
      const { chat } = setup({ script: [new ClaudeClientError('Claude API request failed (status 500)')] });
      expect((await chat()).status).toBe(502);
      expectNoSecrets();
    });

    it('an Error subclass whose message holds the API key', async () => {
      class ApiError extends Error {}
      const { chat } = setup({ script: [new ApiError(`bad key ${API_KEY}`)] });
      expect((await chat()).status).toBe(502);
      expectNoSecrets();
    });
  });

  describe('MCP failure', () => {
    it('the design lookup throws', async () => {
      const { chat } = setup({
        mcpHandler: () => {
          throw new Error('connection to the MCP server was lost');
        },
      });
      expect((await chat()).status).toBe(502);
      expectNoSecrets();
    });

    it('a tool call inside the agent loop throws', async () => {
      let n = 0;
      const { chat } = setup({
        script: [
          response(toolUse('t1', 'get_design', { design_id: DESIGN_ID })),
          response(textBlock('Done')),
        ],
        mcpHandler: (name) => {
          n++;
          // Lookup and draft-list calls succeed; the tool call in the loop fails.
          if (name === 'get_design' && n === 3) throw new Error('MCP child exited');
          return defaultMcp(name, {});
        },
      });
      await chat();
      expectNoSecrets();
    });
  });

  it('a write on a seeded design (403)', async () => {
    const { send } = setup({ seededIds: [SEEDED_ID] });
    const res = await send('PUT', `/api/designs/${SEEDED_ID}/pets`, CODE, { pets: [] });
    expect(res.status).toBe(403);
    expectNoSecrets();
  });

  it('a route that throws, so onError runs', async () => {
    const { chat } = setup({
      limiter: {
        tryAcquire: () => {
          throw new Error(`boom ${API_KEY} ${CODE} ${MESSAGE}`);
        },
      },
    });
    const res = await chat();
    expect(res.status).toBe(502);
    expect(output()).toContain('unhandled error');
    expect(await res.text()).not.toContain(API_KEY);
    expectNoSecrets();
  });

  describe('seed log lines', () => {
    it('hold the design id only', async () => {
      const draftId = '22222222-2222-4222-8222-222222222222';
      const draft = { id: draftId, name: 'Secret draft content', draftOf: SEEDED_ID };
      const store = {
        load: async (id: string) => (id === draftId ? { status: 'ok', design: draft } : { status: 'not_found' }),
        save: async () => ({ status: 'ok' }),
        listIds: async () => [draftId],
        modifiedAt: async () => 0,
        delete: async () => true,
      };
      const report = await runDemoSeed(store as never, {
        entries: SEED_ENTRIES,
        draftMaxAgeHours: 1,
        now: () => 10 * 3_600_000,
      });
      expect(report.restored).toEqual([SEEDED_ID]);
      expect(report.deleted).toEqual([draftId]);

      const lines = output().split('\n').filter((l) => l.trim() !== '');
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        expect(line).toMatch(/^\[hallowed-grounds\] seed (restored|deleted draft) [0-9a-f-]{36}$/);
      }
      expect(output()).not.toContain('Secret draft content');
      expectNoSecrets();
    });
  });
});
