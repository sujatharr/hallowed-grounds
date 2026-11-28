import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_CLAUDE_MODEL,
  DEFAULT_MCP_SERVER_PATH,
  DEFAULT_PORT,
  DEFAULT_TOOL_ALLOWLIST,
  loadConfig,
} from '../src/config.js';

const word = fc.stringMatching(/^[A-Za-z0-9_-]{1,12}$/);
const portStr = fc.integer({ min: 1, max: 65535 }).map(String);
const absPath = fc
  .array(word, { minLength: 1, maxLength: 3 })
  .map((segs) => resolve(tmpdir(), ...segs));
const allowlist = fc.array(word, { minLength: 1, maxLength: 4 }).map((a) => a.join(','));

type Source = 'file' | 'env' | 'both' | 'none';
const source = fc.constantFrom<Source>('file', 'env', 'both', 'none');

/** Generates, per key, a source selector plus a file value and an env value. */
function keySpec(values: fc.Arbitrary<string>, allowNone: boolean) {
  return fc.record({
    src: allowNone ? source : fc.constantFrom<Source>('file', 'env', 'both'),
    fileVal: values,
    envVal: values,
  });
}

const specArb = fc.record({
  CLAUDE_MODEL: keySpec(word, true),
  MCP_SERVER_PATH: keySpec(absPath, true),
  PORT: keySpec(portStr, true),
  ANTHROPIC_API_KEY: keySpec(word, false),
  CLAUDE_TOOL_ALLOWLIST: keySpec(allowlist, true),
});

describe('Property 1: Config precedence', () => {
  // Feature: groundskeeper-backend, Property 1: Config precedence — process environment wins over Env_File
  // **Validates: Requirements 2.3, 2.4**
  it('uses process env over Env_File, and the single source otherwise', () => {
    fc.assert(
      fc.property(specArb, (spec) => {
        const dir = mkdtempSync(join(tmpdir(), 'cfg-prec-'));
        try {
          const fileEntries: Record<string, string> = {};
          const env: NodeJS.ProcessEnv = {};
          const effective: Record<string, string | undefined> = {};
          for (const [k, s] of Object.entries(spec)) {
            if (s.src === 'file' || s.src === 'both') fileEntries[k] = s.fileVal;
            if (s.src === 'env' || s.src === 'both') env[k] = s.envVal;
            effective[k] = s.src === 'none' ? undefined : s.src === 'file' ? s.fileVal : s.envVal;
          }
          const envFile = join(dir, '.env');
          writeFileSync(
            envFile,
            Object.entries(fileEntries)
              .map(([k, v]) => `${k}=${v}`)
              .join('\n'),
          );

          const result = loadConfig(env, envFile);
          expect(result.ok).toBe(true);
          if (!result.ok) return;
          const c = result.config;

          expect(c.anthropicApiKey).toBe(effective.ANTHROPIC_API_KEY);
          expect(c.claudeModel).toBe(effective.CLAUDE_MODEL ?? DEFAULT_CLAUDE_MODEL);
          expect(c.port).toBe(effective.PORT === undefined ? DEFAULT_PORT : Number(effective.PORT));
          // Generated MCP paths are absolute, so they pass through unchanged.
          if (effective.MCP_SERVER_PATH !== undefined) {
            expect(c.mcpServerPath).toBe(effective.MCP_SERVER_PATH);
          } else {
            expect(c.mcpServerPath).toBe(resolve(import.meta.dirname, '..', DEFAULT_MCP_SERVER_PATH));
          }
          expect(c.toolAllowlist).toEqual(
            effective.CLAUDE_TOOL_ALLOWLIST === undefined
              ? [...DEFAULT_TOOL_ALLOWLIST]
              : effective.CLAUDE_TOOL_ALLOWLIST.split(','),
          );
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }),
      { numRuns: 100 },
    );
  }, 30_000);
});
