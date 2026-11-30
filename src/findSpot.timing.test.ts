/**
 * Records how long a find_spot call takes on My yard. There is deliberately no assertion on the
 * time: wall-clock limits are flaky on Windows. Read the logged line when running this file alone.
 *
 * Feature: designer-polish. Requirements 2.23, 2.24.
 */
import { describe, expect, it } from 'vitest';
import { FIND_SPOT_SUN_CELL, findSpot } from './findSpot.js';
import { myYard } from './fixtures/myYard.js';

describe('find_spot timing on My yard (logged, not asserted)', () => {
  it('logs the elapsed time of cold and warm calls', () => {
    const runs: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      // The second house is the bedroom room, whatever its name is.
      const room = myYard.structures.filter((s) => s.type === 'house')[1]!;
      const r = findSpot(myYard, { width: 3, depth: 3, nearId: room.id, minWinterHours: 4 }, 2025);
      runs.push(performance.now() - t0);
      expect(r.ok).toBe(true);
    }
    console.log(
      `FIND_SPOT_TIMING sunCell=${FIND_SPOT_SUN_CELL} m calls(ms)=${runs.map((n) => n.toFixed(0)).join(', ')}`,
    );
  });
});
