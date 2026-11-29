// Bug condition exploration (plan-visuals-polish task 1). Fails on unfixed code: rows repeat.
// Validates: Requirements 1.9, 2.9, 3.10, 3.11
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { WarningsPanel } from './WarningsPanel';
import type { CheckResult } from '../api/types';

const base = { plantId: 'lav', bedId: 'b1' };
const scorch = (placementId: string) => ({ ...base, kind: 'scorch', message: 'Too much heat.', placementId });

function resultWith(warnings: unknown[]): CheckResult {
  return {
    beds: [{ id: 'b1', name: 'Herb Bed', summerHours: 8, winterHours: 3 }],
    warnings,
    unknownPlantIds: [],
    plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
    location: {},
  } as unknown as CheckResult;
}

const rows = () => Array.from(document.querySelectorAll('li.warnings-panel__warning'));

describe('WarningsPanel grouping', () => {
  afterEach(cleanup);

  it('shows three identical scorch warnings as one row with × 3', () => {
    const r = resultWith([scorch('p1'), scorch('p2'), scorch('p3')]);
    render(<WarningsPanel result={r} loading={false} error={null} onRetry={() => {}} />);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('× 3');
  });

  it('shows a single warning with no ×', () => {
    render(<WarningsPanel result={resultWith([scorch('p1')])} loading={false} error={null} onRetry={() => {}} />);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).not.toContain('×');
  });

  it('keeps the header badge at the raw warning count', () => {
    const r = resultWith([scorch('p1'), scorch('p2'), scorch('p3')]);
    render(<WarningsPanel result={r} loading={false} error={null} onRetry={() => {}} />);
    expect(screen.getByTestId('panel-item-count').textContent).toBe('3');
  });
});
