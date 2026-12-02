import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runAgentLoop } from '../src/agent/loop.js';
import type { ClaudeToolDef } from '../src/claude/types.js';
import type { McpCallResult } from '../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock, toolUse } from './helpers/fakes.js';

/**
 * designer-fit task 1 (bug condition exploration): failed tool calls write one WARN line, and a
 * failed step carries a one-line reason. MUST FAIL on unfixed code.
 *
 * Feature: designer-fit, Property 1
 * **Validates: Requirements 2.4, 2.6**
 */

const DESIGN_ID = 'design-warn-1';
const USER_MARKER = 'USERMSG-MARKER-q81';
const CODE_MARKER = 'ACCESSCODE-MARKER-k42';
const KEY_MARKER = 'APIKEY-MARKER-z77';

const tools: ClaudeToolDef[] = [{ name: 'add_bed', description: '', input_schema: { type: 'object' } }];
let lines: string[];
let savedKey: string | undefined;
let savedCode: string | undefined;

beforeEach(() => {
  lines = [];
  savedKey = process.env.ANTHROPIC_API_KEY;
  savedCode = process.env.DEMO_ACCESS_CODE;
  process.env.ANTHROPIC_API_KEY = KEY_MARKER;
  process.env.DEMO_ACCESS_CODE = CODE_MARKER;
  vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  }) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = savedKey;
  if (savedCode === undefined) delete process.env.DEMO_ACCESS_CODE;
  else process.env.DEMO_ACCESS_CODE = savedCode;
});

async function run(handler: () => McpCallResult) {
  const claude = new FakeClaudeClient([
    response(toolUse('t1', 'add_bed', { design_id: DESIGN_ID, name: 'x' })),
    response(textBlock('done')),
  ]);
  const mcp = new FakeMcpClient(handler);
  return runAgentLoop({
    designId: DESIGN_ID,
    systemPrompt: 'sys',
    messages: [{ role: 'user', content: [{ type: 'text', text: USER_MARKER }] }],
    claude,
    mcp,
    tools,
  });
}

const warnLines = (): string[] => lines.filter((l) => l.includes('WARN '));
const errorValue = (line: string): string => {
  const m = /error=("(?:[^"\\]|\\.)*")/.exec(line);
  expect(m, `no quoted error= in: ${line}`).not.toBeNull();
  return JSON.parse(m![1] as string) as string;
};

describe('WARN tool_failed log line', () => {
  it('writes one WARN line for a result with isError', async () => {
    await run(() => ({ isError: true, content: [{ type: 'text', text: 'Bed overlaps the house' }] }));
    const warns = warnLines();
    expect(warns).toHaveLength(1);
    const line = warns[0]!;
    expect(line).toContain('WARN tool_failed');
    expect(line).toContain('tool=add_bed');
    expect(line).toContain('round=1');
    expect(line).toContain(`design_id=${DESIGN_ID}`);
    expect(errorValue(line)).toBe('Bed overlaps the house');
  });

  it('writes one WARN line for a call that throws', async () => {
    await run(() => {
      throw new Error('MCP_Server is unavailable');
    });
    const warns = warnLines();
    expect(warns).toHaveLength(1);
    expect(warns[0]).toContain('WARN tool_failed');
    expect(warns[0]).toContain('tool=add_bed');
    expect(warns[0]).toContain('round=1');
    expect(warns[0]).toContain(`design_id=${DESIGN_ID}`);
    expect(warns[0]).toContain('error_name=Error');
    expect(warns[0]).not.toContain('error=');
    expect(warns[0]).not.toContain('MCP_Server is unavailable');
  });

  it('cuts a multi-block error to the first 300 characters of the joined text blocks', async () => {
    const a = 'a'.repeat(200);
    const b = 'b'.repeat(200);
    const c = 'c'.repeat(200);
    await run(() => ({
      isError: true,
      content: [
        { type: 'text', text: a },
        { type: 'image' },
        { type: 'text', text: b },
        { type: 'text', text: c },
      ],
    }));
    const warns = warnLines();
    expect(warns).toHaveLength(1);
    const value = errorValue(warns[0]!);
    expect(value.length).toBeLessThanOrEqual(300);
    expect(value).toBe([a, b, c].join('\n').slice(0, 300));
  });

  it('never logs the user message, the access code or the API key', async () => {
    await run(() => ({ isError: true, content: [{ type: 'text', text: 'Bed overlaps the house' }] }));
    const all = lines.join('');
    for (const marker of [USER_MARKER, CODE_MARKER, KEY_MARKER]) expect(all).not.toContain(marker);
  });

  it('writes no WARN line for a successful call', async () => {
    await run(() => okResult('fine'));
    expect(warnLines()).toHaveLength(0);
  });
});

describe('failed step reason', () => {
  it('is the first line of the error text, with no newline, at most 200 characters', async () => {
    const long = 'x'.repeat(250);
    const r1 = await run(() => ({ isError: true, content: [{ type: 'text', text: `  First line here  \nsecond line\nthird` }] }));
    expect(r1.toolCalls[0]).toMatchObject({ status: 'error', reason: 'First line here' });

    const r2 = await run(() => ({ isError: true, content: [{ type: 'text', text: `${long}\nmore` }] }));
    const reason = (r2.toolCalls[0] as { reason?: string }).reason;
    expect(reason).toBeDefined();
    expect(reason).not.toMatch(/[\r\n]/);
    expect(reason!.length).toBeLessThanOrEqual(200);
    expect(reason).toBe(long.slice(0, 200));
  });

  it('is absent on a successful entry', async () => {
    const r = await run(() => okResult('fine'));
    expect(r.toolCalls[0]).toBeDefined();
    expect('reason' in r.toolCalls[0]!).toBe(false);
  });
});
