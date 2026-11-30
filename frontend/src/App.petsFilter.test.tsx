import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import type { CheckResult, Design } from './api/types';

// Feature: designer-polish. **Validates: Requirements 8.8, 8.9, 8.10**
// App passes the plan, the warnings panel and the 3D view a result without pet_toxic warnings
// while the design has no pets. The server result is unchanged.

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getCheckResult: vi.fn(),
  removeItem: vi.fn(),
  clearPlants: vi.fn(),
  arrangeBed: vi.fn(),
}));

import { getCheckResult, getDesign, getDesigns } from './api/client';

function design(hasPets: boolean): Design {
  return {
    id: 'a',
    name: 'Design a',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [20, 0], [20, 10], [0, 10]],
    structures: [],
    beds: [{ id: 'b1', name: 'Herb Bed', surface: 'mulch', polygon: [[1, 1], [8, 1], [8, 8], [1, 8]] }],
    plantPlacements: [{ id: 'p1', plantId: 'lily', bedId: 'b1', position: [3, 3], spread: 1 }],
    hasPets,
  } as unknown as Design;
}

const result = {
  beds: [],
  unknownPlantIds: [],
  plants: { lily: { commonName: 'Lily', botanicalName: 'Lilium' } },
  location: { lat: 0, lon: 0, fallback: false },
  warnings: [
    { placementId: 'p1', plantId: 'lily', kind: 'pet_toxic', message: 'Lily is toxic to pets: kidney failure', bedId: 'b1' },
  ],
} as unknown as CheckResult;

async function load(hasPets: boolean) {
  vi.mocked(getDesigns).mockResolvedValue([{ id: 'a', name: 'Design a', postcode: '2000' }]);
  vi.mocked(getDesign).mockResolvedValue(design(hasPets));
  vi.mocked(getCheckResult).mockResolvedValue(result);
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: 'a' } });
  await waitFor(() => expect(screen.getAllByTestId('plant').length).toBeGreaterThan(0));
  await waitFor(() => expect(vi.mocked(getCheckResult)).toHaveBeenCalledWith('a'));
  await waitFor(() => expect(screen.queryByText('Checking the design…')).toBeNull());
}

describe('App pets display filter', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('with Pets off shows no skull on the plan and no pet_toxic entry in the warnings panel', async () => {
    await load(false);
    expect(screen.queryAllByTestId('plant-warning')).toHaveLength(0);
    expect(screen.queryByText(/Lily is toxic to pets/)).toBeNull();
  });

  it('with Pets on shows the skull and the warning entry', async () => {
    await load(true);
    await waitFor(() => expect(screen.queryAllByTestId('plant-warning')).toHaveLength(1));
    expect(screen.getAllByText(/Lily is toxic to pets/).length).toBeGreaterThan(0);
  });
});
