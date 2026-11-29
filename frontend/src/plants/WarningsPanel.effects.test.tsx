import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { WarningsPanel } from './WarningsPanel';
import { EFFECT_GLYPH, EFFECT_NAME } from './effectInfo';
import type { CheckResult } from '../api/types';

// Validates: Requirements 6.3, 6.4

const base = { plantId: 'lav', placementId: 'p1', bedId: 'b1' };

function resultWith(warnings: unknown[]): CheckResult {
  return {
    beds: [{ id: 'b1', name: 'Sunny Bed', summerHours: 8, winterHours: 3 }],
    warnings,
    unknownPlantIds: [],
    plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
    location: {},
  } as unknown as CheckResult;
}

const rowFor = (text: string) =>
  screen.getAllByRole('listitem').find((li) => li.textContent?.includes(text))!;

describe('WarningsPanel effects', () => {
  afterEach(cleanup);

  it('shows one row per warning with its message, even for several on one placement', () => {
    const r = resultWith([
      { ...base, kind: 'scorch', message: 'Row scorch.' },
      { ...base, kind: 'sulk', message: 'Row sulk.' },
      { ...base, kind: 'possum', message: 'Row possum.' },
    ]);
    render(<WarningsPanel result={r} loading={false} error={null} onRetry={() => {}} />);
    for (const m of ['Row scorch.', 'Row sulk.', 'Row possum.']) {
      expect(rowFor(m)).toBeTruthy();
    }
    expect(document.querySelectorAll('.warnings-panel__warning')).toHaveLength(3);
  });

  it.each([
    ['scorch', 'wilt'],
    ['sulk', 'ghost'],
    ['possum', 'eyes'],
    ['crowding', 'bang'],
    ['pet_unlisted', 'bang'],
  ] as const)('shows the %s row with the %s Effect name and glyph', (kind, effect) => {
    render(
      <WarningsPanel
        result={resultWith([{ ...base, kind, message: `Row ${kind}.` }])}
        loading={false}
        error={null}
        onRetry={() => {}}
      />,
    );
    const row = rowFor(`Row ${kind}.`);
    const tag = row.querySelector(`[data-effect="${effect}"]`)!;
    expect(tag).toBeTruthy();
    expect(tag.textContent).toContain(EFFECT_NAME[effect]);
    expect(tag.textContent).toContain(EFFECT_GLYPH[effect]);
  });

  it('shows the skull and the name "skull" on a pet_toxic row', () => {
    render(
      <WarningsPanel
        result={resultWith([{ ...base, kind: 'pet_toxic', message: 'Row toxic.' }])}
        loading={false}
        error={null}
        onRetry={() => {}}
      />,
    );
    const tag = rowFor('Row toxic.').querySelector('[data-effect="skull"]')!;
    expect(tag.textContent).toContain('skull');
    expect(tag.querySelector('[aria-label="toxic to pets"]')).toBeTruthy();
  });

  it('shows no rows when there are no warnings', () => {
    render(<WarningsPanel result={resultWith([])} loading={false} error={null} onRetry={() => {}} />);
    expect(screen.getByText('No warnings found.')).toBeTruthy();
    expect(document.querySelector('.warnings-panel__warning')).toBeNull();
  });
});
