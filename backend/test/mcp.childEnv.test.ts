import { describe, expect, it } from 'vitest';

import { buildChildEnv } from '../src/mcp/childEnv.js';

const base = { PATH: '/bin', HOME: '/home/x' };

describe('buildChildEnv', () => {
  it('returns undefined when neither dataDir nor extraEnv is given', () => {
    expect(buildChildEnv(base, {})).toBeUndefined();
    expect(buildChildEnv(base, { dataDir: '  ', extraEnv: {} })).toBeUndefined();
  });

  it('adds DATA_DIR when only dataDir is given', () => {
    expect(buildChildEnv(base, { dataDir: '/data' })).toEqual({ ...base, DATA_DIR: '/data' });
  });

  it('adds extraEnv when only extraEnv is given', () => {
    expect(buildChildEnv(base, { extraEnv: { SEEDED: '1' } })).toEqual({ ...base, SEEDED: '1' });
  });

  it('combines both, with extraEnv applied last', () => {
    expect(
      buildChildEnv(base, { dataDir: '/data', extraEnv: { SEEDED: '1', DATA_DIR: '/other' } }),
    ).toEqual({ ...base, DATA_DIR: '/other', SEEDED: '1' });
  });
});
