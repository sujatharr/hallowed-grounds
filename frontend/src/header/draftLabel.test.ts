import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { draftLabel } from './draftLabel';

// Validates: Requirements 5.3, 5.7
// Feature: designer, Property 18: The Draft label follows the original's name, or falls back

const draft = { id: 'x2', name: 'Concept A', postcode: '4000', draftOf: 'x1' };
const original = { id: 'x1', name: 'My yard', postcode: '4000' };

describe('draftLabel', () => {
  it('shows "<name> (draft of <original name>)" when the original is loaded', () => {
    expect(draftLabel(draft, original)).toBe('Concept A (draft of My yard)');
  });

  it('falls back to the Draft\'s own name when the original is missing', () => {
    expect(draftLabel(draft, undefined)).toBe('Concept A');
  });

  it('shows the plain name for a design that is not a Draft', () => {
    expect(draftLabel(original, undefined)).toBe('My yard');
  });

  it('shows no suffix when the draft name already contains "draft"', () => {
    expect(draftLabel({ ...draft, name: 'My yard - low maintenance draft' }, original)).toBe(
      'My yard - low maintenance draft',
    );
  });

  it('keeps the suffix for a draft named "Patio idea"', () => {
    expect(draftLabel({ ...draft, name: 'Patio idea' }, original)).toBe('Patio idea (draft of My yard)');
  });

  it('follows the original name for any names', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), fc.string({ minLength: 1 }), (draftName, originalName) => {
        expect(draftLabel({ ...draft, name: draftName }, { ...original, name: originalName })).toBe(
          `${draftName} (draft of ${originalName})`,
        );
        expect(draftLabel({ ...draft, name: draftName }, undefined)).toBe(draftName);
      }),
      { numRuns: 20 },
    );
  });
});
