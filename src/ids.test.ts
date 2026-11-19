import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { DESIGN_ID_PATTERN, isValidDesignId, newDesignId } from './ids.js';

const VALID = '123e4567-e89b-42d3-a456-426614174000';

describe('isValidDesignId', () => {
  it('accepts a lowercase v4 UUID', () => {
    expect(isValidDesignId(VALID)).toBe(true);
  });

  it.each([
    ['parent traversal', '../x'],
    ['windows parent traversal', '..\\x'],
    ['posix absolute path', '/etc/passwd'],
    ['windows rooted path', '\\windows\\x'],
    ['drive letter backslash', 'C:\\x'],
    ['drive letter slash', 'C:/x'],
    ['NUL byte suffix', VALID + '\0'],
    ['NUL byte embedded', VALID.slice(0, 10) + '\0' + VALID.slice(11)],
    ['empty string', ''],
    ['non-UUID string', 'not-a-uuid'],
    ['non-v4 UUID (v1)', '123e4567-e89b-12d3-a456-426614174000'],
    ['bad variant', '123e4567-e89b-42d3-c456-426614174000'],
    ['uppercase UUID', VALID.toUpperCase()],
    ['trailing newline', VALID + '\n'],
  ])('rejects %s', (_label, value) => {
    expect(isValidDesignId(value)).toBe(false);
  });

  it('rejects non-string values', () => {
    for (const v of [undefined, null, 42, {}, [VALID]]) {
      expect(isValidDesignId(v)).toBe(false);
    }
  });
});

describe('design ID properties', () => {
  // Feature: hallowed-grounds-mcp-server, Property 18: Invalid design IDs never reach the filesystem
  // **Validates: Requirements 1.5, 1.6, 12.1, 12.2**
  it('Feature: hallowed-grounds-mcp-server, Property 18: generated IDs are valid', () => {
    fc.assert(
      fc.property(fc.constant(null), () => isValidDesignId(newDesignId())),
      { numRuns: 100 },
    );
  });

  it('Feature: hallowed-grounds-mcp-server, Property 18: strings not matching the v4 pattern are rejected', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.string(), fc.string({ unit: 'binary' }), fc.uuid().map((u) => u.toUpperCase())),
        (s) => {
          fc.pre(!DESIGN_ID_PATTERN.test(s));
          return isValidDesignId(s) === false;
        },
      ),
      { numRuns: 200 },
    );
  });
});
