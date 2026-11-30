// Feature: designer-polish, Property 26 (display). **Validates: Requirements 8.8 to 8.12**
// With Pets off no skull is drawn in 2D or 3D and no pet_toxic entry is listed. With Pets on they are shown.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { CheckResult, Design, Warning } from '../api/types';

vi.mock('../api/client', () => ({ getSunMap: vi.fn() }));

import { PlanView } from '../plan/PlanView';
import { buildScene } from '../scene/sceneBuilder';
import { petFilteredResult } from './petFilter';
import { WarningsPanel } from './WarningsPanel';

const design = {
  id: 'd1',
  name: 'Yard',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: [[0, 0], [20, 0], [20, 15], [0, 15]],
  structures: [],
  beds: [{ id: 'b1', name: 'Bed', surface: 'mulch', polygon: [[1, 1], [9, 1], [9, 9], [1, 9]] }],
  plantPlacements: [
    { id: 'p1', plantId: 'lily', bedId: 'b1', position: [3, 3], spread: 1 },
    { id: 'p2', plantId: 'lav', bedId: 'b1', position: [6, 6], spread: 1 },
  ],
  hasPets: false,
} as unknown as Design;

const warnings: Warning[] = [
  { plantId: 'lily', kind: 'pet_toxic', message: 'Lily is toxic to pets: kidney failure', placementId: 'p1', bedId: 'b1' },
  { plantId: 'lav', kind: 'scorch', message: 'Lavender will scorch', placementId: 'p2', bedId: 'b1' },
];

const full = {
  beds: [],
  warnings,
  unknownPlantIds: [],
  plants: {
    lily: { commonName: 'Lily', botanicalName: 'Lilium', form: 'flowering', matureSpread: 1, matureHeight: 1 },
    lav: { commonName: 'Lavender', botanicalName: 'Lavandula', form: 'herb', matureSpread: 1, matureHeight: 1 },
  },
  location: { lat: 0, lon: 0, fallback: false },
} as unknown as CheckResult;

describe('Pets display filter', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const marks = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('[data-testid="plant-warning"]')).map((el) => el.getAttribute('aria-label'));

  it('2D: with Pets off the toxic plant has no warning mark, the other warning stays', () => {
    const { container } = render(<PlanView design={design} checkResult={petFilteredResult(full, false)} />);
    expect(marks(container)).toEqual(['1 warning']);
  });

  it('2D: with Pets on the toxic plant has its mark again', () => {
    const { container } = render(<PlanView design={{ ...design, hasPets: true }} checkResult={petFilteredResult(full, true)} />);
    expect(marks(container)).toEqual(['1 warning', '1 warning']);
  });

  it('Warnings panel: lists no pet_toxic entry with Pets off, and lists it with Pets on', () => {
    const off = render(<WarningsPanel result={petFilteredResult(full, false)} loading={false} error={null} onRetry={() => {}} open onToggle={() => {}} />);
    expect(screen.queryByText(/Lily is toxic to pets/)).toBeNull();
    expect(screen.queryByTitle('toxic to pets')).toBeNull();
    expect(screen.getByText(/will scorch/)).toBeTruthy();
    off.unmount();
    render(<WarningsPanel result={petFilteredResult(full, true)} loading={false} error={null} onRetry={() => {}} open onToggle={() => {}} />);
    expect(screen.getByText(/Lily is toxic to pets/)).toBeTruthy();
  });

  it('3D: no skull object with Pets off, one skull with Pets on', () => {
    const skulls = (r: CheckResult | null) =>
      buildScene(design, r, 'summer', {}).objects.filter((o) => o.kind === 'effect' && o.shape === 'skull');
    expect(skulls(petFilteredResult(full, false))).toHaveLength(0);
    expect(skulls(petFilteredResult(full, true))).toHaveLength(1);
  });

  it('3D: the toxic plant has no warning note with Pets off, and has it with Pets on', () => {
    const notes = (r: CheckResult | null) =>
      buildScene(design, r, 'summer', {}).objects.find((o) => o.kind === 'plant' && o.sourceId === 'p1')!.warningNotes ?? [];
    expect(notes(petFilteredResult(full, false))).toEqual([]);
    expect(notes(petFilteredResult(full, true)).join(' ')).toContain('toxic to pets');
  });

  it('does not change the result the server sent', () => {
    const before = structuredClone(full);
    petFilteredResult(full, false);
    expect(full).toEqual(before);
  });
});
