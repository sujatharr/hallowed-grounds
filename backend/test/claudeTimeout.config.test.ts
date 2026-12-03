import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AnthropicClaudeClient, CLAUDE_TIMEOUT_MS, resolveClaudeTimeoutMs } from '../src/claude/client.js';
import { loadClaudeTimeoutMs } from '../src/config.js';

describe('resolveClaudeTimeoutMs', () => {
  it('defaults to 180000 ms', () => {
    expect(CLAUDE_TIMEOUT_MS).toBe(180_000);
    expect(resolveClaudeTimeoutMs(undefined)).toBe(180_000);
  });

  it('accepts a positive whole number, trimmed', () => {
    expect(resolveClaudeTimeoutMs('90000')).toBe(90_000);
    expect(resolveClaudeTimeoutMs(' 1 ')).toBe(1);
  });

  it.each(['', '   ', '0', '-5', '1.5', '1e3', 'abc', '12abc', '0x10', '+5', '99999999999999999999'])(
    'falls back to the default for %j',
    (raw) => {
      expect(resolveClaudeTimeoutMs(raw)).toBe(180_000);
    },
  );
});

describe('loadClaudeTimeoutMs', () => {
  let dir: string;
  let envFile: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'claude-timeout-'));
    envFile = join(dir, 'test.env');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('uses the default when neither the file nor the environment sets it', () => {
    writeFileSync(envFile, 'PORT=3000\n');
    expect(loadClaudeTimeoutMs({}, envFile)).toBe(180_000);
  });

  it('reads the value from the env file', () => {
    writeFileSync(envFile, 'CLAUDE_TIMEOUT_MS=240000\n');
    expect(loadClaudeTimeoutMs({}, envFile)).toBe(240_000);
  });

  it('lets the real environment win over the env file', () => {
    writeFileSync(envFile, 'CLAUDE_TIMEOUT_MS=240000\n');
    expect(loadClaudeTimeoutMs({ CLAUDE_TIMEOUT_MS: '30000' }, envFile)).toBe(30_000);
  });

  it('falls back to the default for an invalid value', () => {
    writeFileSync(envFile, 'CLAUDE_TIMEOUT_MS=soon\n');
    expect(loadClaudeTimeoutMs({}, envFile)).toBe(180_000);
    expect(loadClaudeTimeoutMs({ CLAUDE_TIMEOUT_MS: '0' }, envFile)).toBe(180_000);
  });
});

describe('AnthropicClaudeClient timeoutMs option', () => {
  it('passes a configured timeout to the SDK call', async () => {
    const create = vi.fn(async (_b: Record<string, unknown>, _o?: { timeout?: number }) => ({ content: [] }));
    const client = new AnthropicClaudeClient({
      apiKey: 'sk-ant-test-key-123',
      model: 'm',
      sdk: { messages: { create } },
      timeoutMs: 90_000,
    });
    await client.send({ system: 's', messages: [], tools: [] });
    expect(create.mock.calls[0]?.[1]).toEqual({ timeout: 90_000 });
  });
});
