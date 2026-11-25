import { join } from 'node:path';
import { tmpdir } from 'node:os';
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';

/** True when the string is a plain decimal integer from 1 to 65535. */
const isValidPort = (s: string): boolean => /^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= 65535;

const invalidPort = fc
  .oneof(
    fc.string({ minLength: 1, maxLength: 12 }), // arbitrary text, incl. whitespace-only
    fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,8}$/), // non-numeric
    fc.integer({ min: 65536, max: 2_000_000_000 }).map(String), // too large
    fc.integer({ min: -2_000_000_000, max: -1 }).map(String), // negative
    fc.constant('0'),
    fc
      .tuple(fc.integer({ min: 0, max: 70000 }), fc.integer({ min: 0, max: 999 }))
      .map(([a, b]) => `${a}.${b}`), // fractional
  )
  .filter((s) => s.length > 0 && !isValidPort(s));

describe('Property 3: Invalid PORT values are rejected by name', () => {
  // Feature: groundskeeper-backend, Property 3: Invalid PORT values are rejected by name
  // **Validates: Requirements 2.9**
  it('returns a failure naming PORT for any non-empty string that is not an integer 1..65535', () => {
    // Nonexistent env file so only the generated environment is used.
    const noEnvFile = join(tmpdir(), 'hallowed-grounds-no-such-dir', '.env');
    fc.assert(
      fc.property(invalidPort, (port) => {
        const result = loadConfig({ PORT: port, ANTHROPIC_API_KEY: 'test-key' }, noEnvFile);
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toContain('PORT');
      }),
      { numRuns: 100 },
    );
  });
});
