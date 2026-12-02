import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { DEFAULT_ROUND_LIMIT, resolveRoundLimit, roundLimitMessage, runAgentLoop } from '../src/agent/loop.js';
import { loadMaxAgentRounds } from '../src/config.js';
import type { ClaudeToolDef } from '../src/claude/types.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock, toolUse } from './helpers/fakes.js';

// Feature: designer-efficiency, Requirement 1: the round limit comes from MAX_AGENT_ROUNDS (default 30)
// **Validates: Requirements 1.1 to 1.7, 6.4**

const DESIGN_ID = 'design-1';
const tools: ClaudeToolDef[] = [{ name: 'get_design', description: '', input_schema: { type: 'object' } }];

let savedEnv: string | undefined;
beforeEach(() => {
  savedEnv = process.env.MAX_AGENT_ROUNDS;
  delete process.env.MAX_AGENT_ROUNDS;
});
afterEach(() => {
  if (savedEnv === undefined) delete process.env.MAX_AGENT_ROUNDS;
  else process.env.MAX_AGENT_ROUNDS = savedEnv;
});

describe('resolveRoundLimit', () => {
  it('has a default of 30', () => {
    expect(DEFAULT_ROUND_LIMIT).toBe(30);
    expect(resolveRoundLimit(undefined)).toBe(30);
  });

  it.each(['', ' ', '0', '-1', '-30', '2.5', '1e2', 'abc', '12abc', '007', '+5', '0x10'])(
    'falls back to 30 for %j',
    (raw) => {
      expect(resolveRoundLimit(raw)).toBe(30);
    },
  );

  it.each([
    ['1', 1],
    ['12', 12],
    ['30', 30],
    ['100', 100],
    [' 45 ', 45],
  ])('uses %j', (raw, expected) => {
    expect(resolveRoundLimit(raw)).toBe(expected);
  });

  it('falls back for a number too large to be a safe integer', () => {
    expect(resolveRoundLimit('99999999999999999999')).toBe(30);
  });
});

describe('runAgentLoop round limit', () => {
  const runLoop = (claude: FakeClaudeClient, mcp: FakeMcpClient, roundLimit?: number) =>
    runAgentLoop({
      designId: DESIGN_ID,
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
      claude,
      mcp,
      tools,
      ...(roundLimit === undefined ? {} : { roundLimit }),
    });
  const loopingClaude = () =>
    new FakeClaudeClient([response(toolUse('loop', 'get_design', { design_id: DESIGN_ID }))], true);

  it('uses 30 when nothing is set', async () => {
    const claude = loopingClaude();
    const mcp = new FakeMcpClient();
    const result = await runLoop(claude, mcp);
    expect(claude.calls).toHaveLength(30);
    expect(mcp.calls).toHaveLength(29);
    expect(result.stopReason).toBe('round_limit');
    expect(result.rounds).toBe(30);
  });

  it('uses process.env.MAX_AGENT_ROUNDS when no roundLimit is passed', async () => {
    process.env.MAX_AGENT_ROUNDS = '3';
    const claude = loopingClaude();
    await runLoop(claude, new FakeMcpClient());
    expect(claude.calls).toHaveLength(3);
  });

  it('falls back to 30 for an invalid environment value', async () => {
    process.env.MAX_AGENT_ROUNDS = 'lots';
    const claude = loopingClaude();
    await runLoop(claude, new FakeMcpClient());
    expect(claude.calls).toHaveLength(30);
  });

  it('prefers an explicit roundLimit over the environment', async () => {
    process.env.MAX_AGENT_ROUNDS = '9';
    const claude = loopingClaude();
    await runLoop(claude, new FakeMcpClient(), 2);
    expect(claude.calls).toHaveLength(2);
  });

  it('lists what was done when the limit is reached and has run every earlier tool call', async () => {
    const claude = new FakeClaudeClient(
      [
        response(toolUse('a', 'get_design', { design_id: DESIGN_ID })),
        response(toolUse('b', 'get_design', { design_id: DESIGN_ID })),
        response(toolUse('c', 'get_design', { design_id: DESIGN_ID })),
      ],
      true,
    );
    const mcp = new FakeMcpClient();
    const result = await runLoop(claude, mcp, 3);
    expect(result.stopReason).toBe('round_limit');
    expect(mcp.calls).toHaveLength(2);
    expect(result.toolCalls).toHaveLength(2);
    expect(result.finalText).toBe(roundLimitMessage(result.toolCalls));
    expect(result.finalText).toContain('get_design (done), get_design (done)');
  });
});

describe('loadMaxAgentRounds (merged env file and process env)', () => {
  let dir: string;
  let envFile: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-rounds-'));
    envFile = path.join(dir, 'test.env');
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it('uses a value supplied only through the env file', async () => {
    await writeFile(envFile, 'MAX_AGENT_ROUNDS=7\n');
    expect(loadMaxAgentRounds({}, envFile)).toBe(7);
  });

  it('lets the real environment win over the env file', async () => {
    await writeFile(envFile, 'MAX_AGENT_ROUNDS=7\n');
    expect(loadMaxAgentRounds({ MAX_AGENT_ROUNDS: '5' }, envFile)).toBe(5);
  });

  it('gives 30 when neither source has a value, and when the file is missing', async () => {
    await writeFile(envFile, 'PORT=3000\n');
    expect(loadMaxAgentRounds({}, envFile)).toBe(30);
    expect(loadMaxAgentRounds({}, path.join(dir, 'missing.env'))).toBe(30);
  });

  it('gives 30 for an invalid value in the env file', async () => {
    await writeFile(envFile, 'MAX_AGENT_ROUNDS=abc\n');
    expect(loadMaxAgentRounds({}, envFile)).toBe(30);
  });
});

describe('chat route passes the round limit to the loop', () => {
  const post = (app: ReturnType<typeof buildApp>) =>
    app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ designId: DESIGN_ID, messages: [{ role: 'user', content: 'hi' }] }),
    });
  const mcpFor = () =>
    new FakeMcpClient((name) =>
      name === 'list_designs'
        ? okResult('{"designs":[]}')
        : okResult(JSON.stringify({ id: DESIGN_ID, name: 'Yard', northAngle: 0 })),
    );
  const loopingClaude = () =>
    new FakeClaudeClient([response(toolUse('loop', 'get_design', { design_id: DESIGN_ID }))], true);

  it('stops after maxAgentRounds rounds', async () => {
    const claude = loopingClaude();
    const app = buildApp({ mcp: mcpFor(), claude, tools, maxAgentRounds: 2 });
    const res = await post(app);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reply: string; toolCalls: unknown[] };
    expect(claude.calls).toHaveLength(2);
    expect(body.toolCalls).toHaveLength(1);
    expect(body.reply).toContain("I ran out of steps before finishing — here's what I did so far:");
  });

  it('uses the default of 30 when maxAgentRounds is not given', async () => {
    const claude = loopingClaude();
    const app = buildApp({ mcp: mcpFor(), claude, tools });
    const res = await post(app);
    expect(res.status).toBe(200);
    expect(claude.calls).toHaveLength(30);
  });

  it('finishes normally when the model replies before the limit', async () => {
    const claude = new FakeClaudeClient([response(textBlock('All done'))]);
    const app = buildApp({ mcp: mcpFor(), claude, tools, maxAgentRounds: 2 });
    const res = await post(app);
    const body = (await res.json()) as { reply: string };
    expect(body.reply).toBe('All done');
  });
});
