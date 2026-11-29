import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { fitLabel, resolveLabelOverlaps } from './labelFitter';

describe('fitLabel', () => {
  it('shows the full label when it fits', () => {
    expect(fitLabel({ fullLabel: 'Herbs', itemSizePx: { width: 60, height: 30 }, charWidthPx: 6 })).toEqual({
      text: 'Herbs',
      fit: 'full',
    });
  });

  it('shortens when only a shorter label fits', () => {
    const r = fitLabel({ fullLabel: 'Herb bed', itemSizePx: { width: 30, height: 30 }, charWidthPx: 6 });
    expect(r.fit).toBe('shortened');
    expect(r.text).toBe('Herb…');
  });

  it('hides when nothing fits', () => {
    expect(fitLabel({ fullLabel: 'Herb bed', itemSizePx: { width: 6, height: 30 }, charWidthPx: 6 }).fit).toBe('hidden');
    expect(fitLabel({ fullLabel: 'Herb bed', itemSizePx: { width: 90, height: 5 }, charWidthPx: 6 }).fit).toBe('hidden');
  });

  it('is deterministic and never returns a shortened label longer than the full one', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 40 }),
        fc.double({ min: 0, max: 500, noNaN: true }),
        fc.double({ min: 0, max: 500, noNaN: true }),
        fc.double({ min: 1, max: 20, noNaN: true }),
        (fullLabel, width, height, charWidthPx) => {
          const input = { fullLabel, itemSizePx: { width, height }, charWidthPx };
          const a = fitLabel(input);
          expect(fitLabel(input)).toEqual(a);
          if (a.fit === 'shortened') expect(a.text.length).toBeLessThan(fullLabel.length);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('resolveLabelOverlaps', () => {
  const box = (x: number) => ({ x, y: 0, width: 10, height: 10 });

  it('hides the smaller item of two overlapping labels', () => {
    const hidden = resolveLabelOverlaps([
      { id: 'small', itemAreaPx: 10, boxPx: box(5) },
      { id: 'big', itemAreaPx: 100, boxPx: box(0) },
    ]);
    expect([...hidden]).toEqual(['small']);
  });

  it('hides nothing when labels only touch or are apart', () => {
    expect(
      resolveLabelOverlaps([
        { id: 'a', itemAreaPx: 1, boxPx: box(0) },
        { id: 'b', itemAreaPx: 2, boxPx: box(10) },
      ]).size,
    ).toBe(0);
  });
});
