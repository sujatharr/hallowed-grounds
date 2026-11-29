import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { toolLabel } from './toolLabel';

// Feature: haunted-ui, Property 24: toolLabel is total and deterministic
// **Validates: Requirements 28.4, 28.5**
describe('toolLabel totality', () => {
  const special = fc.constantFrom('', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf');

  it('never throws, returns a non-empty string, and is deterministic', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.string({ unit: 'binary' }), special), (s) => {
        const a = toolLabel(s);
        const b = toolLabel(s);
        expect(typeof a).toBe('string');
        expect(a.length).toBeGreaterThan(0);
        expect(a).toBe(b);
      }),
      { numRuns: 100 },
    );
  });
});
