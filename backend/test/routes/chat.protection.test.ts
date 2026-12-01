import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../../src/config.js';
import { mcpToolsToClaudeTools } from '../../src/mcp/toolConversion.js';
import type { McpToolDef } from '../../src/mcp/types.js';
import { WindowLimiter } from '../../src/protection/apiRateGuard.js';
import { ChatLimiter } from '../../src/protection/chatLimiter.js';
import { loadProtectionConfig } from '../../src/protection/config.js';
import { SeededRegistry } from '../../src/protection/seeded.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock } from '../helpers/fakes.js';

const CODE = 'real-code-123';
const HEADER = 'X-Access-Code';
const SEEDED_ID = '00000000-0000-4000-8000-000000000000';
const OTHER_ID = '11111111-1111-4111-8111-111111111111';
const HOUR_MS = 3_600_000;

const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design'].map((name) => ({
  name,
  description: name,
  inputSchema: schema,
}));
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);

const designReply = () => okResult(JSON.stringify({ id: OTHER_ID, name: 'Plot', beds: [] }));

type Msg = { role: 'user' | 'assistant'; content: string };
const user = (content: string): Msg => ({ role: 'user', content });
const assistant = (content: string): Msg => ({ role: 'assistant', content });

/** Alternating conversation of `n` messages that starts and ends with a user message (n odd). */
function conversation(n: number, text = 'hi'): Msg[] {
  return Array.from({ length: n }, (_, i) => (i % 2 === 0 ? user(text) : assistant(text)));
}

interface SetupOpts {
  env?: Record<string, string>;
  seededIds?: string[];
  withProtection?: boolean;
}

function setup(opts: SetupOpts = {}) {
  const { env = {}, seededIds = [], withProtection = true } = opts;
  const clock = { now: Date.UTC(2025, 5, 10, 2, 0, 0) }; // 12:00 Brisbane, 10 June 2025
  const mcp = new FakeMcpClient(designReply, mcpToolDefs);
  const claude = new FakeClaudeClient([response(textBlock('Hi'))], true);
  const config = loadProtectionConfig({ DEMO_ACCESS_CODE: CODE, TRUST_PROXY: 'true', ...env });
  const protection = {
    config,
    limiter: new ChatLimiter({ perHour: config.chatRatePerHour, dailyCap: config.chatDailyCap }, () => clock.now),
    apiLimiter: new WindowLimiter(config.apiRatePerMinute, 60_000, () => clock.now),
    seeded: new SeededRegistry(seededIds),
  };
  const app = buildApp(withProtection ? { mcp, claude, tools, protection } : { mcp, claude, tools });
  const chat = (
    messages: Msg[],
    o: { code?: string | null; ip?: string; designId?: string } = {},
  ): Promise<Response> => {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-forwarded-for': o.ip ?? 'client-1',
    };
    const code = o.code === undefined ? CODE : o.code;
    if (code !== null) headers[HEADER] = code;
    return Promise.resolve(
      app.request('/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({ designId: o.designId ?? OTHER_ID, messages }),
      }),
    );
  };
  return { mcp, claude, clock, chat };
}

const errorOf = async (res: Response) => ((await res.json()) as { error: string }).error;

describe('POST /api/chat with protection', () => {
  describe('access code', () => {
    it('gives 401 without the code, calls neither Claude nor MCP, and uses no chat limit', async () => {
      const { chat, claude, mcp } = setup({ env: { CHAT_RATE_PER_HOUR: '1' } });
      for (let i = 0; i < 3; i++) {
        const res = await chat([user('hello')], { code: null });
        expect(res.status).toBe(401);
      }
      const wrong = await chat([user('hello')], { code: 'wrong' });
      expect(wrong.status).toBe(401);
      expect(claude.calls).toHaveLength(0);
      expect(mcp.calls).toHaveLength(0);
      // The single allowed chat is still available.
      expect((await chat([user('hello')])).status).toBe(200);
      expect((await chat([user('hello')])).status).toBe(429);
    });
  });

  describe('size caps (400)', () => {
    const env = {
      CHAT_RATE_PER_HOUR: '1',
      CHAT_MAX_MESSAGE_CHARS: '20',
      CHAT_MAX_HISTORY_MESSAGES: '4',
      CHAT_MAX_TOTAL_CHARS: '50',
    };

    it('rejects a user message over maxMessageChars, with no Claude call and no limit used', async () => {
      const { chat, claude } = setup({ env });
      const res = await chat([user('x'.repeat(21))]);
      expect(res.status).toBe(400);
      expect(await errorOf(res)).toContain('20');
      expect(claude.calls).toHaveLength(0);
      expect((await chat([user('x'.repeat(20))])).status).toBe(200);
    });

    it('rejects more than maxHistoryMessages messages and says to start a new conversation', async () => {
      const { chat, claude } = setup({ env });
      const res = await chat(conversation(5));
      expect(res.status).toBe(400);
      expect(await errorOf(res)).toMatch(/new conversation/i);
      expect(claude.calls).toHaveLength(0);
      expect((await chat(conversation(3))).status).toBe(200);
    });

    it('rejects a total over maxTotalChars and says to start a new conversation', async () => {
      const { chat, claude } = setup({ env });
      const res = await chat([user('hello'), assistant('a'.repeat(45)), user('hi')]);
      expect(res.status).toBe(400);
      expect(await errorOf(res)).toMatch(/new conversation/i);
      expect(claude.calls).toHaveLength(0);
      expect((await chat([user('hello'), assistant('a'.repeat(40)), user('hi')])).status).toBe(200);
    });
  });

  describe('hourly limit (429)', () => {
    it('allows 20 requests, then gives 429 with Retry-After and a plain message, with no Claude call', async () => {
      const { chat, claude, clock } = setup({ env: { CHAT_RATE_PER_HOUR: '20' } });
      for (let i = 0; i < 20; i++) {
        expect((await chat([user('hello')])).status).toBe(200);
      }
      expect(claude.calls).toHaveLength(20);

      const res = await chat([user('hello')]);
      expect(res.status).toBe(429);
      const retry = Number(res.headers.get('retry-after'));
      expect(Number.isInteger(retry)).toBe(true);
      expect(retry).toBeGreaterThan(0);
      const message = await errorOf(res);
      expect(message).toMatch(/limit/i);
      expect(message).toMatch(/minute/i);
      expect(message).not.toContain(CODE);
      expect(claude.calls).toHaveLength(20);

      // A different visitor is not affected, and the first one is served again after an hour.
      expect((await chat([user('hello')], { ip: 'client-2' })).status).toBe(200);
      clock.now += HOUR_MS + 1000;
      expect((await chat([user('hello')])).status).toBe(200);
    });
  });

  describe('daily cap (429)', () => {
    it('gives 429 with the day message once all visitors together reach the cap', async () => {
      const { chat, claude, clock } = setup({ env: { CHAT_DAILY_CAP: '2' } });
      expect((await chat([user('hello')], { ip: 'a' })).status).toBe(200);
      expect((await chat([user('hello')], { ip: 'b' })).status).toBe(200);

      const res = await chat([user('hello')], { ip: 'c' });
      expect(res.status).toBe(429);
      expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
      expect(await errorOf(res)).toMatch(/midnight Brisbane/i);
      expect(claude.calls).toHaveLength(2);

      // 14:00 UTC is midnight Brisbane: the count restarts.
      clock.now = Date.UTC(2025, 5, 10, 14, 0, 0);
      expect((await chat([user('hello')], { ip: 'c' })).status).toBe(200);
    });
  });

  describe('Seeded_Flag in the system prompt', () => {
    it('says yes for a seeded design', async () => {
      const { chat, claude } = setup({ seededIds: [SEEDED_ID] });
      expect((await chat([user('hello')], { designId: SEEDED_ID })).status).toBe(200);
      expect(claude.calls[0]!.system).toContain('demo design (protected, read-only): yes');
    });

    it('says no for an unseeded design', async () => {
      const { chat, claude } = setup({ seededIds: [SEEDED_ID] });
      expect((await chat([user('hello')], { designId: OTHER_ID })).status).toBe(200);
      expect(claude.calls[0]!.system).toContain('demo design (protected, read-only): no');
    });
  });

  describe('without protection', () => {
    it('keeps the existing 400 for a 101st message', async () => {
      const { chat, claude } = setup({ withProtection: false });
      const res = await chat(conversation(101), { code: null });
      expect(res.status).toBe(400);
      expect(claude.calls).toHaveLength(0);
    });

    it('accepts a long conversation and long messages', async () => {
      const { chat } = setup({ withProtection: false });
      expect((await chat(conversation(51, 'x'.repeat(500)), { code: null })).status).toBe(200);
      expect((await chat([user('x'.repeat(5000))], { code: null })).status).toBe(200);
    });

    it('applies no chat limit and no access code', async () => {
      const { chat, claude } = setup({ withProtection: false });
      for (let i = 0; i < 30; i++) {
        expect((await chat([user('hello')], { code: null })).status).toBe(200);
      }
      expect(claude.calls).toHaveLength(30);
    });
  });
});
