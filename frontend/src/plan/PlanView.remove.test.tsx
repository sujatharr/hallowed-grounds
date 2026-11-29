import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { PlanView } from './PlanView';
import type { CheckResult, Design } from '../api/types';

// Validates: Requirements 19.1, 19.2, 19.3, 19.4, 19.5, 19.7, 19.8, 19.9, 19.11, 19.12, 20.1, 20.2, 20.3, 20.5, 20.8

function makeDesign(opts: { plants?: number; enclosureBeds?: boolean } = {}): Design {
  const { plants = 2, enclosureBeds = true } = opts;
  const all = [
    { id: 'p1', plantId: 'lav', bedId: 'b1', position: [3, 3], spread: 1.5 },
    { id: 'p2', plantId: 'rose', bedId: 'b1', position: [5, 5], spread: 1 },
  ].slice(0, plants);
  return {
    id: 'd1',
    name: 'Yard',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [20, 0], [20, 10], [0, 10]],
    structures: [
      { id: 's1', name: 'Garden Shed', type: 'shed', polygon: [[16, 1], [18, 1], [18, 3], [16, 3]] },
      { id: 'net1', name: 'Net House', type: 'netted_enclosure', polygon: [[10, 6], [15, 6], [15, 9], [10, 9]] },
    ],
    beds: [
      { id: 'b1', name: 'Herb Bed', surface: 'mulch', polygon: [[1, 1], [8, 1], [8, 8], [1, 8]], ...(enclosureBeds ? { enclosureId: 'net1' } : {}) },
      { id: 'b2', name: 'Empty Bed', surface: 'mulch', polygon: [[10, 1], [14, 4], [10, 4]] },
    ],
    plantPlacements: all,
  } as unknown as Design;
}

const CHECK = {
  beds: [],
  warnings: [],
  unknownPlantIds: [],
  plants: {
    lav: { commonName: 'Lavender', botanicalName: 'Lavandula' },
    rose: { commonName: 'Rose', botanicalName: 'Rosa' },
  },
  location: {},
} as unknown as CheckResult;

function selectByKeyboard(name: string) {
  fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'Enter' });
}

function panelRemove() {
  return within(screen.getByTestId('selection-panel')).getByRole('button', { name: 'Remove' });
}

interface Handlers {
  onRemoveItem: ReturnType<typeof vi.fn>;
  onClearPlants: ReturnType<typeof vi.fn>;
}

function setup(design: Design, extra: { editBusy?: boolean; editError?: string | null } = {}): Handlers {
  const handlers = { onRemoveItem: vi.fn(), onClearPlants: vi.fn() };
  render(<PlanView design={design} checkResult={CHECK} {...handlers} {...extra} />);
  return handlers;
}

describe('PlanView removal', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows no Remove button when no removal handler is given', () => {
    render(<PlanView design={makeDesign()} checkResult={CHECK} />);
    selectByKeyboard('Lavender');
    expect(within(screen.getByTestId('selection-panel')).queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('removes a selected plant directly, with no dialog', () => {
    const h = setup(makeDesign());
    selectByKeyboard('Lavender');
    fireEvent.click(panelRemove());
    expect(h.onRemoveItem).toHaveBeenCalledWith('p1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('removes a non-enclosure structure directly, with no dialog', () => {
    const h = setup(makeDesign());
    selectByKeyboard('Garden Shed');
    fireEvent.click(panelRemove());
    expect(h.onRemoveItem).toHaveBeenCalledWith('s1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  describe('bed dialog', () => {
    it('states the bed name and the plant count, and removes only on confirm', () => {
      const h = setup(makeDesign());
      selectByKeyboard('Herb Bed');
      fireEvent.click(panelRemove());
      const dialog = screen.getByRole('dialog');
      expect(dialog.textContent).toContain('Herb Bed');
      expect(dialog.textContent).toContain('2 plants in this bed will also be removed');
      expect(h.onRemoveItem).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
      expect(h.onRemoveItem).toHaveBeenCalledTimes(1);
      expect(h.onRemoveItem).toHaveBeenCalledWith('b1');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('uses the singular for one plant', () => {
      setup(makeDesign({ plants: 1 }));
      selectByKeyboard('Herb Bed');
      fireEvent.click(panelRemove());
      expect(screen.getByRole('dialog').textContent).toContain('1 plant in this bed will also be removed');
    });

    it('says no plants will be removed for an empty bed', () => {
      setup(makeDesign());
      selectByKeyboard('Empty Bed');
      fireEvent.click(panelRemove());
      expect(screen.getByRole('dialog').textContent).toContain('No plants will be removed');
    });

    it('sends nothing on cancel and keeps the Selection', () => {
      const h = setup(makeDesign());
      selectByKeyboard('Herb Bed');
      fireEvent.click(panelRemove());
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
      expect(h.onRemoveItem).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByTestId('selection-panel').textContent).toContain('Herb Bed');
    });

    it('returns focus to the Selection_Panel when the dialog closes', () => {
      setup(makeDesign());
      selectByKeyboard('Herb Bed');
      fireEvent.click(panelRemove());
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
      expect(document.activeElement).toBe(screen.getByTestId('selection-panel'));
    });
  });

  describe('enclosure dialog', () => {
    it('states the enclosure name and the beds that lose protection', () => {
      const h = setup(makeDesign());
      selectByKeyboard('Net House');
      fireEvent.click(panelRemove());
      const dialog = screen.getByRole('dialog');
      expect(dialog.textContent).toContain('Net House');
      expect(dialog.textContent).toContain('1 bed loses protection');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
      expect(h.onRemoveItem).toHaveBeenCalledWith('net1');
    });

    it('says no beds lose protection when the enclosure protects none', () => {
      setup(makeDesign({ enclosureBeds: false }));
      selectByKeyboard('Net House');
      fireEvent.click(panelRemove());
      expect(screen.getByRole('dialog').textContent).toContain('No beds lose protection');
    });

    it('sends nothing on cancel', () => {
      const h = setup(makeDesign());
      selectByKeyboard('Net House');
      fireEvent.click(panelRemove());
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
      expect(h.onRemoveItem).not.toHaveBeenCalled();
    });
  });

  describe('Delete key', () => {
    it('does the same as Remove for a plant', () => {
      const h = setup(makeDesign());
      selectByKeyboard('Lavender');
      fireEvent.keyDown(window, { key: 'Delete' });
      expect(h.onRemoveItem).toHaveBeenCalledWith('p1');
    });

    it('opens the dialog for a bed', () => {
      const h = setup(makeDesign());
      selectByKeyboard('Herb Bed');
      fireEvent.keyDown(window, { key: 'Delete' });
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(h.onRemoveItem).not.toHaveBeenCalled();
    });

    it('does nothing when focus is in a text field', () => {
      const h = setup(makeDesign());
      selectByKeyboard('Lavender');
      const input = document.createElement('input');
      document.body.appendChild(input);
      input.focus();
      fireEvent.keyDown(input, { key: 'Delete' });
      input.remove();
      expect(h.onRemoveItem).not.toHaveBeenCalled();
    });

    it('does nothing with no Selection', () => {
      const h = setup(makeDesign());
      fireEvent.keyDown(window, { key: 'Delete' });
      expect(h.onRemoveItem).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  describe('in flight and failure', () => {
    it('disables Remove while a request is in flight', () => {
      const h = setup(makeDesign(), { editBusy: true });
      selectByKeyboard('Lavender');
      const remove = panelRemove() as HTMLButtonElement;
      expect(remove.disabled).toBe(true);
      fireEvent.click(remove);
      fireEvent.keyDown(window, { key: 'Delete' });
      expect(h.onRemoveItem).not.toHaveBeenCalled();
    });

    it('shows the plain error and keeps the Selection', () => {
      setup(makeDesign(), { editError: 'That item is already gone.' });
      selectByKeyboard('Lavender');
      expect(screen.getByRole('alert').textContent).toBe('That item is already gone.');
      expect(screen.getByTestId('selection-panel').textContent).toContain('Lavender');
    });
  });
});

describe('PlanView clear plants', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const clearButton = () => screen.getByRole('button', { name: 'Clear plants' }) as HTMLButtonElement;

  it('is disabled when the design has no placements', () => {
    const h = setup(makeDesign({ plants: 0 }));
    expect(clearButton().disabled).toBe(true);
    fireEvent.click(clearButton());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.onClearPlants).not.toHaveBeenCalled();
  });

  it('is disabled while a request is in flight', () => {
    setup(makeDesign(), { editBusy: true });
    expect(clearButton().disabled).toBe(true);
  });

  it('asks first, stating the number of plants, and clears only on confirm', () => {
    const h = setup(makeDesign());
    fireEvent.click(clearButton());
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Remove 2 plants?');
    expect(h.onClearPlants).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear plants' }));
    expect(h.onClearPlants).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('uses the singular for one plant', () => {
    setup(makeDesign({ plants: 1 }));
    fireEvent.click(clearButton());
    expect(screen.getByRole('dialog').textContent).toContain('Remove 1 plant?');
  });

  it('sends nothing on cancel', () => {
    const h = setup(makeDesign());
    fireEvent.click(clearButton());
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(h.onClearPlants).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the plain error', () => {
    setup(makeDesign(), { editError: 'Could not clear the plants.' });
    expect(screen.getByRole('alert').textContent).toBe('Could not clear the plants.');
  });
});
