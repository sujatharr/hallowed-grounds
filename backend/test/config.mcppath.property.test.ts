import { isAbsolute, resolve } from 'node:path';
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { DEFAULT_MCP_SERVER_PATH, loadConfig } from '../src/config.js';

const BACKEND_DIR = resolve(import.meta.dirname, '..');
// Non-existent env file so only the process env is used.
const NO_ENV_FILE = resolve(BACKEND_DIR, 'test', '__no_such_env_file__');

const nonEmpty = fc
  .string({ minLength: 1, maxLength: 40 })
  .filter((s) => !s.includes('\0') && s.trim() === s);

function resolveWith(value: string | undefined) {
  const env: NodeJS.ProcessEnv = { ANTHROPIC_API_KEY: 'k' };
  if (value !== undefined) env.MCP_SERVER_PATH = value;
  const result = loadConfig(env, NO_ENV_FILE);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.config.mcpServerPath;
}

describe('Property 5: MCP_SERVER_PATH resolution', () => {
  // Feature: groundskeeper-backend, Property 5: MCP_SERVER_PATH resolution
  // **Validates: Requirements 2.12, 2.13**
  it('keeps absolute paths, resolves relative ones against backend/', () => {
    fc.assert(
      fc.property(nonEmpty, (value) => {
        const actual = resolveWith(value);
        expect(actual).toBe(isAbsolute(value) ? value : resolve(BACKEND_DIR, value));
      }),
      { numRuns: 100 },
    );
  });

  it('keeps generated absolute paths unchanged', () => {
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[A-Za-z0-9_-]{1,10}$/), { minLength: 1, maxLength: 4 }),
        (segs) => {
          const abs = resolve(BACKEND_DIR, '..', ...segs);
          expect(resolveWith(abs)).toBe(abs);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('defaults to ../dist/index.js against backend/ when unset or empty', () => {
    fc.assert(
      fc.property(fc.constantFrom<string | undefined>(undefined, ''), (value) => {
        expect(resolveWith(value)).toBe(resolve(BACKEND_DIR, DEFAULT_MCP_SERVER_PATH));
        expect(resolveWith(value)).toBe(resolve(BACKEND_DIR, '../dist/index.js'));
      }),
      { numRuns: 100 },
    );
  });
});
