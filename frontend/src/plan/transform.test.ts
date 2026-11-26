import { describe, expect, it } from 'vitest';
import { createPlanTransform } from './transform';

const panel = { width: 800, height: 600 };
const margin = 20;

function build(box = { minX: 0, minY: 0, width: 10, height: 20 }) {
  const out = createPlanTransform(box, panel, margin);
  if (!out.ok) throw new Error(out.error);
  return out.value;
}

describe('createPlanTransform', () => {
  it('maps plan (0,0) to the bottom-left of the fitted lot', () => {
    const t = build();
    const offsetX = (panel.width - t.scale * 10) / 2;
    const offsetY = (panel.height - t.scale * 20) / 2;
    const [x, y] = t.toScreen([0, 0]);
    expect(x).toBeCloseTo(offsetX, 9);
    expect(y).toBeCloseTo(offsetY + t.scale * 20, 9);
  });

  it('maps a larger plan y to a smaller screen y', () => {
    const t = build();
    expect(t.toScreen([0, 15])[1]).toBeLessThan(t.toScreen([0, 5])[1]);
  });

  it('keeps the whole lot inside the panel minus the margin', () => {
    const t = build();
    for (const p of [[0, 0], [10, 0], [0, 20], [10, 20]] as [number, number][]) {
      const [x, y] = t.toScreen(p);
      expect(x).toBeGreaterThanOrEqual(margin - 1e-9);
      expect(x).toBeLessThanOrEqual(panel.width - margin + 1e-9);
      expect(y).toBeGreaterThanOrEqual(margin - 1e-9);
      expect(y).toBeLessThanOrEqual(panel.height - margin + 1e-9);
    }
  });

  it('returns an error for a zero-width box', () => {
    const out = createPlanTransform({ minX: 0, minY: 0, width: 0, height: 10 }, panel, margin);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error.length).toBeGreaterThan(0);
  });

  it('returns an error when the margin is larger than the panel allows', () => {
    const out = createPlanTransform(
      { minX: 0, minY: 0, width: 10, height: 10 },
      { width: 100, height: 100 },
      60,
    );
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error.length).toBeGreaterThan(0);
  });
});
