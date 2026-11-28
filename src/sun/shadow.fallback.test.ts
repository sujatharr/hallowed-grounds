import { describe, expect, it, vi } from 'vitest';
import type { Point } from '../types.js';

vi.mock('polygon-clipping', () => ({
  default: {
    union: () => {
      throw new Error('boom: degenerate ring');
    },
  },
}));

import { shadowPolygon } from './shadow.js';

describe('shadowPolygon convex hull fallback', () => {
  it('logs a warning to stderr and returns the hull when the union throws', () => {
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const house: Point[] = [[0, 0], [10, 0], [10, 8], [0, 8]];
    const result = shadowPolygon(
      house,
      0.1,
      { minutesFromMidnight: 720, altitudeDeg: 1, azimuthDeg: 180, sunUp: true },
      0,
    );
    expect(result.length).toBeGreaterThanOrEqual(3);
    const ys = result.map((p) => p[1]);
    expect(Math.max(...ys)).toBeGreaterThan(8);
    expect(Math.min(...ys)).toBeCloseTo(0, 6);

    expect(write).toHaveBeenCalledTimes(1);
    const msg = String(write.mock.calls[0]![0]);
    expect(msg).toContain('union failed');
    expect(msg).toContain('convex hull fallback');
    expect(msg).toContain('boom: degenerate ring');
    expect(stdout).not.toHaveBeenCalled();
    write.mockRestore();
    stdout.mockRestore();
  });
});
