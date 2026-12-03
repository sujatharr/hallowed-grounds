import { describe, expect, it } from 'vitest';
import { LABEL_HEIGHT_PX, LABEL_PAD_PX, SKULL_SIZE_PX, labelRect, rectsOverlap, skullRect } from './labelLayout';

describe('screen rectangles for labels and skulls', () => {
  it('puts a label above and centred on its anchor, as wide as its text plus padding', () => {
    const r = labelRect(100, 50, 'Lawn');
    const width = 4 * 7 + 2 * LABEL_PAD_PX;
    expect(r.right - r.left).toBeCloseTo(width);
    expect((r.left + r.right) / 2).toBeCloseTo(100);
    expect(r.bottom).toBe(50);
    expect(r.bottom - r.top).toBe(LABEL_HEIGHT_PX);
  });

  it('puts a skull above and centred on its anchor', () => {
    const r = skullRect(100, 50);
    expect(r.right - r.left).toBe(SKULL_SIZE_PX);
    expect(r.bottom - r.top).toBe(SKULL_SIZE_PX);
    expect((r.left + r.right) / 2).toBe(100);
    expect(r.bottom).toBe(50);
  });

  it('detects overlap, and treats touching edges and gaps as clear', () => {
    const a = { left: 0, top: 0, right: 10, bottom: 10 };
    expect(rectsOverlap(a, { left: 5, top: 5, right: 15, bottom: 15 })).toBe(true);
    expect(rectsOverlap(a, { left: 2, top: 2, right: 4, bottom: 4 })).toBe(true);
    expect(rectsOverlap(a, { left: 10, top: 0, right: 20, bottom: 10 })).toBe(false);
    expect(rectsOverlap(a, { left: 0, top: 11, right: 10, bottom: 20 })).toBe(false);
  });
});
