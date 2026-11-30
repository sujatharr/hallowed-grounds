// Feature: designer-polish (task 23). The 3D pill row shows the louvre pills only when a louvred roof exists.
// **Validates: Requirements 14.1 to 14.6**
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./ThreeRenderer', () => ({
  ThreeRenderer: () => <div data-testid="three-stub" />,
  default: () => <div data-testid="three-stub" />,
}));

import type { Design } from '../api/types';
import { SceneView } from './SceneView';
import { MY_YARD_LITE, MY_YARD_LITE_CHECK } from './myYardLite.testData';

const noRoof: Design = {
  ...MY_YARD_LITE,
  structures: MY_YARD_LITE.structures.filter((s) => s.type !== 'louvred_roof'),
};
const withRoof: Design = {
  ...noRoof,
  structures: [
    ...noRoof.structures,
    {
      id: 'roof-1',
      name: 'Patio roof',
      type: 'louvred_roof',
      polygon: [[0, 0], [3, 0], [3, 3], [0, 3]],
      louvreState: 'closed',
    },
  ],
};

function view(design: Design, extra: Record<string, unknown> = {}) {
  return render(
    <SceneView
      design={design}
      checkResult={MY_YARD_LITE_CHECK}
      season="winter"
      onSeasonChange={() => {}}
      reducedMotion
      {...extra}
    />,
  );
}

describe('SceneView louvre pills', () => {
  it('shows no louvre pill without a louvred roof', () => {
    view(noRoof);
    expect(screen.queryByTestId('louvre-pill')).toBeNull();
  });

  it('shows a pill in the pill row and calls back with the same arguments as 2D', () => {
    const onSet = vi.fn();
    const { container } = view(withRoof, { onSetLouvres: onSet });
    const pill = screen.getByTestId('louvre-pill');
    expect(container.querySelector('.scene-view__pills')!.contains(pill)).toBe(true);
    fireEvent.click(pill);
    expect(onSet).toHaveBeenCalledWith('roof-1', 'open');
  });

  it('disables the pill while busy and shows the error', () => {
    view(withRoof, { louvreBusy: new Set(['roof-1']), louvreError: 'No luck.' });
    expect((screen.getByTestId('louvre-pill') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('No luck.');
  });
});
