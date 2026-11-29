// Bug condition exploration (plan-visuals-polish task 1). Fails on unfixed code: groupWarnings.ts does not exist.
// Validates: Requirements 1.9, 2.9
import { describe, expect, it } from 'vitest';
import { groupWarnings } from './groupWarnings';
import type { Warning } from '../api/types';

const w = (over: Partial<Warning> = {}): Warning => ({
  plantId: 'lav',
  bedId: 'b1',
  kind: 'scorch',
  message: 'm',
  placementId: 'p1',
  ...over,
});

describe('groupWarnings', () => {
  it('returns [] for []', () => {
    expect(groupWarnings([])).toEqual([]);
  });

  it('gives one warning one group with count 1', () => {
    const a = w();
    expect(groupWarnings([a])).toEqual([{ first: a, count: 1 }]);
  });

  it('merges three identical warnings into one group of 3', () => {
    const a = w();
    const groups = groupWarnings([a, w(), w()]);
    expect(groups).toHaveLength(1);
    expect(groups[0].count).toBe(3);
    expect(groups[0].first).toBe(a);
  });

  it('splits on kind, bed and plant', () => {
    expect(groupWarnings([w(), w({ kind: 'sulk' })])).toHaveLength(2);
    expect(groupWarnings([w(), w({ bedId: 'b2' })])).toHaveLength(2);
    expect(groupWarnings([w(), w({ plantId: 'rose' })])).toHaveLength(2);
  });

  it('ignores placementId, message and detail, and keeps the earliest as first', () => {
    const a = w({ placementId: 'p1', message: 'one' });
    const b = w({ placementId: 'p2', message: 'two', detail: 'x' });
    const groups = groupWarnings([a, b]);
    expect(groups).toHaveLength(1);
    expect(groups[0].first).toBe(a);
    expect(groups[0].count).toBe(2);
  });

  it('keeps first-occurrence order', () => {
    const groups = groupWarnings([w({ kind: 'sulk' }), w(), w({ kind: 'sulk' })]);
    expect(groups.map((g) => g.first.kind)).toEqual(['sulk', 'scorch']);
    expect(groups.map((g) => g.count)).toEqual([2, 1]);
  });

  it('does not collide ids that contain separators', () => {
    const groups = groupWarnings([w({ plantId: 'a|b', bedId: 'c' }), w({ plantId: 'a', bedId: 'b|c' })]);
    expect(groups).toHaveLength(2);
    expect(groupWarnings([w({ plantId: 'a,b', bedId: 'c' }), w({ plantId: 'a', bedId: 'b,c' })])).toHaveLength(2);
  });

  it('does not mutate the input', () => {
    const input = [w(), w(), w({ kind: 'sulk' })];
    const copy = JSON.parse(JSON.stringify(input));
    groupWarnings(input);
    expect(input).toEqual(copy);
  });
});
