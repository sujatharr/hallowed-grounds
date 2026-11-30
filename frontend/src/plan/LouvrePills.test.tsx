// Feature: designer-polish (task 23). The louvre pills are one component used by the 2D and the 3D view.
// **Validates: Requirements 14.1 to 14.6**
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Design } from '../api/types';
import { MY_YARD_LITE } from '../scene/myYardLite.testData';
import { LouvrePills } from './LouvrePills';

const withRoof = (state: 'open' | 'closed'): Design => ({
  ...MY_YARD_LITE,
  structures: [
    ...MY_YARD_LITE.structures.filter((s) => s.type !== 'louvred_roof'),
    {
      id: 'roof-1',
      name: 'Patio roof',
      type: 'louvred_roof',
      polygon: [[0, 0], [3, 0], [3, 3], [0, 3]],
      louvreState: state,
    },
  ],
});

describe('LouvrePills', () => {
  it('renders nothing without a louvred roof or an error', () => {
    const noRoof = { ...MY_YARD_LITE, structures: MY_YARD_LITE.structures.filter((s) => s.type !== 'louvred_roof') };
    const { container } = render(<LouvrePills design={noRoof} />);
    expect(container.firstChild).toBeNull();
  });

  it('keeps the 2D markup, test ids and accessible name', () => {
    const { container } = render(<LouvrePills design={withRoof('open')} />);
    expect(container.querySelector('div.plan-view__louvres[data-testid="louvre-pills"]')).not.toBeNull();
    const pill = screen.getByTestId('louvre-pill');
    expect(pill.className).toBe('plan-view__louvre-pill');
    expect(pill.getAttribute('aria-label')).toBe('Patio roof is open. Close it');
    expect(pill.textContent).toBe('Patio roof: Close');
  });

  it('calls back with the opposite state and sets aria-pressed from the state', () => {
    const onSet = vi.fn();
    const { rerender } = render(<LouvrePills design={withRoof('open')} onSetLouvres={onSet} />);
    expect(screen.getByTestId('louvre-pill').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('louvre-pill'));
    expect(onSet).toHaveBeenLastCalledWith('roof-1', 'closed');
    rerender(<LouvrePills design={withRoof('closed')} onSetLouvres={onSet} />);
    expect(screen.getByTestId('louvre-pill').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('louvre-pill'));
    expect(onSet).toHaveBeenLastCalledWith('roof-1', 'open');
  });

  it('disables a pill while its request is in flight', () => {
    render(<LouvrePills design={withRoof('open')} louvreBusy={new Set(['roof-1'])} />);
    expect((screen.getByTestId('louvre-pill') as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows the error as an alert', () => {
    render(<LouvrePills design={withRoof('open')} louvreError="The roof did not move." />);
    expect(screen.getByRole('alert').textContent).toBe('The roof did not move.');
  });

  it('accepts class overrides for the 3D pill row', () => {
    render(<LouvrePills design={withRoof('open')} className="scene-view__louvres" pillClassName="scene-view__pill" />);
    expect(screen.getByTestId('louvre-pills').className).toBe('scene-view__louvres');
    expect(screen.getByTestId('louvre-pill').className).toBe('scene-view__pill');
  });
});
