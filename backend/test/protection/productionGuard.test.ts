// Feature: demo-protection. Unit tests for the production start guard.
// **Validates: Requirements 4.7, 4.8, 5.11**
import { describe, expect, it } from 'vitest';
import { assertProductionProtected, loadProtectionConfig } from '../../src/protection/config.js';

function check(env: Record<string, string | undefined>): string | undefined {
  return assertProductionProtected(env, loadProtectionConfig(env));
}

describe('assertProductionProtected', () => {
  it('returns an error naming DEMO_ACCESS_CODE in production with no code', () => {
    const msg = check({ NODE_ENV: 'production' });
    expect(typeof msg).toBe('string');
    expect(msg).toContain('DEMO_ACCESS_CODE');
  });

  it('returns undefined in production with a code', () => {
    expect(check({ NODE_ENV: 'production', DEMO_ACCESS_CODE: 'x' })).toBeUndefined();
  });

  it('accepts NODE_ENV=production with the code "x"', () => {
    expect(check({ NODE_ENV: 'production', DEMO_ACCESS_CODE: 'x' })).toBeUndefined();
  });

  it.each([undefined, 'development', 'test'])(
    'returns undefined with NODE_ENV %j and no code',
    (nodeEnv) => {
      expect(check({ NODE_ENV: nodeEnv })).toBeUndefined();
    },
  );

  it.each(['', '   ', '\t'])('treats a blank code %j as missing in production', (code) => {
    const msg = check({ NODE_ENV: 'production', DEMO_ACCESS_CODE: code });
    expect(msg).toContain('DEMO_ACCESS_CODE');
  });

  it('does not put any env value in the message', () => {
    const msg = check({ NODE_ENV: 'production', DEMO_ACCESS_CODE: '  ', OTHER: 'secret-value' });
    expect(msg).not.toContain('secret-value');
  });
});
