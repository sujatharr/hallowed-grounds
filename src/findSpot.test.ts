/**
 * Unit tests for find_spot (designer-polish task 5).
 *
 * Feature: designer-polish
 * **Validates: Requirements 2.1 to 2.6, 2.8, 2.15 to 2.19, 14.1 to 14.3, 14.6**
 */
import { describe, expect, it } from 'vitest';
import { findSpot } from './findSpot.js';
import type { Candidate, FindSpotResult } from './findSpot.js';
import type { Design, Point } from './types.js';

const YEAR = 2025;
const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A 12 x 12 m lot with a tall house on the north (top) side, a window, and two areas. */
function design(over: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'Spot',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 12, 12),
    structures: [{ id: 'house', name: 'House', type: 'house', polygon: rect(0, 9, 12, 12), height: 8 }],
    beds: [],
    plantPlacements: [],
    windows: [{ id: 'win', name: 'South window', structureId: 'house', position: [6, 9], facing: 'south' }],
    areas: [
      { id: 'a-left', name: 'left_side', x: 0, y: 0, width: 4, depth: 9 },
      { id: 'a-right', name: 'right_side', x: 8, y: 0, width: 4, depth: 9 },
    ],
    ...over,
  };
}

function candidates(r: FindSpotResult): Candidate[] {
  if (!r.ok) throw new Error(`expected ok, got ${r.kind}: ${r.message}`);
  return r.candidates;
}

describe('findSpot results', () => {
  it('returns at most 3 candidates by default', () => {
    const c = candidates(findSpot(design(), { width: 2, depth: 2 }, YEAR));
    expect(c.length).toBe(3);
  });

  it('returns at most `limit` candidates', () => {
    expect(candidates(findSpot(design(), { width: 2, depth: 2, limit: 1 }, YEAR)).length).toBe(1);
    expect(candidates(findSpot(design(), { width: 2, depth: 2, limit: 5 }, YEAR)).length).toBeLessThanOrEqual(5);
  });

  it('gives each candidate every field, with the requested size for rotation 0', () => {
    const c = candidates(findSpot(design(), { width: 3, depth: 2, limit: 4 }, YEAR));
    for (const k of c) {
      expect(Object.keys(k).sort()).toEqual(
        ['depth', 'distanceToNear', 'meanSummerHours', 'meanWinterHours', 'rotation', 'width', 'x', 'y'].sort(),
      );
      expect([0, 90]).toContain(k.rotation);
      if (k.rotation === 0) expect([k.width, k.depth]).toEqual([3, 2]);
      else expect([k.width, k.depth]).toEqual([2, 3]);
    }
  });

  it('uses rotation 90 with the footprint swapped when only that way fits', () => {
    // A 3 m wide, 9 m deep free strip: a 6 x 2 request fits only as 2 wide by 6 deep.
    const narrow = design({
      lotBoundary: rect(0, 0, 3, 9),
      structures: [],
      windows: [],
      areas: [],
    });
    const c = candidates(findSpot(narrow, { width: 6, depth: 2 }, YEAR));
    expect(c.length).toBeGreaterThan(0);
    for (const k of c) {
      expect(k.rotation).toBe(90);
      expect([k.width, k.depth]).toEqual([2, 6]);
    }
  });

  it('keeps every candidate inside the lot, outside the house, and never undersized', () => {
    const d = design();
    for (const k of candidates(findSpot(d, { width: 3, depth: 3, limit: 10 }, YEAR))) {
      expect(k.x).toBeGreaterThanOrEqual(0);
      expect(k.y).toBeGreaterThanOrEqual(0);
      expect(k.x + k.width).toBeLessThanOrEqual(12 + 1e-9);
      expect(k.y + k.depth).toBeLessThanOrEqual(9 + 1e-9); // house starts at y = 9
      expect(k.width).toBeGreaterThanOrEqual(3 - 0.001);
      expect(k.depth).toBeGreaterThanOrEqual(3 - 0.001);
    }
  });

  it('keeps candidates inside the named Area, by name and by id', () => {
    for (const area of ['left_side', 'a-left']) {
      const c = candidates(findSpot(design(), { width: 2, depth: 2, area, limit: 6 }, YEAR));
      expect(c.length).toBeGreaterThan(0);
      for (const k of c) {
        expect(k.x).toBeGreaterThanOrEqual(0);
        expect(k.x + k.width).toBeLessThanOrEqual(4 + 1e-9);
        expect(k.y + k.depth).toBeLessThanOrEqual(9 + 1e-9);
      }
    }
  });

  it('avoids beds and kept items', () => {
    const d = design({
      beds: [{ id: 'bed', name: 'Bed', polygon: rect(0, 0, 12, 4), surface: 'mulch' }],
      trees: [{ id: 't', name: 'Palm', position: [6, 6.5], height: 3, spread: 3, kind: 'palm', castsShade: true, keep: true }],
    });
    for (const k of candidates(findSpot(d, { width: 2, depth: 2, limit: 8 }, YEAR))) {
      expect(k.y).toBeGreaterThanOrEqual(4 - 1e-9); // above the bed
      const cx = Math.max(k.x - 6, 0, 6 - (k.x + k.width));
      const cy = Math.max(k.y - 6.5, 0, 6.5 - (k.y + k.depth));
      expect(Math.hypot(cx, cy)).toBeGreaterThanOrEqual(1.5 - 1e-9); // outside the kept canopy
    }
  });

  it('stays 0.9 m out of a pool fence', () => {
    const d = design({
      structures: [
        { id: 'pool', name: 'Pool', type: 'pool', polygon: rect(4, 3, 8, 6) },
        { id: 'fence', name: 'Fence', type: 'pool_fence', polygon: rect(3.5, 2.5, 8.5, 6.5) },
      ],
      windows: [],
      areas: [],
    });
    for (const k of candidates(findSpot(d, { width: 2, depth: 2, limit: 10 }, YEAR))) {
      const dx = Math.max(3.5 - (k.x + k.width), k.x - 8.5, 0);
      const dy = Math.max(2.5 - (k.y + k.depth), k.y - 6.5, 0);
      expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(0.9 - 1e-6);
    }
  });
});

describe('findSpot ranking inputs', () => {
  it('sets distanceToNear to null without near_id', () => {
    for (const k of candidates(findSpot(design(), { width: 2, depth: 2 }, YEAR))) {
      expect(k.distanceToNear).toBeNull();
    }
  });

  it('puts the candidate nearest a structure first (within the 0.5 m step)', () => {
    const c = candidates(findSpot(design(), { width: 2, depth: 2, nearId: 'house', limit: 3 }, YEAR));
    expect(c[0]!.distanceToNear).not.toBeNull();
    for (const k of c) expect(c[0]!.distanceToNear!).toBeLessThanOrEqual(k.distanceToNear! + 0.5);
    expect(c[0]!.distanceToNear!).toBeLessThanOrEqual(0.5);
  });

  it('accepts a window id and measures from its point', () => {
    const c = candidates(findSpot(design(), { width: 2, depth: 2, nearId: 'win', limit: 3 }, YEAR));
    expect(c[0]!.distanceToNear!).toBeLessThanOrEqual(0.5);
  });

  it('accepts an Area by id and by name', () => {
    for (const nearId of ['a-right', 'right_side']) {
      const c = candidates(findSpot(design(), { width: 2, depth: 2, nearId, limit: 3 }, YEAR));
      expect(c[0]!.distanceToNear).toBe(0);
      expect(c[0]!.x).toBeGreaterThanOrEqual(8 - 1e-9);
    }
  });

  it('lists candidates that meet the sun minimum before those that do not', () => {
    const all = candidates(findSpot(design(), { width: 2, depth: 2, limit: 60 }, YEAR));
    const best = Math.max(...all.map((k) => k.meanWinterHours));
    const worst = Math.min(...all.map((k) => k.meanWinterHours));
    expect(best).toBeGreaterThan(worst); // the house shades part of the lot
    const min = (best + worst) / 2;
    const ranked = candidates(findSpot(design(), { width: 2, depth: 2, minWinterHours: min, limit: 60 }, YEAR));
    const flags = ranked.map((k) => k.meanWinterHours >= min);
    const firstFail = flags.indexOf(false);
    if (firstFail >= 0) expect(flags.slice(firstFail).every((f) => !f)).toBe(true);
    expect(flags[0]).toBe(true);
  });

  it('still returns the best spots, with a reason, when none meets the minimum', () => {
    const r = findSpot(design(), { width: 2, depth: 2, minWinterHours: 99 }, YEAR);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.candidates.length).toBeGreaterThan(0);
      expect(r.reason).toMatch(/sun minimums/);
    }
  });

  it('gives the same answer for the same input', () => {
    const a = findSpot(design(), { width: 3, depth: 2, nearId: 'house' }, YEAR);
    const b = findSpot(design(), { width: 3, depth: 2, nearId: 'house' }, YEAR);
    expect(a).toEqual(b);
  });

  it('does not change the design', () => {
    const d = design();
    const copy = JSON.parse(JSON.stringify(d)) as Design;
    findSpot(d, { width: 3, depth: 3, nearId: 'house' }, YEAR);
    expect(d).toEqual(copy);
  });
});

describe('findSpot with no room', () => {
  it('returns an empty list and a reason that names the requested size', () => {
    const r = findSpot(design(), { width: 20, depth: 20 }, YEAR);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.candidates).toEqual([]);
      expect(r.reason).toContain('20 m by 20 m');
    }
  });

  it('names the Area in the reason when one was given', () => {
    const r = findSpot(design(), { width: 6, depth: 6, area: 'left_side' }, YEAR);
    expect(r.ok && r.candidates.length).toBe(0);
    if (r.ok) expect(r.reason).toContain('left_side');
  });
});

describe('findSpot errors', () => {
  const fail = (r: FindSpotResult): { kind: string; message: string } => {
    if (r.ok) throw new Error('expected an error');
    return r;
  };

  it('rejects a bad width, depth or limit and names the input', () => {
    expect(fail(findSpot(design(), { width: 0, depth: 2 }, YEAR)).message).toMatch(/^width/);
    expect(fail(findSpot(design(), { width: 2, depth: -1 }, YEAR)).message).toMatch(/^depth/);
    expect(fail(findSpot(design(), { width: Number.NaN, depth: 2 }, YEAR)).message).toMatch(/^width/);
    expect(fail(findSpot(design(), { width: 2, depth: 2, limit: 0 }, YEAR)).message).toMatch(/^limit/);
    expect(fail(findSpot(design(), { width: 2, depth: 2, limit: 1.5 }, YEAR)).message).toMatch(/^limit/);
    expect(fail(findSpot(design(), { width: 2, depth: 2, minWinterHours: -1 }, YEAR)).message).toMatch(/^min_winter_hours/);
  });

  it('rejects an unknown area and lists the valid ones', () => {
    const e = fail(findSpot(design(), { width: 2, depth: 2, area: 'nowhere' }, YEAR));
    expect(e.kind).toBe('unknown_area');
    expect(e.message).toContain('left_side');
    expect(e.message).toContain('right_side');
  });

  it('rejects an unknown near_id and lists the valid ones', () => {
    const e = fail(findSpot(design(), { width: 2, depth: 2, nearId: 'nothing' }, YEAR));
    expect(e.kind).toBe('unknown_near');
    expect(e.message).toContain('House');
    expect(e.message).toContain('South window');
    expect(e.message).toContain('left_side');
  });
});
