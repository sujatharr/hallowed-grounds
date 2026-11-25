import { join } from 'node:path';
import { tmpdir } from 'node:os';
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { DEFAULT_PORT, loadConfig } from '../src/config.js';

// A path that does not exist, so only the supplied env is consulted.
const NO_ENV_FILE = join(tmpdir(), 'groundskeeper-no-such-dir', '.env');

describe('Property 2: Valid PORT strings parse to the same integer', () => {
  // Feature: groundskeeper-backend, Property 2: Valid PORT strings parse to the same integer
  // **Validates: Requirements 2.7, 2.8**
  it('parses any decimal string for 1..65535 to that integer', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 65535 }), (n) => {
        const result = loadConfig({ PORT: String(n), ANTHROPIC_API_KEY: 'k' }, NO_ENV_FILE);
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.config.port).toBe(n);
      }),
      { numRuns: 100 },
    );
  });

  it('defaults to 3000 when PORT is unset or empty', () => {
    fc.assert(
      fc.property(fc.constantFrom<string | undefined>(undefined, ''), (raw) => {
        const result = loadConfig({ PORT: raw, ANTHROPIC_API_KEY: 'k' }, NO_ENV_FILE);
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.config.port).toBe(DEFAULT_PORT);
      }),
      { numRuns: 100 },
    );
  });
});
