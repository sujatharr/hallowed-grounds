// Bug condition exploration (plan-visuals-polish task 1). Fails on unfixed code: bedLabel.ts does not exist.
// Validates: Requirements 1.5, 2.5
import { describe, expect, it } from 'vitest';
import { bedLabelAnchor } from './bedLabel';
import type { Point } from '../api/types';

describe('bedLabelAnchor', () => {
  it('returns the page top-left corner of a rectangle (min x, max y; y is up)', () => {
    const rect: Point[] = [
      [2, 3],
      [8, 3],
      [8, 7],
      [2, 7],
    ];
    expect(bedLabelAnchor(rect)).toEqual([2, 7]);
  });

  it('returns null for fewer than 3 points', () => {
    expect(bedLabelAnchor([])).toBeNull();
    expect(bedLabelAnchor([[1, 1]])).toBeNull();
    expect(
      bedLabelAnchor([
        [1, 1],
        [2, 2],
      ]),
    ).toBeNull();
  });
});
