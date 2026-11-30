// Feature: designer-polish (task 23.2). Preservation: the 2D pills and the 3D pills call the louvre Api_Client
// function (`setLouvres`) with identical arguments for the same roof and state.
// The handler below is the one App.tsx passes to both views: it forwards (designId, structureId, state).
// **Validates: Requirements 14.1 to 14.6**
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../scene/ThreeRenderer', () => ({
  ThreeRenderer: () => <div data-testid="three-stub" />,
  default: () => <div data-testid="three-stub" />,
}));
vi.mock('../api/client', () => ({
  setLouvres: vi.fn(() => Promise.resolve({})),
}));

import { setLouvres } from '../api/client';
import type { Design } from '../api/types';
import { MY_YARD_LITE, MY_YARD_LITE_CHECK } from '../scene/myYardLite.testData';
import { SceneView } from '../scene/SceneView';
import { PlanView } from './PlanView';

const roof = (state: 'open' | 'closed'): Design => ({
  ...MY_YARD_LITE,
  structures: [
    ...MY_YARD_LITE.structures.filter((s) => s.type !== 'louvred_roof'),
    {
      id: 'roof-1',
      name: 'Patio roof',
      type: 'louvred_roof',
      polygon: [[1, 1], [4, 1], [4, 4], [1, 4]],
      louvreState: state,
    },
  ],
});

function forward(design: Design) {
  return (structureId: string, state: 'open' | 'closed') => {
    void setLouvres(design.id, structureId, state);
  };
}

beforeEach(() => {
  vi.mocked(setLouvres).mockClear();
  // PlanView draws only once its container has a size, and jsdom reports none.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON: () => ({}),
  } as DOMRect);
});
afterEach(() => vi.restoreAllMocks());

describe.each(['open', 'closed'] as const)('louvre pills in 2D and 3D, roof %s', (state) => {
  it('call setLouvres with identical arguments', () => {
    const design = roof(state);

    const plan = render(<PlanView design={design} checkResult={MY_YARD_LITE_CHECK} onSetLouvres={forward(design)} />);
    fireEvent.click(screen.getByTestId('louvre-pill'));
    plan.unmount();

    render(
      <SceneView
        design={design}
        checkResult={MY_YARD_LITE_CHECK}
        season="winter"
        onSeasonChange={() => {}}
        reducedMotion
        onSetLouvres={forward(design)}
      />,
    );
    fireEvent.click(screen.getByTestId('louvre-pill'));

    const calls = vi.mocked(setLouvres).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(calls[1]);
    expect(calls[0]).toEqual([design.id, 'roof-1', state === 'open' ? 'closed' : 'open']);
  });
});
