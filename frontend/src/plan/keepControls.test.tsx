// Feature: designer-polish (task 23.5). Keep controls in the selection panel.
// Property 31 as example tests. Trees are not selectable in the plan, so no tree panel exists.
// **Validates: Requirements 13.1 to 13.9, 13.12**
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Design } from '../api/types';
import { MY_YARD_LITE, MY_YARD_LITE_CHECK } from '../scene/myYardLite.testData';
import { PlanView } from './PlanView';
import { SelectionPanel } from './SelectionPanel';

beforeEach(() => {
  // PlanView draws only once its container has a size, and jsdom reports none.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON: () => ({}),
  } as DOMRect);
});
afterEach(() => vi.restoreAllMocks());

const bedBox: [number, number][] = [[2, 2], [5, 2], [5, 5], [2, 5]];
const design = (keepBed: boolean | undefined): Design => ({
  ...MY_YARD_LITE,
  beds: [{ id: 'bed-1', name: 'Herb bed', polygon: bedBox, surface: 'mulch', keep: keepBed }],
});

function select(name: string) {
  fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'Enter' });
}

describe('SelectionPanel keep controls', () => {
  it('shows Kept and Stop keeping only when kept', () => {
    const { rerender } = render(<SelectionPanel name="x" size="s" kept onStopKeeping={() => {}} />);
    expect(screen.getByTestId('selection-kept').textContent).toBe('Kept');
    expect(screen.getByRole('button', { name: 'Stop keeping' })).toBeTruthy();
    rerender(<SelectionPanel name="x" size="s" onStopKeeping={() => {}} />);
    expect(screen.queryByTestId('selection-kept')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stop keeping' })).toBeNull();
  });

  it('works for a plant placement panel (name and size from the plant)', () => {
    const onStop = vi.fn();
    render(<SelectionPanel name="Lemon tree" size="2 m wide" kept onStopKeeping={onStop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Stop keeping' }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });
});

describe.each([
  { kind: 'structure', name: 'Pool', build: () => MY_YARD_LITE, id: 'pool' },
  { kind: 'bed', name: 'Herb bed', build: () => design(true), id: 'bed-1' },
])('PlanView keep controls for a kept $kind', ({ name, build, id }) => {
  it('shows Kept, and Stop keeping calls onSetKeep with keep false', () => {
    const onSetKeep = vi.fn();
    render(<PlanView design={build()} checkResult={MY_YARD_LITE_CHECK} onSetKeep={onSetKeep} onRemoveItem={vi.fn()} />);
    select(name);
    expect(screen.getByTestId('selection-kept')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stop keeping' }));
    expect(onSetKeep).toHaveBeenCalledWith(id, false);
  });

  it('makes no remove call on Remove, and shows the message with Stop keeping', () => {
    const onRemove = vi.fn();
    render(<PlanView design={build()} checkResult={MY_YARD_LITE_CHECK} onSetKeep={vi.fn()} onRemoveItem={onRemove} />);
    select(name);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onRemove).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('is kept');
    expect(screen.getByRole('button', { name: 'Stop keeping' })).toBeTruthy();
  });
});

describe('PlanView items without keep', () => {
  it('shows no Kept label and removes a bed through the dialog as before', () => {
    const onRemove = vi.fn();
    render(<PlanView design={design(undefined)} checkResult={MY_YARD_LITE_CHECK} onSetKeep={vi.fn()} onRemoveItem={onRemove} />);
    select('Herb bed');
    expect(screen.queryByTestId('selection-kept')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stop keeping' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.queryByText(/is kept/)).toBeNull();
    expect(onRemove).not.toHaveBeenCalled(); // a bed asks first
    expect(screen.getByText(/Remove Herb bed\?/)).toBeTruthy();
  });

  it('shows the error from a failed keep call and the item stays kept', () => {
    render(
      <PlanView
        design={design(true)}
        checkResult={MY_YARD_LITE_CHECK}
        onSetKeep={vi.fn()}
        onRemoveItem={vi.fn()}
        onClearPlants={vi.fn()}
        editError="Could not stop keeping it."
      />,
    );
    select('Herb bed');
    expect(screen.getByText('Could not stop keeping it.')).toBeTruthy();
    expect(screen.getByTestId('selection-kept')).toBeTruthy();
  });
});
