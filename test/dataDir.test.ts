import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveDataDir } from '../src/dataDir.js';

// This file lives in <repositoryRoot>/test, and src/dataDir.ts in <repositoryRoot>/src.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('resolveDataDir', () => {
  it('defaults to <repositoryRoot>/data when DATA_DIR is unset', () => {
    expect(resolveDataDir({})).toBe(join(REPO_ROOT, 'data'));
  });

  it('treats a blank DATA_DIR as unset', () => {
    expect(resolveDataDir({ DATA_DIR: '' })).toBe(join(REPO_ROOT, 'data'));
    expect(resolveDataDir({ DATA_DIR: '   \t ' })).toBe(join(REPO_ROOT, 'data'));
  });

  it('resolves a relative DATA_DIR against the repository root', () => {
    expect(resolveDataDir({ DATA_DIR: 'designs' })).toBe(join(REPO_ROOT, 'designs'));
    expect(resolveDataDir({ DATA_DIR: ' ./nested/store ' })).toBe(join(REPO_ROOT, 'nested', 'store'));
  });

  it('uses an absolute DATA_DIR unchanged', () => {
    const abs = join(tmpdir(), 'hg-data');
    expect(resolveDataDir({ DATA_DIR: abs })).toBe(abs);
  });

  it('resolves the parent of dist when the module is dist/index.js', () => {
    const appRoot = resolve(tmpdir(), 'app');
    const url = pathToFileURL(join(appRoot, 'dist', 'index.js')).href;
    expect(resolveDataDir({}, url)).toBe(join(appRoot, 'data'));
  });

  it('does not use the current working directory', () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(join(tmpdir(), 'elsewhere'));
    expect(resolveDataDir({})).toBe(join(REPO_ROOT, 'data'));
    expect(resolveDataDir({ DATA_DIR: 'x' })).toBe(join(REPO_ROOT, 'x'));
    expect(cwd).not.toHaveBeenCalled();
  });
});

describe('Property 26: The MCP server\'s data folder does not depend on the working directory', () => {
  // Feature: groundskeeper-backend, Property 26: The MCP server's data folder does not depend on the working directory
  // **Validates: Requirements 3.9, 3.10**
  const segment = fc.stringMatching(/^[a-z0-9_-]{1,8}$/);
  const relative = fc.array(segment, { minLength: 1, maxLength: 3 }).map((p) => p.join('/'));
  const absolute = fc.array(segment, { minLength: 1, maxLength: 3 }).map((p) => resolve(tmpdir(), ...p));
  const blank = fc.constantFrom(undefined, '', ' ', '  \t ');
  const dataDirValue = fc.oneof(blank, relative, absolute);
  const cwdArb = fc.array(segment, { minLength: 1, maxLength: 3 }).map((p) => resolve(tmpdir(), ...p));

  it('matches the expected rule and is identical for any two working directories', () => {
    fc.assert(
      fc.property(dataDirValue, cwdArb, cwdArb, (value, cwdA, cwdB) => {
        const env = { DATA_DIR: value };
        const spy = vi.spyOn(process, 'cwd');
        spy.mockReturnValue(cwdA);
        const a = resolveDataDir(env);
        spy.mockReturnValue(cwdB);
        const b = resolveDataDir(env);
        spy.mockRestore();

        const trimmed = value?.trim();
        const expected = !trimmed
          ? join(REPO_ROOT, 'data')
          : isAbsolute(trimmed)
            ? trimmed
            : resolve(REPO_ROOT, trimmed);
        expect(a).toBe(expected);
        expect(b).toBe(a);
      }),
      { numRuns: 100 },
    );
  });
});
