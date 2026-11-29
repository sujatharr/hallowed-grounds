// Preservation (plan-visuals-polish task 2). PASSES on unfixed code.
// Validates: Requirements 3.10, 3.11, 3.12
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { WarningsPanel } from './WarningsPanel';
import { newWarnings } from './newWarnings';
import type { CheckResult, Warning } from '../api/types';

const warning = (plantId: string, kind: string, placementId: string, bedId = 'b1'): Warning => ({
  plantId,
  bedId,
  kind: kind as Warning['kind'],
  message: `${plantId} ${kind} message`,
  placementId,
});

function resultWith(warnings: Warning[]): CheckResult {
  return {
    beds: [{ id: 'b1', name: 'Herb Bed', summerHours: 8, winterHours: 3 }],
    warnings,
    unknownPlantIds: [],
    plants: {
      lav: { commonName: 'Lavender', botanicalName: 'Lavandula' },
      rose: { commonName: 'Rose', botanicalName: 'Rosa' },
      fern: { commonName: 'Fern', botanicalName: 'Fernus' },
    },
    location: {},
  } as unknown as CheckResult;
}

const renderPanel = (warnings: Warning[]) =>
  render(<WarningsPanel result={resultWith(warnings)} loading={false} error={null} onRetry={() => {}} />);
const rows = () => Array.from(document.querySelectorAll('li.warnings-panel__warning'));

describe('WarningsPanel rows for warnings without a twin', () => {
  afterEach(cleanup);

  it('renders a lone warning as its own row with no ×', () => {
    renderPanel([warning('lav', 'scorch', 'p1')]);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).not.toContain('×');
  });

  it('renders warnings that differ in plant or kind as separate rows, in first-occurrence order, with no ×', () => {
    renderPanel([
      warning('rose', 'sulk', 'p1'),
      warning('lav', 'scorch', 'p2'),
      warning('lav', 'sulk', 'p3'),
      warning('fern', 'scorch', 'p4'),
    ]);
    const texts = rows().map((r) => r.textContent ?? '');
    expect(texts).toHaveLength(4);
    expect(texts[0]).toContain('Rose');
    expect(texts[1]).toContain('Lavender');
    expect(texts[1]).toContain('scorch message');
    expect(texts[2]).toContain('Lavender');
    expect(texts[2]).toContain('sulk message');
    expect(texts[3]).toContain('Fern');
    for (const t of texts) expect(t).not.toContain('×');
  });

  it('keeps the header count at the number of raw warnings', () => {
    renderPanel([warning('lav', 'scorch', 'p1'), warning('rose', 'sulk', 'p2')]);
    expect(screen.getByTestId('panel-item-count').textContent).toBe('2');
  });
});

describe('newWarnings keeps using the raw warning list', () => {
  it('counts each placement separately even when plant, bed and kind repeat', () => {
    const raw = [warning('lav', 'scorch', 'p1'), warning('lav', 'scorch', 'p2'), warning('lav', 'scorch', 'p3')];
    expect(newWarnings([], raw)).toEqual(raw);
    expect(newWarnings([raw[0]], raw)).toEqual([raw[1], raw[2]]);
  });

  it('returns one entry per distinct (placementId, kind) in order of first occurrence', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            placementId: fc.constantFrom('p1', 'p2', 'p3'),
            kind: fc.constantFrom('scorch', 'sulk'),
          }),
          { maxLength: 12 },
        ),
        (items) => {
          const ws = items.map((i) => warning('lav', i.kind, i.placementId));
          const out = newWarnings([], ws);
          const keys = out.map((w) => `${w.placementId}|${w.kind}`);
          expect(new Set(keys).size).toBe(keys.length);
          const expected: string[] = [];
          for (const w of ws) {
            const k = `${w.placementId}|${w.kind}`;
            if (!expected.includes(k)) expected.push(k);
          }
          expect(keys).toEqual(expected);
        },
      ),
    );
  });
});
