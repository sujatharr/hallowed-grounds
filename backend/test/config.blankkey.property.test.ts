import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';

const WS_CHARS = [' ', '\t', '\n', '\r', '\v', '\f', '\u00a0', '\u2003', '\u3000', '\ufeff'];
const blank = fc.array(fc.constantFrom(...WS_CHARS), { maxLength: 12 }).map((a) => a.join(''));
// Env_File values cannot contain line breaks; keep to in-line whitespace there.
const inlineBlank = fc
  .array(fc.constantFrom(' ', '\t', '\u00a0', '\u2003'), { maxLength: 12 })
  .map((a) => a.join(''));

type Case =
  | { kind: 'missing' }
  | { kind: 'env'; value: string }
  | { kind: 'file'; value: string }
  | { kind: 'envOverFile'; envValue: string; fileValue: string };

const caseArb: fc.Arbitrary<Case> = fc.oneof(
  fc.constant<Case>({ kind: 'missing' }),
  blank.map<Case>((value) => ({ kind: 'env', value })),
  inlineBlank.map<Case>((value) => ({ kind: 'file', value })),
  fc
    .record({ envValue: blank, fileValue: fc.stringMatching(/^[A-Za-z0-9]{1,12}$/) })
    .map<Case>((r) => ({ kind: 'envOverFile', ...r })),
);

describe('Property 4: Blank ANTHROPIC_API_KEY is rejected by name', () => {
  // Feature: groundskeeper-backend, Property 4: Blank ANTHROPIC_API_KEY is rejected by name
  // **Validates: Requirements 2.14**
  it('fails naming ANTHROPIC_API_KEY when it is missing, empty or whitespace-only', () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        const dir = mkdtempSync(join(tmpdir(), 'cfg-blank-'));
        try {
          const envFile = join(dir, '.env');
          const env: NodeJS.ProcessEnv = {};
          if (c.kind === 'env') env.ANTHROPIC_API_KEY = c.value;
          if (c.kind === 'envOverFile') env.ANTHROPIC_API_KEY = c.envValue;
          if (c.kind === 'file') writeFileSync(envFile, `ANTHROPIC_API_KEY=${c.value}\n`);
          if (c.kind === 'envOverFile') writeFileSync(envFile, `ANTHROPIC_API_KEY=${c.fileValue}\n`);

          const result = loadConfig(env, envFile);
          expect(result.ok).toBe(false);
          if (!result.ok) expect(result.error).toContain('ANTHROPIC_API_KEY');
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }),
      { numRuns: 100 },
    );
  });
});
