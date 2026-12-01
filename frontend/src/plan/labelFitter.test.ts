import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { fitLabel, placeOutsideLabel, resolveLabelOverlaps } from './labelFitter';

describe('fitLabel', () => {
  it('shows the full label when it fits', () => {
    expect(fitLabel({ fullLabel: 'Herbs', itemSizePx: { width: 60, height: 30 }, charWidthPx: 6 })).toEqual({
      fit: 'full',
    });
  });

  it('goes outside, without truncating, when the full label does not fit inside', () => {
    const r = fitLabel({ fullLabel: 'Herb bed', itemSizePx: { width: 30, height: 30 }, charWidthPx: 6 });
    expect(r).toEqual({ fit: 'outside' });
    expect(fitLabel({ fullLabel: 'Herb bed', itemSizePx: { width: 6, height: 30 }, charWidthPx: 6 }).fit).toBe('outside');
    expect(fitLabel({ fullLabel: 'Herb bed', itemSizePx: { width: 90, height: 5 }, charWidthPx: 6 }).fit).toBe('outside');
  });

  it('hides only when the item size is zero or not finite', () => {
    expect(fitLabel({ fullLabel: 'Herb bed', itemSizePx: { width: 0, height: 30 }, charWidthPx: 6 }).fit).toBe('hidden');
    expect(fitLabel({ fullLabel: 'Herb bed', itemSizePx: { width: NaN, height: 30 }, charWidthPx: 6 }).fit).toBe('hidden');
  });

  it('is deterministic and never returns text', () => {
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
          expect(Object.keys(a)).toEqual(['fit']);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('placeOutsideLabel', () => {
  // "Herb" at 6 px per character is 24 px wide and 12 px high.
  const base = { id: 'x', fullLabel: 'Herb', charWidthPx: 6 };

  it('puts the label above the top-left corner when it fits there', () => {
    const r = placeOutsideLabel({
      ...base,
      shapeBoxPx: { x: 10, y: 50, width: 20, height: 20 },
      panelSizePx: { width: 200, height: 200 },
    })!;
    expect(r.boxPx).toEqual({ x: 10, y: 36, width: 24, height: 12 });
    expect(r.textPx).toEqual({ x: 10, y: 36 });
    expect(r.leaderPx).toBeUndefined();
  });

  it('puts the label left of the top-left corner when above is out of the panel', () => {
    const r = placeOutsideLabel({
      ...base,
      shapeBoxPx: { x: 40, y: 5, width: 20, height: 20 },
      panelSizePx: { width: 200, height: 200 },
    })!;
    expect(r.boxPx).toEqual({ x: 14, y: 5, width: 24, height: 12 });
    expect(r.leaderPx).toBeUndefined();
  });

  it('puts the label above the centre with a leader line when above and left are blocked', () => {
    const r = placeOutsideLabel({
      ...base,
      shapeBoxPx: { x: 20, y: 50, width: 10, height: 10 },
      panelSizePx: { width: 40, height: 200 },
    })!;
    expect(r.boxPx).toEqual({ x: 13, y: 32, width: 24, height: 12 });
    expect(r.leaderPx).toEqual({ fromPx: { x: 25, y: 44 }, toPx: { x: 25, y: 50 } });
  });

  it('returns null for a 1x1 panel', () => {
    expect(
      placeOutsideLabel({
        ...base,
        shapeBoxPx: { x: 0, y: 0, width: 1, height: 1 },
        panelSizePx: { width: 1, height: 1 },
      }),
    ).toBeNull();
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
