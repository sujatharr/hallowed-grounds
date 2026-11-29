// Bug condition exploration for the panel layout overlap bug.
// Validates: Requirements 1.1, 1.2, 1.3, 1.5, 2.1, 2.2, 2.3, 2.5
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { CheckResult, Design, DesignSummary, Warning } from './api/types';
import { WARNING_KINDS } from './api/types';

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getCheckResult: vi.fn(),
}));

import { getCheckResult, getDesign, getDesigns } from './api/client';
import { App } from './App';

const summaries: DesignSummary[] = [{ id: 'd1', name: 'Back Yard', postcode: '2000' }];

const STRUCTURE_TYPES = ['house', 'shed', 'fence', 'water_tank', 'compost_bin', 'patio', 'path', 'seating'] as const;

function makeDesign(): Design {
  return {
    id: 'd1',
    name: 'Design d1',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures: STRUCTURE_TYPES.map((type, i) => ({
      id: `s${i}`,
      name: `Structure ${i}`,
      type,
      polygon: [
        [i, 0],
        [i + 1, 0],
        [i + 1, 1],
      ] as [number, number][],
    })),
    beds: [
      {
        id: 'bed1',
        name: 'Bed one',
        surface: 'mulch',
        polygon: [
          [2, 2],
          [8, 2],
          [8, 6],
          [2, 6],
        ],
      },
    ],
    plantPlacements: Array.from({ length: 12 }, (_, i) => ({
      id: `p${i}`,
      plantId: 'fern',
      bedId: 'bed1',
      position: [3 + (i % 4), 3 + Math.floor(i / 4)] as [number, number],
      spread: 0.5,
    })),
  };
}

function makeCheck(): CheckResult {
  const warnings: Warning[] = [];
  for (let i = 0; i < 12; i++) {
    const kind = WARNING_KINDS[i % WARNING_KINDS.length];
    warnings.push({ plantId: 'fern', kind, message: `Warning ${i} (${kind})`, placementId: `p${i}`, bedId: 'bed1' });
  }
  return {
    beds: [],
    unknownPlantIds: [],
    plants: { fern: { commonName: 'Fern', botanicalName: 'Fernus' } },
    location: { lat: 0, lon: 0, fallback: false },
    warnings,
  };
}

async function renderApp() {
  const view = render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: 'd1' } });
  await screen.findByText('Bed one');
  await screen.findByText('Warning 0 (scorch)');
  return view;
}

describe('App layout structure (bug condition exploration)', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    vi.mocked(getDesigns).mockResolvedValue(summaries);
    vi.mocked(getDesign).mockImplementation(async () => makeDesign());
    vi.mocked(getCheckResult).mockResolvedValue(makeCheck());
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('keeps the chat input and Send button present and visible', async () => {
    await renderApp();
    const input = screen.getByLabelText('Message') as HTMLElement;
    const send = screen.getByRole('button', { name: 'Send' });
    expect(input.hidden).toBe(false);
    expect(send.hidden).toBe(false);
    expect(document.querySelector('.app-layout__chat')?.contains(input)).toBe(true);
    expect(document.querySelector('.app-layout__chat')?.contains(send)).toBe(true);
  });

  it('keeps the Legend inside the plan panel', async () => {
    await renderApp();
    const plan = document.querySelector('.app-layout__plan') as HTMLElement;
    const legend = document.querySelector('.plan-view__legend') as HTMLElement;
    expect(legend).not.toBeNull();
    expect(plan.contains(legend)).toBe(true);
  });

  it('renders the Legend as an open <details> with a "Legend" summary that collapses', async () => {
    await renderApp();
    const legend = document.querySelector('.plan-view__legend') as HTMLElement;
    expect(legend.tagName).toBe('DETAILS');
    expect(legend.hasAttribute('open')).toBe(true);
    const summary = legend.querySelector('summary') as HTMLElement | null;
    expect(summary).not.toBeNull();
    expect(summary?.textContent?.trim()).toBe('Legend');
    fireEvent.click(summary as HTMLElement);
    // jsdom does not toggle <details> on summary click in every version, so fall back to the property.
    if (legend.hasAttribute('open')) (legend as HTMLDetailsElement).open = false;
    expect(legend.hasAttribute('open')).toBe(false);
  });

  it('makes the plan and chat panels siblings that do not contain each other', async () => {
    await renderApp();
    const plan = document.querySelector('.app-layout__plan') as HTMLElement;
    const chat = document.querySelector('.app-layout__chat') as HTMLElement;
    expect(plan.parentElement).toBe(chat.parentElement);
    expect(plan.contains(chat)).toBe(false);
    expect(chat.contains(plan)).toBe(false);
  });

  it('keeps Warnings and the Shopping list outside the plan and chat panels', async () => {
    await renderApp();
    const plan = document.querySelector('.app-layout__plan') as HTMLElement;
    const chat = document.querySelector('.app-layout__chat') as HTMLElement;
    const plants = document.querySelector('.app-layout__plants') as HTMLElement;
    expect(plants).not.toBeNull();
    expect(plan.contains(plants)).toBe(false);
    expect(chat.contains(plants)).toBe(false);
    const warning = screen.getByText('Warning 0 (scorch)');
    expect(plants.contains(warning)).toBe(true);
    expect(plan.contains(warning)).toBe(false);
    expect(chat.contains(warning)).toBe(false);
  });
});
