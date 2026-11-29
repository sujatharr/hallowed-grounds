import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { WarningsPanel } from './WarningsPanel';
import type { CheckResult } from '../api/types';

// Validates: Requirements 15.7, 15.8, 15.9, 15.13, 15.14, 18.2, 18.9, 23.4, 23.5

const result = {
  beds: [{ id: 'b1', name: 'Sunny Bed', summerHours: 8.26, winterHours: 3 }],
  warnings: [
    { plantId: 'lav', kind: 'scorch', message: 'Too much heat.', placementId: 'p1', bedId: 'b1' },
  ],
  unknownPlantIds: [],
  plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
  location: {},
} as unknown as CheckResult;

describe('WarningsPanel', () => {
  afterEach(cleanup);

  it('lists beds with 1 dp hours and warnings with plant, bed and message', () => {
    render(<WarningsPanel result={result} loading={false} error={null} onRetry={() => {}} />);
    expect(screen.getByText('Summer 8.3 h, Winter 3.0 h')).toBeTruthy();
    const items = screen.getAllByRole('listitem');
    const warning = items.find((li) => li.textContent?.includes('Too much heat.'))!;
    expect(warning.textContent).toBe('Lavender in Sunny Bed: Too much heat. ↘wilt');
    expect(warning.querySelector('[data-effect="wilt"]')).toBeTruthy();
    expect(screen.getByText(/approximate and based on the state capital/)).toBeTruthy();
  });

  describe('skull and detail', () => {
    const withWarnings = (warnings: unknown[]) =>
      ({ ...result, warnings }) as unknown as CheckResult;
    const base = { plantId: 'lav', placementId: 'p1', bedId: 'b1' };
    const rowFor = (text: string) =>
      screen.getAllByRole('listitem').find((li) => li.textContent?.includes(text))!;

    it('shows the skull on pet_toxic rows only', () => {
      const r = withWarnings([
        { ...base, kind: 'pet_toxic', message: 'Toxic row.' },
        { ...base, kind: 'pet_unlisted', message: 'Unlisted row.' },
        { ...base, kind: 'scorch', message: 'Scorch row.' },
      ]);
      render(<WarningsPanel result={r} loading={false} error={null} onRetry={() => {}} />);
      expect(rowFor('Toxic row.').querySelector('[aria-label="toxic to pets"]')).toBeTruthy();
      expect(screen.getAllByRole('img', { name: 'toxic to pets' })).toHaveLength(1);
      expect(rowFor('Unlisted row.').querySelector('svg')).toBeNull();
      expect(rowFor('Scorch row.').querySelector('svg')).toBeNull();
    });

    it('shows the full detail (200 chars) under a pet_unlisted message', () => {
      const detail = 'x'.repeat(200);
      const message = 'No ASPCA data — check with your vet';
      const r = withWarnings([{ ...base, kind: 'pet_unlisted', message, detail }]);
      render(<WarningsPanel result={r} loading={false} error={null} onRetry={() => {}} />);
      const row = rowFor(message);
      const el = row.querySelector('.warnings-panel__detail')!;
      expect(el.textContent).toBe(detail);
      expect(el.textContent).toHaveLength(200);
      expect(row.textContent).toContain(message);
    });

    it('shows no detail element when detail is absent', () => {
      const r = withWarnings([{ ...base, kind: 'scorch', message: 'Plain.' }]);
      render(<WarningsPanel result={r} loading={false} error={null} onRetry={() => {}} />);
      expect(document.querySelector('.warnings-panel__detail')).toBeNull();
    });
  });

  describe('Beds list sun text', () => {
    const withBed = (bed: Record<string, unknown>) =>
      ({ ...result, beds: [{ id: 'b1', name: 'Sunny Bed', ...bed }], warnings: [] }) as unknown as CheckResult;
    const renderBed = (bed: Record<string, unknown>) =>
      render(<WarningsPanel result={withBed(bed)} loading={false} error={null} onRetry={() => {}} />);

    it('shows open-sky text with reason and percentage for an enclosed bed', () => {
      renderBed({
        summerHours: 12.6,
        winterHours: 6.5,
        openSkySummerHours: 14,
        openSkyWinterHours: 7.3,
        enclosureType: 'netted_enclosure',
        transmission: 0.9,
      });
      expect(
        screen.getByText(
          'Summer 12.6 h (14.0 h open sky; netting lets through 90%), Winter 6.5 h (7.3 h open sky; netting lets through 90%)',
        ),
      ).toBeTruthy();
    });

    it('shows the plain text for an open bed', () => {
      renderBed({ summerHours: 8.26, winterHours: 3 });
      expect(screen.getByText('Summer 8.3 h, Winter 3.0 h')).toBeTruthy();
      expect(document.body.textContent).not.toContain('open sky');
    });

    it('shows the plain text for an enclosed bed with the fields missing', () => {
      renderBed({ summerHours: 12.6, winterHours: 6.5, enclosureType: 'glasshouse' });
      expect(screen.getByText('Summer 12.6 h, Winter 6.5 h')).toBeTruthy();
      expect(document.body.textContent).not.toContain('open sky');
    });
  });

  it('shows an empty message when there are no warnings', () => {
    render(
      <WarningsPanel result={{ ...result, warnings: [] }} loading={false} error={null} onRetry={() => {}} />,
    );
    expect(screen.getByText('No warnings found.')).toBeTruthy();
  });

  it('shows a loading status', () => {
    render(<WarningsPanel result={null} loading={true} error={null} onRetry={() => {}} />);
    expect(screen.getByRole('status').textContent).toContain('Checking');
  });

  it('shows the error with a Retry button that calls onRetry', () => {
    const onRetry = vi.fn();
    render(<WarningsPanel result={null} loading={false} error="Check failed." onRetry={onRetry} />);
    expect(screen.getByRole('alert').textContent).toContain('Check failed.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
