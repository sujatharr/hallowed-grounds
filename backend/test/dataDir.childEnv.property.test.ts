import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { loadConfig } from '../src/config.js';

// The SDK classes are replaced so no process is spawned; the transport records its constructor options.
const state = vi.hoisted(() => ({
  options: [] as Array<{ command: string; args: string[]; env?: Record<string, string> }>,
}));

vi.mock('@modelcontextprotocol/sdk/client/index.js', () => ({
  Client: class {
    onclose?: () => void;
    connect() {
      return Promise.resolve();
    }
    listTools() {
      return Promise.resolve({ tools: [] });
    }
  },
}));

vi.mock('@modelcontextprotocol/sdk/client/stdio.js', () => ({
  getDefaultEnvironment: () => ({ PATH: '/fake/bin' }),
  StdioClientTransport: class {
    pid = null;
    constructor(options: { command: string; args: string[]; env?: Record<string, string> }) {
      state.options.push(options);
    }
    close() {
      return Promise.resolve();
    }
  },
}));

const { GroundskeeperMcpClient } = await import('../src/mcp/client.js');

const NO_ENV_FILE = join(tmpdir(), 'groundskeeper-no-such-dir', '.env');

async function childEnvFor(rawDataDir: string | undefined): Promise<Record<string, string> | undefined> {
  const result = loadConfig({ ANTHROPIC_API_KEY: 'k', DATA_DIR: rawDataDir }, NO_ENV_FILE);
  if (!result.ok) throw new Error('config should load');
  state.options.length = 0;
  await new GroundskeeperMcpClient().connect('server.js', 1000, { dataDir: result.config.dataDir });
  expect(state.options).toHaveLength(1);
  return state.options[0]!.env;
}

describe('DATA_DIR in the MCP child environment', () => {
  beforeEach(() => {
    state.options.length = 0;
  });

  it('sets DATA_DIR (plus the SDK default environment) when configured', async () => {
    expect(await childEnvFor('/srv/designs')).toEqual({ PATH: '/fake/bin', DATA_DIR: '/srv/designs' });
  });

  it('trims the configured value', async () => {
    expect((await childEnvFor('  rel/dir \t'))?.DATA_DIR).toBe('rel/dir');
  });

  it('does not set an env (and so no DATA_DIR) when unset or blank', async () => {
    for (const raw of [undefined, '', '   ']) {
      const env = await childEnvFor(raw);
      expect(env === undefined || !('DATA_DIR' in env)).toBe(true);
    }
  });
});

describe('Property 25: DATA_DIR reaches the MCP child only when configured', () => {
  // Feature: groundskeeper-backend, Property 25: DATA_DIR reaches the MCP child only when configured
  // **Validates: Requirements 3.11, 3.12**
  const blankArb = fc.constantFrom<string | undefined>(undefined, '', ' ', '\t', '  \t ');
  const valueArb = fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim() !== '');

  it('contains DATA_DIR equal to the trimmed value iff the value is non-blank', async () => {
    await fc.assert(
      fc.asyncProperty(fc.oneof(blankArb, valueArb), async (raw) => {
        const env = await childEnvFor(raw);
        const trimmed = raw?.trim();
        if (trimmed) {
          expect(env?.DATA_DIR).toBe(trimmed);
        } else {
          expect(env === undefined || !('DATA_DIR' in env)).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });
});
